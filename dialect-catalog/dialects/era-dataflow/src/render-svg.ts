// Milestone 6 (SVG-CONTRACT.md): emits the closed SVG subset defined there.
// Production code - reuses layout.ts and presentation.ts (paired-partition-
// map/src/render-svg.ts's own precedent: only src/svg-observer.js, which
// this dialect doesn't have yet (CONTRACT.md §0), needs to stay independent
// per hard constraint #9).
//
// Imports FONT_STYLE_TAG (a precomputed string constant), never kaavando-components/
// embed-font.ts's interFontFaceStyleTag() directly - that function reads a
// .woff2 file via node:fs at call time, which a browser cannot do. This
// keeps this module's entire import graph node:fs/ajv-free, which is what
// makes browser/embed.ts bundlable into a plain <script> - see
// tools/build-font-style.mjs and browser/README.md.
import { computeLayout, SUBLABEL_GAP, TRIGGER_GAP, NODE_BADGE_RADIUS, FLOW_BADGE_RADIUS, BADGE_FONT_SIZE, HEADER_FONT_SIZE } from "./layout.ts";
import { FONT_STYLE_TAG } from "./font-style.generated.ts";
import { FLOW_STROKE, FLOW_LABEL_COLOR, ERA_HEADER_COLOR, SUBLABEL_OPACITY, TRIGGER_COLOR, TRIGGER_OPACITY, BADGE_FILL, BADGE_BORDER, BADGE_LABEL, eraBandColor, resolveNodeStyle, resolveFlowStyle } from "./presentation.ts";
import { LINE_HEIGHT_EM } from "../../../../kaavando-components/text-layout.ts";
import { renderLegend } from "../../../../kaavando-components/legend.ts";
import type { LegendGroup } from "../../../../kaavando-components/legend.ts";
import type { ContentDoc, NodeStatus, FlowStatus } from "./content-model.ts";
import type { NodeBox, FlowLine, EraBand, EraTransition, Badge } from "./layout.ts";

const ARROWHEAD_ID = "era-dataflow-arrowhead";
// v0.7 (visual polish, found by looking at a rendered legend and it reading
// as cramped against the diagram above it): a fixed gap between the last
// era band's own bottom edge and the legend band's own top edge, so the two
// read as separate things rather than the legend looking like an extra,
// oddly-styled row of the diagram itself.
const LEGEND_TOP_GAP = 16;

function esc(value: unknown): string {
  return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function n(value: number): number {
  return Math.round(value * 1000) / 1000;
}

// Vertically centers a multi-line block of tspans around `centerY`, one
// <tspan> per already-wrapped line (kaavando-components/text-area.ts did the wrapping;
// this only positions the result) - same "first line offset up by half the
// remaining lines, then dy per subsequent line" approach as
// `jsviz/src/renderer.ts`'s own buildLabel().
function tspans(lines: string[], x: number, centerY: number, fontSize: number): string {
  const lineHeight = fontSize * LINE_HEIGHT_EM;
  const firstY = centerY - ((lines.length - 1) * lineHeight) / 2;
  return lines.map((line, i) => `<tspan x="${n(x)}" y="${n(firstY + i * lineHeight)}">${esc(line)}</tspan>`).join("");
}

function renderBand(band: EraBand): string {
  const fill = eraBandColor(band.colorIndex);
  return [
    `<rect data-kind="era-band" data-era="${esc(band.era)}" x="${n(band.x)}" y="${n(band.y)}" width="${n(band.width)}" height="${n(band.height)}" fill="${fill}"/>`,
    `<text data-kind="era-header" x="${n(band.headerX)}" y="${n(band.headerY)}" text-anchor="middle" dominant-baseline="middle" font-family="Inter, sans-serif" font-size="${HEADER_FONT_SIZE}" font-weight="700" fill="${ERA_HEADER_COLOR}">${esc(band.era)}</text>`
  ].join("");
}

function renderTransition(t: EraTransition): string {
  const x1 = t.x - t.halfLength, x2 = t.x + t.halfLength;
  return `<line data-kind="era-transition" x1="${n(x1)}" y1="${n(t.y)}" x2="${n(x2)}" y2="${n(t.y)}" stroke="${FLOW_STROKE}" stroke-width="2" marker-end="url(#${ARROWHEAD_ID})"/>`;
}

// v0.3: renders a shared circular badge shape for both node and flow notes
// (CONSUMER-FEEDBACK.md #2) - one fixed white-fill/black-border/black-text
// treatment (presentation.ts's own reasoning for not making this an
// author choice).
function renderBadge(badge: Badge, radius: number, kind: string): string {
  return `<g data-kind="${kind}" data-note="${esc(badge.text)}">` +
    `<circle cx="${n(badge.x)}" cy="${n(badge.y)}" r="${radius}" fill="${BADGE_FILL}" stroke="${BADGE_BORDER}" stroke-width="1.5"/>` +
    `<text x="${n(badge.x)}" y="${n(badge.y)}" text-anchor="middle" dominant-baseline="middle" font-family="Inter, sans-serif" font-size="${BADGE_FONT_SIZE}" font-weight="700" fill="${BADGE_LABEL}">${esc(badge.text)}</text>` +
    `</g>`;
}

// v0.3: a flow's label is messageType (main line(s)) plus an optional,
// smaller/muted trigger block beneath it (CONSUMER-FEEDBACK.md #3) - both
// vertically centered together around the label's own y, same "stack two
// blocks, center the pair" approach as a node's own label/sublabel.
function renderFlowLabel(label: FlowLine["label"]): string {
  const messageLineHeight = label.fontSize * LINE_HEIGHT_EM;
  const triggerLineHeight = label.triggerFontSize * LINE_HEIGHT_EM;
  const messageHeight = label.messageLines.length * messageLineHeight;
  const triggerHeight = label.triggerLines.length ? TRIGGER_GAP + label.triggerLines.length * triggerLineHeight : 0;
  const topY = label.y - (messageHeight + triggerHeight) / 2;

  const messageTspans = label.messageLines.map((line, i) =>
    `<tspan x="${n(label.x)}" y="${n(topY + messageLineHeight * (i + 0.5))}">${esc(line)}</tspan>`
  ).join("");

  let triggerTspans = "";
  if (label.triggerLines.length) {
    const triggerTop = topY + messageHeight + TRIGGER_GAP;
    triggerTspans = label.triggerLines.map((line, i) =>
      `<tspan x="${n(label.x)}" y="${n(triggerTop + triggerLineHeight * (i + 0.5))}" font-size="${label.triggerFontSize}" fill="${TRIGGER_COLOR}" opacity="${TRIGGER_OPACITY}">${esc(line)}</tspan>`
    ).join("");
  }

  return `<text data-kind="flow-label" data-message-type="${esc(label.messageLines.join(" "))}" text-anchor="${label.anchor}" font-family="Inter, sans-serif" fill="${FLOW_LABEL_COLOR}" font-size="${label.fontSize}">${messageTspans}${triggerTspans}</text>`;
}

function renderFlow(flow: FlowLine): string {
  const s = flow.style;
  const dash = s.dashed ? ' stroke-dasharray="6 4"' : "";
  const statusAttr = flow.status ? ` data-status="${esc(flow.status)}"` : "";
  const line = `<line data-kind="flow" data-from="${esc(flow.from)}" data-to="${esc(flow.to)}"${statusAttr} x1="${n(flow.x1)}" y1="${n(flow.y1)}" x2="${n(flow.x2)}" y2="${n(flow.y2)}" stroke="${s.stroke}" stroke-width="2"${dash} marker-end="url(#${ARROWHEAD_ID})"/>`;
  const text = renderFlowLabel(flow.label);
  const badge = flow.note ? renderBadge(flow.note, FLOW_BADGE_RADIUS, "flow-note") : "";
  return line + text + badge;
}

// v0.2, extended v0.5: a node's own label is an optional, smaller/muted
// STEREOTYPE block (node.stereotypeLines - v0.5, CONTRACT.md §0.5) stacked
// ABOVE a main line (node.lines), plus an optional, smaller/muted sublabel
// block (node.sublabelLines) stacked BENEATH it - all three blocks
// vertically centered together within the box, each tspan carrying its own
// font-size/fill since the blocks differ in both (SVG tspans support
// per-tspan overrides, so this stays one <text> element rather than three -
// SVG-CONTRACT.md's own node shape). Stereotype and sublabel share the same
// font size and the same gap constant (SUBLABEL_GAP) - see layout.ts's own
// reasoning for not giving stereotype a second, nearly-identical constant
// pair.
function renderNodeLabel(node: NodeBox): string {
  const cx = node.x + node.width / 2, cy = node.y + node.height / 2;
  const stereotypeLineHeight = node.stereotypeFontSize * LINE_HEIGHT_EM;
  const mainLineHeight = node.fontSize * LINE_HEIGHT_EM;
  const subLineHeight = node.sublabelFontSize * LINE_HEIGHT_EM;
  const stereotypeHeight = node.stereotypeLines.length ? node.stereotypeLines.length * stereotypeLineHeight + SUBLABEL_GAP : 0;
  const mainHeight = node.lines.length * mainLineHeight;
  const subHeight = node.sublabelLines.length ? SUBLABEL_GAP + node.sublabelLines.length * subLineHeight : 0;
  const topY = cy - (stereotypeHeight + mainHeight + subHeight) / 2;

  let stereotypeTspans = "";
  if (node.stereotypeLines.length) {
    stereotypeTspans = node.stereotypeLines.map((line, i) =>
      `<tspan x="${n(cx)}" y="${n(topY + stereotypeLineHeight * (i + 0.5))}" font-size="${node.stereotypeFontSize}" font-weight="500" fill="${node.style.label}" opacity="${SUBLABEL_OPACITY}">${esc(line)}</tspan>`
    ).join("");
  }

  const mainTop = topY + stereotypeHeight;
  const mainTspans = node.lines.map((line, i) =>
    `<tspan x="${n(cx)}" y="${n(mainTop + mainLineHeight * (i + 0.5))}" font-size="${node.fontSize}" font-weight="600" fill="${node.style.label}">${esc(line)}</tspan>`
  ).join("");

  let subTspans = "";
  if (node.sublabelLines.length) {
    const subTop = mainTop + mainHeight + SUBLABEL_GAP;
    subTspans = node.sublabelLines.map((line, i) =>
      `<tspan x="${n(cx)}" y="${n(subTop + subLineHeight * (i + 0.5))}" font-size="${node.sublabelFontSize}" font-weight="500" fill="${node.style.label}" opacity="${SUBLABEL_OPACITY}">${esc(line)}</tspan>`
    ).join("");
  }

  return `<text text-anchor="middle" dominant-baseline="middle" font-family="Inter, sans-serif">${stereotypeTspans}${mainTspans}${subTspans}</text>`;
}

function renderNode(node: NodeBox): string {
  const s = node.style;
  const dash = s.dashed ? ' stroke-dasharray="6 4"' : "";
  const rect = `<rect x="${n(node.x)}" y="${n(node.y)}" width="${n(node.width)}" height="${n(node.height)}" rx="8" fill="${s.fill}" stroke="${s.border}" stroke-width="${s.strokeWidth}"${dash}/>`;
  const text = renderNodeLabel(node);
  const badge = node.note ? renderBadge(node.note, NODE_BADGE_RADIUS, "node-note") : "";
  const trackAttr = node.track ? ` data-track="${esc(node.track)}"` : "";
  const statusAttr = node.status ? ` data-status="${esc(node.status)}"` : "";
  return `<g data-kind="node" data-node-id="${esc(node.id)}" data-node-kind="${node.kind}" data-era="${esc(node.era)}"${trackAttr}${statusAttr}>${rect}${text}${badge}</g>`;
}

// v0.7 (CONTRACT.md §0.7): the legend band always lists all 4 node
// statuses and all 4 flow statuses, unconditionally - not filtered down to
// only what this particular document happens to use (the designer's own
// explicit call, so the legend reads identically across every diagram).
// Colors come from `resolveNodeStyle`/`resolveFlowStyle` themselves, never
// hand-copied, so the legend can never drift out of sync with §5's own
// palette table.
const NODE_STATUS_LEGEND: Array<{ status: NodeStatus | undefined; label: string }> = [
  { status: undefined, label: "unchanged" },
  { status: "new", label: "new" },
  { status: "changed", label: "changed" },
  { status: "retired", label: "retired" }
];
const FLOW_STATUS_LEGEND: Array<{ status: FlowStatus | undefined; label: string }> = [
  { status: undefined, label: "unchanged" },
  { status: "new", label: "new" },
  { status: "changed", label: "changed" },
  { status: "retired", label: "retired" }
];

function buildLegendGroups(): LegendGroup[] {
  return [
    {
      heading: "Nodes",
      entries: NODE_STATUS_LEGEND.map(({ status, label }) => {
        const s = resolveNodeStyle(status);
        return { kind: "box" as const, label, fill: s.fill, border: s.border, dashed: s.dashed };
      })
    },
    {
      heading: "Flows",
      entries: FLOW_STATUS_LEGEND.map(({ status, label }) => {
        const s = resolveFlowStyle(status);
        return { kind: "line" as const, label, stroke: s.stroke, dashed: s.dashed };
      })
    }
  ];
}

export function renderSvg(doc: ContentDoc): string {
  const layout = computeLayout(doc);

  const defs = `<defs><marker id="${ARROWHEAD_ID}" markerWidth="9" markerHeight="9" refX="9" refY="4.5" orient="auto" markerUnits="strokeWidth"><path d="M0,0 L9,4.5 L0,9 z" fill="context-stroke"/></marker></defs>`;
  const bands = layout.bands.map(renderBand).join("");
  const transitions = layout.transitions.map(renderTransition).join("");
  const flows = layout.flows.map(renderFlow).join("");
  const nodes = layout.nodes.map(renderNode).join("");
  const ariaLabel = doc.title ? ` aria-label="${esc(doc.title)}"` : "";

  let legend = "";
  let height = layout.height;
  if (doc.legend) {
    const result = renderLegend(buildLegendGroups(), { x: 0, y: layout.height + LEGEND_TOP_GAP, width: layout.width });
    legend = result.svg;
    height += LEGEND_TOP_GAP + result.height;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n(layout.width)} ${n(height)}" role="img"${ariaLabel}>` +
    FONT_STYLE_TAG +
    defs + bands + transitions + flows + nodes + legend +
    `</svg>`;
}
