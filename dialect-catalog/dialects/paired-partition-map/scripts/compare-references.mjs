// Rasterizes the current reference-a/reference-b renderings and places each
// side by side with the ORIGINAL AWS reference image it was hand-authored
// from, so a human can visually compare the two on demand (not an
// automated assertion - there is no pixel-diff library in this project, see
// golden.test.js's own scoping note). Requires Inkscape (SVG -> PNG) and
// ImageMagick's `montage` (side-by-side composition) on PATH.
//
// Run manually: `node scripts/compare-references.mjs` from this dialect's
// directory, or `npm run compare:references` from dialect-catalog/. Output
// goes to visual-review/ (gitignored - regenerated, not committed).
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { renderSVG } from "../src/render-svg.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const catalogRoot = path.join(root, "..", "..");
const load = name => JSON.parse(readFileSync(path.join(root, "examples", name), "utf8"));

const layoutProfile = load("default.layout-profile.json");
const presentation = load("aws-light.presentation.json");

const outDir = path.join(root, "visual-review");
mkdirSync(outDir, { recursive: true });

const pairs = [
  { name: "reference-a", contentFile: "reference-a.content.json", original: path.join(catalogRoot, "doc/spec/diagram-analysis-sources/cloud-vpc-multi-az/aws-cloud-vpc-example.png") },
  { name: "reference-b", contentFile: "reference-b.content.json", original: path.join(catalogRoot, "doc/spec/diagram-analysis-sources/cloud-vpc-multi-az/vpc-example-web-database.png") }
];

for (const { name, contentFile, original } of pairs) {
  const svgPath = path.join(outDir, `${name}-rendered.svg`);
  const renderedPngPath = path.join(outDir, `${name}-rendered.png`);
  const sideBySidePath = path.join(outDir, `${name}-side-by-side.png`);

  writeFileSync(svgPath, renderSVG(load(contentFile), layoutProfile, presentation));
  // Match the ORIGINAL image's own width, not a fixed constant: a fixed
  // 1200px actually DOWNSCALED reference-a's SVG (native ~1472px wide),
  // making small details (a 24px inline header icon, its label) render
  // soft/compressed enough to look like they overlap in the composed
  // side-by-side even when the real geometry does not - but a fixed 2400
  // then wildly over-scaled reference-b against its own much smaller
  // (611x421) original, unbalancing that pair's comparison the other way.
  // Every reference source image has a different native resolution, so
  // the render's own export width has to follow suit each time.
  const originalWidth = Number(execFileSync("identify", ["-format", "%w", original]).toString().trim());
  execFileSync("inkscape", [svgPath, "--export-type=png", `--export-filename=${renderedPngPath}`, `--export-width=${originalWidth}`]);
  execFileSync("montage", [
    original, renderedPngPath,
    "-tile", "2x1", "-geometry", "+20+20", "-background", "white",
    "-label", "%f",
    sideBySidePath
  ]);
  console.log(`wrote ${path.relative(root, sideBySidePath)}  (left: original AWS reference, right: current rendering)`);
}
