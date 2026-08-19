// Automatic connection anchoring (v1, replacing the earlier author-declared
// port model - see docs/SPEC.md's note on anchors and docs/ROADMAP.md's
// "Partitioned ELK experiment"). kaavando-dsl-architecture no longer lets a document
// declare which side of a box, or which of several slots on a side, a
// connection attaches to - a connection just names two element/frame ids,
// and the renderer/router always picks a sensible attachment point on its
// own, deliberately mirroring how ELK's own edge model has no per-edge
// declared side either: `{ sources: [id], targets: [id] }` is all ELK ever
// takes, and it decides the rest.
//
// The chosen side is whichever of the box's four sides most directly faces
// the other endpoint (compare the vector between box centers against its
// dominant axis) - the same simple heuristic a person sketching an
// architecture diagram by hand would use without thinking about it.
import type { Rect } from "./layout.ts";
import type { Point, Side } from "./router.ts";

export function pickSide(fromBox: Rect, toBox: Rect): Side {
  const dx = (toBox.x + toBox.width / 2) - (fromBox.x + fromBox.width / 2);
  const dy = (toBox.y + toBox.height / 2) - (fromBox.y + fromBox.height / 2);
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? "right" : "left";
  return dy >= 0 ? "bottom" : "top";
}

// How far a slid anchor is kept from a side's own corners, so it's never
// mistaken for a corner attachment - capped at a third of the side's length
// for small boxes, where a fixed px margin would otherwise leave no room to
// slide at all. Bigger than the renderer's actual corner radius (12px for
// `node`s, the largest kind uses - src/renderer.js's `drawElement`), not
// equal to it: libavoid's nudging (src/avoidRouting.js, enabled so unrelated
// overlapping connections stay visually distinguishable) can shift a
// connector's final attachment point by a couple of px from the exact pin
// position to make room for a neighbour, and a margin sized to only just
// clear the corner left nothing to absorb that - found by rendering a real
// diagram and measuring an arrow landing 10px from a corner whose radius is
// 12px, visibly clipping the curve instead of hitting the flat edge.
export const CORNER_MARGIN = 20;

// Where along a box's given side (0 = its start corner, 1 = its end corner)
// a connection heading toward `otherBox` should attach - not always the
// midpoint (t=0.5): sliding the point toward whichever end faces `otherBox`
// removes the dogleg a fixed midpoint forces whenever the other endpoint
// sits well off to one side, the same shortcut a person sketching this by
// hand would take by eye. Falls back to the exact midpoint when there's no
// `otherBox` to aim at (e.g. a bare fixed point with nothing to align to).
function slideFraction(sideLength: number, ownStart: number, otherCenter: number): number {
  const margin = Math.min(CORNER_MARGIN, sideLength / 3);
  const target = Math.min(Math.max(otherCenter, ownStart + margin), ownStart + sideLength - margin);
  return (target - ownStart) / sideLength;
}

// The point on a box's given side, `t` (0..1) of the way along it - t=0.5 is
// the midpoint `sidePoint` used to return unconditionally; see `autoAnchor`.
function sidePointAt(box: Rect, side: Side, t: number): Point {
  switch (side) {
    case "top": return { x: box.x + box.width * t, y: box.y };
    case "bottom": return { x: box.x + box.width * t, y: box.y + box.height };
    case "left": return { x: box.x, y: box.y + box.height * t };
    case "right": return { x: box.x + box.width, y: box.y + box.height * t };
  }
}

// The midpoint of a box's given side, in absolute canvas px.
export function sidePoint(box: Rect, side: Side): Point {
  return sidePointAt(box, side, 0.5);
}

export interface Anchor { side: Side; point: Point; t: number }

// The side, point and side-relative offset (`t`, 0..1) a connection should
// leave `fromBox` at, heading toward `toBox` - see `slideFraction` for why
// this isn't always the side's exact midpoint. `t` is exposed alongside
// `point` because avoidRouting.js's libavoid pins are addressed
// proportionally, not by absolute px.
export function autoAnchor(fromBox: Rect, toBox: Rect): Anchor {
  const side = pickSide(fromBox, toBox);
  const horizontal = side === "top" || side === "bottom";
  const t = horizontal
    ? slideFraction(fromBox.width, fromBox.x, toBox.x + toBox.width / 2)
    : slideFraction(fromBox.height, fromBox.y, toBox.y + toBox.height / 2);
  return { side, point: sidePointAt(fromBox, side, t), t };
}
