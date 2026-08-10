// Regression tests for examples/comparison-suite/ - a deliberately small,
// strongly-colored fixture suite meant to make positioning trivial to check
// by eye (see the fixture files themselves). This file makes the same
// check the eye would make, but automatically, by parsing the actual
// rendered SVG (not an internal data structure that could pass while the
// real output is still wrong) and comparing element positions.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { resolveDocument } from "../src/areas.js";
import { renderResolvedDiagram, renderElkHierarchyComparisonDiagram } from "../src/renderer.js";
import { serialize } from "../src/vdom.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE_01 = path.join(here, "..", "examples", "comparison-suite", "01-quadrant-no-connections.kaavandinho.json");

function load(file) {
  return JSON.parse(readFileSync(file, "utf8"));
}

// Pulls {x,y,width,height} for a given data-element-id straight out of the
// serialized SVG. drawElement() always emits the kind's own <rect> as the
// very first child of its <g data-element-id="...">, so anchoring on that
// order (rather than a generic "somewhere in this document" search) means
// this can't accidentally match a different element that merely mentions
// the same id (e.g. inside a label or another attribute).
function boxOf(svg, id) {
  const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`<g data-element-id="${escaped}"[^>]*><rect x="([\\d.-]+)" y="([\\d.-]+)" width="([\\d.-]+)" height="([\\d.-]+)"`);
  const m = svg.match(re);
  if (!m) throw new Error(`no box found for data-element-id="${id}" in the rendered SVG`);
  const [, x, y, width, height] = m.map(Number);
  return { x, y, width, height };
}

// The fixture's whole point: a side area to the left of a 2x2 grid of
// areas, itself ordered top-left/top-right/bottom-left/bottom-right.
// Expressed as relative (left-of / above) comparisons, not exact
// coordinates, since different engines use entirely different scales and
// origins - only the relative arrangement is under test, matching exactly
// what a human glancing at the two renders side by side is judging.
function assertQuadrantArrangement(boxes) {
  const rightOf = (a, b) => a.x >= b.x + b.width - 1;
  const below = (a, b) => a.y >= b.y + b.height - 1;

  assert.ok(rightOf(boxes.a, boxes.side) && rightOf(boxes.b, boxes.side), "the 2x2 grid must be entirely to the right of the side area");
  assert.ok(rightOf(boxes.b, boxes.a), "Area 2 (top-right) must be to the right of Area 1 (top-left)");
  assert.ok(rightOf(boxes.d, boxes.c), "Area 4 (bottom-right) must be to the right of Area 3 (bottom-left)");
  assert.ok(below(boxes.c, boxes.a), "Area 3 (bottom-left) must be below Area 1 (top-left)");
  assert.ok(below(boxes.d, boxes.b), "Area 4 (bottom-right) must be below Area 2 (top-right)");
}

test("comparison suite 01: Kaavandinho + libavoid reproduces the intended quadrant arrangement", async () => {
  const resolved = resolveDocument(load(FIXTURE_01));
  const svg = serialize(await renderResolvedDiagram(resolved));
  assertQuadrantArrangement({
    side: boxOf(svg, "area:side"),
    a: boxOf(svg, "area:quad/a"),
    b: boxOf(svg, "area:quad/b"),
    c: boxOf(svg, "area:quad/c"),
    d: boxOf(svg, "area:quad/d")
  });
});

// Documents a known, currently-unfixed gap automatically rather than
// relying on someone looking at a screenshot: ELK's hierarchical mode is
// only ever told about *containment* (see src/elkLayout.js), never about
// sibling areas' relative order or position - there is no edge between the
// areas themselves to carry that signal - so it places them arbitrarily.
// See docs/ROADMAP.md's "ELK fork evaluation" and docs/ROUTING.md. Marked
// `todo` so it's visibly tracked without failing the suite; if an ordering
// hint is ever added and this starts passing, that's the signal to revisit
// and un-todo it rather than leaving a silently-stale test.
test("comparison suite 01: ELK hierarchical comparison does NOT (yet) preserve the quadrant arrangement", { todo: "ELK has no signal for sibling area order - see docs/ROADMAP.md" }, async () => {
  const resolved = resolveDocument(load(FIXTURE_01));
  const svg = serialize(await renderElkHierarchyComparisonDiagram(resolved));
  assertQuadrantArrangement({
    side: boxOf(svg, "__area__side"),
    a: boxOf(svg, "__area__quad/a"),
    b: boxOf(svg, "__area__quad/b"),
    c: boxOf(svg, "__area__quad/c"),
    d: boxOf(svg, "__area__quad/d")
  });
});
