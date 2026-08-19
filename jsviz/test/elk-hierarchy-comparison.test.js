// renderElkHierarchyComparisonDiagram feeds ELK the real kaavando-dsl-architecture area
// containment tree as nested compound nodes (src/elkLayout.js's
// layoutWithElkHierarchy), unlike renderElkComparisonDiagram's flat mode -
// see docs/ROADMAP.md's "ELK fork evaluation" for why this native
// mechanism was used instead of forking ELK.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { resolveDocument } from "../src/areas.ts";
import { renderElkHierarchyComparisonDiagram } from "../src/renderer.ts";
import { serialize } from "../src/vdom.ts";

const here = path.dirname(fileURLToPath(import.meta.url));

test("renders every real element plus one container per area, with cross-area connections routed", async () => {
  const doc = JSON.parse(readFileSync(path.join(here, "..", "diagram.kaavando.json"), "utf8"));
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

// Regression: a coordinate-compression importer (toArchitectureDsl.js) produces
// many purely structural, single-child "pass-through" split areas with no
// frame of their own. Modeling every one of those as its own ELK compound
// node produced a deep stack of near-empty padded boxes rather than a few
// meaningful groups - only found by testing against real, complex import
// data, since the hand-authored demo diagram's area tree is shallow and
// every area has a frame.
test("a frameless pass-through split area produces no compound node of its own - only its framed descendant does", async () => {
  const doc = {
    dialect: "kaavando-dsl-architecture", dialectVersion: "1.0", canvas: { width: 400, height: 300 },
    area: {
      columns: ["1fr"], rows: ["1fr"], map: [["wrap"]],
      areas: {
        wrap: { // no frame: a pure pass-through level, like the importer produces
          columns: ["1fr"], rows: ["1fr"], map: [["inner"]],
          areas: {
            inner: {
              frame: { kind: "container", label: "Inner Group" },
              content: { layout: "grid", grid: { columns: 1, rows: 1 }, elements: [
                { id: "e1", kind: "node", label: "E1", position: { c: 0, r: 0, w: 1, h: 1 } }
              ] }
            }
          }
        }
      }
    }
  };
  const resolved = resolveDocument(doc);
  const svg = serialize(await renderElkHierarchyComparisonDiagram(resolved));
  assert.ok(svg.includes(">Inner Group<"));
  assert.equal((svg.match(/data-kind="container"/g) || []).length, 1, "only the framed area should become a compound node");
  assert.match(svg, /data-element-id="e1"/);
});
