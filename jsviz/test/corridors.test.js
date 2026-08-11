import { test } from "node:test";
import assert from "node:assert/strict";
import { findCorridors, widenCorridors, assignCorridorTracks } from "../src/corridors.js";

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
  const widened = widenCorridors(resolved, { trackPitch: 14, margin: 6 });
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

  const widened = widenCorridors(resolved, { trackPitch: 14, margin: 6 });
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
