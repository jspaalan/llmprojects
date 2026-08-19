// Exercises the full import pipeline (draw.io XML -> parseDrawio ->
// convertToArchitectureDsl -> resolveDocument -> renderResolvedDiagram) against
// fixtures/sample.drawio.xml, which deliberately includes a genuine
// containment case (nested subnets), a labelled dashed edge, an undirected
// edge, and a pair of siblings whose bounding boxes partially overlap so
// neither fully contains the other - the case that must be demoted to the
// free-floating overlay layer rather than dropped or forced into a broken
// grid cell (see toArchitectureDsl.js's header comment for the rationale).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { parseDrawio } from "../src/importers/drawio.ts";
import { convertToArchitectureDsl } from "../src/importers/toArchitectureDsl.ts";
import { resolveDocument } from "../src/areas.ts";
import { renderResolvedDiagram } from "../src/renderer.ts";
import { serialize } from "../src/vdom.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = path.join(here, "..", "fixtures", "sample.drawio.xml");

function convert() {
  const parsed = parseDrawio(readFileSync(FIXTURE, "utf8"), FIXTURE);
  return { parsed, ...convertToArchitectureDsl(parsed, { title: "Sample" }) };
}

test("produces a document that resolves without resolver warnings", () => {
  const { document } = convert();
  const resolved = resolveDocument(document);
  assert.deepEqual(resolved.warnings, []);
});

test("cleanly-nested containers become addressable frames, not overlay elements", () => {
  const { document } = convert();
  const resolved = resolveDocument(document);
  for (const id of ["vpc", "web", "db"]) assert.ok(resolved.boxes.has(id), `expected a resolved box for "${id}"`);
  assert.equal(document.overlays.flatMap(o => o.elements).some(el => el.id === "vpc"), false);
});

test("a sibling pair whose bounds partially overlap is demoted to the overlay layer, not dropped", () => {
  const { document, warnings } = convert();
  const overlayIds = document.overlays.flatMap(o => o.elements).map(el => el.id);
  assert.ok(overlayIds.includes("ov2"), "the conflicting sibling should end up in an overlay");
  assert.ok(warnings.some(w => w.includes("ov2")));
  // "ov1" (the one that claimed the grid cell first) keeps its normal place.
  const resolved = resolveDocument(document);
  assert.ok(resolved.boxes.has("ov1"));
});

test("a label too long to fit on one line grows its row's height rather than overflowing", () => {
  const { parsed, document } = convert();
  const longlabel = parsed.nodes.find(n => n.id === "longlabel");
  const resolved = resolveDocument(document);
  const box = resolved.boxes.get("longlabel");
  assert.ok(box.height > longlabel.bounds.height, "the box should have grown past its original (too-short) source height");
  assert.equal(box.width, longlabel.bounds.width, "column width growth is out of scope - width stays as-is");
});

test("draw.io borderless text annotations become kaavando-dsl-architecture's native text kind, not a filled node card", () => {
  const { document } = convert();
  // Walk the tree generically instead of assuming depth, since compression can place "note" at any level.
  function findElement(area, id) {
    if (area.content) return area.content.elements.find(e => e.id === id) || null;
    for (const child of Object.values(area.areas || {})) {
      const found = findElement(child, id);
      if (found) return found;
    }
    return null;
  }
  const el = findElement(document.area, "note");
  assert.ok(el, "expected to find the annotation element");
  assert.equal(el.kind, "text");
});

test("every drawio node ends up somewhere in the output - none are silently dropped", () => {
  const { parsed, document } = convert();
  const resolved = resolveDocument(document);
  const placedIds = new Set(resolved.elements.map(e => e.id).concat(resolved.frames.map(f => f.id)));
  const overlayIds = new Set(document.overlays.flatMap(o => o.elements).map(el => el.id));
  for (const node of parsed.nodes) {
    assert.ok(placedIds.has(node.id) || overlayIds.has(node.id), `node "${node.id}" was dropped`);
  }
});

test("edges become connections with best-effort ports, labels and dashed style preserved", () => {
  const { document } = convert();
  const https = document.connections.find(c => c.id === "e2_conn");
  assert.equal(https.label, "HTTPS");
  assert.equal(https.style.dash, "6 4");
  const undirected = document.connections.find(c => c.id === "e3_conn");
  assert.equal(undirected.style.arrow, "none");
});

test("renders to well-formed SVG with all labels present, including the overlaid element", async () => {
  const { document } = convert();
  const resolved = resolveDocument(document);
  const svg = serialize(await renderResolvedDiagram(resolved));
  assert.match(svg, /<svg viewBox="0 0 \d+ \d+"/);
  assert.match(svg, /<\/svg>$/);
  for (const label of ["VPC", "Web subnet", "DB subnet", "Web server 1", "Web server 2", "RDS", "Client", "Overlap A", "Overlap B"]) {
    assert.ok(svg.includes(`>${label}<`), `expected label "${label}" in the rendered SVG`);
  }
});
