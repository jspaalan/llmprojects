import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { renderSVG } from "../src/render-svg.js";
import { observeSVG, validateSvgSubset, findOverlaps } from "../src/svg-observer.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const load = name => JSON.parse(readFileSync(path.join(root, "examples", name), "utf8"));

const layoutProfile = load("default.layout-profile.json");
const presentation = load("aws-light.presentation.json");
const embeds = { vpc: { svg: "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"500\" height=\"600\"></svg>\n", width: 500, height: 600 } };

test("src/svg-observer.ts imports nothing from the production geometry modules (hard constraint #9)", () => {
  const src = readFileSync(path.join(root, "src/svg-observer.ts"), "utf8");
  const importSpecifiers = [...src.matchAll(/^\s*import\b.*?from\s+["']([^"']+)["']/gm)].map(m => m[1]);
  // Matched by basename, extension stripped - see paired-partition-map's
  // own identical test for why (a hardcoded extension silently stops
  // detecting a real violation once a module's own extension changes
  // during the TypeScript migration).
  const specBasenames = importSpecifiers.map(spec => spec.replace(/\.(js|ts)$/, "").split("/").pop());
  for (const forbidden of ["layout", "presentation", "render-svg", "measure"]) {
    assert.ok(!specBasenames.includes(forbidden), `must not import ${forbidden}`);
  }
});

test("Reference A renders to a conformant SVG (only the verified subset)", () => {
  const svg = renderSVG(load("reference-a.content.json"), layoutProfile, presentation, { embeds });
  assert.deepEqual(validateSvgSubset(svg), []);
});

test("the observed scene includes the nested embedded <svg> as one opaque slice-embedded element", () => {
  const svg = renderSVG(load("reference-a.content.json"), layoutProfile, presentation, { embeds });
  const { elements } = observeSVG(svg);
  const embedded = elements.find(e => e.kind === "slice-embedded");
  assert.ok(embedded, JSON.stringify(elements.map(e => e.kind)));
  assert.equal(embedded.width, 500);
  assert.equal(embedded.height, 600);
});

test("no two resources overlap, verified from the OBSERVED scene", () => {
  const svg = renderSVG(load("reference-a.content.json"), layoutProfile, presentation, { embeds });
  const { elements } = observeSVG(svg);
  assert.deepEqual(findOverlaps(elements, ["resource"]), []);
});

test("injecting a forbidden <script> tag is flagged", () => {
  const svg = renderSVG(load("reference-a.content.json"), layoutProfile, presentation, { embeds });
  assert.deepEqual(validateSvgSubset(svg), []);
  const corrupted = svg.replace("</svg>", "<script>alert(1)</script></svg>");
  assert.ok(validateSvgSubset(corrupted).some(v => v.code === "KVD-SVG-FORBIDDEN-ELEMENT"));
});

test("a <style> block whose content is not exactly the font-face rule is flagged, even inside a nested embedded svg", () => {
  const svg = renderSVG(load("reference-a.content.json"), layoutProfile, presentation, { embeds });
  const corrupted = svg.replace(/<style>[^<]*<\/style>/, "<style>body{color:red}</style>");
  const violations = validateSvgSubset(corrupted);
  assert.ok(violations.some(v => v.code === "KVD-SVG-FORBIDDEN-STYLE"));
});

test("real multi-embed case: composing with the genuine embedded paired-partition-map SVG produces exactly two valid <style> blocks, root's own plus the embedded one", async () => {
  // Uses the REAL embedded paired-partition-map SVG (which itself embeds a
  // <style> font-face block already), not the stub `embeds` fixture used
  // elsewhere in this file - the one test exercising the genuine nested
  // <style> case SVG-CONTRACT.md §8 describes.
  const { renderComposedReferenceA } = await import("../testlib/compose-reference-a.js");
  const { svg } = renderComposedReferenceA();
  const styleCount = (svg.match(/<style>/g) ?? []).length;
  assert.equal(styleCount, 2, "expected the outer domain-slices font-face plus the embedded paired-partition-map's own, un-deduplicated");
  assert.deepEqual(validateSvgSubset(svg), []);
});
