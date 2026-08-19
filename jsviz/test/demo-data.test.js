// demo/demo-data.json is generated (tools/build-demo-data.js) rather than
// hand-edited, so it has to be kept honest the same way test/bundle.test.js
// keeps dist/app.bundle.js honest - this fails loudly if a source change
// (or an examples/**/*.kaavando.json edit) wasn't followed by
// `npm run build:demo-data`.
//
// It also walks every case and actually renders it through the real
// pipeline (validateModel/resolveDocument + the same render*Diagram
// functions demo/app.js and app.js themselves call) - not just
// JSON.parse() succeeding - so a broken embedded doc fails the suite
// instead of only showing up as a red error box in the browser. See
// AGENTS.md's "don't trust validate passing as evidence of correct
// rendering" lesson for why this still isn't a substitute for actually
// looking at the rendered demo page.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { buildDemoData } from "../tools/build-demo-data.js";
import { validateModel } from "../src/model.ts";
import { resolveDocument } from "../src/areas.ts";
import { renderDiagram, renderResolvedDiagram, renderElkComparisonDiagram, renderElkHierarchyComparisonDiagram, renderElkPartitionedComparisonDiagram } from "../src/renderer.ts";
import { serialize } from "../src/vdom.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const COMMITTED = path.join(here, "..", "demo", "demo-data.json");

const ENGINE_RENDERERS = {
  "elk-flat": renderElkComparisonDiagram,
  "elk-hierarchy": renderElkHierarchyComparisonDiagram,
  "elk-partitioned": renderElkPartitionedComparisonDiagram
};

function isArchitectureDsl(doc) {
  return doc.dialect === "kaavando-dsl-architecture" || doc.area != null;
}

async function renderWithEngine(doc, engine) {
  if (engine === "libavoid") {
    return isArchitectureDsl(doc) ? renderResolvedDiagram(resolveDocument(doc)) : renderDiagram(validateModel(doc));
  }
  const renderer = ENGINE_RENDERERS[engine];
  assert.ok(renderer, `unknown engine "${engine}"`);
  return renderer(resolveDocument(doc));
}

function* walkCases(nodes, breadcrumb = []) {
  for (const node of nodes) {
    const trail = [...breadcrumb, node.title];
    if (node.children) yield* walkCases(node.children, trail);
    else for (const demoCase of node.cases) yield { trail, demoCase };
  }
}

test("demo/demo-data.json is up to date with tools/build-demo-data.js and examples/**", () => {
  const fresh = buildDemoData();
  const committed = readFileSync(COMMITTED, "utf8");
  assert.equal(committed, fresh, "demo/demo-data.json is stale — run `npm run build:demo-data`");
});

test("every demo case renders through the real pipeline without throwing", async () => {
  const data = JSON.parse(readFileSync(COMMITTED, "utf8"));
  for (const { trail, demoCase } of walkCases(data.tree)) {
    const label = `${trail.join(" / ")} — ${demoCase.title}`;

    // era-dataflow (and any other non-kaavando-dsl-architecture dialect-catalog dialect)
    // cases were already rendered at build time - see tools/build-demo-
    // data.js's readEraDataflowExample() - this page's own render*Diagram
    // pipeline has no idea how to run their `doc`, so just check the
    // already-embedded SVG is well-formed instead of re-rendering it.
    if (demoCase.staticSvg) {
      assert.match(demoCase.staticSvg, /^<svg/, `${label} staticSvg did not start with <svg`);
      assert.match(demoCase.staticSvg, /<\/svg>$/, `${label} staticSvg did not end with </svg>`);
      continue;
    }

    const engines = demoCase.compareEngines || ["libavoid"];
    for (const engine of engines) {
      const vnode = await renderWithEngine(demoCase.doc, engine);
      const svg = serialize(vnode);
      assert.match(svg, /^<svg/, `${label} (${engine}) did not render an <svg> root`);
    }
  }
});
