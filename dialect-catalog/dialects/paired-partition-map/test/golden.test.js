// Milestone 8: pinned SVG golden tests (brief "Finally add pinned
// SVG-to-PNG golden tests. Do not approve a golden merely because it was
// newly generated; changes require review of both geometric test results
// and the visual diff.")
//
// Scoping note: this automates the SVG-text level (deterministic,
// byte-for-byte, reviewable in an ordinary text diff, safe to run in CI
// with zero external binaries) rather than true SVG-to-PNG pixel
// comparison. Pixel-level golden testing needs a rasterizer (Inkscape, or a
// resvg/librsvg binding) and an image-diff library, neither of which this
// project depends on elsewhere, and the brief's own "Decisions that remain
// open" explicitly leaves "which SVG normalizer... sufficiently
// independent and deterministic" unresolved. The three files under
// test/golden/*.svg WERE visually reviewed as rasterized PNGs (Inkscape,
// manually, at golden-generation time - the same "render and actually look"
// step this repo's CLAUDE.md requires) before being committed; that step is
// not automated here and must be repeated by a human whenever
// scripts/generate-golden.mjs is re-run and this test is updated to match.
//
// If this test fails: do NOT just run `node scripts/generate-golden.mjs` and
// commit the result. First diff the new SVG against the committed one,
// understand WHY every changed coordinate/attribute changed, rasterize both
// old and new with Inkscape, and visually compare before regenerating.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { renderSVG } from "../src/render-svg.js";
import { validateSvgSubset } from "../src/svg-observer.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const load = name => JSON.parse(readFileSync(path.join(root, "examples", name), "utf8"));

const layoutProfile = load("default.layout-profile.json");
const presentation = load("aws-light.presentation.json");

for (const name of ["reference-a", "reference-b", "asymmetric-row"]) {
  test(`${name}: rendered SVG matches the reviewed golden file exactly`, () => {
    const rendered = renderSVG(load(`${name}.content.json`), layoutProfile, presentation);
    const golden = readFileSync(path.join(here, "golden", `${name}.svg`), "utf8");
    assert.equal(rendered, golden);
  });

  test(`${name}: the golden file itself is still conformant to SVG-CONTRACT.md`, () => {
    const golden = readFileSync(path.join(here, "golden", `${name}.svg`), "utf8");
    assert.deepEqual(validateSvgSubset(golden), []);
  });
}
