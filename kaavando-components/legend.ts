// Dialect-agnostic legend band: a horizontal strip of grouped swatch+label
// entries explaining what a color or line style means (e.g. era-dataflow's
// status palette - CONTRACT.md §0.6, the first caller). Any dialect whose
// presentation encodes meaning in color/stroke needs some version of this
// same "here's what the colors mean" footer; this lives in shared/ rather
// than inside one dialect's own render-svg.ts so the next dialect that
// needs it composes this instead of re-deriving swatch/wrap/row-packing
// logic from scratch (brief §1: "a library dialects compose from").
//
// Two swatch shapes only, matching the two things a dialect's palette ever
// colors: a filled area (a node/box - "box") or a stroked line (a flow/
// edge - "line"). Deliberately no icon/pattern swatch third kind - no
// dialect has needed one yet (hard constraint #15).
//
// Dependency-free (only shared/text-layout.ts's real font-metric text
// measurement, itself dependency-free) so this stays importable from a
// browser-embeddable bundle the same way era-dataflow's own render-svg.ts
// is (see that dialect's own header comment on why that matters).
import { measureTextWidth, LINE_HEIGHT_EM } from "./text-layout.ts";

export interface LegendBoxEntry {
  kind: "box";
  label: string;
  fill: string;
  border: string;
  dashed?: boolean;
}

export interface LegendLineEntry {
  kind: "line";
  label: string;
  stroke: string;
  dashed?: boolean;
}

export type LegendEntry = LegendBoxEntry | LegendLineEntry;

export interface LegendGroup {
  heading: string;
  entries: LegendEntry[];
}

export interface LegendOptions {
  x: number;
  y: number;
  width: number;
  fontFamily?: string;
  headingFontSize?: number;
  labelFontSize?: number;
  headingColor?: string;
  labelColor?: string;
  background?: string;
  border?: string;
  padding?: number;
  swatchSize?: number;
  entryGap?: number;
  rowGap?: number;
  groupGap?: number;
}

export interface LegendResult {
  height: number;
  svg: string;
}

const DEFAULTS = {
  fontFamily: "Inter, sans-serif",
  headingFontSize: 13,
  labelFontSize: 13,
  headingColor: "#1F2937",
  labelColor: "#1F2937",
  background: "#F3F4F6",
  border: "#D1D5DB",
  padding: 16,
  swatchSize: 20,
  entryGap: 20,
  rowGap: 12,
  groupGap: 8
};

function esc(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function n(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function renderSwatch(entry: LegendEntry, cx: number, cy: number, size: number): string {
  const dash = entry.dashed ? ' stroke-dasharray="6 4"' : "";
  if (entry.kind === "box") {
    const h = size * 0.7;
    return `<rect x="${n(cx - size / 2)}" y="${n(cy - h / 2)}" width="${n(size)}" height="${n(h)}" rx="4" fill="${entry.fill}" stroke="${entry.border}" stroke-width="1.5"${dash}/>`;
  }
  return `<line x1="${n(cx - size / 2)}" y1="${n(cy)}" x2="${n(cx + size / 2)}" y2="${n(cy)}" stroke="${entry.stroke}" stroke-width="2.5"${dash}/>`;
}

// Packs a group's own entries left to right, wrapping to a new row when the
// next entry would cross `maxX` - same flow-wrap approach as CSS's own
// inline-block flow, done by hand since this has to emit plain SVG.
function packEntries(entries: LegendEntry[], startX: number, startY: number, maxX: number, o: typeof DEFAULTS): { svg: string; bottom: number } {
  let x = startX;
  let y = startY;
  let svg = "";
  for (const entry of entries) {
    const labelWidth = measureTextWidth(entry.label, o.labelFontSize);
    const entryWidth = o.swatchSize + 8 + labelWidth;
    if (x > startX && x + entryWidth > maxX) {
      x = startX;
      y += o.swatchSize + o.rowGap;
    }
    const cy = y + o.swatchSize / 2;
    svg += renderSwatch(entry, x + o.swatchSize / 2, cy, o.swatchSize);
    svg += `<text x="${n(x + o.swatchSize + 8)}" y="${n(cy)}" dominant-baseline="middle" font-family="${o.fontFamily}" font-size="${o.labelFontSize}" fill="${o.labelColor}">${esc(entry.label)}</text>`;
    x += entryWidth + o.entryGap;
  }
  return { svg, bottom: y + o.swatchSize };
}

// Renders a full legend band (optionally several groups, e.g. "Nodes" and
// "Flows") starting at (x, y) and no wider than `width`, returning both the
// SVG fragment and the total height consumed - the caller (a dialect's own
// render-svg.ts) is responsible for extending its own viewBox/background
// by that height and splicing the fragment in before `</svg>`; this
// function draws only the band's own background rect and content, not the
// rest of the diagram.
export function renderLegend(groups: LegendGroup[], options: LegendOptions): LegendResult {
  const o = { ...DEFAULTS, ...options };
  const innerX = o.x + o.padding;
  const maxX = o.x + o.width - o.padding;
  const headingLineHeight = o.headingFontSize * LINE_HEIGHT_EM;

  let y = o.y + o.padding;
  let content = "";
  for (let i = 0; i < groups.length; i++) {
    const group = groups[i]!;
    content += `<text x="${n(innerX)}" y="${n(y + headingLineHeight * 0.75)}" font-family="${o.fontFamily}" font-size="${o.headingFontSize}" font-weight="700" fill="${o.headingColor}">${esc(group.heading)}</text>`;
    y += headingLineHeight + o.rowGap;
    const packed = packEntries(group.entries, innerX, y, maxX, o);
    content += packed.svg;
    y = packed.bottom;
    if (i < groups.length - 1) y += o.groupGap;
  }
  y += o.padding;

  const height = y - o.y;
  const bg = `<rect data-kind="legend" x="${n(o.x)}" y="${n(o.y)}" width="${n(o.width)}" height="${n(height)}" fill="${o.background}" stroke="${o.border}" stroke-width="1"/>`;
  return { height, svg: bg + content };
}
