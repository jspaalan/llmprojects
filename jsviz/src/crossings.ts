// Crossing "bridges" - a small hop drawn where two *different* connections'
// orthogonal routes cross, so a crossing never looks like a junction (the
// same convention circuit/schematic diagrams use for wires that cross
// without connecting). Only a proper interior crossing counts - two
// segments merely touching at a shared endpoint (e.g. several connections
// fanning into the same box corner) is a real junction, not a crossing, and
// never gets a bridge.
//
// Which of the two connections hops is decided by document/z-order: the
// one drawn later (on top) bridges over the one drawn earlier, exactly like
// a piece of paper laid over another - deterministic and stable under
// reordering only the connection that actually moved.
import type { Point } from "./router.ts";

const EPS = 0.01;

// Both segments are axis-aligned (every router this project has only ever
// produces orthogonal polylines): treat one as vertical, the other as
// horizontal, and find where they'd cross - if that point lies strictly
// inside both segments (not at an end), that's a real crossing.
function segmentCrossing(a1: Point, a2: Point, b1: Point, b2: Point): Point | null {
  const aVertical = Math.abs(a1.x - a2.x) < EPS;
  const bVertical = Math.abs(b1.x - b2.x) < EPS;
  if (aVertical === bVertical) return null; // parallel (or both degenerate) - never a crossing
  const v = aVertical ? { x: a1.x, y0: Math.min(a1.y, a2.y), y1: Math.max(a1.y, a2.y) } : { x: b1.x, y0: Math.min(b1.y, b2.y), y1: Math.max(b1.y, b2.y) };
  const h = aVertical ? { y: b1.y, x0: Math.min(b1.x, b2.x), x1: Math.max(b1.x, b2.x) } : { y: a1.y, x0: Math.min(a1.x, a2.x), x1: Math.max(a1.x, a2.x) };
  if (v.x > h.x0 + EPS && v.x < h.x1 - EPS && h.y > v.y0 + EPS && h.y < v.y1 - EPS) return { x: v.x, y: h.y };
  return null;
}

export interface Polyline { key: string; points: Point[] }
export interface Bridge { segmentIndex: number; point: Point }

// polylines: [{ key, points }] in z-order (later entries drawn on top).
// Returns Map(key -> [{ segmentIndex, point }]) for connections that need
// at least one bridge - `segmentIndex` is the 1-based index into `points`
// (the segment from points[segmentIndex-1] to points[segmentIndex]), so
// callers can slot it straight into the same loop that builds the path.
export function computeBridges(polylines: Polyline[]): Map<string, Bridge[]> {
  const bridges = new Map<string, Bridge[]>();
  for (let i = 0; i < polylines.length; i++) {
    const onTop = polylines[i]!;
    for (let j = 0; j < i; j++) {
      const underneath = polylines[j]!;
      if (onTop.key === underneath.key) continue;
      for (let a = 1; a < onTop.points.length; a++) {
        for (let b = 1; b < underneath.points.length; b++) {
          const point = segmentCrossing(onTop.points[a - 1]!, onTop.points[a]!, underneath.points[b - 1]!, underneath.points[b]!);
          if (!point) continue;
          if (!bridges.has(onTop.key)) bridges.set(onTop.key, []);
          bridges.get(onTop.key)!.push({ segmentIndex: a, point });
        }
      }
    }
  }
  return bridges;
}

// Builds an SVG path `d` for `points`, replacing a straight pass-through at
// each of `bridgePoints` with a small semicircular hop. Segments too short
// to fit a hop (rare - would need two crossings very close together, or one
// very close to a bend) just skip that particular hop and pass straight
// through, rather than emit a malformed arc.
export function pathWithBridges(points: Point[], bridgePoints: Bridge[], radius: number, round: (n: number) => number): string {
  const bySegment = new Map<number, Point[]>();
  for (const b of bridgePoints) {
    if (!bySegment.has(b.segmentIndex)) bySegment.set(b.segmentIndex, []);
    bySegment.get(b.segmentIndex)!.push(b.point);
  }

  const cmds = [`M ${round(points[0]!.x)} ${round(points[0]!.y)}`];
  for (let i = 1; i < points.length; i++) {
    const start = points[i - 1]!, end = points[i]!;
    const dx = end.x - start.x, dy = end.y - start.y;
    const length = Math.hypot(dx, dy);
    const ux = dx / length, uy = dy / length;

    const hits = (bySegment.get(i) || [])
      .map(({ x, y }) => ({ x, y, along: (x - start.x) * ux + (y - start.y) * uy }))
      .filter(hit => hit.along > radius && hit.along < length - radius)
      .sort((a, b) => a.along - b.along);

    for (const hit of hits) {
      cmds.push(`L ${round(hit.x - ux * radius)} ${round(hit.y - uy * radius)}`);
      cmds.push(`A ${radius} ${radius} 0 0 1 ${round(hit.x + ux * radius)} ${round(hit.y + uy * radius)}`);
    }
    cmds.push(`L ${round(end.x)} ${round(end.y)}`);
  }
  return cmds.join(" ");
}
