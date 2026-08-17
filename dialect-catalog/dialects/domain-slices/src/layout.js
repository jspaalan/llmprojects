// Milestone 4, much smaller than paired-partition-map's own layout.js:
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
import { resolveIconLabelBlock } from "../../../shared/icon-label-block.ts";

// A slice resource is an icon plus an optional label - shared/icon-label-
// block.ts's IconLabelBlock concept, arrangement fixed to
// "icon-above-label" (no per-profile choice here - this dialect stays
// deliberately smaller than paired-partition-map's own, and there's no
// evidenced need yet for a configurable arrangement, hard constraint #15).
// REPLACES this dialect's own v0.1-era bug (identical to the one
// paired-partition-map/src/layout.js's own measureResource had until
// 2026-08-17): the icon "region" and the label used to share ONE rect
// stretched to max(iconSize, labelWidth), so a wide label (e.g. "AWS
// Identity and Access Management") made the drawn "icon" balloon to match
// it, with no actual icon-sized shape ever drawn.
function measureResource(resource, metrics, spacing, textBounds) {
  const iconSize = metrics.iconSizeForResource(resource.id);
  const block = resolveIconLabelBlock({
    arrangement: "icon-above-label",
    iconSize,
    label: resource.label ?? undefined,
    fontSize: metrics.fontSize,
    gap: spacing.labelGap,
    box: { preferredWidth: textBounds?.maxWidth ?? Infinity, maxLines: textBounds?.maxLines }
  });
  return {
    id: resource.id ?? null,
    product: resource.product,
    label: resource.label ?? null,
    icon: block.icon,
    labelRel: block.label,
    width: block.contentWidth,
    height: block.contentHeight
  };
}

// Turns a measureResource() result into the final placed box, at absolute
// (x, y) - same two-phase measure/place split, and same adapter idea, as
// paired-partition-map/src/layout.js's own placeIconLabelBox().
function placeIconLabelBox(measured, kind, id, x, y) {
  const headerIcon = {
    id, kind, product: measured.product,
    x: x + measured.icon.x, y: y + measured.icon.y, width: measured.icon.size, height: measured.icon.size
  };
  const labelBox = measured.labelRel
    ? {
        text: measured.label, lines: measured.labelRel.lines,
        x: x + measured.labelRel.x, y: y + measured.labelRel.y,
        width: measured.labelRel.width, height: measured.labelRel.height
      }
    : null;
  return { id, kind, x, y, width: measured.width, height: measured.height, headerIcon, labelBox };
}

function groupHeight(list, spacing) {
  return list.reduce((s, r) => s + r.height, 0) + Math.max(0, list.length - 1) * spacing.resourceGap;
}

export function computeLayout(content, layoutProfile, presentation, { embeds = {} } = {}) {
  const spacing = layoutProfile.spacing;
  const metrics = resolveMetrics(presentation);
  const textBounds = layoutProfile.textBounds?.resource ?? null;
  const domain = content.domain;

  // Step 1: header (CONTRACT.md §2.8) - icon + label, drawn once above every slice.
  // Fixed id "domain-icon" (not derived from any authored id - domain.icon
  // has none) so a presentation profile can target it via `resource.domain-icon`,
  // matching the same id render-svg.js's headerIcon box uses.
  const iconMeasured = domain.icon ? measureResource({ id: "domain-icon", product: domain.icon.product }, metrics, spacing, null) : null;
  const labelMeasured = domain.label ? measureText(domain.label, metrics.fontSize) : null;
  const headerHeight = Math.max(iconMeasured ? iconMeasured.icon.size : 0, labelMeasured ? labelMeasured.height : 0);
  const headerWidth =
    (iconMeasured ? iconMeasured.icon.size + spacing.labelGap : 0) +
    (labelMeasured ? labelMeasured.width : 0);

  // Step 2: measure each slice - CONTRACT.md §2.3/§4.
  const measuredSlices = domain.slices.map(slice => {
    if (slice.mode === "resources") {
      const resources = (slice.resources ?? []).map(r => measureResource(r, metrics, spacing, textBounds));
      return {
        id: slice.id, mode: "resources", resources,
        width: resources.reduce((m, r) => Math.max(m, r.width), 0),
        height: groupHeight(resources, spacing)
      };
    }
    const embed = embeds[slice.embedded.ref];
    if (!embed) {
      throw new Error(`domain-slices: no embed supplied for ref "${slice.embedded.ref}" (slice "${slice.id}") - CONTRACT.md §2.7`);
    }
    return { id: slice.id, mode: "embedded", ref: slice.embedded.ref, svg: embed.svg, width: embed.width, height: embed.height };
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
  const headerIcon = iconMeasured
    ? { id: "domain-icon", kind: "domain-icon", product: domain.icon.product, x: hx, y: spacing.domainPadding, width: iconMeasured.icon.size, height: iconMeasured.icon.size }
    : null;
  if (headerIcon) hx += iconMeasured.icon.size + spacing.labelGap;
  const headerLabel = labelMeasured
    ? { text: domain.label, x: hx, y: spacing.domainPadding + (headerHeight - labelMeasured.height) / 2, width: labelMeasured.width, height: labelMeasured.height }
    : null;

  let sx = spacing.domainPadding;
  const slices = measuredSlices.map(sl => {
    const box = { id: sl.id, x: sx, y: contentTopY, width: sl.width, height: slicesHeight };
    sx += sl.width + spacing.sliceGap;

    if (sl.mode === "resources") {
      let ry = box.y;
      const resources = sl.resources.map(r => {
        const rbox = placeIconLabelBox(r, "resource", r.id, box.x, ry);
        ry += r.height + spacing.resourceGap;
        return rbox;
      });
      return { ...box, kind: "slice-resources", resources };
    }
    return { ...box, kind: "slice-embedded", ref: sl.ref, svg: sl.svg, embedWidth: sl.width, embedHeight: sl.height };
  });

  return { domain: domainBox, headerIcon, headerLabel, slices };
}

// Emits stable geometry as one flat list, same purpose as
// paired-partition-map/src/layout.js's own flatten() - Milestone 6's SVG
// observer and any future assertion kernel key off of this shape. Embedded
// slices are NOT flattened into their own resource/etc. children - what's
// inside an embedded diagram is that diagram's own concern (CONTRACT.md §4:
// domain-slices never inspects what it embeds).
export function flatten(layout) {
  const out = [layout.domain];
  for (const slice of layout.slices) {
    out.push(slice);
    // A slice resource's own OUTER box (icon+label union) is a logical/
    // measurement construct only, same as paired-partition-map/src/
    // layout.js's own resource-family boxes - only its headerIcon child is
    // actually drawn as a <rect>.
    if (slice.resources) out.push(...slice.resources.map(r => r.headerIcon));
  }
  return out;
}
