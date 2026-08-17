// Pinned golden for the composed Reference A reproduction - same scoping
// and review discipline as paired-partition-map/test/golden.test.js (SVG
// text level, not pixel-level; rasterized and visually reviewed with
// Inkscape before being committed - see that file's own header for the
// full reasoning, identical here).
//
// If this fails: do NOT just run `node scripts/generate-golden.mjs` and
// commit. Diff first, understand why, rasterize old vs new, look.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { renderComposedReferenceA } from "../testlib/compose-reference-a.js";
import { validateSvgSubset } from "../src/svg-observer.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");

test("Reference A: the composed reproduction matches the reviewed golden file exactly", () => {
  const { svg } = renderComposedReferenceA();
  const golden = readFileSync(path.join(root, "test/golden/reference-a.svg"), "utf8");
  assert.equal(svg, golden);
});

test("the golden file itself is still conformant to SVG-CONTRACT.md", () => {
  const golden = readFileSync(path.join(root, "test/golden/reference-a.svg"), "utf8");
  assert.deepEqual(validateSvgSubset(golden), []);
});
