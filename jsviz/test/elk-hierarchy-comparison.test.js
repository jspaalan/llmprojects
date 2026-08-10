// renderElkHierarchyComparisonDiagram feeds ELK the real Kaavandinho area
// containment tree as nested compound nodes (src/elkLayout.js's
// layoutWithElkHierarchy), unlike renderElkComparisonDiagram's flat mode -
// see docs/ROADMAP.md's "ELK fork evaluation" for why this native
// mechanism was used instead of forking ELK.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { resolveDocument } from "../src/areas.js";
import { renderElkHierarchyComparisonDiagram } from "../src/renderer.js";
import { serialize } from "../src/vdom.js";

const here = path.dirname(fileURLToPath(import.meta.url));

test("renders every real element plus one container per area, with cross-area connections routed", async () => {
  const doc = JSON.parse(readFileSync(path.join(here, "..", "diagram.kaavandinho.json"), "utf8"));
  const resolved = resolveDocument(doc);
  const svg = serialize(await renderElkHierarchyComparisonDiagram(resolved));

  assert.match(svg, /^<svg viewBox="0 0 [\d.]+ [\d.]+"/);
  assert.match(svg, /<\/svg>$/);
  for (const element of resolved.elements) {
    assert.match(svg, new RegExp(`data-element-id="${element.id}"`), `expected element "${element.id}"`);
  }
  // One compound container per area path that has a frame with a label.
  for (const frame of resolved.frames) {
    if (frame.label) assert.ok(svg.includes(`>${frame.label}<`), `expected area label "${frame.label}"`);
  }
  // Connections crossing between different areas must still get routed
  // (elk.hierarchyHandling=INCLUDE_CHILDREN) - confirmed necessary by
  // direct experiment: without it, cross-container edges silently got no
  // sections at all.
  const paths = svg.match(/<path[^>]*class="connection"[^>]*d="([^"]*)"/g) || [];
  assert.ok(paths.length > 0);
});
