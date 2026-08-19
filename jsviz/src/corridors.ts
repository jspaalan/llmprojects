// Corridor widening (v1, direct-sibling-only - see docs/ROADMAP.md's
// "Routing quality, round 2"). Leans entirely on an already-true structural
// fact instead of inventing new machinery: because kaavando-dsl-architecture's areas are
// always non-overlapping, the gap between two sibling areas is *already* a
// guaranteed node-free corridor. This module just widens that gap when
// several connections need to share it, and never touches any area's own
// declared size - only its position, via a "spreadsheet insert a column/
// row" transform over already-resolved geometry (resolveDocument's output),
// not a change to the recursive area-layout algorithm itself.
//
// v1 deliberately only handles two AREAS that are direct siblings and
// geometrically adjacent along one axis with nothing else between them
// (found by checking every other area's box against the gap rectangle, not
// by inspecting the original split/map declaration - keeps this decoupled
// from src/areas.js entirely). Deeper/multi-hop corridors, and layers'
// "global" corridor (the union of every layer's own corridors), are
// explicitly deferred - see the roadmap entry.
//
// This makes `canvas.width`/`height` a MINIMUM size, not an exact final
// one, whenever widening actually happens (nothing to widen -> identical
// output, byte-for-byte).

import { SHAPE_BUFFER_DISTANCE } from "./avoidRouting.ts";
import { autoAnchor } from "./ports.ts";
import type { Rect } from "./layout.ts";
import type { Point } from "./router.ts";
import type { ResolvedDocument, DocConnection } from "./areas.ts";

type Axis = "x" | "y";

const isRelated = (a: string, b: string): boolean => a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`);

function commonAncestorSplit(pathA: string, pathB: string): { childA: string; childB: string } {
  const segA = pathA.split("/"), segB = pathB.split("/");
  let common = 0;
  while (common < segA.length - 1 && common < segB.length - 1 && segA[common] === segB[common]) common++;
  return { childA: segA.slice(0, common + 1).join("/"), childB: segB.slice(0, common + 1).join("/") };
}

interface Gap { gapStart: number; gapEnd: number; crossStart: number; crossEnd: number }

// Is the strip of space between `a` and `b` (assuming they sit side by side
// along `axis`) clear of every other area? `areaBoxes` is checked
// exhaustively (not just declared siblings) so this stays correct
// regardless of how deep `a`/`b` are nested; ancestors/descendants of
// either are excluded since they geometrically enclose them by definition
// and would otherwise always spuriously "sit in the gap".
function clearGapBetween(axis: Axis, a: Rect, b: Rect, areaBoxes: Map<string, Rect>, excludePaths: Set<string>): Gap | null {
  const [near, far] = a[axis] <= b[axis] ? [a, b] : [b, a];
  const size = axis === "x" ? "width" : "height";
  const gapStart = near[axis] + near[size], gapEnd = far[axis];
  if (gapEnd <= gapStart) return null; // touching or overlapping - no gap to widen

  const otherAxis = axis === "x" ? "y" : "x";
  const otherSize = axis === "x" ? "height" : "width";
  const crossStart = Math.max(a[otherAxis], b[otherAxis]);
  const crossEnd = Math.min(a[otherAxis] + a[otherSize], b[otherAxis] + b[otherSize]);
  if (crossEnd <= crossStart) return null; // don't actually run alongside each other on the other axis

  for (const [path, box] of areaBoxes) {
    if (path === "/" || excludePaths.has(path)) continue;
    const overlapsGapAxis = box[axis] < gapEnd && box[axis] + box[size] > gapStart;
    const overlapsCrossAxis = box[otherAxis] < crossEnd && box[otherAxis] + box[otherSize] > crossStart;
    if (overlapsGapAxis && overlapsCrossAxis) return null; // something else sits between them - multi-hop, v1 skips
  }
  // `crossStart`/`crossEnd` (the corridor's LENGTH, along the other axis) is
  // exposed alongside `gapStart`/`gapEnd` (its WIDTH) for assignCorridorTracks
  // below - a connection's assigned "track" is a position along the length,
  // not the width.
  return { gapStart, gapEnd, crossStart, crossEnd };
}

export interface CorridorConnectionEntry { key: string | number; connection: DocConnection }
export interface Corridor extends Gap { axis: Axis; demand: number; connections: CorridorConnectionEntry[]; boundary: string }

// One entry per (sibling pair) boundary that at least one connection
// crosses: { axis, gapStart, gapEnd, crossStart, crossEnd, demand,
// connections }. `connections` is `[{ key, connection }]` - the same `key`
// convention renderer.js uses (`connection.id ?? index`) - for
// assignCorridorTracks to hand each one a distinct track. Boundaries with
// no clear, single-axis adjacency (multi-hop, diagonal placement, or one
// endpoint with no `.area` - e.g. an overlay free element, or a connection
// to a frame/whole area) are silently skipped, per v1's scope.
export function findCorridors(resolved: ResolvedDocument): Corridor[] {
  const areaOf = new Map(resolved.elements.map(el => [el.id, el.area]));
  const byBoundary = new Map<string, { connections: CorridorConnectionEntry[] }>(); // "childA|childB" (sorted) -> { connections }

  resolved.connections.forEach((connection, index) => {
    const pathA = connection.from ? areaOf.get(connection.from.element) : undefined;
    const pathB = connection.to ? areaOf.get(connection.to.element) : undefined;
    if (!pathA || !pathB || pathA === pathB) return;
    const { childA, childB } = commonAncestorSplit(pathA, pathB);
    if (childA === childB) return; // one endpoint's area is an ancestor of the other's - not a sibling crossing
    const boundary = [childA, childB].sort().join("|");
    if (!byBoundary.has(boundary)) byBoundary.set(boundary, { connections: [] });
    byBoundary.get(boundary)!.connections.push({ key: connection.id ?? index, connection });
  });

  const corridors: Corridor[] = [];
  for (const [boundary, { connections }] of byBoundary) {
    const [pathA, pathB] = boundary.split("|") as [string, string];
    const boxA = resolved.areaBoxes.get(pathA), boxB = resolved.areaBoxes.get(pathB);
    if (!boxA || !boxB) continue;
    const exclude = new Set([...resolved.areaBoxes.keys()].filter(p => isRelated(p, pathA) || isRelated(p, pathB)));
    const horizontal = clearGapBetween("x", boxA, boxB, resolved.areaBoxes, exclude);
    const vertical = horizontal ? null : clearGapBetween("y", boxA, boxB, resolved.areaBoxes, exclude);
    const found: (Gap & { axis: Axis }) | null = horizontal ? { axis: "x", ...horizontal } : vertical ? { axis: "y", ...vertical } : null;
    if (found) corridors.push({ ...found, demand: connections.length, connections, boundary });
  }
  return corridors;
}

const EPS = 1e-6;

interface Delta { dx: number; dw: number }

// How one insertion (an extra `delta` px at position `cut`, relevant only
// across `crossStart`..`crossEnd` on the OTHER axis - see below) affects a
// box's extent along one axis, `[start, start+size)` - as a `{dx, dw}`
// OFFSET to add, not a new absolute extent, and always judged against the
// box's ORIGINAL (pre-any-insertion) position. That distinction matters
// once two insertions land on the same axis: applying them one after
// another to an already-shifted box let an earlier translation push a
// box's far edge past a *later* insertion's cut, misclassifying a box that
// never actually spanned that second gap as one that does, and growing it
// instead of translating it - found via a real example with two widened
// corridors on the same axis (an ELB between two widened AZ↔ELB gaps),
// where the ELB column itself came out wrongly stretched. Judging every
// insertion against the same original extent and summing the (independent)
// results avoids that entirely.
// - entirely before the cut, or outside crossStart..crossEnd on the other
//   axis (not actually part of this corridor - see `adjustBox`): no effect.
// - straddles it (an ancestor area containing the widened corridor, e.g.
//   the AWS Cloud frame around a widened AZ↔ELB gap): its OWN start must
//   stay exactly where the author put it (the whole point of this being a
//   translate, not a resize, everywhere else) but its size has to grow, or
//   its far edge would stop short of its own now-more-spread-out children -
//   found by rendering a real nested example and seeing the outer frame's
//   border end up drawn *inside* its child's, instead of around it.
// - entirely at or after the cut: translate.
function insertionEffect(originalStart: number, originalSize: number, cut: number, delta: number): Delta {
  if (originalStart >= cut - EPS) return { dx: delta, dw: 0 };
  if (originalStart + originalSize > cut + EPS) return { dx: 0, dw: delta };
  return { dx: 0, dw: 0 };
}

interface Insertion { cut: number; delta: number; crossStart: number; crossEnd: number }
interface Insertions { x: Insertion[]; y: Insertion[] }

function adjustBox(box: Rect, insertions: Insertions): Rect {
  let dx = 0, dw = 0, dy = 0, dh = 0;
  // An insertion only applies to boxes that overlap its corridor's own
  // cross-range on the OTHER axis - not every box at-or-after its cut,
  // canvas-wide. Without this, two structurally unrelated corridors that
  // happen to land on the exact same coordinate (found via a real
  // mirrored layout: AZ1's app↔db gap and AZ2's app↔db gap sit at the
  // identical y, since the two AZs are symmetric) would each apply to
  // boxes that only the OTHER one actually concerns - AZ1's own insertion
  // leaking into AZ2's box and vice versa, double-shifting anything below
  // both. Scoping by cross-range keeps each insertion local to the boxes
  // actually on one side or the other of that specific corridor.
  for (const ins of insertions.x) {
    if (box.y >= ins.crossEnd - EPS || box.y + box.height <= ins.crossStart + EPS) continue;
    const e = insertionEffect(box.x, box.width, ins.cut, ins.delta);
    dx += e.dx; dw += e.dw;
  }
  for (const ins of insertions.y) {
    if (box.x >= ins.crossEnd - EPS || box.x + box.width <= ins.crossStart + EPS) continue;
    const e = insertionEffect(box.y, box.height, ins.cut, ins.delta);
    dy += e.dx; dh += e.dw;
  }
  return { ...box, x: box.x + dx, y: box.y + dy, width: box.width + dw, height: box.height + dh };
}

export interface WidenOptions { trackPitch?: number; margin?: number; bufferReserve?: number }

// Widens every corridor whose demand needs more room than it currently has,
// by inserting extra space at the FAR side of its gap (pushing everything
// purely after it outward, and growing - never moving the near edge of -
// anything that contains the gap) rather than resizing any area the author
// actually declared a size for. `trackPitch` is how much width one more
// connection sharing a corridor is assumed to need; `margin` the clearance
// kept on each side of the busiest point. `bufferReserve` is *additional*
// width reserved purely for avoidRouting.ts's `shapeBufferDistance`
// clearance - both edges of the gap eat into the routable width by that
// same buffer amount, so without it a wider global buffer setting can
// silently shrink an exactly-sized corridor back below what its own
// connections need (found by testing: raising shapeBufferDistance without
// a matching corridor reserve made libavoid fail silently and fall back to
// straight lines through obstacles in the busiest corridor); defaults to
// matching whatever avoidRouting.ts actually uses, so the two settings
// don't have to be kept in sync by hand at every call site. Returns
// `resolved` unchanged (same object) if no corridor needed widening.
export function widenCorridors(resolved: ResolvedDocument, { trackPitch = 14, margin = 6, bufferReserve = SHAPE_BUFFER_DISTANCE * 2 }: WidenOptions = {}): ResolvedDocument {
  const corridors = findCorridors(resolved);
  const insertions: Insertions = { x: [], y: [] };
  for (const c of corridors) {
    const needed = margin * 2 + c.demand * trackPitch + bufferReserve;
    const have = c.gapEnd - c.gapStart;
    if (needed > have) insertions[c.axis].push({ cut: c.gapEnd, delta: needed - have, crossStart: c.crossStart, crossEnd: c.crossEnd });
  }
  if (!insertions.x.length && !insertions.y.length) return resolved;

  // areas.js deliberately shares one box *object* between `boxes`,
  // `areaBoxes` and a frame's own `.box` for the same area (renderer.js's
  // buildAreaHierarchy matches a frame to its area by that object identity)
  // - adjusting each of the three maps independently would silently break
  // that sharing. A box is only ever adjusted once, keyed by the original
  // object, and every place that pointed at the same original box gets the
  // same new one back.
  const adjusted = new Map<Rect, Rect>();
  const adjustOnce = (box: Rect): Rect => {
    if (!adjusted.has(box)) adjusted.set(box, adjustBox(box, insertions));
    return adjusted.get(box)!;
  };

  const boxes = new Map([...resolved.boxes].map(([id, box]) => [id, adjustOnce(box)]));
  const areaBoxes = new Map([...resolved.areaBoxes].map(([path, box]) => [path, adjustOnce(box)]));
  const frames = resolved.frames.map(frame => ({ ...frame, box: adjustOnce(frame.box) }));
  const { width, height } = adjustBox({ x: 0, y: 0, width: resolved.canvas.width, height: resolved.canvas.height }, insertions);
  const canvas = { ...resolved.canvas, width, height };
  return { ...resolved, boxes, areaBoxes, frames, canvas };
}

export interface TrackOptions { trackPitch?: number }

// For every corridor with more than one connection sharing it, spreads
// them across evenly spaced "tracks" and returns Map(connection key ->
// {x, y}), a single checkpoint per connection at its assigned track,
// centered on the corridor's width (gapStart..gapEnd's midpoint). Call this
// on the SAME (already widened) resolved geometry that will actually be
// rendered - track positions are only meaningful relative to the final gap
// size. Intended to be handed to avoidRouting.ts as each connection's
// `checkpoints` - libavoid still does the actual fine-grained obstacle
// avoidance and nudging around the assigned track, this only decides which
// track each connection should aim for.
export function assignCorridorTracks(resolved: ResolvedDocument, { trackPitch = 14 }: TrackOptions = {}): Map<string | number, Point> {
  const checkpoints = new Map<string | number, Point>();
  for (const corridor of findCorridors(resolved)) {
    if (corridor.connections.length < 2) continue; // nothing to separate
    const otherAxis: Axis = corridor.axis === "x" ? "y" : "x";
    const center = (corridor.gapStart + corridor.gapEnd) / 2;

    // The connection's own DESTINATION pin position (not e.g. an average of
    // both endpoints' box centers) - avoidRouting.ts only ever gives the
    // destination end a forced perpendicular-approach stub (source already
    // gets a strict exit direction instead, which tolerates a mismatched
    // track gracefully since it's immediately after a clean exit, not
    // immediately before the one part of the route - arrival - this project
    // specifically promises reads as perpendicular). Anchoring on anything
    // else reintroduces exactly the mismatch this is meant to avoid: found
    // by rendering a real example where using both endpoints' box centers
    // placed a track ~12px from the one connection's actual destination pin
    // for no reason other than the average not caring where the pin was.
    const posOf = ({ connection }: CorridorConnectionEntry): number => {
      const fromBox = resolved.boxes.get(connection.from!.element)!;
      const toBox = resolved.boxes.get(connection.to!.element)!;
      return autoAnchor(toBox, fromBox).point[otherAxis];
    };
    const ordered = [...corridor.connections].sort((p, q) => posOf(p) - posOf(q));

    // Tracks stay at each connection's own natural position (its
    // destination pin) and are only pushed apart the minimum amount needed
    // to keep `trackPitch` between neighbours - NOT spread evenly across
    // the connections' full min-to-max span regardless of how close
    // together they already are, which would reintroduce the exact
    // mismatch `posOf` above was just changed to avoid.
    //
    // Standard 1D overlap-resolution heuristic: push forward for minimum
    // separation, then pull back from the far end for the same reason -
    // two passes distribute the necessary movement across every close
    // pair, instead of piling all of it onto whichever end the sweep
    // reaches last.
    const positions = ordered.map(posOf);
    for (let i = 1; i < positions.length; i++) positions[i] = Math.max(positions[i]!, positions[i - 1]! + trackPitch);
    for (let i = positions.length - 2; i >= 0; i--) positions[i] = Math.min(positions[i]!, positions[i + 1]! - trackPitch);

    ordered.forEach(({ key }, index) => {
      const track = Math.min(Math.max(positions[index]!, corridor.crossStart), corridor.crossEnd);
      checkpoints.set(key, corridor.axis === "x" ? { x: center, y: track } : { x: track, y: center });
    });
  }
  return checkpoints;
}
