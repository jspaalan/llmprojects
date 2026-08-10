// src/elkLayout.js is a flat, no-areas ELK-driven alternative layout+routing,
// used only for the browser demo's side-by-side comparison tab (see
// docs/ROUTING.md, "Why libavoid-js and not ELK"). Unlike avoidRouting.js,
// it does NOT keep positions fixed - these tests only check the shape of
// its output, not exact coordinates, since ELK is free to place things.
import { test } from "node:test";
import assert from "node:assert/strict";
import { layoutWithElk } from "../src/elkLayout.js";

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
