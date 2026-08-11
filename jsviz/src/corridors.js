// Corridor widening (v1, direct-sibling-only - see docs/ROADMAP.md's
// "Routing quality, round 2"). Leans entirely on an already-true structural
// fact instead of inventing new machinery: because Kaavandinho's areas are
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

const isRelated = (a, b) => a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`);

function commonAncestorSplit(pathA, pathB) {
  const segA = pathA.split("/"), segB = pathB.split("/");
  let common = 0;
  while (common < segA.length - 1 && common < segB.length - 1 && segA[common] === segB[common]) common++;
  return { childA: segA.slice(0, common + 1).join("/"), childB: segB.slice(0, common + 1).join("/") };
}

// Is the strip of space between `a` and `b` (assuming they sit side by side
// along `axis`) clear of every other area? `areaBoxes` is checked
// exhaustively (not just declared siblings) so this stays correct
// regardless of how deep `a`/`b` are nested; ancestors/descendants of
// either are excluded since they geometrically enclose them by definition
// and would otherwise always spuriously "sit in the gap".
function clearGapBetween(axis, a, b, areaBoxes, excludePaths) {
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

// One entry per (sibling pair) boundary that at least one connection
// crosses: { axis, gapStart, gapEnd, crossStart, crossEnd, demand,
// connections }. `connections` is `[{ key, connection }]` - the same `key`
// convention renderer.js uses (`connection.id ?? index`) - for
// assignCorridorTracks to hand each one a distinct track. Boundaries with
// no clear, single-axis adjacency (multi-hop, diagonal placement, or one
// endpoint with no `.area` - e.g. an overlay free element, or a connection
// to a frame/whole area) are silently skipped, per v1's scope.
export function findCorridors(resolved) {
  const areaOf = new Map(resolved.elements.map(el => [el.id, el.area]));
  const byBoundary = new Map(); // "childA|childB" (sorted) -> { pathA, pathB, connections }

  resolved.connections.forEach((connection, index) => {
    const pathA = areaOf.get(connection.from.element);
    const pathB = areaOf.get(connection.to.element);
    if (!pathA || !pathB || pathA === pathB) return;
    const { childA, childB } = commonAncestorSplit(pathA, pathB);
    if (childA === childB) return; // one endpoint's area is an ancestor of the other's - not a sibling crossing
    const boundary = [childA, childB].sort().join("|");
    if (!byBoundary.has(boundary)) byBoundary.set(boundary, { connections: [] });
    byBoundary.get(boundary).connections.push({ key: connection.id ?? index, connection });
  });

  const corridors = [];
  for (const [boundary, { connections }] of byBoundary) {
    const [pathA, pathB] = boundary.split("|");
    const boxA = resolved.areaBoxes.get(pathA), boxB = resolved.areaBoxes.get(pathB);
    if (!boxA || !boxB) continue;
    const exclude = new Set([...resolved.areaBoxes.keys()].filter(p => isRelated(p, pathA) || isRelated(p, pathB)));
    const horizontal = clearGapBetween("x", boxA, boxB, resolved.areaBoxes, exclude);
    const vertical = horizontal ? null : clearGapBetween("y", boxA, boxB, resolved.areaBoxes, exclude);
    const found = horizontal ? { axis: "x", ...horizontal } : vertical ? { axis: "y", ...vertical } : null;
    if (found) corridors.push({ ...found, demand: connections.length, connections, boundary });
  }
  return corridors;
}

const EPS = 1e-6;

// How one insertion (an extra `delta` px at position `cut`) affects a box's
// extent along one axis, `[start, start+size)`:
// - entirely before the cut: untouched:
// - straddles it (an ancestor area containing the widened corridor, e.g.
//   the AWS Cloud frame around a widened AZ↔ELB gap): its OWN start must
//   stay exactly where the author put it (the whole point of this being a
//   translate, not a resize, everywhere else) but its size has to grow, or
//   its far edge would stop short of its own now-more-spread-out children -
//   found by rendering a real nested example and seeing the outer frame's
//   border end up drawn *inside* its child's, instead of around it.
// - entirely at or after the cut: translate.
function applyInsertion(start, size, cut, delta) {
  if (start >= cut - EPS) return { start: start + delta, size };
  if (start + size > cut + EPS) return { start, size: size + delta };
  return { start, size };
}

function adjustBox(box, insertions) {
  let { x, width } = box, { y, height } = box;
  for (const ins of insertions.x) ({ start: x, size: width } = applyInsertion(x, width, ins.cut, ins.delta));
  for (const ins of insertions.y) ({ start: y, size: height } = applyInsertion(y, height, ins.cut, ins.delta));
  return { ...box, x, y, width, height };
}

// Widens every corridor whose demand needs more room than it currently has,
// by inserting extra space at the FAR side of its gap (pushing everything
// purely after it outward, and growing - never moving the near edge of -
// anything that contains the gap) rather than resizing any area the author
// actually declared a size for. `trackPitch` is how much width one more
// connection sharing a corridor is assumed to need; `margin` the clearance
// kept on each side of the busiest point. Returns `resolved` unchanged
// (same object) if no corridor needed widening.
export function widenCorridors(resolved, { trackPitch = 14, margin = 6 } = {}) {
  const corridors = findCorridors(resolved);
  const insertions = { x: [], y: [] };
  for (const c of corridors) {
    const needed = margin * 2 + c.demand * trackPitch;
    const have = c.gapEnd - c.gapStart;
    if (needed > have) insertions[c.axis].push({ cut: c.gapEnd, delta: needed - have });
  }
  if (!insertions.x.length && !insertions.y.length) return resolved;

  // areas.js deliberately shares one box *object* between `boxes`,
  // `areaBoxes` and a frame's own `.box` for the same area (renderer.js's
  // buildAreaHierarchy matches a frame to its area by that object identity)
  // - adjusting each of the three maps independently would silently break
  // that sharing. A box is only ever adjusted once, keyed by the original
  // object, and every place that pointed at the same original box gets the
  // same new one back.
  const adjusted = new Map();
  const adjustOnce = box => {
    if (!adjusted.has(box)) adjusted.set(box, adjustBox(box, insertions));
    return adjusted.get(box);
  };

  const boxes = new Map([...resolved.boxes].map(([id, box]) => [id, adjustOnce(box)]));
  const areaBoxes = new Map([...resolved.areaBoxes].map(([path, box]) => [path, adjustOnce(box)]));
  const frames = resolved.frames.map(frame => ({ ...frame, box: adjustOnce(frame.box) }));
  const { width, height } = adjustBox({ x: 0, y: 0, width: resolved.canvas.width, height: resolved.canvas.height }, insertions);
  const canvas = { ...resolved.canvas, width, height };
  return { ...resolved, boxes, areaBoxes, frames, canvas };
}

// A connection's midpoint position along `axis`, used only to order
// same-corridor connections into a sensible left-to-right/top-to-bottom
// track sequence (roughly matching where each one already sits on both
// sides of the corridor, so the assignment doesn't introduce crossings of
// its own).
function midpointAlong(box, axis) {
  return box[axis] + (axis === "x" ? box.width : box.height) / 2;
}

// For every corridor with more than one connection sharing it, spreads
// them across evenly spaced "tracks" along the corridor's length
// (crossStart..crossEnd) and returns Map(connection key -> {x, y}), a
// single checkpoint per connection at its assigned track, centered on the
// corridor's width (gapStart..gapEnd's midpoint). Call this on the SAME
// (already widened) resolved geometry that will actually be rendered -
// track positions are only meaningful relative to the final gap size.
// Intended to be handed to avoidRouting.js as each connection's
// `checkpoints` - libavoid still does the actual fine-grained obstacle
// avoidance and nudging around the assigned track, this only decides which
// track each connection should aim for.
export function assignCorridorTracks(resolved) {
  const checkpoints = new Map();
  for (const corridor of findCorridors(resolved)) {
    if (corridor.connections.length < 2) continue; // nothing to separate
    const otherAxis = corridor.axis === "x" ? "y" : "x";
    const center = (corridor.gapStart + corridor.gapEnd) / 2;
    const span = corridor.crossEnd - corridor.crossStart;

    const ordered = [...corridor.connections].sort((p, q) => {
      const posOf = ({ connection }) => {
        const fromBox = resolved.boxes.get(connection.from.element);
        const toBox = resolved.boxes.get(connection.to.element);
        return (midpointAlong(fromBox, otherAxis) + midpointAlong(toBox, otherAxis)) / 2;
      };
      return posOf(p) - posOf(q);
    });

    ordered.forEach(({ key }, index) => {
      const track = corridor.crossStart + ((index + 0.5) / ordered.length) * span;
      checkpoints.set(key, corridor.axis === "x" ? { x: center, y: track } : { x: track, y: center });
    });
  }
  return checkpoints;
}
