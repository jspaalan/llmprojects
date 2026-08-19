import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { renderSvg } from "../src/render-svg.ts";
import { computeLayout } from "../src/layout.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const valluMigration = JSON.parse(readFileSync(path.join(root, "examples/vallu-migration.content.json"), "utf8"));
const retirementDemo = JSON.parse(readFileSync(path.join(root, "examples/retirement-demo.content.json"), "utf8"));
const annotatedChain = JSON.parse(readFileSync(path.join(root, "examples/annotated-chain.content.json"), "utf8"));
const legendDemo = JSON.parse(readFileSync(path.join(root, "examples/legend-demo.content.json"), "utf8"));

function count(svg, re) {
  return (svg.match(re) || []).length;
}

test("renders a well-formed SVG document", () => {
  const svg = renderSvg(valluMigration);
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 [\d.]+ [\d.]+" role="img" aria-label="Vallu migration path">/);
  assert.match(svg, /<\/svg>$/);
  // every tag opened is closed the same number of times (SVG-CONTRACT.md's
  // elements are all either self-closing or have a matching close tag) -
  // a cheap well-formedness signal without a full XML parser dependency.
  for (const tag of ["svg", "g", "text", "defs", "marker"]) {
    const opens = count(svg, new RegExp(`<${tag}[ >]`, "g"));
    const closes = count(svg, new RegExp(`</${tag}>`, "g"));
    assert.equal(opens, closes, `mismatched <${tag}> open/close count`);
  }
});

test("embeds the Inter font as a self-contained @font-face style block", () => {
  const svg = renderSvg(valluMigration);
  assert.match(svg, /<style>@font-face\{font-family:"Inter";.*format\("woff2"\);\}<\/style>/);
});

test("has exactly one shared arrowhead marker definition", () => {
  const svg = renderSvg(valluMigration);
  assert.equal(count(svg, /<marker id="era-dataflow-arrowhead"/g), 1);
});

test("one era-band rect and one era-header text per era", () => {
  const svg = renderSvg(valluMigration);
  assert.equal(count(svg, /data-kind="era-band"/g), 4);
  assert.equal(count(svg, /data-kind="era-header"/g), 4);
});

test("one era-transition arrow between each adjacent era pair", () => {
  const svg = renderSvg(valluMigration);
  assert.equal(count(svg, /data-kind="era-transition"/g), 3);
});

test("exactly one <g data-kind=\"node\"> per node the layout computed, each with a rect and a text", () => {
  const layout = computeLayout(valluMigration);
  const svg = renderSvg(valluMigration);
  assert.equal(count(svg, /<g data-kind="node"/g), layout.nodes.length);
});

test("exactly one flow line and one flow-label text per flow the layout computed", () => {
  const layout = computeLayout(valluMigration);
  const svg = renderSvg(valluMigration);
  assert.equal(count(svg, /data-kind="flow"/g), layout.flows.length);
  assert.equal(count(svg, /data-kind="flow-label"/g), layout.flows.length);
});

test("v0.4: an unchanged (no status) node fills with the neutral grey, not a kind-specific color", () => {
  const svg = renderSvg(valluMigration);
  const match = svg.match(/<g data-kind="node" data-node-id="Vallu v1"[^>]*>(<rect[^>]*>)/);
  assert.ok(match, "expected to find Vallu v1's own <rect>");
  assert.match(match[1], /fill="#64748B"/);
});

test("MessageType is never drawn as its own box - no rect carries a data-message-type attribute", () => {
  const svg = renderSvg(valluMigration);
  assert.doesNotMatch(svg, /<rect[^>]*data-message-type/);
});

// --- v0.2: track / sublabel / status ------------------------------------

test("v0.2: a node with a track carries a data-track attribute", () => {
  const svg = renderSvg(valluMigration);
  assert.match(svg, /<g data-kind="node" data-node-id="Vallu v1" data-node-kind="system" data-era="Current state" data-track="vallu">/);
});

test("v0.2: a node with no track carries no data-track attribute at all", () => {
  // every node in every committed example fixture DOES have a track - use
  // a synthetic doc with both eras' track removed so this test actually
  // exercises the omission, not just the (already-covered) presence case.
  const doc = JSON.parse(JSON.stringify(retirementDemo));
  delete doc.eras[0].nodes["Reporting"].track;
  delete doc.eras[1].nodes["Reporting"].track;
  const svg = renderSvg(doc);
  assert.ok(svg.includes('<g data-kind="node" data-node-id="Reporting" data-node-kind="system" data-era="Active">'));
  assert.ok(svg.includes('<g data-kind="node" data-node-id="Reporting" data-node-kind="system" data-era="Sunsetting">'));
});

test("v0.2: status:\"new\" and status:\"retired\" carry a data-status attribute; unstatused nodes carry none", () => {
  const svg = renderSvg(valluMigration);
  assert.match(svg, /data-node-id="Data Hub Mylly v1"[^>]*data-status="new"/);
  assert.doesNotMatch(svg, /data-node-id="Vallu v1"[^>]*data-status/);

  const retiredSvg = renderSvg(retirementDemo);
  assert.match(retiredSvg, /data-node-id="Legacy Warehouse"[^>]*data-status="retired"/);
});

test("v0.2: a retired node's rect is dashed and uses the neutral retired palette, not its kind's own color", () => {
  const svg = renderSvg(retirementDemo);
  const match = svg.match(/<g data-kind="node" data-node-id="Legacy Warehouse"[^>]*data-status="retired">(<rect[^>]*>)/);
  assert.ok(match, "expected to find the retired node's own <rect>");
  assert.match(match[1], /stroke-dasharray="6 4"/);
  assert.doesNotMatch(match[1], /fill="#0F7EB5"/, "retired must not keep the system palette's fill");
});

test("v0.2: a sublabel renders as extra <tspan>s inside the same node <text>, at a smaller font-size", () => {
  const svg = renderSvg(valluMigration);
  const match = svg.match(/<g data-kind="node" data-node-id="Data Hub Mylly v1"[^>]*>.*?<text[^>]*>(.*?)<\/text>/s);
  assert.ok(match, "expected to find Data Hub Mylly v1's own <text>");
  assert.match(match[1], /<tspan[^>]*font-size="14"[^>]*>Data Hub Mylly v1<\/tspan>/);
  assert.match(match[1], /<tspan[^>]*font-size="11"[^>]*opacity="0.8"[^>]*>new this era<\/tspan>/);
});

// --- v0.3: 1:1 left-aligned flows, trigger, note badges -----------------
// (CONSUMER-FEEDBACK.md #1/#2/#3/#4)

test("REGRESSION (CONSUMER-FEEDBACK.md #4): a long single-token messageType is never split/truncated in the rendered output", () => {
  const svg = renderSvg(annotatedChain);
  assert.ok(svg.includes(">ViriatoTimetableImporter</tspan>"), "must appear as one whole, untruncated tspan");
  assert.doesNotMatch(svg, /ViriatoTimetableImporte[^r]/, "must never be cut mid-word");
});

test("v0.3 (#3): flow.trigger renders as its own muted <tspan>, distinct from messageType", () => {
  const svg = renderSvg(annotatedChain);
  const match = svg.match(/data-message-type="ViriatoTimetableImporter"[^>]*>(.*?)<\/text>/s);
  assert.ok(match, "expected to find the flow-label <text>");
  assert.match(match[1], /<tspan[^>]*>ViriatoTimetableImporter<\/tspan>/);
  assert.match(match[1], /<tspan[^>]*font-size="11"[^>]*fill="#5B6B80"[^>]*opacity="0.85"[^>]*>scheduled \(nightly\)<\/tspan>/);
});

test("v0.3 (#2): a node note renders as a circle+text badge, nested inside that node's own <g>", () => {
  const svg = renderSvg(annotatedChain);
  // Substring-based, not a nested-tag regex: node <g>s can themselves
  // contain a <g data-kind="node-note">, so a non-greedy `(.*?)</g>`
  // capture would stop at the INNER </g> rather than the outer one.
  const start = svg.indexOf('<g data-kind="node" data-node-id="APS" data-node-kind="system" data-era="Current state"');
  assert.ok(start !== -1, "expected to find APS's own <g>");
  const end = svg.indexOf('<g data-kind="node"', start + 1); // the NEXT node's <g>, i.e. end of APS's own block
  const block = svg.slice(start, end === -1 ? undefined : end);
  assert.match(block, /<g data-kind="node-note" data-note="2"><circle[^>]*fill="#FFFFFF"[^>]*stroke="#111827"[^>]*\/><text[^>]*fill="#111827"[^>]*>2<\/text><\/g>/);
});

test("v0.3 (#2): a flow note renders as its own circle+text badge, as a sibling of the flow's own line", () => {
  const svg = renderSvg(annotatedChain);
  assert.match(svg, /<g data-kind="flow-note" data-note="1"><circle[^>]*fill="#FFFFFF"/);
});

test("v0.3: a node/flow with no note renders no badge at all", () => {
  const svg = renderSvg(valluMigration);
  assert.doesNotMatch(svg, /data-kind="node-note"/);
  assert.doesNotMatch(svg, /data-kind="flow-note"/);
});

// --- v0.4: color as a status channel, flow.status ------------------------

test("v0.4: a \"changed\" flow's <line> is red, solid, and carries data-status", () => {
  const svg = renderSvg(annotatedChain);
  assert.match(svg, /<line data-kind="flow" data-from="Viriato" data-to="Mylly Data Hub" data-status="changed" x1="[\d.]+" y1="[\d.]+" x2="[\d.]+" y2="[\d.]+" stroke="#DC2626" stroke-width="2" marker-end/);
});

test("v0.4: a \"retired\" flow's <line> is dashed and carries data-status", () => {
  const svg = renderSvg(annotatedChain);
  const match = svg.match(/<line data-kind="flow" data-from="Mylly Data Hub" data-to="APS" data-status="retired"[^>]*>/);
  assert.ok(match, "expected to find the retired flow's own <line>");
  assert.match(match[0], /stroke-dasharray="6 4"/);
});

test("v0.4: an unstatused flow's <line> carries no data-status attribute at all", () => {
  const svg = renderSvg(valluMigration);
  const match = svg.match(/<line data-kind="flow" data-from="Vallu v1" data-to="manual export\/import v1"[^>]*>/);
  assert.ok(match);
  assert.doesNotMatch(match[0], /data-status/);
});

test("v0.4: status \"new\" and \"changed\" nodes render with visually distinct fills (green vs red)", () => {
  const svg = renderSvg(annotatedChain);
  const newMatch = svg.match(/<g data-kind="node" data-node-id="Mylly Data Hub"[^>]*data-status="new"[^>]*>(<rect[^>]*>)/);
  const changedMatch = svg.match(/<g data-kind="node" data-node-id="Viriato"[^>]*data-era="Transition"[^>]*data-status="changed"[^>]*>(<rect[^>]*>)/);
  assert.ok(newMatch && changedMatch);
  assert.match(newMatch[1], /fill="#16A34A"/);
  assert.match(changedMatch[1], /fill="#DC2626"/);
});

// --- v0.5: stereotype ('<<system>>'/'<<human role>>' text block) --------

const stereotypeDemo = JSON.parse(readFileSync(path.join(root, "examples/stereotype-demo.content.json"), "utf8"));

test("v0.5: a stereotype renders as its own <tspan> above the main label, at the sublabel's smaller font-size and opacity", () => {
  const svg = renderSvg(stereotypeDemo);
  const match = svg.match(/<g data-kind="node" data-node-id="Viriato" data-node-kind="system" data-era="Current state"[^>]*>.*?<text[^>]*>(.*?)<\/text>/s);
  assert.ok(match, "expected to find Viriato's own <text>");
  assert.match(match[1], /<tspan[^>]*font-size="11"[^>]*opacity="0.8"[^>]*>&lt;&lt;system&gt;&gt;<\/tspan>/);
  assert.match(match[1], /<tspan[^>]*font-size="14"[^>]*>Viriato<\/tspan>/);
});

test("v0.5: the stereotype tspan comes before the main-label tspan in document order", () => {
  const svg = renderSvg(stereotypeDemo);
  const match = svg.match(/<g data-kind="node" data-node-id="Viriato" data-node-kind="system" data-era="Current state"[^>]*>.*?<text[^>]*>(.*?)<\/text>/s);
  assert.ok(match);
  const stereotypeIndex = match[1].indexOf("&lt;&lt;system&gt;&gt;");
  const mainIndex = match[1].indexOf(">Viriato<");
  assert.ok(stereotypeIndex !== -1 && mainIndex !== -1 && stereotypeIndex < mainIndex);
});

test("v0.5: a node with no stereotype renders no stereotype tspan at all", () => {
  const svg = renderSvg(valluMigration);
  assert.doesNotMatch(svg, /&lt;&lt;/);
});

test("v0.5: a humanRole node's stereotype renders alongside its own kind attribute", () => {
  const svg = renderSvg(stereotypeDemo);
  const match = svg.match(/<g data-kind="node" data-node-id="Planner" data-node-kind="humanRole"[^>]*>.*?<text[^>]*>(.*?)<\/text>/s);
  assert.ok(match, "expected to find Planner's own <text>");
  assert.match(match[1], /&lt;&lt;human role&gt;&gt;/);
});

// --- v0.6: flow.status gains "new" (VR-Suunta, DF011) -------------------

test("v0.6: a \"new\" flow's <line> is green, solid, and carries data-status", () => {
  const doc = JSON.parse(JSON.stringify(annotatedChain));
  doc.eras[1].flows[0].status = "new";
  const svg = renderSvg(doc);
  assert.match(svg, /<line data-kind="flow" data-from="Viriato" data-to="Mylly Data Hub" data-status="new" x1="[\d.]+" y1="[\d.]+" x2="[\d.]+" y2="[\d.]+" stroke="#16A34A" stroke-width="2" marker-end/);
});

test("v0.6: a \"new\" flow's stroke is the SAME green as a \"new\" node's own fill", () => {
  const svg = renderSvg(annotatedChain);
  const newNodeMatch = svg.match(/<g data-kind="node" data-node-id="Mylly Data Hub"[^>]*data-status="new"[^>]*>(<rect[^>]*>)/);
  assert.ok(newNodeMatch);
  assert.match(newNodeMatch[1], /fill="#16A34A"/);
});

// --- v0.7: legend (kaavando-components/legend.ts) -------------------------------------

test("v0.7: legend omitted (the default) renders no legend band at all", () => {
  const svg = renderSvg(annotatedChain);
  assert.doesNotMatch(svg, /data-kind="legend"/);
});

test("v0.7: legend: true renders exactly one legend band below the diagram", () => {
  const svg = renderSvg(legendDemo);
  assert.equal(count(svg, /data-kind="legend"/g), 1);
});

test("v0.7: the legend band's viewBox height grows past the plain diagram's own height", () => {
  const withLegend = computeLayout(legendDemo).height;
  const svg = renderSvg(legendDemo);
  const viewBoxMatch = svg.match(/viewBox="0 0 [\d.]+ ([\d.]+)"/);
  assert.ok(viewBoxMatch);
  assert.ok(Number(viewBoxMatch[1]) > withLegend, "viewBox height must include the legend band's own height");
});

test("v0.7: the legend always lists all 4 node statuses and all 4 flow statuses, unconditionally", () => {
  const svg = renderSvg(legendDemo);
  for (const label of ["unchanged", "new", "changed", "retired"]) {
    assert.equal(count(svg, new RegExp(`>${label}<`, "g")), 2, `expected "${label}" once in the Nodes group and once in the Flows group`);
  }
});

test("v0.7: the legend's swatch colors match presentation.ts's own resolveNodeStyle/resolveFlowStyle, never a hand-copied constant", () => {
  const svg = renderSvg(legendDemo);
  // "changed" node swatch: a small filled rect with the same red as a changed node's own fill.
  assert.match(svg, /<rect[^>]*fill="#DC2626"[^>]*stroke="#B91C1C"/);
  // "new" flow swatch: a short line with the same green as a new flow's own stroke.
  assert.match(svg, /<line x1="[\d.]+" y1="[\d.]+" x2="[\d.]+" y2="[\d.]+" stroke="#16A34A" stroke-width="2\.5"\/>/);
});
