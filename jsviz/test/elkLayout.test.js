// src/elkLayout.js is a flat, no-areas ELK-driven alternative layout+routing,
// used only for the browser demo's side-by-side comparison tab (see
// docs/ROUTING.md, "Why libavoid-js and not ELK"). Unlike avoidRouting.js,
// it does NOT keep positions fixed - these tests only check the shape of
// its output, not exact coordinates, since ELK is free to place things.
import { test } from "node:test";
import assert from "node:assert/strict";
import { layoutWithElk, layoutWithElkHierarchy } from "../src/elkLayout.ts";

test("lays out every element and routes every connection between known elements", async () => {
  const elements = [
    { id: "a", box: { width: 100, height: 60 } },
    { id: "b", box: { width: 100, height: 60 } },
    { id: "c", box: { width: 100, height: 60 } }
  ];
  const connections = [
    { key: "e1", from: "a", to: "b" },
    { key: "e2", from: "b", to: "c" }
  ];
  const { boxes, routes, canvas } = await layoutWithElk({ elements, connections });

  assert.equal(boxes.size, 3);
  for (const id of ["a", "b", "c"]) {
    const box = boxes.get(id);
    assert.ok(Number.isFinite(box.x) && Number.isFinite(box.y));
    assert.equal(box.width, 100);
    assert.equal(box.height, 60);
  }
  assert.equal(routes.size, 2);
  for (const key of ["e1", "e2"]) assert.ok(routes.get(key).length >= 2, `expected a route for ${key}`);
  assert.ok(canvas.width > 0 && canvas.height > 0);
});

test("silently drops a connection referencing an unknown element instead of throwing", async () => {
  const elements = [{ id: "a", box: { width: 100, height: 60 } }];
  const connections = [{ key: "e1", from: "a", to: "missing" }];
  const { routes } = await layoutWithElk({ elements, connections });
  assert.equal(routes.size, 0);
});

test("layoutWithElkHierarchy nests areas as compound nodes and positions their children inside them", async () => {
  // areaA contains a1; areaB contains b1; a cross-area edge a1->b1.
  const areaTree = new Map([
    ["areaA", { parent: null, frame: { label: "Area A" } }],
    ["areaB", { parent: null, frame: { label: "Area B" } }]
  ]);
  const elementsByArea = new Map([
    ["areaA", [{ id: "a1", box: { width: 80, height: 40 } }]],
    ["areaB", [{ id: "b1", box: { width: 80, height: 40 } }]]
  ]);
  const connections = [{ key: "e1", from: "a1", to: "b1" }];

  const { boxes, areaIds, routes } = await layoutWithElkHierarchy({ areaTree, elementsByArea, connections });

  assert.equal(areaIds.size, 2);
  for (const id of areaIds) assert.ok(boxes.has(id));
  const a1 = boxes.get("a1"), areaA = boxes.get("__area__areaA");
  // a1 must be positioned inside areaA's absolute bounds, not just given
  // some arbitrary root-relative coordinate independent of its container.
  assert.ok(a1.x >= areaA.x && a1.y >= areaA.y);
  assert.ok(a1.x + a1.width <= areaA.x + areaA.width);
  assert.ok(a1.y + a1.height <= areaA.y + areaA.height);

  // The cross-area edge must have a real route (this is the specific
  // behavior that required elk.hierarchyHandling=INCLUDE_CHILDREN - found
  // by direct experiment that it's silently missing otherwise).
  assert.ok(routes.get("e1")?.length >= 2);
});
