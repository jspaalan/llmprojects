// Stress test: a full 5-level-deep AWS reference architecture (root → cloud
// → vpc → availability-zone → subnet), exercising heavy fan-in/fan-out
// (Route 53, ELBs, S3, EFS, ElastiCache), an addressable area frame (the
// VPC boundary), mixed element kinds and 22 connections — the kind of
// "complex and diverse data" the language needs to prove it can render.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { resolveDocument } from "../src/areas.js";
import { renderResolvedDiagram } from "../src/renderer.js";
import { serialize } from "../src/vdom.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const EXAMPLE = path.join(here, "..", "examples", "aws-reference.kaavandinho.json");

function load() {
  return JSON.parse(readFileSync(EXAMPLE, "utf8"));
}

test("resolves without warnings and every box is finite and positive-sized", () => {
  const resolved = resolveDocument(load());
  assert.deepEqual(resolved.warnings, []);
  assert.equal(resolved.elements.length, 23);
  assert.equal(resolved.frames.length, 12);
  assert.equal(resolved.areaBoxes.size, 17);
  for (const [id, box] of resolved.boxes) {
    for (const key of ["x", "y", "width", "height"]) assert.ok(Number.isFinite(box[key]), `${id}.${key} must be finite`);
    assert.ok(box.width > 0 && box.height > 0, `${id} must have a positive size`);
  }
});

test("mirrored availability zones produce identically aligned subnet rows", () => {
  const resolved = resolveDocument(load());
  for (const subnet of ["public", "web", "app", "db"]) {
    const az1 = resolved.areaBoxes.get(`cloud/vpc/az1/${subnet}1`);
    const az2 = resolved.areaBoxes.get(`cloud/vpc/az2/${subnet}2`);
    assert.equal(az1.y, az2.y, `${subnet} subnet rows should align across AZs`);
    assert.equal(az1.height, az2.height);
  }
});

test("VPC is addressable as a connection endpoint via its frame id", () => {
  const resolved = resolveDocument(load());
  assert.ok(resolved.boxes.get("vpc"), "the VPC frame must have resolved a box under its declared id");
});

test("renders to well-formed, non-trivial SVG", async () => {
  const resolved = resolveDocument(load());
  const svg = serialize(await renderResolvedDiagram(resolved));
  // Wider/taller than the declared 1600x1000 canvas: several of this
  // example's sibling-area gaps (AZ<->ELB, S3col<->VPC, ...) get widened
  // into corridors for their crossing connections - see src/corridors.js.
  // canvas.width/height become a minimum, not an exact size, once that
  // happens (docs/ROUTING.md's "Corridor widening").
  assert.match(svg, /^<svg viewBox="0 0 1752 1083"/);
  assert.match(svg, /<\/svg>$/);
  assert.equal((svg.match(/<g /g) || []).length > 30, true, "expects dozens of element/frame/badge groups");
  assert.equal((svg.match(/<path /g) || []).length, 22 + 2, "22 connections plus 2 arrowhead marker paths");
});

// Regression: multi-bend orthogonal connection paths were rendering as huge
// filled black polygons (SVG's default fill is black) because the <path>
// had no fill attribute. Only surfaced visually on this complex example's
// long, multi-segment routes — trivial 2-point demo paths hid it.
test("regression: every connection path is explicitly unfilled", async () => {
  const resolved = resolveDocument(load());
  const svg = serialize(await renderResolvedDiagram(resolved));
  const paths = svg.match(/<path[^>]*class="connection"[^>]*>/g) || [];
  assert.ok(paths.length >= 22);
  paths.forEach(p => assert.match(p, /fill="none"/));
});
