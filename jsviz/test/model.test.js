import { test } from "node:test";
import assert from "node:assert/strict";
import { validateModel } from "../src/model.js";

const base = () => ({
  canvas: { width: 1200, height: 720 },
  grid: { columns: 12, rows: 7, gap: 16, padding: 36 },
  layers: [
    { id: "components", elements: [
      { id: "a", kind: "node", label: "A", position: { c: 0, r: 0, w: 2, h: 2 } },
      { id: "b", kind: "container", label: "B", position: { c: 3, r: 0, w: 4, h: 4 }, grid: { columns: 2, rows: 2 } },
      { id: "c", kind: "node", label: "C", parent: "b", position: { c: 0, r: 0, w: 1, h: 1 } }
    ]},
    { id: "status", elements: [
      { id: "badge1", kind: "badge", label: "1", target: { id: "a", corner: "top-right" } }
    ]}
  ],
  connections: [
    { from: { element: "a", port: "right" }, to: { element: "c", port: "left" } }
  ]
});

test("valid model passes and exposes elements and elementMap", () => {
  const model = validateModel(base());
  assert.equal(model.elements.length, 4);
  assert.ok(model.elementMap.get("c"));
  assert.equal(model.connections.length, 1);
});

test("connections default to empty array", () => {
  const raw = base();
  delete raw.connections;
  assert.deepEqual(validateModel(raw).connections, []);
});

test("rejects duplicate element ids", () => {
  const raw = base();
  raw.layers[0].elements.push({ id: "a", kind: "node", position: { c: 5, r: 5, w: 1, h: 1 } });
  assert.throws(() => validateModel(raw), /unique/);
});

test("rejects unsupported kind", () => {
  const raw = base();
  raw.layers[0].elements[0].kind = "blob";
  assert.throws(() => validateModel(raw), /unsupported kind/);
});

test("rejects non-numeric position fields", () => {
  const raw = base();
  raw.layers[0].elements[0].position.w = "2";
  assert.throws(() => validateModel(raw), /position.w/);
});

test("rejects invalid grid definitions", () => {
  const raw = base();
  raw.grid.columns = 0;
  assert.throws(() => validateModel(raw), /columns/);
});

test("badge requires an existing target", () => {
  const raw = base();
  raw.layers[1].elements[0].target = { id: "nope" };
  assert.throws(() => validateModel(raw), /missing target/);
});

test("parent must exist and carry a grid", () => {
  const missing = base();
  missing.layers[0].elements[2].parent = "ghost";
  assert.throws(() => validateModel(missing), /missing parent/);

  const gridless = base();
  delete gridless.layers[0].elements[1].grid;
  assert.throws(() => validateModel(gridless), /needs a grid/);
});

test("detects parent cycles", () => {
  const raw = base();
  raw.layers[0].elements[1].parent = "c";
  raw.layers[0].elements[1].grid = { columns: 2, rows: 2 };
  raw.layers[0].elements[2].grid = { columns: 2, rows: 2 };
  assert.throws(() => validateModel(raw), /cycle/);
});

test("connection endpoints must reference known elements and ports", () => {
  const badElement = base();
  badElement.connections[0].to.element = "ghost";
  assert.throws(() => validateModel(badElement), /missing element/);

  const badPort = base();
  badPort.connections[0].from.port = "middle";
  assert.throws(() => validateModel(badPort), /invalid from port/);
});
