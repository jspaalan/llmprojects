// `text` (SPEC.md §4): a plain caption with no box at all - unlike every
// other kind, no style override can make it draw a rect. Left-aligned by
// default, since it's meant for free annotation paragraphs, not card titles.
import { test } from "node:test";
import assert from "node:assert/strict";
import { validateModel } from "../src/model.ts";
import { resolveDocument } from "../src/areas.ts";
import { renderDiagram, renderResolvedDiagram } from "../src/renderer.ts";
import { serialize } from "../src/vdom.ts";

test("v0 model accepts the text kind", () => {
  const model = validateModel({
    canvas: { width: 200, height: 100 }, grid: { columns: 1, rows: 1 },
    layers: [{ elements: [{ id: "note", kind: "text", label: "Just a caption", position: { c: 0, r: 0, w: 1, h: 1 } }] }]
  });
  assert.equal(model.elements[0].kind, "text");
});

test("v0 renderer: a text element draws no rect, only its label", async () => {
  const model = validateModel({
    canvas: { width: 200, height: 100 }, grid: { columns: 1, rows: 1 },
    layers: [{ elements: [{ id: "note", kind: "text", label: "Just a caption", position: { c: 0, r: 0, w: 1, h: 1 } }] }]
  });
  const svg = serialize(await renderDiagram(model));
  assert.doesNotMatch(svg, /<rect[^>]*data-kind="text"/);
  const group = svg.match(/<g data-element-id="note"[^]*?<\/g>/)[0];
  assert.doesNotMatch(group, /<rect/);
  assert.match(group, /<text/);
  assert.match(group, />Just a caption</);
});

test("v1 areas: leaf content accepts the text kind", async () => {
  const doc = {
    dialect: "kaavando-dsl-architecture", dialectVersion: "1.0", canvas: { width: 200, height: 100 },
    area: { content: { layout: "grid", grid: { columns: 1, rows: 1 }, elements: [
      { id: "note", kind: "text", label: "A caption", position: { c: 0, r: 0, w: 1, h: 1 } }
    ] } }
  };
  const resolved = resolveDocument(doc);
  assert.deepEqual(resolved.warnings, []);
  const svg = serialize(await renderResolvedDiagram(resolved));
  assert.doesNotMatch(svg.match(/<g data-element-id="note"[^]*?<\/g>/)[0], /<rect/);
});

test("text labels default to left-aligned, styles can opt into centered", async () => {
  const doc = {
    dialect: "kaavando-dsl-architecture", dialectVersion: "1.0", canvas: { width: 200, height: 100 },
    area: { content: { layout: "grid", grid: { columns: 1, rows: 1 }, elements: [
      { id: "left", kind: "text", label: "left", position: { c: 0, r: 0, w: 1, h: 1 } },
      { id: "centered", kind: "text", label: "mid", style: { labelAlign: "center" }, position: { c: 0, r: 0, w: 1, h: 1 } }
    ] } }
  };
  const resolved = resolveDocument(doc);
  const svg = serialize(await renderResolvedDiagram(resolved));
  assert.match(svg.match(/<text[^>]*>[\s\S]*?>left</)[0], /text-anchor="start"/);
  assert.match(svg.match(/<text[^>]*>[\s\S]*?>mid</)[0], /text-anchor="middle"/);
});
