// The auto-picked side (src/ports.js) is the direction a connection is
// supposed to leave/arrive from - a "bottom" side means the line must exit
// heading straight down, not immediately jog sideways along the box's edge,
// which is what a naive point-to-point orthogonal router does (and what made
// side-hugging connections look broken - see docs/ROUTING.md). Corners have
// no single exit direction and get no forced stub, falling back to the
// plain point-to-point behavior.
export type Side = "top" | "right" | "bottom" | "left";
export interface Point { x: number; y: number }
export interface Ports { fromSide?: Side; toSide?: Side }

const SIDE_DIRECTION: Record<Side, Point> = { top: { x: 0, y: -1 }, right: { x: 1, y: 0 }, bottom: { x: 0, y: 1 }, left: { x: -1, y: 0 } };
const STUB = 18;

const offset = (point: Point, dir: Point): Point => ({ x: point.x + dir.x * STUB, y: point.y + dir.y * STUB });

export function orthogonalPath(start: Point, end: Point, waypoints: Point[] = [], ports: Ports = {}): string {
  const points: Point[] = [start];
  const fromDir = ports.fromSide ? SIDE_DIRECTION[ports.fromSide] : undefined;
  if (fromDir) points.push(offset(start, fromDir));
  points.push(...waypoints);
  const toDir = ports.toSide ? SIDE_DIRECTION[ports.toSide] : undefined;
  if (toDir) points.push(offset(end, toDir));
  points.push(end);

  const routed: Point[] = [points[0]!];
  for (let i = 1; i < points.length; i++) {
    const previous = routed.at(-1)!, next = points[i]!;
    if (previous.x !== next.x && previous.y !== next.y) routed.push({ x: next.x, y: previous.y });
    routed.push(next);
  }
  return routed.map((point, index) => `${index ? "L" : "M"} ${round(point.x)} ${round(point.y)}`).join(" ");
}
export const round = (number: number): number => Math.round(number * 100) / 100;
