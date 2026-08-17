import { test } from "node:test";
import assert from "node:assert/strict";
import { computeBridges, pathWithBridges } from "../src/crossings.ts";

test("two crossing connections: only the later (on top) one gets a bridge", () => {
  const horizontal = { key: "h", points: [{ x: 0, y: 50 }, { x: 100, y: 50 }] };
  const vertical = { key: "v", points: [{ x: 50, y: 0 }, { x: 50, y: 100 }] };
  const bridges = computeBridges([horizontal, vertical]);
  assert.equal(bridges.has("h"), false, "the earlier (underneath) connection must not bridge");
  assert.deepEqual(bridges.get("v"), [{ segmentIndex: 1, point: { x: 50, y: 50 } }]);
});

test("connections sharing an endpoint (a junction, not a crossing) get no bridge", () => {
  const a = { key: "a", points: [{ x: 0, y: 0 }, { x: 50, y: 0 }] };
  const b = { key: "b", points: [{ x: 50, y: 0 }, { x: 50, y: 50 }] };
  const bridges = computeBridges([a, b]);
  assert.equal(bridges.size, 0);
});

test("parallel overlapping segments never bridge (not a crossing)", () => {
  const a = { key: "a", points: [{ x: 0, y: 0 }, { x: 100, y: 0 }] };
  const b = { key: "b", points: [{ x: 20, y: 0 }, { x: 80, y: 0 }] };
  const bridges = computeBridges([a, b]);
  assert.equal(bridges.size, 0);
});

test("a connection crossing two underneath connections gets one bridge per crossing, in order", () => {
  const h1 = { key: "h1", points: [{ x: 0, y: 30 }, { x: 100, y: 30 }] };
  const h2 = { key: "h2", points: [{ x: 0, y: 70 }, { x: 100, y: 70 }] };
  const v = { key: "v", points: [{ x: 50, y: 0 }, { x: 50, y: 100 }] };
  const bridges = computeBridges([h1, h2, v]);
  assert.deepEqual(bridges.get("v").map(b => b.point.y), [30, 70]);
});

test("pathWithBridges inserts a semicircular detour at the crossing, skips ones too close to a segment end", () => {
  const round = n => Math.round(n * 100) / 100;
  const points = [{ x: 0, y: 50 }, { x: 100, y: 50 }];
  const d = pathWithBridges(points, [{ segmentIndex: 1, point: { x: 50, y: 50 } }], 6, round);
  assert.equal(d, "M 0 50 L 44 50 A 6 6 0 0 1 56 50 L 100 50");

  // 3px from the start - too close for a 6px-radius hop, falls back to a
  // straight pass-through instead of an arc that would overshoot the start.
  const dTooClose = pathWithBridges(points, [{ segmentIndex: 1, point: { x: 3, y: 50 } }], 6, round);
  assert.equal(dTooClose, "M 0 50 L 100 50");
});
