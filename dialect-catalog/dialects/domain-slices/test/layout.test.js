import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { computeLayout, flatten } from "../src/layout.js";
import { validateContent } from "../src/validate-content.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const load = name => JSON.parse(readFileSync(path.join(root, "examples", name), "utf8"));

const layoutProfile = load("default.layout-profile.json");
const presentation = load("aws-light.presentation.json");
const embeds = { vpc: { svg: "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"500\" height=\"600\"></svg>\n", width: 500, height: 600 } };

test("Reference A's content validates, then lays out without throwing", () => {
  const content = load("reference-a.content.json");
  assert.deepEqual(validateContent(content).diagnostics, []);
  const layout = computeLayout(content, layoutProfile, presentation, { embeds });
  assert.ok(layout.domain.width > 0 && layout.domain.height > 0);
});

test("computeLayout throws a clear error when an embedded slice's ref has no matching entry in `embeds` (CONTRACT.md §2.7)", () => {
  const content = load("reference-a.content.json");
  assert.throws(() => computeLayout(content, layoutProfile, presentation, { embeds: {} }), /no embed supplied for ref "vpc"/);
});

test("slices are placed left to right in authored order, each starting where the previous one ends plus sliceGap", () => {
  const content = load("reference-a.content.json");
  const layout = computeLayout(content, layoutProfile, presentation, { embeds });
  const [left, vpc, right] = layout.slices;
  assert.equal(vpc.x, left.x + left.width + layoutProfile.spacing.sliceGap);
  assert.equal(right.x, vpc.x + vpc.width + layoutProfile.spacing.sliceGap);
});

test("every slice shares the same content-top y (CONTRACT.md §2.5)", () => {
  const content = load("reference-a.content.json");
  const layout = computeLayout(content, layoutProfile, presentation, { embeds });
  const ys = new Set(layout.slices.map(s => s.y));
  assert.equal(ys.size, 1, `expected all slices to share one y, got ${[...ys]}`);
});

test("an embedded slice is sized exactly by the embed's own reported width/height, not recomputed", () => {
  const content = load("reference-a.content.json");
  const layout = computeLayout(content, layoutProfile, presentation, { embeds });
  const vpcSlice = layout.slices.find(s => s.kind === "slice-embedded");
  assert.equal(vpcSlice.width, 500);
  assert.equal(vpcSlice.height, 600);
});

test("domain height is at least tall enough to contain the tallest slice plus the header and padding", () => {
  const content = load("reference-a.content.json");
  const layout = computeLayout(content, layoutProfile, presentation, { embeds });
  const tallestSlice = Math.max(...layout.slices.map(s => s.height));
  assert.ok(layout.domain.height >= tallestSlice);
});

test("layout is deterministic (same input -> identical geometry)", () => {
  const content = load("reference-a.content.json");
  const a = computeLayout(content, layoutProfile, presentation, { embeds });
  const b = computeLayout(content, layoutProfile, presentation, { embeds });
  assert.deepEqual(a, b);
});

test("no two resources (across different slices) overlap", () => {
  const content = load("reference-a.content.json");
  const layout = computeLayout(content, layoutProfile, presentation, { embeds });
  const boxes = flatten(layout).filter(b => b.kind === "resource");
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j];
      const overlap = a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
      assert.equal(overlap, false, `"${a.id}" and "${b.id}" overlap`);
    }
  }
});
