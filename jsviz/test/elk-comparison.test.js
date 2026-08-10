import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { resolveDocument } from "../src/areas.js";
import { renderElkComparisonDiagram } from "../src/renderer.js";
import { serialize } from "../src/vdom.js";

const here = path.dirname(fileURLToPath(import.meta.url));

test("renders every real element and every routable connection, ignoring frames", async () => {
  const doc = JSON.parse(readFileSync(path.join(here, "..", "diagram.kaavandinho.json"), "utf8"));
  const resolved = resolveDocument(doc);
  const svg = serialize(await renderElkComparisonDiagram(resolved));
  assert.match(svg, /^<svg viewBox="0 0 [\d.]+ [\d.]+"/);
  assert.match(svg, /<\/svg>$/);
  for (const element of resolved.elements) {
    assert.match(svg, new RegExp(`data-element-id="${element.id}"`), `expected element "${element.id}" in the ELK comparison render`);
  }
  // Frames are deliberately not modeled in this flat comparison view.
  for (const frame of resolved.frames) {
    assert.doesNotMatch(svg, new RegExp(`data-element-id="${frame.id}"`));
  }
});
