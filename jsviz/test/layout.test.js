import { test } from "node:test";
import assert from "node:assert/strict";
import { createLayout } from "../src/layout.js";
import { orthogonalPath } from "../src/router.ts";

const model = () => ({
  canvas: { width: 1000, height: 500 },
  grid: { columns: 10, rows: 5, gap: 10, padding: 20 }
});

test("root grid math: cell sizes account for padding and gaps", () => {
  const layout = createLayout(model());
  // inner width 960 minus 9 gaps of 10 → 870 / 10 columns
  assert.equal(layout.cellWidth, 87);
  // inner height 460 minus 4 gaps of 10 → 420 / 5 rows
  assert.equal(layout.cellHeight, 84);
  assert.deepEqual(layout.point({ c: 0, r: 0 }), { x: 20, y: 20 });
  assert.deepEqual(layout.point({ c: 1, r: 1 }), { x: 20 + 97, y: 20 + 94 });
});

test("box spans include inner gaps", () => {
  const layout = createLayout(model());
  const box = layout.box({ c: 2, r: 1, w: 3, h: 2 });
  assert.equal(box.width, 3 * 87 + 2 * 10);
  assert.equal(box.height, 2 * 84 + 10);
});

test("ports sit on box edge midpoints", () => {
  const layout = createLayout(model());
  const rect = { x: 100, y: 100, width: 200, height: 50 };
  assert.deepEqual(layout.port(rect, "top"), { x: 200, y: 100 });
  assert.deepEqual(layout.port(rect, "right"), { x: 300, y: 125 });
  assert.deepEqual(layout.port(rect, "bottom"), { x: 200, y: 150 });
  assert.deepEqual(layout.port(rect, "left"), { x: 100, y: 125 });
});

test("resolveBoxes handles nested grids regardless of element order", () => {
  const layout = createLayout(model());
  const parent = { id: "p", kind: "container", position: { c: 0, r: 0, w: 4, h: 4 }, grid: { columns: 2, rows: 2 } };
  const child = { id: "k", kind: "node", parent: "p", position: { c: 1, r: 1, w: 1, h: 1 } };
  // child listed before parent to exercise the multi-pass resolution
  const { boxes } = layout.resolveBoxes([child, parent], new Map());
  const p = boxes.get("p"), k = boxes.get("k");
  assert.ok(k.x > p.x && k.y > p.y);
  assert.ok(k.x + k.width <= p.x + p.width + 1e-9);
  assert.ok(k.y + k.height <= p.y + p.height + 1e-9);
});

test("resolveBoxes fails loudly on unresolvable parents", () => {
  const layout = createLayout(model());
  const orphan = { id: "o", kind: "node", parent: "ghost", position: { c: 0, r: 0, w: 1, h: 1 } };
  assert.throws(() => layout.resolveBoxes([orphan], new Map()), /Could not resolve/);
});

test("grid that cannot fit its frame throws", () => {
  assert.throws(
    () => createLayout({ canvas: { width: 100, height: 100 }, grid: { columns: 10, rows: 1, gap: 20, padding: 10 } }),
    /do not fit/
  );
});

test("orthogonal path inserts bends only when needed", () => {
  assert.equal(orthogonalPath({ x: 0, y: 0 }, { x: 100, y: 0 }), "M 0 0 L 100 0");
  assert.equal(orthogonalPath({ x: 0, y: 0 }, { x: 100, y: 50 }), "M 0 0 L 100 0 L 100 50");
  assert.equal(
    orthogonalPath({ x: 0, y: 0 }, { x: 100, y: 50 }, [{ x: 50, y: 25 }]),
    "M 0 0 L 50 0 L 50 25 L 100 25 L 100 50"
  );
});

test("a declared port side forces the path to leave/arrive perpendicular before bending", () => {
  // Without a stub, a naive router immediately jogs sideways along the
  // source box's own bottom edge instead of dropping straight down first -
  // exactly the "hugs the edge" look this fixes.
  const d = orthogonalPath({ x: 0, y: 0 }, { x: 100, y: 50 }, [], { fromSide: "bottom", toSide: "top" });
  assert.equal(d, "M 0 0 L 0 18 L 100 18 L 100 32 L 100 50");
});

test("both endpoints already aligned with their stub direction stay a straight line", () => {
  // The common "box directly above another box" case must not gain a
  // spurious bend just because stubs were added.
  const d = orthogonalPath({ x: 50, y: 0 }, { x: 50, y: 100 }, [], { fromSide: "bottom", toSide: "top" });
  assert.equal(d, "M 50 0 L 50 18 L 50 82 L 50 100");
});

test("an unrecognized or corner port side (no single exit direction) falls back to the plain path", () => {
  const d = orthogonalPath({ x: 0, y: 0 }, { x: 100, y: 50 }, [], { fromSide: "top-left", toSide: undefined });
  assert.equal(d, "M 0 0 L 100 0 L 100 50");
});
