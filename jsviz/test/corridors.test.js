import { test } from "node:test";
import assert from "node:assert/strict";
import { findCorridors, widenCorridors, assignCorridorTracks } from "../src/corridors.js";
import { autoAnchor } from "../src/ports.ts";

// A minimal resolveDocument()-shaped object: two side-by-side sibling
// areas ("left", "right") each with one element, connected by `n`
// connections, and a canvas exactly as wide as the two areas plus a 10px
// gap between them.
function twoSiblingAreas({ gap = 10, connectionCount = 1, elementsInLeft = ["a"], elementsInRight = ["b"] } = {}) {
  const left = { x: 0, y: 0, width: 100, height: 100 };
  const right = { x: 100 + gap, y: 0, width: 100, height: 100 };
  const boxes = new Map();
  const elements = [];
  for (const id of elementsInLeft) { boxes.set(id, { x: 10, y: 10, width: 20, height: 20 }); elements.push({ id, area: "left" }); }
  for (const id of elementsInRight) { boxes.set(id, { x: 110 + gap, y: 10, width: 20, height: 20 }); elements.push({ id, area: "right" }); }
  const connections = Array.from({ length: connectionCount }, (_, i) => ({
    id: `c${i}`, from: { element: elementsInLeft[0] }, to: { element: elementsInRight[0] }
  }));
  return {
    canvas: { width: right.x + right.width, height: 100 },
    boxes, elements, connections,
    areaBoxes: new Map([["/", { x: 0, y: 0, width: right.x + right.width, height: 100 }], ["left", left], ["right", right]]),
    frames: []
  };
}

test("findCorridors identifies the gap between two directly adjacent sibling areas, with demand", () => {
  const resolved = twoSiblingAreas({ connectionCount: 3 });
  const corridors = findCorridors(resolved);
  assert.equal(corridors.length, 1);
  assert.equal(corridors[0].axis, "x");
  assert.equal(corridors[0].demand, 3);
  assert.equal(corridors[0].gapStart, 100);
  assert.equal(corridors[0].gapEnd, 110);
});

test("no corridor is reported when nothing crosses it", () => {
  const resolved = twoSiblingAreas({ connectionCount: 0 });
  assert.deepEqual(findCorridors(resolved), []);
});

test("a third area sitting in the gap disqualifies it (v1: direct adjacency only)", () => {
  const resolved = twoSiblingAreas({ connectionCount: 1 });
  resolved.areaBoxes.set("middle", { x: 100, y: 0, width: 10, height: 100 });
  assert.deepEqual(findCorridors(resolved), []);
});

test("widenCorridors is a no-op (same object) when every corridor already has enough room", () => {
  const resolved = twoSiblingAreas({ gap: 200, connectionCount: 1 });
  assert.equal(widenCorridors(resolved), resolved);
});

test("widenCorridors pushes the far area (and everything in/on it) outward, never resizes either area", () => {
  const resolved = twoSiblingAreas({ gap: 10, connectionCount: 4 }); // needs margin*2(12) + 4*14(56) = 68px, has 10px
  const widened = widenCorridors(resolved, { trackPitch: 14, margin: 6, bufferReserve: 0 });
  assert.notEqual(widened, resolved);

  const leftBefore = resolved.areaBoxes.get("left"), leftAfter = widened.areaBoxes.get("left");
  assert.deepEqual(leftAfter, leftBefore, "the near area must not move or resize");

  const rightBefore = resolved.areaBoxes.get("right"), rightAfter = widened.areaBoxes.get("right");
  assert.equal(rightAfter.width, rightBefore.width, "the far area's own size must be unchanged");
  assert.equal(rightAfter.height, rightBefore.height);
  const delta = rightAfter.x - rightBefore.x;
  assert.equal(delta, 58, "68px needed - 10px already there = 58px inserted");

  assert.equal(widened.boxes.get("b").x, resolved.boxes.get("b").x + delta, "elements inside the pushed area move with it");
  assert.equal(widened.boxes.get("a").x, resolved.boxes.get("a").x, "elements in the near area are untouched");
  assert.equal(widened.canvas.width, resolved.canvas.width + delta, "canvas grows by exactly the inserted amount");
  assert.equal(widened.canvas.height, resolved.canvas.height, "the other axis is untouched");
});

test("an ancestor area spanning the widened gap grows to still contain its children, instead of clipping them", () => {
  // "outer" contains both "outer/left" and "outer/right" (and the gap
  // between them) - found as a real bug when a nested example's outer
  // frame border ended up drawn *inside* its own now-wider child instead of
  // around it. Paths must actually be prefix-related for `isRelated` (and
  // hence the "is anything else in the gap" check) to recognize "outer" as
  // their ancestor rather than an unrelated area that happens to overlap.
  const resolved = twoSiblingAreas({ gap: 10, connectionCount: 4 });
  resolved.elements.forEach(el => { el.area = `outer/${el.area}`; });
  resolved.areaBoxes.set("outer/left", resolved.areaBoxes.get("left"));
  resolved.areaBoxes.set("outer/right", resolved.areaBoxes.get("right"));
  resolved.areaBoxes.delete("left");
  resolved.areaBoxes.delete("right");
  resolved.areaBoxes.set("outer", { x: -20, y: -20, width: 240, height: 140 });

  const widened = widenCorridors(resolved, { trackPitch: 14, margin: 6, bufferReserve: 0 });
  const outer = widened.areaBoxes.get("outer");
  assert.equal(outer.x, -20, "the ancestor's own near edge must not move");
  assert.equal(outer.width, 240 + 58, "the ancestor must grow by exactly the inserted amount to still contain its children");
});

test("widenCorridors keeps areas.js's box-object sharing intact (frame.box === areaBoxes.get(path))", () => {
  const resolved = twoSiblingAreas({ gap: 10, connectionCount: 5 });
  const rightBox = resolved.areaBoxes.get("right");
  resolved.frames.push({ id: "right-frame", kind: "outline", box: rightBox });
  const widened = widenCorridors(resolved);
  assert.equal(widened.frames[0].box, widened.areaBoxes.get("right"), "frame and area must still share one object");
});

test("a connection whose endpoints are in the same area needs no corridor", () => {
  const resolved = twoSiblingAreas({ connectionCount: 0 });
  resolved.connections.push({ id: "self", from: { element: "a" }, to: { element: "a" } });
  assert.deepEqual(findCorridors(resolved), []);
});

test("connections to elements with no `.area` (e.g. frame/whole-area §6b targets) are ignored, not crashed on", () => {
  const resolved = twoSiblingAreas({ connectionCount: 0 });
  resolved.connections.push({ id: "toFrame", from: { element: "a" }, to: { element: "some-frame-id" } });
  assert.doesNotThrow(() => findCorridors(resolved));
  assert.deepEqual(findCorridors(resolved), []);
});

// Two sibling areas, each with two elements stacked vertically at
// different y positions, so track-ordering has something real to sort by:
// "topA" (y=10) faces "topB" (y=10), "bottomA" (y=200) faces "bottomB"
// (y=200) - a natural, non-crossing pairing if tracks are assigned in the
// same top-to-bottom order the elements already sit in.
function stackedSiblingAreas({ gap = 60 } = {}) {
  const left = { x: 0, y: 0, width: 100, height: 300 };
  const right = { x: 100 + gap, y: 0, width: 100, height: 300 };
  const boxes = new Map([
    ["topA", { x: 10, y: 10, width: 20, height: 20 }],
    ["bottomA", { x: 10, y: 200, width: 20, height: 20 }],
    ["topB", { x: 110 + gap, y: 10, width: 20, height: 20 }],
    ["bottomB", { x: 110 + gap, y: 200, width: 20, height: 20 }]
  ]);
  const elements = [
    { id: "topA", area: "left" }, { id: "bottomA", area: "left" },
    { id: "topB", area: "right" }, { id: "bottomB", area: "right" }
  ];
  // Deliberately declared in a "crossing" order (top-to-bottom paired with
  // bottom-to-top) so a naive "assign in document order" implementation
  // would visibly cross inside the corridor - assignCorridorTracks must
  // reorder by actual position, not trust declaration order.
  const connections = [
    { id: "bottom-link", from: { element: "bottomA" }, to: { element: "bottomB" } },
    { id: "top-link", from: { element: "topA" }, to: { element: "topB" } }
  ];
  return {
    canvas: { width: right.x + right.width, height: 300 },
    boxes, elements, connections,
    areaBoxes: new Map([["/", { x: 0, y: 0, width: right.x + right.width, height: 300 }], ["left", left], ["right", right]]),
    frames: []
  };
}

test("assignCorridorTracks gives a lone connection through a corridor no checkpoint (nothing to separate it from)", () => {
  const resolved = twoSiblingAreas({ connectionCount: 1 });
  assert.equal(assignCorridorTracks(resolved).size, 0);
});

test("assignCorridorTracks orders tracks by actual position, not connection-declaration order", () => {
  const resolved = stackedSiblingAreas();
  const checkpoints = assignCorridorTracks(resolved);
  assert.equal(checkpoints.size, 2);
  const top = checkpoints.get("top-link"), bottom = checkpoints.get("bottom-link");
  // Both endpoints sit at y=10 for "top-link" and y=200 for "bottom-link" -
  // despite "bottom-link" being declared FIRST, its track must still come
  // out below "top-link"'s, matching where they actually are.
  assert.ok(top.y < bottom.y, `expected top-link's track (${top.y}) above bottom-link's (${bottom.y})`);
});

test("assignCorridorTracks centers each track's checkpoint on the corridor's width", () => {
  const resolved = stackedSiblingAreas({ gap: 60 });
  const checkpoints = assignCorridorTracks(resolved);
  const corridor = findCorridors(resolved)[0];
  const center = (corridor.gapStart + corridor.gapEnd) / 2;
  for (const point of checkpoints.values()) assert.equal(point.x, center);
});

test("assignCorridorTracks spreads tracks strictly inside the corridor's length, never at its very ends", () => {
  const resolved = stackedSiblingAreas();
  const corridor = findCorridors(resolved)[0];
  for (const point of assignCorridorTracks(resolved).values()) {
    assert.ok(point.y > corridor.crossStart && point.y < corridor.crossEnd);
  }
});

test("assignCorridorTracks keeps tracks near where the connections actually are, not spread across the whole area overlap", () => {
  // Two small, closely-spaced elements sharing a corridor whose two AREAS
  // happen to overlap over a much taller range than where the elements
  // themselves sit (mirrors a real bug: an ELB's own connections looping
  // far outside the ELB's own box to reach a checkpoint placed using the
  // full area-to-area overlap instead of the elements' actual neighborhood).
  const resolved = stackedSiblingAreas({ gap: 60 });
  resolved.boxes.set("topA", { x: 10, y: 140, width: 20, height: 20 });
  resolved.boxes.set("topB", { x: 170, y: 140, width: 20, height: 20 });
  resolved.boxes.set("bottomA", { x: 10, y: 160, width: 20, height: 20 });
  resolved.boxes.set("bottomB", { x: 170, y: 160, width: 20, height: 20 });
  const checkpoints = assignCorridorTracks(resolved);
  for (const point of checkpoints.values()) {
    assert.ok(point.y > 100 && point.y < 200, `checkpoint y=${point.y} should stay near the elements (140-160), not span the full 0-300 area overlap`);
  }
});

// Two corridors sharing one axis with a THIRD area sitting directly between
// them (mirrors examples/aws-reference.kaavandinho.json's az1|elb and
// az2|elb corridors flanking the elb column) - found as a real bug: applying
// insertions sequentially against already-shifted coordinates let the first
// insertion push the middle area's far edge past the second cut, wrongly
// classifying it as "spanning" that second gap and growing it, when it
// should only ever translate (it doesn't actually span either gap).
function threeAreasInARow({ leftGap = 10, rightGap = 10 } = {}) {
  const left = { x: 0, y: 0, width: 100, height: 100 };
  const middle = { x: 100 + leftGap, y: 0, width: 50, height: 100 };
  const right = { x: 100 + leftGap + 50 + rightGap, y: 0, width: 100, height: 100 };
  const boxes = new Map([
    ["a", { x: 10, y: 10, width: 20, height: 20 }],
    ["m1", { x: middle.x + 10, y: 10, width: 20, height: 20 }],
    ["m2", { x: middle.x + 10, y: 60, width: 20, height: 20 }],
    ["b", { x: right.x + 10, y: 10, width: 20, height: 20 }]
  ]);
  const elements = [
    { id: "a", area: "left" }, { id: "m1", area: "middle" }, { id: "m2", area: "middle" }, { id: "b", area: "right" }
  ];
  const connections = [
    { id: "c1", from: { element: "a" }, to: { element: "m1" } },
    { id: "c2", from: { element: "a" }, to: { element: "m1" } },
    { id: "c3", from: { element: "a" }, to: { element: "m1" } },
    { id: "c4", from: { element: "m2" }, to: { element: "b" } },
    { id: "c5", from: { element: "m2" }, to: { element: "b" } },
    { id: "c6", from: { element: "m2" }, to: { element: "b" } }
  ];
  return {
    canvas: { width: right.x + right.width, height: 100 },
    boxes, elements, connections,
    areaBoxes: new Map([
      ["/", { x: 0, y: 0, width: right.x + right.width, height: 100 }],
      ["left", left], ["middle", middle], ["right", right]
    ]),
    frames: []
  };
}

test("widening two corridors on the same axis translates (never grows) the area sitting between them", () => {
  const resolved = threeAreasInARow();
  const widened = widenCorridors(resolved, { trackPitch: 14, margin: 6, bufferReserve: 0 }); // needs 12+3*14=54px per side
  const middleBefore = resolved.areaBoxes.get("middle"), middleAfter = widened.areaBoxes.get("middle");
  assert.equal(middleAfter.width, middleBefore.width, "the area between two widened corridors must not grow");
  assert.equal(middleAfter.height, middleBefore.height);
});

// Two structurally unrelated corridors that happen to sit at the exact same
// cut coordinate (mirrors a real bug: AZ1's app↔db gap and AZ2's app↔db gap
// sit at the identical y, since the two AZs are symmetric) - each must only
// affect boxes actually on its own side, never the other's.
function twoSeparateColumnsEachWithATopBottomGap({ gap = 10 } = {}) {
  const leftTop = { x: 0, y: 0, width: 50, height: 40 };
  const leftBottom = { x: 0, y: 40 + gap, width: 50, height: 40 };
  const rightTop = { x: 200, y: 0, width: 50, height: 40 };
  const rightBottom = { x: 200, y: 40 + gap, width: 50, height: 40 };
  const boxes = new Map([
    ["lt1", { x: 5, y: 5, width: 10, height: 10 }], ["lt2", { x: 5, y: 5, width: 10, height: 10 }], ["lt3", { x: 5, y: 5, width: 10, height: 10 }],
    ["lb", { x: 5, y: 40 + gap + 5, width: 10, height: 10 }],
    ["rt1", { x: 205, y: 5, width: 10, height: 10 }], ["rt2", { x: 205, y: 5, width: 10, height: 10 }], ["rt3", { x: 205, y: 5, width: 10, height: 10 }],
    ["rb", { x: 205, y: 40 + gap + 5, width: 10, height: 10 }]
  ]);
  const elements = [
    { id: "lt1", area: "leftTop" }, { id: "lt2", area: "leftTop" }, { id: "lt3", area: "leftTop" }, { id: "lb", area: "leftBottom" },
    { id: "rt1", area: "rightTop" }, { id: "rt2", area: "rightTop" }, { id: "rt3", area: "rightTop" }, { id: "rb", area: "rightBottom" }
  ];
  const connections = [
    { id: "l1", from: { element: "lt1" }, to: { element: "lb" } },
    { id: "l2", from: { element: "lt2" }, to: { element: "lb" } },
    { id: "l3", from: { element: "lt3" }, to: { element: "lb" } },
    { id: "r1", from: { element: "rt1" }, to: { element: "rb" } }
    // Only ONE connection crosses the right column's gap - it must not be
    // widened at all just because the left column's identical-coordinate
    // gap needs to be.
  ];
  return {
    canvas: { width: 250, height: 40 + gap + 40 },
    boxes, elements, connections,
    areaBoxes: new Map([
      ["/", { x: 0, y: 0, width: 250, height: 40 + gap + 40 }],
      ["leftTop", leftTop], ["leftBottom", leftBottom], ["rightTop", rightTop], ["rightBottom", rightBottom]
    ]),
    frames: []
  };
}

test("widening a corridor never leaks into an unrelated corridor that happens to share the same cut coordinate", () => {
  const resolved = twoSeparateColumnsEachWithATopBottomGap();
  // Small enough that the right column's single connection needs no extra
  // room (2*1 + 1*3 = 5 <= its existing 10px gap), while the left column's
  // three connections still do (2*1 + 3*3 = 11 > 10) - isolates "does an
  // unrelated corridor get widened anyway" from "did demand get computed
  // right", which every other widenCorridors test already covers.
  const widened = widenCorridors(resolved, { trackPitch: 3, margin: 1, bufferReserve: 0 });
  const rightBottomBefore = resolved.areaBoxes.get("rightBottom"), rightBottomAfter = widened.areaBoxes.get("rightBottom");
  assert.deepEqual(rightBottomAfter, rightBottomBefore, "the right column's own single-connection gap needs no widening and must be untouched");

  const leftBottomBefore = resolved.areaBoxes.get("leftBottom"), leftBottomAfter = widened.areaBoxes.get("leftBottom");
  assert.notEqual(leftBottomAfter.y, leftBottomBefore.y, "the left column's own 3-connection gap must still widen");
});

test("assignCorridorTracks matches a connection's track exactly to its destination pin when no separation is needed", () => {
  // Regression for a real bug: anchoring tracks on an average of both
  // endpoints' box centers (rather than the actual destination pin)
  // planted a track ~12px away from where the destination pin already
  // was, forcing an ugly extra bend right next to the destination to
  // reconcile the two - even though the two connections here (well-
  // separated top/bottom pairs) never needed to be pushed apart from each
  // other at all.
  const resolved = stackedSiblingAreas();
  const checkpoints = assignCorridorTracks(resolved);
  const topPin = autoAnchor(resolved.boxes.get("topB"), resolved.boxes.get("topA"));
  const bottomPin = autoAnchor(resolved.boxes.get("bottomB"), resolved.boxes.get("bottomA"));
  assert.equal(checkpoints.get("top-link").y, topPin.point.y, "top-link's track must exactly match topB's own pin, not an average of both endpoints");
  assert.equal(checkpoints.get("bottom-link").y, bottomPin.point.y);
});
