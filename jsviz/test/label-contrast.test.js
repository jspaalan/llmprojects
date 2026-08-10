// A custom fill color (e.g. carried over from an imported diagram) can be
// light, but the built-in default label colors are tuned for this app's own
// dark card fills - without a contrast check a light-on-light label goes
// effectively invisible. See the "Operations Control" callout box found via
// a real LeanIX import: a pale yellow fill with the default light label
// color was nearly unreadable.
import { test } from "node:test";
import assert from "node:assert/strict";
import { validateModel } from "../src/model.js";
import { renderDiagram } from "../src/renderer.js";
import { serialize } from "../src/vdom.js";

async function render(elements) {
  const model = validateModel({
    canvas: { width: 300, height: 100 }, grid: { columns: 1, rows: elements.length },
    layers: [{ elements: elements.map((e, i) => ({ ...e, position: { c: 0, r: i, w: 1, h: 1 } })) }]
  });
  return serialize(await renderDiagram(model));
}

function labelFillOf(svg, id) {
  const group = svg.match(new RegExp(`<g data-element-id="${id}"[\\s\\S]*?<\\/g>`))[0];
  return group.match(/<text[^>]*fill="([^"]+)"/)[1];
}

test("a light custom fill gets a dark default label color instead of the light built-in default", async () => {
  const svg = await render([{ id: "pale", kind: "shape", label: "Readable please", style: { fill: "#fdf3d3" } }]);
  const fill = labelFillOf(svg, "pale");
  assert.notEqual(fill, "#a9bdd5", "must not use the light default meant for dark boxes");
});

test("a dark custom fill keeps the light default label color", async () => {
  const svg = await render([{ id: "dark", kind: "shape", label: "Readable please", style: { fill: "#0a1420" } }]);
  assert.equal(labelFillOf(svg, "dark"), "#a9bdd5");
});

test("an explicit labelColor always wins over the automatic contrast choice", async () => {
  const svg = await render([{ id: "explicit", kind: "shape", label: "x", style: { fill: "#fdf3d3", labelColor: "#ff00ff" } }]);
  assert.equal(labelFillOf(svg, "explicit"), "#ff00ff");
});

test("node kind gets the same contrast treatment", async () => {
  const svg = await render([{ id: "n", kind: "node", label: "x", style: { fill: "#ffffff" } }]);
  assert.notEqual(labelFillOf(svg, "n"), "#edf5ff");
});

test("text kind is unaffected (it never has a fill to contrast against)", async () => {
  const svg = await render([{ id: "t", kind: "text", label: "x" }]);
  assert.equal(labelFillOf(svg, "t"), "#c7d5e6");
});
