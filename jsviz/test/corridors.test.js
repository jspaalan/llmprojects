import { test } from "node:test";
import assert from "node:assert/strict";
import { findCorridors, widenCorridors } from "../src/corridors.js";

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
