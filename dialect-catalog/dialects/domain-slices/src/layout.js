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
import { measureText, measureWrappedText, resolveMetrics } from "./measure.js";

function measureResource(resource, metrics, spacing, textBounds) {
  const iconSize = metrics.iconSizeForResource(resource.id);
  let labelBox = null;
  let labelLines = null;
  if (resource.label) {
    if (textBounds) {
      const wrapped = measureWrappedText(resource.label, metrics.fontSize, textBounds);
      labelBox = { width: wrapped.width, height: wrapped.height };
      labelLines = wrapped.lines;
    } else {
      labelBox = measureText(resource.label, metrics.fontSize);
      labelLines = [resource.label];
    }
  }
  return {
    id: resource.id ?? null,
    product: resource.product,
    label: resource.label ?? null,
    labelLines,
    iconSize,
    labelBox,
    width: Math.max(iconSize, labelBox ? labelBox.width : 0),
    height: iconSize + (labelBox ? spacing.labelGap + labelBox.height : 0)
  };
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
  const headerHeight = Math.max(iconMeasured ? iconMeasured.iconSize : 0, labelMeasured ? labelMeasured.height : 0);
  const headerWidth =
    (iconMeasured ? iconMeasured.iconSize + spacing.labelGap : 0) +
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
    ? { id: "domain-icon", kind: "domain-icon", product: domain.icon.product, x: hx, y: spacing.domainPadding, width: iconMeasured.iconSize, height: iconMeasured.iconSize }
    : null;
  if (headerIcon) hx += iconMeasured.iconSize + spacing.labelGap;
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
        const rbox = {
          id: r.id, kind: "resource", product: r.product, label: r.label, labelLines: r.labelLines,
          x: box.x, y: ry, width: r.width, height: r.height
        };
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
    if (slice.resources) out.push(...slice.resources);
  }
  return out;
}
