// Milestone 6: emits this dialect's own verified SVG subset (SVG-CONTRACT.md).
// Reuses kaavando-components/presentation.ts and kaavando-components/embed-font.ts directly - same
// font, same style-resolution mechanism as paired-partition-map, since both
// are genuinely dialect-agnostic (see those modules' own headers).
// src/svg-observer.ts deliberately does NOT import anything from here
// (hard constraint #9), same as paired-partition-map's own observer.
import { computeLayout } from "./layout.ts";
import { computedPropertiesFor, resolveValue } from "../../../../kaavando-components/presentation.ts";
import { resolveLength, DEFAULT_FONT_SIZE, LINE_HEIGHT_EM } from "./measure.ts";
import { interFontFaceStyleTag } from "../../../../kaavando-components/embed-font.ts";
import type { ContentDoc } from "./content-model.ts";
import type { Layout, LayoutProfile, Box, HeaderIcon, PlacedLabel, IconLabelPlacedBox, Embeds } from "./layout.ts";
import type { PresentationDoc } from "../../../../kaavando-components/presentation.ts";

interface Typography { family: string; size: number; color: string }

function esc(value: unknown): string {
  return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function n(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function resolveTypography(presentation: PresentationDoc | null | undefined): Typography {
  const tokens = presentation?.tokens ?? {};
  const family = presentation?.typography?.family ?? "sans-serif";
  const size = presentation?.typography ? resolveLength(presentation.typography.size, tokens, DEFAULT_FONT_SIZE) : DEFAULT_FONT_SIZE;
  const color = presentation?.typography ? (resolveValue(presentation.typography.color, tokens) ?? "#232f3e") : "#232f3e";
  return { family, size, color };
}

function toSvgPaint(value: string): string {
  // Same fix as paired-partition-map/src/render-svg.ts's toSvgPaint - see
  // that function's own comment for the full "transparent vs none" story.
  return value === "transparent" ? "none" : value;
}

function paintAttrs(selectorKind: string, variant: string | null | undefined, presentation: PresentationDoc | null | undefined): string {
  const props = computedPropertiesFor(selectorKind, variant, presentation);
  const fill = toSvgPaint(props.fill ?? "none");
  const stroke = toSvgPaint(props.borderColor ?? "none");
  const strokeWidth = props.borderWidth ?? "1px";
  const dash = props.borderStyle === "dashed" ? ' stroke-dasharray="6 4"' : "";
  return `fill="${esc(fill)}" stroke="${esc(stroke)}" stroke-width="${esc(strokeWidth)}"${dash}`;
}

function rectTag(box: Box, kind: string, variant: string | null | undefined, styleAttrs: string): string {
  const variantAttr = variant ? ` data-variant="${esc(variant)}"` : "";
  return `<rect id="${esc(box.id)}" data-kind="${esc(kind)}"${variantAttr} x="${n(box.x)}" y="${n(box.y)}" width="${n(box.width)}" height="${n(box.height)}" ${styleAttrs} />`;
}

// Same text-before-edge/tspan approach as paired-partition-map/src/
// render-svg.ts's textTag - see that function's own comment for the full
// dominant-baseline story (text-before-edge, not the misleadingly-named
// "hanging").
function textTag(id: string, kind: string, variant: string | null | undefined, labelBox: { x: number; y: number; width: number; height: number }, lines: string[], typography: Typography): string {
  const variantAttr = variant ? ` data-variant="${esc(variant)}"` : "";
  const tspans = lines
    .map((line, i) => `<tspan x="${n(labelBox.x)}" dy="${i === 0 ? "0" : `${LINE_HEIGHT_EM}em`}">${esc(line)}</tspan>`)
    .join("");
  return `<text id="${esc(id)}" data-kind="${esc(kind)}"${variantAttr} data-width="${n(labelBox.width)}" data-height="${n(labelBox.height)}" x="${n(labelBox.x)}" y="${n(labelBox.y)}" dominant-baseline="text-before-edge" text-anchor="start" font-family="${esc(typography.family)}" font-size="${n(typography.size)}" fill="${esc(typography.color)}">${tspans}</text>`;
}

// Wraps an icon+label pair in a plain <g>, same reasoning (and same
// mechanism) as paired-partition-map/src/render-svg.ts's own groupTag -
// see that function's own header for the full "why" (SVG-editor
// selectability, raised directly by the designer).
function groupTag(kind: string, id: string, children: string[]): string {
  return `<g id="${esc(id)}" data-kind="${esc(kind)}">${children.join("")}</g>`;
}

// Renders a domain-header icon (no label of its own - see layout.ts's
// headerIcon/headerLabel, kept as two independent boxes since the header
// label's OWN x depends on whether an icon exists at all, computed once in
// layout.ts rather than re-derived here) or a slice resource (icon +
// optional label, layout.ts's placeIconLabelBox()) - box.headerIcon is
// always present for the latter (2026-08-17: no non-IconLabelBlock
// fallback), so a plain box with no .headerIcon (the domain-icon case) is
// rendered as its own bare rect instead.
function renderResource(box: HeaderIcon | IconLabelPlacedBox, kind: string, presentation: PresentationDoc | null | undefined, typography: Typography, elements: string[]): void {
  if (!("headerIcon" in box)) {
    elements.push(rectTag(box, kind, box.id, paintAttrs("resource", box.id, presentation)));
    return;
  }
  const icon = rectTag(box.headerIcon, kind, box.id, paintAttrs("resource", box.id, presentation));
  if (!box.labelBox) {
    elements.push(icon);
    return;
  }
  const lines = box.labelBox.lines ?? [box.labelBox.text ?? ""];
  const label = textTag(`${box.id}-label`, "resource-label", box.id, box.labelBox, lines, typography);
  elements.push(groupTag(kind, `${box.id}-group`, [icon, label]));
}

// CONTRACT.md §4: an embedded diagram is inlined as a positioned nested
// <svg x=".." y=".."> - its own width/height/viewBox/content untouched, no
// transform attribute (SVG-CONTRACT.md §3, same "no transforms" rule
// paired-partition-map's own SVG-CONTRACT.md §3 already established).
// The embedded SVG's own root <svg> never has an id/data-kind (its own
// SVG-CONTRACT.md doesn't require the root to carry one - only rect/text
// elements do) - domain-slices adds both here, since IT needs to address
// this element as one scene member (SVG-CONTRACT.md §5's `slice-embedded`),
// even though it never looks at what's inside.
function positionEmbeddedSvg(svgString: string, id: string, x: number, y: number): string {
  if (!/^<svg\s/.test(svgString)) throw new Error("embedded svg must start with a <svg ...> root element");
  return svgString.replace(/^<svg\s/, `<svg id="${esc(id)}" data-kind="slice-embedded" x="${n(x)}" y="${n(y)}" `);
}

export function renderSVGFromLayout(layout: Layout, presentation: PresentationDoc | null | undefined): string {
  const typography = resolveTypography(presentation);
  const elements: string[] = [];

  // CONTRACT.md §7: unlike paired-partition-map's own domain (deliberately
  // undrawn), THIS dialect's whole purpose is the visible outer frame.
  elements.push(rectTag(layout.domain, "domain", null, paintAttrs("domain", null, presentation)));

  if (layout.headerIcon) renderResource(layout.headerIcon, "domain-icon", presentation, typography, elements);
  if (layout.headerLabel) {
    elements.push(textTag("domain-label", "domain-label", null, layout.headerLabel, [layout.headerLabel.text ?? ""], typography));
  }

  for (const slice of layout.slices) {
    if (slice.kind === "slice-resources") {
      for (const resource of slice.resources) renderResource(resource, "resource", presentation, typography, elements);
    } else {
      elements.push(positionEmbeddedSvg(slice.svg, slice.id, slice.x, slice.y));
    }
  }

  const w = n(layout.domain.width);
  const h = n(layout.domain.height);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">\n${interFontFaceStyleTag()}\n${elements.join("\n")}\n</svg>\n`;
}

export function renderSVG(content: ContentDoc, layoutProfile: LayoutProfile, presentation: PresentationDoc | null | undefined, options?: { embeds?: Embeds }): string {
  const layout = computeLayout(content, layoutProfile, presentation, options);
  return renderSVGFromLayout(layout, presentation);
}
