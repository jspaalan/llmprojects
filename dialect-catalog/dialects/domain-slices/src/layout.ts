// Milestone 4, much smaller than paired-partition-map's own layout.ts:
// no rows, no shared-coordinate cells, no crosscuts. Just:
//   1. measure the header (domain icon + label)
//   2. measure each slice (its own resource list, or an already-known
//      {width, height} for an embedded diagram - CONTRACT.md §4)
//   3. place slices left to right, sharing one content-top y (CONTRACT.md §2.5)
//   4. wrap the whole thing in the domain box
//
// `embeds` (an explicit 4th parameter, not part of content/layoutProfile/
// presentation) is the render-time composition input CONTRACT.md §4
// describes: { [ref]: { width, height, svg } } for every `embedded` slice
// in the document. Missing an entry is a thrown error (CONTRACT.md §2.7),
// not a silently-skipped slice.
import { measureText, resolveMetrics } from "./measure.ts";
import { resolveIconLabelBlock } from "../../../../kaavando-components/icon-label-block.ts";
import type { ContentDoc, Resource, DomainIcon } from "./content-model.ts";
import type { Metrics, TextBox } from "./measure.ts";
import type { TextAreaResult } from "../../../../kaavando-components/text-area.ts";
import type { PresentationDoc } from "../../../../kaavando-components/presentation.ts";

export interface Spacing { domainPadding: number; sliceGap: number; headerGap: number; resourceGap: number; labelGap: number }
export interface TextBoundsSpec { maxWidth: number; maxLines?: number }
export interface LayoutProfile { spacing: Spacing; textBounds?: { resource?: TextBoundsSpec } }

export interface Box { id: string; kind: string; x: number; y: number; width: number; height: number }
export interface HeaderIcon extends Box { product: string }
export interface PlacedLabel { text: string | null; lines?: string[] | null; x: number; y: number; width: number; height: number }
export interface IconLabelPlacedBox extends Box { headerIcon: HeaderIcon; labelBox: PlacedLabel | null }

export interface EmbedInput { width: number; height: number; svg: string }
export type Embeds = Record<string, EmbedInput>;

// A slice resource is an icon plus an optional label - kaavando-components/icon-label-
// block.ts's IconLabelBlock concept, arrangement fixed to
// "icon-above-label" (no per-profile choice here - this dialect stays
// deliberately smaller than paired-partition-map's own, and there's no
// evidenced need yet for a configurable arrangement, hard constraint #15).
// REPLACES this dialect's own v0.1-era bug (identical to the one
// paired-partition-map/src/layout.ts's own measureResource had until
// 2026-08-17): the icon "region" and the label used to share ONE rect
// stretched to max(iconSize, labelWidth), so a wide label (e.g. "AWS
// Identity and Access Management") made the drawn "icon" balloon to match
// it, with no actual icon-sized shape ever drawn.
export interface MeasuredResource {
  id: string; product: string; label: string | null;
  icon: { x: number; y: number; size: number };
  labelRel: (TextAreaResult & { x: number; y: number }) | null;
  width: number; height: number;
}

function measureResource(resource: Resource | DomainIcon, metrics: Metrics, spacing: Spacing, textBounds: TextBoundsSpec | null): MeasuredResource {
  const id = "id" in resource ? resource.id : "domain-icon";
  const label = "label" in resource ? (resource.label ?? null) : null;
  const iconSize = metrics.iconSizeForResource(id);
  const block = resolveIconLabelBlock({
    arrangement: "icon-above-label",
    iconSize,
    label: label ?? undefined,
    fontSize: metrics.fontSize,
    gap: spacing.labelGap,
    box: { preferredWidth: textBounds?.maxWidth ?? Infinity, maxLines: textBounds?.maxLines }
  });
  return {
    id,
    product: resource.product,
    label,
    icon: block.icon,
    labelRel: block.label,
    width: block.contentWidth,
    height: block.contentHeight
  };
}

// Turns a measureResource() result into the final placed box, at absolute
// (x, y) - same two-phase measure/place split, and same adapter idea, as
// paired-partition-map/src/layout.ts's own placeIconLabelBox().
function placeIconLabelBox(measured: MeasuredResource, kind: string, id: string, x: number, y: number): IconLabelPlacedBox {
  const headerIcon: HeaderIcon = {
    id, kind, product: measured.product,
    x: x + measured.icon.x, y: y + measured.icon.y, width: measured.icon.size, height: measured.icon.size
  };
  const labelBox: PlacedLabel | null = measured.labelRel
    ? {
        text: measured.label, lines: measured.labelRel.lines,
        x: x + measured.labelRel.x, y: y + measured.labelRel.y,
        width: measured.labelRel.width, height: measured.labelRel.height
      }
    : null;
  return { id, kind, x, y, width: measured.width, height: measured.height, headerIcon, labelBox };
}

function groupHeight(list: MeasuredResource[], spacing: Spacing): number {
  return list.reduce((s, r) => s + r.height, 0) + Math.max(0, list.length - 1) * spacing.resourceGap;
}

export interface SliceResourcesBox extends Box { kind: "slice-resources"; resources: IconLabelPlacedBox[] }
export interface SliceEmbeddedBox extends Box { kind: "slice-embedded"; ref: string; svg: string; embedWidth: number; embedHeight: number }
export type SliceBox = SliceResourcesBox | SliceEmbeddedBox;

export interface Layout {
  domain: Box & { label: string | null };
  headerIcon: HeaderIcon | null;
  headerLabel: PlacedLabel | null;
  slices: SliceBox[];
}

export function computeLayout(content: ContentDoc, layoutProfile: LayoutProfile, presentation: PresentationDoc | null | undefined, { embeds = {} }: { embeds?: Embeds } = {}): Layout {
  const spacing = layoutProfile.spacing;
  const metrics = resolveMetrics(presentation);
  const textBounds = layoutProfile.textBounds?.resource ?? null;
  const domain = content.domain;

  // Step 1: header (CONTRACT.md §2.8) - icon + label, drawn once above every slice.
  // Fixed id "domain-icon" (not derived from any authored id - domain.icon
  // has none) so a presentation profile can target it via `resource.domain-icon`,
  // matching the same id render-svg.ts's headerIcon box uses.
  const iconMeasured = domain.icon ? measureResource(domain.icon, metrics, spacing, null) : null;
  const labelMeasured: TextBox | null = domain.label ? measureText(domain.label, metrics.fontSize) : null;
  const headerHeight = Math.max(iconMeasured ? iconMeasured.icon.size : 0, labelMeasured ? labelMeasured.height : 0);
  const headerWidth =
    (iconMeasured ? iconMeasured.icon.size + spacing.labelGap : 0) +
    (labelMeasured ? labelMeasured.width : 0);

  interface MeasuredSlice { id: string; mode: "resources"; resources: MeasuredResource[]; width: number; height: number }
  interface MeasuredEmbeddedSlice { id: string; mode: "embedded"; ref: string; svg: string; width: number; height: number }

  // Step 2: measure each slice - CONTRACT.md §2.3/§4.
  const measuredSlices: (MeasuredSlice | MeasuredEmbeddedSlice)[] = domain.slices.map(slice => {
    if (slice.mode === "resources") {
      const resources = (slice.resources ?? []).map(r => measureResource(r, metrics, spacing, textBounds));
      return {
        id: slice.id, mode: "resources" as const, resources,
        width: resources.reduce((m, r) => Math.max(m, r.width), 0),
        height: groupHeight(resources, spacing)
      };
    }
    const embed = embeds[slice.embedded.ref];
    if (!embed) {
      throw new Error(`domain-slices: no embed supplied for ref "${slice.embedded.ref}" (slice "${slice.id}") - CONTRACT.md §2.7`);
    }
    return { id: slice.id, mode: "embedded" as const, ref: slice.embedded.ref, svg: embed.svg, width: embed.width, height: embed.height };
  });

  // Step 3: place slices left to right, one shared content-top y (CONTRACT.md §2.5).
  const slicesWidth =
    measuredSlices.reduce((s, sl) => s + sl.width, 0) +
    Math.max(0, measuredSlices.length - 1) * spacing.sliceGap;
  const slicesHeight = measuredSlices.reduce((m, sl) => Math.max(m, sl.height), 0);

  const contentWidth = Math.max(headerWidth, slicesWidth);
  const domainWidth = contentWidth + 2 * spacing.domainPadding;
  const contentTopY = spacing.domainPadding + headerHeight + (headerHeight > 0 ? spacing.headerGap : 0);
  const domainHeight = contentTopY + slicesHeight + spacing.domainPadding;

  const domainBox = { id: "domain", kind: "domain", label: domain.label ?? null, x: 0, y: 0, width: domainWidth, height: domainHeight };

  let hx = spacing.domainPadding;
  const headerIcon: HeaderIcon | null = iconMeasured
    ? { id: "domain-icon", kind: "domain-icon", product: domain.icon!.product, x: hx, y: spacing.domainPadding, width: iconMeasured.icon.size, height: iconMeasured.icon.size }
    : null;
  if (headerIcon) hx += iconMeasured!.icon.size + spacing.labelGap;
  const headerLabel: PlacedLabel | null = labelMeasured
    ? { text: domain.label ?? null, x: hx, y: spacing.domainPadding + (headerHeight - labelMeasured.height) / 2, width: labelMeasured.width, height: labelMeasured.height }
    : null;

  let sx = spacing.domainPadding;
  const slices: SliceBox[] = measuredSlices.map(sl => {
    const box = { id: sl.id, x: sx, y: contentTopY, width: sl.width, height: slicesHeight };
    sx += sl.width + spacing.sliceGap;

    if (sl.mode === "resources") {
      let ry = box.y;
      const resources = sl.resources.map(r => {
        const rbox = placeIconLabelBox(r, "resource", r.id, box.x, ry);
        ry += r.height + spacing.resourceGap;
        return rbox;
      });
      return { ...box, kind: "slice-resources" as const, resources };
    }
    return { ...box, kind: "slice-embedded" as const, ref: sl.ref, svg: sl.svg, embedWidth: sl.width, embedHeight: sl.height };
  });

  return { domain: domainBox, headerIcon, headerLabel, slices };
}

// Emits stable geometry as one flat list, same purpose as
// paired-partition-map/src/layout.ts's own flatten() - Milestone 6's SVG
// observer and any future assertion kernel key off of this shape. Embedded
// slices are NOT flattened into their own resource/etc. children - what's
// inside an embedded diagram is that diagram's own concern (CONTRACT.md §4:
// domain-slices never inspects what it embeds).
export function flatten(layout: Layout): Box[] {
  const out: Box[] = [layout.domain];
  for (const slice of layout.slices) {
    out.push(slice);
    // A slice resource's own OUTER box (icon+label union) is a logical/
    // measurement construct only, same as paired-partition-map/src/
    // layout.ts's own resource-family boxes - only its headerIcon child is
    // actually drawn as a <rect>.
    if ("resources" in slice) out.push(...slice.resources.map(r => r.headerIcon));
  }
  return out;
}
