// Regression: an arrow marker's refX/refY MUST equal its triangle's own tip
// coordinates. orient="auto" rotates the marker around (refX, refY), so any
// mismatch shifts the visible tip off the true anchor by
// (tipLocalX - refX) * strokeWidth px (markerUnits="strokeWidth") — an
// error that grows with any per-connection strokeWidth override. A prior
// version used refX=8/1 against tips at local x=9/0, sinking the visible
// tip 1×strokeWidth into the target box. See src/renderer.js MARKERS.
import { test } from "node:test";
import assert from "node:assert/strict";
import { renderDiagram } from "../src/renderer.js";
import { serialize } from "../src/vdom.js";
import { validateModel } from "../src/model.js";

function tipOf(pathD) {
  // "M0,0 L9,4.5 L0,9 z" -> triangle vertices; the tip is the vertex whose
  // x-coordinate is unique among the three (the other two share an x, the
  // flat base).
  const points = pathD.replace(/z$/i, "").split(/[ML]/).filter(Boolean).map(p => p.trim().split(",").map(Number));
  const xs = points.map(p => p[0]);
  const [a, b, c] = points;
  const tipX = xs[0] === xs[1] ? c[0] : xs[0] === xs[2] ? b[0] : a[0];
  const tip = points.find(p => p[0] === tipX);
  return { x: tip[0], y: tip[1] };
}

test("marker refX/refY exactly match each triangle's own tip coordinates", async () => {
  const model = validateModel({
    canvas: { width: 200, height: 100 }, grid: { columns: 2, rows: 1 },
    layers: [{ elements: [
      { id: "a", kind: "node", label: "A", position: { c: 0, r: 0, w: 1, h: 1 } },
      { id: "b", kind: "node", label: "B", position: { c: 1, r: 0, w: 1, h: 1 } }
    ]}],
    connections: [{ from: { element: "a", port: "right" }, to: { element: "b", port: "left" }, style: { arrow: "both" } }]
  });
  const svg = serialize(await renderDiagram(model));
  const markers = [...svg.matchAll(/<marker id="([^"]+)"[^>]*refX="([\d.]+)"[^>]*refY="([\d.]+)"[^>]*>.*?<path d="([^"]+)"/g)];
  assert.equal(markers.length, 2);
  for (const [, id, refX, refY, d] of markers) {
    const tip = tipOf(d);
    assert.equal(Number(refX), tip.x, `${id}: refX must equal the tip's x (${tip.x})`);
    assert.equal(Number(refY), tip.y, `${id}: refY must equal the tip's y (${tip.y})`);
  }
});
