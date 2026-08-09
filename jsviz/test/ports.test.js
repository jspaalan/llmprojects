import { test } from "node:test";
import assert from "node:assert/strict";
import { portPoint, validatePortRef, validatePortsDeclaration } from "../src/ports.js";

const box = { x: 100, y: 200, width: 300, height: 60 };

test("default single port sits at the side midpoint (backward compatible)", () => {
  assert.deepEqual(portPoint(box, { port: "top" }), { x: 250, y: 200 });
  assert.deepEqual(portPoint(box, { port: "right" }), { x: 400, y: 230 });
  assert.deepEqual(portPoint(box, { port: "bottom" }), { x: 250, y: 260 });
  assert.deepEqual(portPoint(box, { port: "left" }), { x: 100, y: 230 });
});

test("corners are exact, independent of declared ports", () => {
  assert.deepEqual(portPoint(box, { port: "top-left" }), { x: 100, y: 200 });
  assert.deepEqual(portPoint(box, { port: "bottom-right" }), { x: 400, y: 260 });
});

test("N ports on a side are spaced at slot centers (never at the corners)", () => {
  const declared = { top: 4 };
  const xs = [1, 2, 3, 4].map(index => portPoint(box, { port: "top", index }, declared).x);
  assert.deepEqual(xs, [100 + 37.5, 100 + 112.5, 100 + 187.5, 100 + 262.5]);
  xs.forEach(x => assert.ok(x > box.x && x < box.x + box.width));
});

test("15 ports on one side distribute evenly across its full length", () => {
  const declared = { right: 15 };
  const ys = Array.from({ length: 15 }, (_, i) => portPoint(box, { port: "right", index: i + 1 }, declared).y);
  const gaps = ys.slice(1).map((y, i) => y - ys[i]);
  gaps.forEach(gap => assert.ok(Math.abs(gap - gaps[0]) < 1e-9));
  assert.ok(Math.abs(gaps[0] - box.height / 15) < 1e-9);
});

test("validatePortsDeclaration rejects unknown sides and non-positive counts", () => {
  assert.throws(() => validatePortsDeclaration({ diagonal: 2 }, "x"), /unknown side/);
  assert.throws(() => validatePortsDeclaration({ top: 0 }, "x"), /positive integer/);
  assert.throws(() => validatePortsDeclaration({ top: 1.5 }, "x"), /positive integer/);
  assert.doesNotThrow(() => validatePortsDeclaration({ top: 3, left: 1 }, "x"));
  assert.doesNotThrow(() => validatePortsDeclaration(undefined, "x"));
});

test("validatePortRef requires an in-range index once a side declares more than one port", () => {
  const declared = { right: 5 };
  assert.throws(() => validatePortRef({ port: "right" }, declared, "x"), /index must be an integer 1\.\.5/);
  assert.throws(() => validatePortRef({ port: "right", index: 0 }, declared, "x"), /index must be an integer/);
  assert.throws(() => validatePortRef({ port: "right", index: 6 }, declared, "x"), /index must be an integer/);
  assert.doesNotThrow(() => validatePortRef({ port: "right", index: 3 }, declared, "x"));
});

test("validatePortRef: single-port sides accept an omitted or explicit index of 1 only", () => {
  assert.doesNotThrow(() => validatePortRef({ port: "top" }, {}, "x"));
  assert.doesNotThrow(() => validatePortRef({ port: "top", index: 1 }, {}, "x"));
  assert.throws(() => validatePortRef({ port: "top", index: 2 }, {}, "x"), /only 1 port/);
});

test("validatePortRef rejects unknown ports and indices on corners", () => {
  assert.throws(() => validatePortRef({ port: "middle" }, {}, "x"), /invalid port/);
  assert.throws(() => validatePortRef({ port: "top-left", index: 1 }, {}, "x"), /does not take an index/);
});
