import { test } from "node:test";
import assert from "node:assert/strict";
import { renderLegend } from "../legend.ts";
import type { LegendGroup } from "../legend.ts";

const GROUPS: LegendGroup[] = [
  {
    heading: "Nodes",
    entries: [
      { kind: "box", label: "unchanged", fill: "#64748B", border: "#475569" },
      { kind: "box", label: "retired", fill: "#E5E7EB", border: "#9CA3AF", dashed: true }
    ]
  },
  {
    heading: "Flows",
    entries: [
      { kind: "line", label: "changed", stroke: "#DC2626" }
    ]
  }
];

test("renders one background rect tagged data-kind=legend spanning the requested width", () => {
  const result = renderLegend(GROUPS, { x: 0, y: 100, width: 400 });
  assert.match(result.svg, /<rect data-kind="legend" x="0" y="100" width="400" height="[\d.]+" fill="#F3F4F6" stroke="#D1D5DB" stroke-width="1"\/>/);
});

test("renders every group heading and every entry's label as its own text", () => {
  const result = renderLegend(GROUPS, { x: 0, y: 0, width: 400 });
  assert.match(result.svg, />Nodes</);
  assert.match(result.svg, />Flows</);
  assert.match(result.svg, />unchanged</);
  assert.match(result.svg, />retired</);
  assert.match(result.svg, />changed</);
});

test("a box entry draws a rounded rect swatch; a line entry draws a stroked line swatch", () => {
  const result = renderLegend(GROUPS, { x: 0, y: 0, width: 400 });
  assert.match(result.svg, /<rect x="[\d.]+" y="[\d.]+" width="[\d.]+" height="[\d.]+" rx="4" fill="#64748B" stroke="#475569" stroke-width="1.5"\/>/);
  assert.match(result.svg, /<line x1="[\d.]+" y1="[\d.]+" x2="[\d.]+" y2="[\d.]+" stroke="#DC2626" stroke-width="2.5"\/>/);
});

test("a dashed entry (box or line) carries stroke-dasharray, a non-dashed one doesn't", () => {
  const result = renderLegend(GROUPS, { x: 0, y: 0, width: 400 });
  const retiredSwatch = result.svg.match(/<rect x="[\d.]+" y="[\d.]+" width="[\d.]+" height="[\d.]+" rx="4" fill="#E5E7EB"[^/]*\/>/)![0];
  assert.match(retiredSwatch, /stroke-dasharray="6 4"/);
  const unchangedSwatch = result.svg.match(/<rect x="[\d.]+" y="[\d.]+" width="[\d.]+" height="[\d.]+" rx="4" fill="#64748B"[^/]*\/>/)![0];
  assert.doesNotMatch(unchangedSwatch, /stroke-dasharray/);
});

test("entries that don't fit the requested width wrap onto a new row, growing the returned height", () => {
  const manyEntries: LegendGroup[] = [{
    heading: "Nodes",
    entries: Array.from({ length: 10 }, (_, i) => ({ kind: "box" as const, label: `status-${i}`, fill: "#000", border: "#000" }))
  }];
  const narrow = renderLegend(manyEntries, { x: 0, y: 0, width: 200 });
  const wide = renderLegend(manyEntries, { x: 0, y: 0, width: 4000 });
  assert.ok(narrow.height > wide.height, "wrapping onto multiple rows must consume more height than fitting on one row");
});

test("two groups render in authored order, Nodes before Flows", () => {
  const result = renderLegend(GROUPS, { x: 0, y: 0, width: 400 });
  const nodesIndex = result.svg.indexOf(">Nodes<");
  const flowsIndex = result.svg.indexOf(">Flows<");
  assert.ok(nodesIndex !== -1 && flowsIndex !== -1 && nodesIndex < flowsIndex, "Nodes group must render before Flows group");
});

test("the returned height fully contains all rendered content (background rect tall enough)", () => {
  const result = renderLegend(GROUPS, { x: 0, y: 50, width: 400 });
  const bgMatch = result.svg.match(/<rect data-kind="legend" x="0" y="50" width="400" height="([\d.]+)"/);
  assert.ok(bgMatch);
  assert.equal(Number(bgMatch[1]), result.height);
});
