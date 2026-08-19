// Milestone 6: emits the verified SVG subset defined in SVG-CONTRACT.md.
// This is production code - it is allowed to (and does) reuse layout.js and
// presentation.js. src/svg-observer.js, which reads this module's output
// back, deliberately does NOT import anything from here (hard constraint
// #9): a bug shared between renderer and observer must not be able to
// validate itself.
import { computeLayout } from "./layout.ts";
import { computedPropertiesFor, resolveValue } from "../../../../kaavando-components/presentation.ts";
import { resolveLength, DEFAULT_FONT_SIZE, LINE_HEIGHT_EM } from "./measure.ts";
import { interFontFaceStyleTag } from "../../../../kaavando-components/embed-font.ts";
import type { ContentDoc } from "./content-model.ts";
import type { Layout, LayoutProfile, Box, HeaderIcon, PlacedLabel, IconLabelPlacedBox, EdgeAttachmentBox } from "./layout.ts";
import type { PresentationDoc } from "../../../../kaavando-components/presentation.ts";

interface Typography { family: string; size: number; color: string }

function esc(value: unknown): string {
  return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function n(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function bareId(id: string): string {
  return id.replace(/@(left|right)$/, "");
}

function resolveTypography(presentation: PresentationDoc | null | undefined): Typography {
  const tokens = presentation?.tokens ?? {};
  const family = presentation?.typography?.family ?? "sans-serif";
  const size = presentation?.typography ? resolveLength(presentation.typography.size, tokens, DEFAULT_FONT_SIZE) : DEFAULT_FONT_SIZE;
  const color = presentation?.typography ? (resolveValue(presentation.typography.color, tokens) ?? "#232f3e") : "#232f3e";
  return { family, size, color };
}

// SVG-CONTRACT.md §7: fixed mapping from a resolved presentation rule to
// SVG paint attributes. `borderStyle: "dashed"` is the only property with
// more than one legal serialization; that mapping is fixed here, not left
// to caller discretion.
// SVG's `fill`/`stroke` keyword for "no paint" is `none`, not `transparent`.
// `transparent` is a valid CSS3 color (alpha 0) that SVG2 also accepts, but
// support is inconsistent across renderers - some fall back to the
// initial/default paint value (black) for a color keyword they don't
// recognize, exactly reproducing this repo's own documented lesson
// (CLAUDE.md: "missing fill=none... huge black-filled polygons") with a
// different root cause. content authors write `"transparent"` (it's what
// presentation-profile.schema.json and the brief's own §8 example use), so
// normalize it to `none` here at the SVG-serialization boundary rather than
// asking every profile author to know this.
function toSvgPaint(value: string): string {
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

function rectTag(box: Box, kind: string, variant: string | null | undefined, styleAttrs: string, row?: string | null): string {
  const variantAttr = variant ? ` data-variant="${esc(variant)}"` : "";
  const rowAttr = row ? ` data-row="${esc(row)}"` : "";
  return `<rect id="${esc(box.id)}" data-kind="${esc(kind)}"${variantAttr}${rowAttr} x="${n(box.x)}" y="${n(box.y)}" width="${n(box.width)}" height="${n(box.height)}" ${styleAttrs} />`;
}

// Wraps an icon+label pair (rect + text) in a plain <g> so an SVG editor
// (Inkscape, Illustrator...) treats the two as one selectable/movable
// object instead of two independent elements a user has to shift-click
// together every time - raised directly by the designer (chat 2026-08-16):
// "icon+label -kombo on tärkeä saada groupattuna". Only ever wraps exactly
// the icon+label pairs this file already draws next to each other (never a
// container's own background rect, which stays a standalone top-level
// element - grouping it with its header would let dragging the header
// accidentally drag the whole area/scope). `<g>` carries no id of its own
// requirement in the observed-scene contract (src/svg-observer.js never
// scans into it for elements - it only validates the tag itself is in the
// allowed set) - the id here exists purely for the SVG editor's own object
// list, not for any test-facing contract.
function groupTag(kind: string, id: string, children: string[]): string {
  return `<g id="${esc(id)}" data-kind="${esc(kind)}">${children.join("")}</g>`;
}

// labelBox.y is the TOP of the label's measured ink box (measure.js/
// layout.js's whole box model is top-left-origin throughout). SVG's <text>
// y defaults to the BASELINE, not the box top - without dominant-baseline
// set explicitly, glyphs render well above the intended y, which is exactly
// this repo's own documented standalone-SVG lesson (CLAUDE.md: "text-anchor,
// dominant-baseline... must be set as inline presentation attributes,
// never left to rely on styles.css") showing up in a new place.
// `text-before-edge` anchors the literal top of the font's em box to y,
// matching our box model - NOT `hanging`, which despite the name is the
// Devanagari-style hanging baseline (near cap-height, script-specific), a
// visibly lower position. `hanging` looked plausible here for top-anchored
// area labels (the small offset was easy to miss) but compounds into real
// bottom-edge overflow for resource labels, whose y is computed backward
// from a precise `box.y + box.height - labelHeight` (found by a colleague
// after font embedding made resource boxes visible enough to notice).
// `text-anchor="start"` is set explicitly for the same reason, even though
// it also happens to be the SVG default for x.
//
// `lines` is always an array (SVG-CONTRACT.md §8) - even an unwrapped,
// single-line label gets exactly one <tspan>, so the observer only ever has
// one shape to parse (src/svg-observer.js's observeSVG requires at least
// one tspan per <text>). Each tspan repeats `x` (SVG only advances the
// cursor horizontally without it - we want every line left-aligned, not
// appended to the previous one) and steps down by one line-height via `dy`.
// `align` only ever changes where each <tspan> puts its OWN x (and the
// parent <text>'s text-anchor to match) - the parent <text>'s own x/
// data-width stay the label box's literal left edge/width regardless, since
// src/svg-observer.js reads those two attributes as the box model and a
// child tspan's explicit x overrides the parent's for that line's
// positioning (SVG semantics), so this never disturbs the observer's
// geometry contract.
function textTag(id: string, kind: string, variant: string | null | undefined, labelBox: { x: number; y: number; width: number; height: number }, lines: string[], typography: Typography, align: "start" | "center" = "start"): string {
  const variantAttr = variant ? ` data-variant="${esc(variant)}"` : "";
  const tspanX = align === "center" ? labelBox.x + labelBox.width / 2 : labelBox.x;
  const anchor = align === "center" ? "middle" : "start";
  const tspans = lines
    .map((line, i) => `<tspan x="${n(tspanX)}" dy="${i === 0 ? "0" : `${LINE_HEIGHT_EM}em`}">${esc(line)}</tspan>`)
    .join("");
  return `<text id="${esc(id)}" data-kind="${esc(kind)}"${variantAttr} data-width="${n(labelBox.width)}" data-height="${n(labelBox.height)}" x="${n(labelBox.x)}" y="${n(labelBox.y)}" dominant-baseline="text-before-edge" text-anchor="${anchor}" font-family="${esc(typography.family)}" font-size="${n(typography.size)}" fill="${esc(typography.color)}">${tspans}</text>`;
}

// Renders any resource-family box (resource/center-resource/outward-
// resource/area-decoration/crosscut-decoration/outside-resource) - every
// one of them is an IconLabelBlock now (layout.js's placeIconLabelBox()),
// so this is the ONE shared renderer for all of them: box.headerIcon is
// always present (its own fixed-size icon rect - icon rasterization
// against a real asset layer is still out of scope for the vector-
// geometry contract this milestone verifies, `data-kind`/`data-variant`
// are enough for a future asset-substitution pass to find the right
// element), box.labelBox is present only when the resource has a label.
// Grouped in a <g> (groupTag's own header) so an SVG editor treats the
// icon+label pair as one selectable/movable object.
//
// Replaces v0.1's original renderResource, which drew ONE rect spanning
// the box's full (icon-or-label-whichever-was-wider) width with the label
// overlaid near the bottom - a real bug (see layout.js's measureResource
// for the full diagnosis): the "icon" wasn't actually icon-sized whenever
// its label was wider.
function renderIconLabelBox(box: IconLabelPlacedBox, presentation: PresentationDoc | null | undefined, typography: Typography, elements: string[], defaultTextAlign: "start" | "center"): void {
  const variant = bareId(box.id);
  const icon = rectTag(box.headerIcon, box.headerIcon.kind, variant, paintAttrs("resource", variant, presentation));
  if (!box.labelBox) {
    elements.push(icon);
    return;
  }
  const lines = box.labelBox.lines ?? [box.labelBox.text ?? ""];
  const align = box.labelBox.align ?? defaultTextAlign;
  const label = textTag(`${box.id}-label`, "resource-label", variant, box.labelBox, lines, typography, align);
  elements.push(groupTag(box.headerIcon.kind, `${box.id}-group`, [icon, label]));
}

export function renderSVGFromLayout(layout: Layout, presentation: PresentationDoc | null | undefined): string {
  const typography = resolveTypography(presentation);
  const textAlign = layout.resourceTextAlign ?? "start";
  const elements: string[] = [];

  elements.push(rectTag(layout.partitions.left, "partition", null, paintAttrs("partition", null, presentation)));
  elements.push(rectTag(layout.partitions.right, "partition", null, paintAttrs("partition", null, presentation)));
  elements.push(rectTag(layout.partitions.center, "center", null, paintAttrs("center", null, presentation)));
  if (layout.scope) {
    elements.push(rectTag(layout.scope, "scope", null, paintAttrs("scope", null, presentation)));
    // v0.1 never rendered a scope's label at all, in any mode - a real,
    // always-present gap (CONTRACT.md §2.11 always allowed `label`, but
    // render-svg.js simply never drew it). Always drawn now, flush at the
    // scope's own literal corner (layout.js's scopeX/scopeY, 0px offset,
    // same corner-pinning contract an area's header has) - the icon is
    // additional, only present when iconLabelLayout.scope is "inline" and
    // an icon was authored (paintAttrs("resource", ...) for the same
    // reason area-icon uses it: "scope" itself already governs the scope
    // frame's own big background/border, the wrong paint for a small icon).
    {
      const parts: string[] = [];
      if (layout.scope.headerIcon) parts.push(rectTag(layout.scope.headerIcon, "scope-icon", null, paintAttrs("resource", null, presentation)));
      if (layout.scope.labelBox) parts.push(textTag("scope-label", "scope-label", null, layout.scope.labelBox, [layout.scope.labelBox.text ?? ""], typography));
      if (parts.length > 1) elements.push(groupTag("scope-header", "scope-header-group", parts));
      else elements.push(...parts);
    }
    // content.schema.json's domain.scope.edgeAttachments - a gateway-style
    // resource straddling the scope frame's own left/right border. Painted
    // via "resource"/"resource.<id>" (same reasoning as scope-icon/area-icon:
    // "scope" itself already governs the frame's own big background/border).
    for (const a of layout.scope.edgeAttachments ?? []) {
      const variant = bareId(a.id);
      const icon = rectTag(a.headerIcon, "scope-edge-attachment", variant, paintAttrs("resource", variant, presentation));
      if (!a.labelBox) {
        elements.push(icon);
        continue;
      }
      const lines = a.labelBox.lines ?? [a.labelBox.text ?? ""];
      const label = textTag(`${a.id}-label`, "resource-label", variant, a.labelBox, lines, typography);
      elements.push(groupTag("scope-edge-attachment", `${a.id}-group`, [icon, label]));
    }
  }

  for (const box of layout.centerResources) {
    renderIconLabelBox(box, presentation, typography, elements, textAlign);
  }

  for (const row of layout.rows) {
    for (const side of [row.left, row.right]) {
      if (!("resources" in side)) continue;
      const variant = bareId(side.id);
      elements.push(rectTag(side, "area", variant, paintAttrs("area", variant, presentation), row.id));
      // layout-profile.schema.json's iconLabelLayout.area === "inline": an
      // area authored with its own `icon` gets a small header icon at its
      // top-left. Painted via the "resource" selector (not "area" - that one
      // already governs this area's own big background fill/border, which is
      // the wrong paint for a small icon glyph) so a profile can reuse the
      // ordinary default resource look, or override just this area's icon
      // with a `resource.<areaId>` rule - no new selector vocabulary needed.
      // Always text-anchor="start" (textTag's own default) regardless of
      // resourceTextAlign - SVG-CONTRACT.md's alignment addendum: an area's
      // own header label, inline or not, is never centered.
      {
        const parts: string[] = [];
        if (side.headerIcon) parts.push(rectTag(side.headerIcon, "area-icon", variant, paintAttrs("resource", variant, presentation)));
        if (side.labelBox) parts.push(textTag(`${side.id}-label`, "area-label", variant, side.labelBox, [side.label ?? ""], typography));
        if (parts.length > 1) elements.push(groupTag("area-header", `${side.id}-header-group`, parts));
        else elements.push(...parts);
      }
      for (const resource of side.resources) {
        renderIconLabelBox(resource, presentation, typography, elements, textAlign);
      }
      if (side.decoration) {
        renderIconLabelBox(side.decoration, presentation, typography, elements, textAlign);
      }
    }
    if (row.crosscut) {
      const variant = row.crosscut.id;
      elements.push(rectTag(row.crosscut, "crosscut", variant, paintAttrs("crosscut", variant, presentation), row.id));
    }
    if (row.decoration) {
      renderIconLabelBox(row.decoration, presentation, typography, elements, textAlign);
    }
    for (const box of [...row.outwardLeft, ...row.outwardRight]) {
      renderIconLabelBox(box, presentation, typography, elements, textAlign);
    }
  }

  for (const box of layout.outsideLeft) renderIconLabelBox(box, presentation, typography, elements, textAlign);
  for (const box of layout.outsideRight) renderIconLabelBox(box, presentation, typography, elements, textAlign);

  const w = n(layout.domain.width);
  const h = n(layout.domain.height);
  // SVG-CONTRACT.md's font-embedding addendum: exactly one <style> block,
  // first child of <svg>, containing exactly one @font-face rule - so the
  // rendered SVG's glyphs never depend on what's installed on the viewing
  // machine (kaavando-components/embed-font.ts's own header explains why).
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">\n${interFontFaceStyleTag()}\n${elements.join("\n")}\n</svg>\n`;
}

export function renderSVG(content: ContentDoc, layoutProfile: LayoutProfile, presentation: PresentationDoc | null | undefined): string {
  const layout = computeLayout(content, layoutProfile, presentation);
  return renderSVGFromLayout(layout, presentation);
}
