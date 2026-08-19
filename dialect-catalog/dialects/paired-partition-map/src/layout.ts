// Milestone 4: deterministic paired-partition layout (brief "Milestone 4:
// implement deterministic paired-partition layout" - direct measurement and
// constraint propagation, no general graph-layout solver per hard
// constraint #15).
//
// Pipeline (mirrors the brief's own suggested sequence):
//   1. measure labels/resources (measure.js)                -> measureArea/measureResource below
//   2. each cell's intrinsic size                            -> measureArea
//   3. row height = max(left, right) demand                  -> rowHeights
//   4. equal partition width                                 -> globalCellWidth
//   5. center width from its widest occupant                 -> centerWidth
//   6. place the three-column grid                           -> partitionLeftX/centerX/partitionRightX, rowYs
//   7. derive scope frame                                    -> scopeBox
//   8. derive crosscut geometry from the bounds policy        -> crosscutBoxFor
//   9. place outside stacks                                  -> placeOutsideStack
//  10. validate the hard canvas limit                        -> N/A, CONTRACT.md §6: v0.1 declares no canvas cap
//  11. emit stable geometry and element IDs                  -> flatten()
//
// Assumes `content` already passed validate-content.js (member ids resolve,
// cardinalities are in bounds) - this module does not re-check those.
import { collectRows, outwardEntries } from "./model-walk.ts";
import { measureText, measureWrappedText, resolveMetrics, DEFAULT_DECORATION_ICON_SIZE } from "./measure.ts";
import { resolveIconLabelBlock } from "../../../../kaavando-components/icon-label-block.ts";
import type { ContentDoc, Resource, Area, Row, Scope, ScopeEdgeAttachment } from "./content-model.ts";
import type { RowEntry } from "./model-walk.ts";
import type { Metrics, TextBox } from "./measure.ts";
import type { IconLabelArrangement } from "../../../../kaavando-components/icon-label-block.ts";
import type { TextAreaResult } from "../../../../kaavando-components/text-area.ts";
import type { PresentationDoc } from "../../../../kaavando-components/presentation.ts";

// layout-profile.schema.json's own shape - only the fields this file reads.
export interface Spacing {
  rowGap: number; partitionInnerPadding: number; cellPadding: number; centerMinWidth: number;
  scopeInset: number; crosscutInset: number; outsideStackGap: number; outsideStackOffset: number;
  resourceGap: number; labelGap: number; domainPadding: number; outwardGap: number; iconLabelGap?: number;
}
export type CellContentAlign = "start" | "center";
export interface Alignment { cellContentAlign?: CellContentAlign; resourceTextAlign?: CellContentAlign; outsideStackAlign?: CellContentAlign }
export type AreaHeaderArrangement = "none" | IconLabelArrangement;
export interface IconLabelLayoutProfile {
  area?: AreaHeaderArrangement; resource?: IconLabelArrangement; outsideResource?: IconLabelArrangement; scope?: AreaHeaderArrangement;
}
export interface TextBoundsSpec { maxWidth: number; maxLines?: number }
export interface LayoutProfile {
  spacing: Spacing; alignment?: Alignment; iconLabelLayout?: IconLabelLayoutProfile; textBounds?: { resource?: TextBoundsSpec };
}

// The geometry shapes computeLayout()/flatten() build and emit - a
// container's own box (Box), a resource-family element's icon rect
// (HeaderIcon), its optional label (PlacedLabel), and the combined
// icon+label unit every resource-family box now is (IconLabelPlacedBox) -
// see layout.ts's own header and this file's measureResource/
// placeIconLabelBox for why every one of these replaced the old
// one-rect-per-resource shape.
export interface Box { id: string; kind: string; x: number; y: number; width: number; height: number }
export interface HeaderIcon extends Box { product: string }
export interface PlacedLabel { text: string | null; lines?: string[] | null; x: number; y: number; width: number; height: number; align?: CellContentAlign }
export interface IconLabelPlacedBox extends Box { headerIcon: HeaderIcon; labelBox: PlacedLabel | null; side?: "left" | "right" }

function groupHeight<T extends { height: number }>(measuredList: T[], spacing: Spacing): number {
  return measuredList.reduce((s, r) => s + r.height, 0) + Math.max(0, measuredList.length - 1) * spacing.resourceGap;
}

// Every resource-family element (a cell's own resources, center resources,
// outward resources, area/crosscut decorations, outside-stack items) is ONE
// icon plus an optional label - kaavando-components/icon-label-block.ts's IconLabelBlock
// concept, `arrangement` a per-dialect-profile choice
// (iconLabelLayout.resource/outsideResource), not hardcoded.
//
// This REPLACES v0.1's original pattern, where the icon "region" and the
// label shared ONE rect stretched to `max(iconSize, labelWidth)` - a real
// bug, diagnosed 2026-08-16 from a screenshot: a label wider than its icon
// made the drawn rect balloon to the label's own width, with no actual
// icon-sized shape ever drawn ("EC2 instances (Web)" rendered as one solid
// box with no separable icon at all). IconLabelBlock keeps the icon a
// fixed iconSize square regardless of label width, in whichever
// arrangement the profile picked.
//
// `textBounds` (layoutProfile.textBounds?.resource, or null) governs every
// resource's label uniformly, regardless of where it ends up placed - the
// same "resource" presentation selector already applies to all of them
// (see layout-profile.schema.json's own description of why textBounds is
// per-element-TYPE, not per-placement). `null` means unbounded/single-line
// (area/crosscut decorations, which are never wrapped in v0.1).
export interface MeasuredResource {
  id: string; product: string; label: string | null; arrangement: IconLabelArrangement;
  iconSize: number; icon: { x: number; y: number; size: number };
  labelRel: (TextAreaResult & { x: number; y: number }) | null;
  width: number; height: number;
}

function measureResource(resource: Resource, metrics: Metrics, spacing: Spacing, textBounds: TextBoundsSpec | null, arrangement: IconLabelArrangement, iconSizeFallback?: number): MeasuredResource {
  const iconSize = metrics.iconSizeForResource(resource.id, iconSizeFallback);
  const block = resolveIconLabelBlock({
    arrangement,
    iconSize,
    label: resource.label ?? undefined,
    fontSize: metrics.fontSize,
    gap: spacing.iconLabelGap ?? 8,
    box: { preferredWidth: textBounds?.maxWidth ?? Infinity, maxLines: textBounds?.maxLines }
  });
  return {
    id: resource.id,
    product: resource.product,
    label: resource.label ?? null,
    arrangement,
    iconSize,
    icon: block.icon,
    labelRel: block.label,
    width: block.contentWidth,
    height: block.contentHeight
  };
}

// Turns a measureResource() result into the final placed box, at absolute
// (x, y) - the two-phase measure/place split this file's own header
// already documents (Step 2 vs. Step 6+). `measured.icon`/`measured.
// labelRel` are relative to the block's own (0,0) origin (IconLabelBlock's
// own contract); this just adds the absolute offset, same idea as
// placeArea already does for an area's own header below.
//
// "beside" labels stay left-aligned regardless of `resourceTextAlign` -
// same rule an area's own inline header already follows (SVG-CONTRACT.md's
// alignment addendum: a label sitting beside a fixed-position icon in its
// own sub-area is never centered). The two stacked arrangements DO honor
// resourceTextAlign - that setting exists specifically for "label
// positioned near/under a shared icon", which is exactly their shape.
function placeIconLabelBox(measured: MeasuredResource, kind: string, id: string, x: number, y: number, resourceTextAlign: CellContentAlign): IconLabelPlacedBox {
  const headerIcon: HeaderIcon = {
    id, kind, product: measured.product,
    x: x + measured.icon.x, y: y + measured.icon.y, width: measured.icon.size, height: measured.icon.size
  };
  const labelBox: PlacedLabel | null = measured.labelRel
    ? {
        text: measured.label, lines: measured.labelRel.lines,
        x: x + measured.labelRel.x, y: y + measured.labelRel.y,
        width: measured.labelRel.width, height: measured.labelRel.height,
        align: measured.arrangement === "beside" ? "start" : resourceTextAlign
      }
    : null;
  return { id, kind, x, y, width: measured.width, height: measured.height, headerIcon, labelBox };
}

// layout-profile.schema.json's iconLabelLayout.area (not "none"): an area
// authored with its own `icon` (content.schema.json) gets a small icon at
// its own top-left, arranged with its label per the profile's own choice -
// rather than the plain label-only header every area used before
// iconLabelLayout existed. `header.width`/`header.height` replace what
// `labelBox` alone contributed to the area's intrinsic size; `header.icon`/
// `header.labelRel` are what placeArea needs to actually position the icon
// rect and label text independently, same shape resolveIconLabelBlock
// always returns.
export interface MeasuredHeader {
  iconSize: number; width: number; height: number;
  icon: { x: number; y: number; size: number }; labelRel: (TextAreaResult & { x: number; y: number }) | null;
  iconProduct: string;
}
export interface MeasuredHeaderResult { labelBox: TextBox | null; header: MeasuredHeader | null }

function measureAreaHeader(area: Area, metrics: Metrics, spacing: Spacing, iconLabelLayoutArea: AreaHeaderArrangement): MeasuredHeaderResult {
  if (!area.icon || iconLabelLayoutArea === "none") {
    return { labelBox: area.label ? measureText(area.label, metrics.fontSize) : null, header: null };
  }
  const iconSize = metrics.iconSizeForArea(area.id);
  const block = resolveIconLabelBlock({
    arrangement: iconLabelLayoutArea, iconSize, label: area.label ?? undefined,
    fontSize: metrics.fontSize, gap: spacing.iconLabelGap ?? 8, box: { preferredWidth: Infinity }
  });
  return { labelBox: null, header: { iconSize, width: block.contentWidth, height: block.contentHeight, icon: block.icon, labelRel: block.label, iconProduct: area.icon } };
}

// Same shape as measureAreaHeader, for CONTRACT.md §2.11's scope frame
// (e.g. a VPC) - a cross-cutting container spanning BOTH partitions, not
// scoped to one cell, but the same "top-left icon+label header" role.
// UNLIKE an area, a scope's OWN box size never depends on its header
// (CONTRACT.md §2.11: sized from the partition block it encloses, not
// from its own label) - so this only measures the header, it never feeds
// back into scopeBox's own width/height the way measureArea's
// contentWidth/contentHeight do.
function measureScopeHeader(scope: Scope, metrics: Metrics, spacing: Spacing, iconLabelLayoutScope: AreaHeaderArrangement): MeasuredHeaderResult {
  if (!scope.icon || iconLabelLayoutScope === "none") {
    return { labelBox: scope.label ? measureText(scope.label, metrics.fontSize) : null, header: null };
  }
  const iconSize = metrics.iconSizeForScope();
  const block = resolveIconLabelBlock({
    arrangement: iconLabelLayoutScope, iconSize, label: scope.label ?? undefined,
    fontSize: metrics.fontSize, gap: spacing.iconLabelGap ?? 8, box: { preferredWidth: Infinity }
  });
  return { labelBox: null, header: { iconSize, width: block.contentWidth, height: block.contentHeight, icon: block.icon, labelRel: block.label, iconProduct: scope.icon } };
}

// domain.scope.edgeAttachments only ever needs the icon+label PAIR's own
// sizes (iconSize, labelBox.{width,height}) - never IconLabelBlock's own
// relative x/y positions, since an edge attachment's placement
// (placeScopeEdgeAttachments below) is genuinely bespoke geometry no
// generic arrangement covers: the label sits BEFORE the icon on a
// left-edge attachment but AFTER it on a right-edge one (always pointing
// outward, away from the scope's own content), a reading-order flip
// IconLabelBlock's "beside" arrangement has no notion of. So this stays
// its own small measuring function rather than routing through
// resolveIconLabelBlock/measureResource - unlike outsideLeft/outsideRight
// items (which DO use a real, profile-chosen arrangement, see
// measureResource above), there's only ever one visual pattern here.
export interface MeasuredInlineResource {
  id: string; product: string; label: string | null; labelLines: string[] | null;
  iconSize: number; labelBox: TextBox | null; width: number; height: number;
}

function measureInlineResource(resource: Resource, metrics: Metrics, spacing: Spacing, textBounds: TextBoundsSpec | null, iconSizeFallback?: number): MeasuredInlineResource {
  const iconSize = metrics.iconSizeForResource(resource.id, iconSizeFallback);
  let labelBox: TextBox | null = null;
  let labelLines: string[] | null = null;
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
  const gap = spacing.iconLabelGap ?? 8;
  const width = iconSize + (labelBox ? gap + labelBox.width : 0);
  const height = Math.max(iconSize, labelBox ? labelBox.height : 0);
  return { id: resource.id, product: resource.product, label: resource.label ?? null, labelLines, iconSize, labelBox, width, height };
}

// content.schema.json's domain.scope.edgeAttachments: a resource's icon is
// centered ON the scope frame's own border line (half inside, half
// outside - CONTRACT.md §2.11's cross-cutting-container framing extended
// to gateway-style resources the reference diagrams draw straddling a
// VPC's own boundary), grouped by edge, stacked and vertically centered
// as a group on that edge - the same vertical-stacking shape
// placeOutsideStack uses, but anchored to the scope's own border instead
// of floating in a separate column. The label always continues OUTWARD
// from the icon (away from the scope's own content) so it can never
// overlap the partition block sitting just behind the icon's inner half.
export interface MeasuredEdgeAttachment extends MeasuredInlineResource { edge: "left" | "right" }
export interface EdgeAttachmentBox extends Box { edge: "left" | "right"; headerIcon: HeaderIcon; labelBox: PlacedLabel | null }

function placeScopeEdgeAttachments(measured: MeasuredEdgeAttachment[], scopeX: number, scopeY: number, scopeWidth: number, scopeHeight: number, spacing: Spacing): EdgeAttachmentBox[] {
  const out: EdgeAttachmentBox[] = [];
  for (const edge of ["left", "right"] as const) {
    const items = measured.filter(a => a.edge === edge);
    const totalHeight = groupHeight(items, spacing);
    let y = scopeY + scopeHeight / 2 - totalHeight / 2;
    for (const a of items) {
      const iconX = edge === "left" ? scopeX - a.iconSize / 2 : scopeX + scopeWidth - a.iconSize / 2;
      const gap = spacing.iconLabelGap ?? 8;
      const headerIcon: HeaderIcon = { id: a.id, kind: "scope-edge-attachment", product: a.product, x: iconX, y, width: a.iconSize, height: a.iconSize };
      const labelBox: PlacedLabel | null = a.labelBox
        ? {
            text: a.label, y: y + (a.height - a.labelBox.height) / 2, width: a.labelBox.width, height: a.labelBox.height, lines: a.labelLines,
            x: edge === "left" ? iconX - gap - a.labelBox.width : iconX + a.iconSize + gap
          }
        : null;
      out.push({ id: a.id, kind: "scope-edge-attachment", edge, x: iconX, y, width: a.width, height: a.height, headerIcon, labelBox });
      y += a.height + spacing.outsideStackGap;
    }
  }
  return out;
}

export interface MeasuredArea {
  id: string; label: string | null; labelBox: TextBox | null; header: MeasuredHeader | null;
  resources: MeasuredResource[]; decoration: MeasuredResource | null; contentWidth: number; contentHeight: number;
}

function measureArea(area: Area, metrics: Metrics, spacing: Spacing, textBounds: TextBoundsSpec | null, iconLabelLayoutArea: AreaHeaderArrangement, iconLabelLayoutResource: IconLabelArrangement): MeasuredArea {
  const { labelBox, header } = measureAreaHeader(area, metrics, spacing, iconLabelLayoutArea);
  const headerWidth = header ? header.width : (labelBox ? labelBox.width : 0);
  const headerHeight = header ? header.height : (labelBox ? labelBox.height : 0);
  const resources = (area.resources ?? []).map(r => measureResource(r, metrics, spacing, textBounds, iconLabelLayoutResource));
  const contentWidth = Math.max(headerWidth, ...resources.map(r => r.width), 0);
  const contentHeight =
    (headerHeight > 0 ? headerHeight + spacing.labelGap : 0) +
    resources.reduce((s, r) => s + r.height, 0) +
    Math.max(0, resources.length - 1) * spacing.resourceGap;
  // CONTRACT.md §2.13: a top-right corner badge, NOT flow content - never
  // measured into contentWidth/contentHeight above, per the schema's own
  // "does not affect the area's own intrinsic width/height" note.
  const decoration = area.decoration ? measureResource(area.decoration, metrics, spacing, null, iconLabelLayoutResource, DEFAULT_DECORATION_ICON_SIZE) : null;
  return { id: area.id, label: area.label ?? null, labelBox, header, resources, decoration, contentWidth, contentHeight };
}

// "center" both axes per layout-profile.schema.json's own description of
// cellContentAlign ("wider/taller"); "start" places content flush at the
// area's own top-left inset. Each resource within an area is always
// horizontally centered on the area's own content column regardless of this
// setting - a per-resource alignment knob is not evidenced by either
// reference and would be premature (hard constraint #15).
function alignOffset(contentW: number, contentH: number, boxW: number, boxH: number, align: CellContentAlign): { dx: number; dy: number } {
  if (align === "start") return { dx: 0, dy: 0 };
  return { dx: (boxW - contentW) / 2, dy: (boxH - contentH) / 2 };
}

export interface AreaBox extends Box {
  label: string | null; labelBox: PlacedLabel | null; headerIcon: HeaderIcon | null;
  resources: IconLabelPlacedBox[]; decoration: IconLabelPlacedBox | null;
  authoredMap: Record<string, IconLabelPlacedBox | AreaBox>;
}
export interface EmptyCellBox { id: string; kind: "empty-cell"; x: number; y: number; width: number; height: number }
export interface CrosscutBox extends Box { bounds: "row-span" | "member-hull"; label: string | null }
export interface RowOutput {
  id: string; y: number; height: number; left: AreaBox | EmptyCellBox; right: AreaBox | EmptyCellBox;
  crosscut: CrosscutBox | null; decoration: IconLabelPlacedBox | null;
  outwardLeft: IconLabelPlacedBox[]; outwardRight: IconLabelPlacedBox[];
}
export interface ScopeBox extends Box { label: string | null; headerIcon: HeaderIcon | null; labelBox: PlacedLabel | null; edgeAttachments: EdgeAttachmentBox[] }
export interface PartitionBox extends Box { side: "left" | "right"; label: string | null }
export interface Layout {
  domain: Box & { label: string | null };
  scope: ScopeBox | null;
  partitions: { left: PartitionBox; right: PartitionBox; center: Box };
  centerResources: IconLabelPlacedBox[];
  rows: RowOutput[];
  outsideLeft: IconLabelPlacedBox[];
  outsideRight: IconLabelPlacedBox[];
  resourceTextAlign: CellContentAlign;
}

export function computeLayout(content: ContentDoc, layoutProfile: LayoutProfile, presentation: PresentationDoc | null | undefined): Layout {
  const spacing = layoutProfile.spacing;
  const align = layoutProfile.alignment?.cellContentAlign ?? "center";
  const resourceTextAlign = layoutProfile.alignment?.resourceTextAlign ?? "start";
  const outsideStackAlign = layoutProfile.alignment?.outsideStackAlign ?? "start";
  const iconLabelLayoutArea = layoutProfile.iconLabelLayout?.area ?? "none";
  const iconLabelLayoutResource = layoutProfile.iconLabelLayout?.resource ?? "icon-above-label";
  const outsideResourceLayout = layoutProfile.iconLabelLayout?.outsideResource ?? "icon-above-label";
  const iconLabelLayoutScope = layoutProfile.iconLabelLayout?.scope ?? "none";
  const metrics = resolveMetrics(presentation);
  const domain = content.domain;
  const hasScope = !!domain.scope;
  const textBounds = layoutProfile.textBounds?.resource ?? null;

  // Measured early (before Step 6 places the grid) because an edge
  // attachment's label extends OUTWARD from the scope's own border - a
  // left-edge attachment needs extra room to the LEFT of everything else,
  // the same way domain.outsideLeft's own width already does. Without
  // this, the domain's own canvas simply isn't wide enough and a
  // left-edge label gets clipped at x=0 (found by rendering and looking:
  // "Transit gateway"/"S3 gateway" read as "t gateway"/"3 gateway",
  // silently cut off, not merely wrapped - CLAUDE.md's own lesson about
  // trusting a render without actually looking at it, again).
  const scopeEdgeAttachments: MeasuredEdgeAttachment[] = (domain.scope?.edgeAttachments ?? []).map((a: ScopeEdgeAttachment) => ({ ...measureInlineResource(a, metrics, spacing, textBounds), edge: a.edge }));
  const gapForEdgeAttachments = spacing.iconLabelGap ?? 8;
  const protrusion = (items: MeasuredEdgeAttachment[]) => items.reduce((m, a) => Math.max(m, a.iconSize / 2 + (a.labelBox ? gapForEdgeAttachments + a.labelBox.width : 0)), 0);
  const leftEdgeProtrusion = protrusion(scopeEdgeAttachments.filter(a => a.edge === "left"));
  const rightEdgeProtrusion = protrusion(scopeEdgeAttachments.filter(a => a.edge === "right"));

  interface MeasuredOutward extends MeasuredResource { suffix: string; side: "left" | "right" }
  interface MeasuredRow {
    row: Row; mirrored: boolean;
    leftMeasured: MeasuredArea | null; rightMeasured: MeasuredArea | null;
    leftOutward: MeasuredOutward[]; rightOutward: MeasuredOutward[];
  }

  const rowsInfo: RowEntry[] = collectRows(content);
  const measuredRows: MeasuredRow[] = rowsInfo.map(({ row, path, cellAreas }) => {
    const mirroredEntry = cellAreas.find(c => c.mirrored);
    const leftEntry = mirroredEntry ?? cellAreas.find(c => c.side === "left");
    const rightEntry = mirroredEntry ?? cellAreas.find(c => c.side === "right");
    const outward: MeasuredOutward[] = outwardEntries(row, path).map(o => ({ ...measureResource(o.resource, metrics, spacing, textBounds, iconLabelLayoutResource), suffix: o.mirrored ? `@${o.side}` : "", side: o.side }));
    return {
      row,
      mirrored: !!mirroredEntry,
      leftMeasured: leftEntry ? measureArea(leftEntry.area, metrics, spacing, textBounds, iconLabelLayoutArea, iconLabelLayoutResource) : null,
      rightMeasured: rightEntry ? measureArea(rightEntry.area, metrics, spacing, textBounds, iconLabelLayoutArea, iconLabelLayoutResource) : null,
      leftOutward: outward.filter(o => o.side === "left"),
      rightOutward: outward.filter(o => o.side === "right")
    };
  });

  // Step 4: one shared column width across every area in the document -
  // CONTRACT.md §2.3, "partition left and partition right MUST be
  // equal-width." Individual areas stretch up to this width (not just to
  // their own row's taller sibling), matching both references (every subnet
  // band fills its AZ column edge to edge).
  let globalCellWidth = 0;
  for (const mr of measuredRows) {
    if (mr.leftMeasured) globalCellWidth = Math.max(globalCellWidth, mr.leftMeasured.contentWidth + 2 * spacing.cellPadding);
    if (mr.rightMeasured) globalCellWidth = Math.max(globalCellWidth, mr.rightMeasured.contentWidth + 2 * spacing.cellPadding);
  }

  // CONTRACT.md §2.12: a row's outward resources sit at the partitions'
  // OUTER edges (left partition's own left edge; right partition's own
  // right edge), outside the cell content and any crosscut on that row.
  // Global (not per-row) width, same reasoning as globalCellWidth - both
  // partitions must stay equal-width and rectangular across every row.
  let globalOutwardWidth = 0;
  for (const mr of measuredRows) {
    for (const r of [...mr.leftOutward, ...mr.rightOutward]) globalOutwardWidth = Math.max(globalOutwardWidth, r.width);
  }
  const outwardZoneWidth = globalOutwardWidth > 0 ? globalOutwardWidth + spacing.outwardGap : 0;

  // Step 3: row height = max(left, right, outward) - CONTRACT.md §2.5/§2.7,
  // shared vertical coordinates even when one side is absent (its height
  // still comes from whichever side IS present).
  const rowHeights = measuredRows.map(mr => {
    const lh = mr.leftMeasured ? mr.leftMeasured.contentHeight + 2 * spacing.cellPadding : 0;
    const rh = mr.rightMeasured ? mr.rightMeasured.contentHeight + 2 * spacing.cellPadding : 0;
    const loh = groupHeight(mr.leftOutward, spacing);
    const roh = groupHeight(mr.rightOutward, spacing);
    return Math.max(lh, rh, loh, roh);
  });

  const centerResourcesRaw = domain.partitions.center ?? [];
  const measuredCenterResources = centerResourcesRaw.map(r => measureResource(r, metrics, spacing, textBounds, iconLabelLayoutResource));
  const centerResourcesHeight =
    measuredCenterResources.reduce((s, r) => s + r.height, 0) +
    Math.max(0, measuredCenterResources.length - 1) * spacing.resourceGap;
  const centerResourcesWidth = measuredCenterResources.reduce((m, r) => Math.max(m, r.width), 0);

  const measuredDecorations = measuredRows.map(mr => {
    const crosscut = mr.row.crosscuts?.[0];
    return crosscut?.decoration ? measureResource(crosscut.decoration, metrics, spacing, textBounds, iconLabelLayoutResource) : null;
  });
  const maxDecorationWidth = measuredDecorations.reduce((m, d) => (d ? Math.max(m, d.width) : m), 0);

  // Step 5: center's width is its widest occupant, or the profile's floor,
  // whichever is larger (brief §6) - occupants are the before-rows center
  // resources AND any row's member-hull decoration, since a decoration also
  // has to fit in the same column.
  const centerWidth = Math.max(spacing.centerMinWidth, centerResourcesWidth, maxDecorationWidth);

  const outsideLeftItems = domain.outsideLeft ?? [];
  const outsideRightItems = domain.outsideRight ?? [];
  const measureOutside = (r: Resource) => measureResource(r, metrics, spacing, textBounds, outsideResourceLayout);
  const measuredOutsideLeft = outsideLeftItems.map(measureOutside);
  const measuredOutsideRight = outsideRightItems.map(measureOutside);
  const outsideLeftWidth = measuredOutsideLeft.reduce((m, r) => Math.max(m, r.width), 0);
  const outsideRightWidth = measuredOutsideRight.reduce((m, r) => Math.max(m, r.width), 0);

  // Step 6: place the three-column grid, left to right.
  let x = spacing.domainPadding;
  if (measuredOutsideLeft.length) x += outsideLeftWidth + spacing.outsideStackOffset;
  x += leftEdgeProtrusion;
  if (hasScope) x += spacing.scopeInset;

  const partitionLeftX = x;
  const partitionWidth = globalCellWidth + 2 * spacing.partitionInnerPadding + outwardZoneWidth;
  const centerX = partitionLeftX + partitionWidth;
  const partitionRightX = centerX + centerWidth;
  const rightEdgeAfterPartitions = partitionRightX + partitionWidth;

  let domainWidth = rightEdgeAfterPartitions;
  if (hasScope) domainWidth += spacing.scopeInset;
  domainWidth += rightEdgeProtrusion;
  if (measuredOutsideRight.length) domainWidth += spacing.outsideStackOffset + outsideRightWidth;
  domainWidth += spacing.domainPadding;

  let blockTopY = spacing.domainPadding;
  if (hasScope) blockTopY += spacing.scopeInset;
  const partitionContentTopY = blockTopY + spacing.partitionInnerPadding;
  const rowsStartY = partitionContentTopY + centerResourcesHeight + (centerResourcesHeight > 0 ? spacing.rowGap : 0);

  const rowYs: number[] = [];
  {
    let y = rowsStartY;
    for (const h of rowHeights) {
      rowYs.push(y);
      y += h + spacing.rowGap;
    }
  }
  const lastRowBottom = rowHeights.length
    ? rowYs[rowYs.length - 1]! + rowHeights[rowHeights.length - 1]!
    : rowsStartY;
  const blockHeight = lastRowBottom - blockTopY + spacing.partitionInnerPadding;

  // Step 7: scope frame - CONTRACT.md §2.11, encloses partitions + center's
  // before-rows content, MUST NOT enclose outsideLeft/outsideRight (so it's
  // sized from the partition block alone, not from the outside stacks).
  let scopeBox: ScopeBox | null = null;
  if (hasScope) {
    const scope = domain.scope!;
    const scopeX = partitionLeftX - spacing.scopeInset;
    const scopeY = blockTopY - spacing.scopeInset;
    const { labelBox: plainLabelBox, header: scopeHeader } = measureScopeHeader(scope, metrics, spacing, iconLabelLayoutScope);
    // Flush at the scope frame's own literal corner (0px), same
    // corner-pinning contract an area's header has (placeArea's
    // headerX/headerY) - v0.1 never rendered a scope's label at all, in
    // any mode, so this is the first time it exists, not a migration from
    // some other offset.
    let scopeLabelBox: PlacedLabel | null = null;
    let scopeHeaderIcon: HeaderIcon | null = null;
    if (scopeHeader) {
      scopeHeaderIcon = {
        id: "scope-icon", kind: "scope-icon", product: scopeHeader.iconProduct,
        x: scopeX + scopeHeader.icon.x, y: scopeY + scopeHeader.icon.y, width: scopeHeader.icon.size, height: scopeHeader.icon.size
      };
      if (scopeHeader.labelRel) {
        scopeLabelBox = {
          text: scope.label ?? null, lines: scopeHeader.labelRel.lines,
          x: scopeX + scopeHeader.labelRel.x, y: scopeY + scopeHeader.labelRel.y,
          width: scopeHeader.labelRel.width, height: scopeHeader.labelRel.height
        };
      }
    } else if (plainLabelBox) {
      scopeLabelBox = { text: scope.label ?? null, x: scopeX, y: scopeY, width: plainLabelBox.width, height: plainLabelBox.height };
    }
    const scopeWidth = rightEdgeAfterPartitions - partitionLeftX + 2 * spacing.scopeInset;
    const scopeHeight = blockHeight + 2 * spacing.scopeInset;
    scopeBox = {
      id: "scope",
      kind: "scope",
      label: scope.label ?? null,
      x: scopeX,
      y: scopeY,
      width: scopeWidth,
      height: scopeHeight,
      headerIcon: scopeHeaderIcon,
      labelBox: scopeLabelBox,
      edgeAttachments: placeScopeEdgeAttachments(scopeEdgeAttachments, scopeX, scopeY, scopeWidth, scopeHeight, spacing)
    };
  }

  const partitionLeftBox: PartitionBox = {
    id: "partition-left", kind: "partition", side: "left", label: domain.partitions.left?.label ?? null,
    x: partitionLeftX, y: blockTopY, width: partitionWidth, height: blockHeight
  };
  const partitionRightBox: PartitionBox = {
    id: "partition-right", kind: "partition", side: "right", label: domain.partitions.right?.label ?? null,
    x: partitionRightX, y: blockTopY, width: partitionWidth, height: blockHeight
  };
  const centerBox: Box = { id: "center", kind: "center", x: centerX, y: blockTopY, width: centerWidth, height: blockHeight };

  let cy = partitionContentTopY;
  const centerResourceBoxes = measuredCenterResources.map(r => {
    const box = placeIconLabelBox(r, "center-resource", r.id, centerX + centerWidth / 2 - r.width / 2, cy, resourceTextAlign);
    cy += r.height + spacing.resourceGap;
    return box;
  });

  function placeArea(measured: MeasuredArea | null, boxX: number, boxY: number, boxW: number, boxH: number, suffix: string): AreaBox | null {
    if (!measured) return null;
    const innerW = boxW - 2 * spacing.cellPadding;
    const innerH = boxH - 2 * spacing.cellPadding;
    const { dx, dy } = alignOffset(measured.contentWidth, measured.contentHeight, innerW, innerH, align);
    const contentX = boxX + spacing.cellPadding + dx;
    let ry = boxY + spacing.cellPadding + dy;
    let labelBox: PlacedLabel | null = null;
    let headerIcon: HeaderIcon | null = null;
    // A header (icon+label, OR the plain label-only title every area had
    // before iconLabelLayout existed) is the area's own top-left TITLE, not
    // "cell content" - cellContentAlign's own schema description scopes it
    // to "a cell's RESOURCES" specifically, so a header must stay pinned at
    // the area's own corner regardless of `align`, never picking up
    // alignOffset's dx/dy the way resources legitimately do below. An
    // earlier version of this fix pinned the header to boxX/boxY +
    // cellPadding (internally consistent, but still inset - the same
    // cellPadding RESOURCES get) - that was itself wrong per explicit,
    // repeated instruction: the header sits flush at the area's own
    // literal corner, 0px of any kind of gap, not cellPadding's usual
    // inset. cellPadding remains exactly what it always was for
    // resources/content below the header - this is deliberately a
    // SEPARATE, always-zero offset that only the header ever uses.
    const headerX = boxX;
    const headerY = boxY;
    if (measured.header) {
      const h = measured.header;
      // Icon+label positions come straight from resolveIconLabelBlock's own
      // relative geometry (h.icon/h.labelRel), offset by this header's
      // absolute corner - for the "beside" arrangement this dialect's own
      // default profile uses, icon.x/y are always exactly 0, so headerIcon
      // lands at exactly (headerX, headerY): the same 0px-flush-at-the-
      // literal-corner contract as before, now a consequence of
      // IconLabelBlock's own math rather than hand-derived here.
      headerIcon = {
        id: `${measured.id}${suffix}-icon`, kind: "area-icon", product: h.iconProduct,
        x: headerX + h.icon.x, y: headerY + h.icon.y, width: h.icon.size, height: h.icon.size
      };
      if (h.labelRel) {
        labelBox = {
          text: measured.label, lines: h.labelRel.lines,
          x: headerX + h.labelRel.x, y: headerY + h.labelRel.y, width: h.labelRel.width, height: h.labelRel.height
        };
      }
      ry = headerY + h.height + spacing.labelGap;
    } else if (measured.labelBox) {
      labelBox = { text: measured.label, x: headerX, y: headerY, width: measured.labelBox.width, height: measured.labelBox.height };
      ry = headerY + labelBox.height + spacing.labelGap;
    }
    const authoredMap: Record<string, IconLabelPlacedBox | AreaBox> = {};
    const resources = measured.resources.map(r => {
      const rx = contentX + (measured.contentWidth - r.width) / 2;
      const box = placeIconLabelBox(r, "resource", r.id + suffix, rx, ry, resourceTextAlign);
      authoredMap[r.id] = box;
      ry += r.height + spacing.resourceGap;
      return box;
    });
    // CONTRACT.md §2.13: a top-right badge sitting just above the area's
    // own top border - NOT straddling it (an earlier version centered the
    // badge ON boxY, half in/half out, closer to how Reference A draws it
    // visually) - because the header (this function's headerX/headerY,
    // now flush at the area's own literal corner per explicit instruction)
    // occupies that same y-band starting at boxY with no inset to spare,
    // and an area's own label is NEVER wrapped/width-capped (measureArea's
    // own comment: unlike a resource's textBounds, "area and crosscut
    // labels are not wrapped in v0.1"), so it can extend arbitrarily far
    // right - x-based separation from the header can't be relied on in
    // general, only a real y-band gap can. Sitting fully above (bottom
    // edge exactly at boxY, touching but never crossing it) keeps that
    // guarantee regardless of label length, at the cost of a slightly
    // different straddle than the original AWS reference's own icon.
    const decorationBox = measured.decoration
      ? placeIconLabelBox(
          measured.decoration, "area-decoration", measured.decoration.id + suffix,
          boxX + boxW - spacing.cellPadding - measured.decoration.width, boxY - measured.decoration.height, resourceTextAlign
        )
      : null;
    const areaBox: AreaBox = {
      id: measured.id + suffix, kind: "area", label: measured.label,
      x: boxX, y: boxY, width: boxW, height: boxH, labelBox, headerIcon, resources, decoration: decorationBox,
      authoredMap
    };
    authoredMap[measured.id] = areaBox;
    return areaBox;
  }

  // Cell content hugs the CENTER-facing inner edge of each partition;
  // outward resources (if any exist anywhere in the document) occupy a
  // reserved zone at each partition's own OUTER edge instead - left cells
  // shift right to make room, right cells stay put (their outward zone is
  // further right, past the cell, already inside the widened partition).
  const leftColumnX = partitionLeftX + spacing.partitionInnerPadding + outwardZoneWidth;
  const rightColumnX = partitionRightX + spacing.partitionInnerPadding;
  const leftOutwardZoneX = partitionLeftX + spacing.partitionInnerPadding;

  // CONTRACT.md §2.12: outward resources are vertically centered on their
  // row (same centering approach as a member-hull crosscut's decoration),
  // stacked if more than one, within the shared global zone width.
  function placeOutwardGroup(measuredList: MeasuredOutward[], zoneX: number, zoneWidth: number, rowY: number, rowHeight: number, side: "left" | "right"): IconLabelPlacedBox[] {
    const totalHeight = groupHeight(measuredList, spacing);
    let ry = rowY + rowHeight / 2 - totalHeight / 2;
    return measuredList.map(r => {
      const box = placeIconLabelBox(r, "outward-resource", r.id + r.suffix, zoneX + (zoneWidth - r.width) / 2, ry, resourceTextAlign);
      box.side = side;
      ry += r.height + spacing.resourceGap;
      return box;
    });
  }

  const rows: RowOutput[] = measuredRows.map((mr, i) => {
    const rowY = rowYs[i]!;
    const rowHeight = rowHeights[i]!;
    const suffix = mr.mirrored ? "@left" : "";
    const suffixRight = mr.mirrored ? "@right" : "";
    const leftBox = placeArea(mr.leftMeasured, leftColumnX, rowY, globalCellWidth, rowHeight, suffix);
    const rightBox = placeArea(mr.rightMeasured, rightColumnX, rowY, globalCellWidth, rowHeight, suffixRight);
    const leftSlot: AreaBox | EmptyCellBox = leftBox ?? {
      id: `${mr.row.id}-empty-left`, kind: "empty-cell",
      x: leftColumnX, y: rowY, width: globalCellWidth, height: rowHeight
    };
    const rightSlot: AreaBox | EmptyCellBox = rightBox ?? {
      id: `${mr.row.id}-empty-right`, kind: "empty-cell",
      x: rightColumnX, y: rowY, width: globalCellWidth, height: rowHeight
    };

    const outwardLeft = placeOutwardGroup(mr.leftOutward, leftOutwardZoneX, globalOutwardWidth, rowY, rowHeight, "left");
    const outwardRight = placeOutwardGroup(mr.rightOutward, rightColumnX + globalCellWidth + spacing.outwardGap, globalOutwardWidth, rowY, rowHeight, "right");

    // Step 8: crosscut geometry from its bounds policy - CONTRACT.md §4.
    const crosscutSrc = mr.row.crosscuts?.[0];
    let crosscutBox: CrosscutBox | null = null;
    let decorationBox: IconLabelPlacedBox | null = null;
    if (crosscutSrc) {
      if (crosscutSrc.bounds === "row-span") {
        const spanX1 = leftColumnX;
        const spanX2 = rightColumnX + globalCellWidth;
        crosscutBox = {
          id: crosscutSrc.id, kind: "crosscut", bounds: "row-span", label: crosscutSrc.label ?? null,
          x: spanX1 - spacing.crosscutInset, y: rowY - spacing.crosscutInset,
          width: (spanX2 - spanX1) + 2 * spacing.crosscutInset, height: rowHeight + 2 * spacing.crosscutInset
        };
      } else {
        // member-hull: bounding box of the resolved member boxes only
        // (CONTRACT.md §4 - "nothing wider" than members + connecting
        // center strip, which falls out naturally since a left member and
        // a right member's bounding box already spans the center gap).
        const leftMap = leftBox?.authoredMap ?? {};
        const rightMap = rightBox?.authoredMap ?? {};
        const memberBoxes = crosscutSrc.members
          .flatMap(id => [leftMap[id], rightMap[id]])
          .filter((b): b is IconLabelPlacedBox | AreaBox => Boolean(b));
        const minX = Math.min(...memberBoxes.map(b => b.x));
        const maxX = Math.max(...memberBoxes.map(b => b.x + b.width));
        const minY = Math.min(...memberBoxes.map(b => b.y));
        const maxY = Math.max(...memberBoxes.map(b => b.y + b.height));
        crosscutBox = {
          id: crosscutSrc.id, kind: "crosscut", bounds: "member-hull", label: crosscutSrc.label ?? null,
          x: minX - spacing.crosscutInset, y: minY - spacing.crosscutInset,
          width: (maxX - minX) + 2 * spacing.crosscutInset, height: (maxY - minY) + 2 * spacing.crosscutInset
        };
        const d = measuredDecorations[i];
        if (crosscutSrc.decoration && d) {
          decorationBox = placeIconLabelBox(
            d, "crosscut-decoration", crosscutSrc.decoration.id,
            centerX + centerWidth / 2 - d.width / 2, rowY + rowHeight / 2 - d.height / 2, resourceTextAlign
          );
        }
      }
    }

    return {
      id: mr.row.id, y: rowY, height: rowHeight, left: leftSlot, right: rightSlot,
      crosscut: crosscutBox, decoration: decorationBox,
      outwardLeft, outwardRight
    };
  });

  // Step 9: outside stacks - CONTRACT.md §2.10. Each item is aligned within
  // the stack's own shared width per alignment.outsideStackAlign ("start":
  // v0.1's original left-aligned behavior, ragged wherever item widths
  // differ; "center": every item's own center sits on one shared vertical
  // line, matching a real AWS reference diagram - found from a side-by-side
  // comparison, not the deferred "presentation nicety" this used to be).
  function placeOutsideStack(measuredList: MeasuredResource[], stackX: number, stackWidth: number, side: "left" | "right"): IconLabelPlacedBox[] {
    const maxIconSize = measuredList.reduce((m, r) => Math.max(m, r.iconSize ?? 0), 0);
    let y = blockTopY;
    return measuredList.map(r => {
      let bx: number;
      if (r.arrangement === "beside") {
        // Aligning the ICON within an icon-sized column (maxIconSize), NOT
        // within the whole box's own width (stackWidth, which includes each
        // item's own label and so varies per item): a "beside" item's icon
        // is a small fixed size flush at x=0 within its own block, so
        // aligning the BLOCK's own origin here directly aligns the icon -
        // "center" means every icon in the stack shares one vertical line
        // regardless of how wide any one label is (found by rendering and
        // looking: icons visibly drifted apart when centered against the
        // whole box instead).
        bx = outsideStackAlign === "center" ? stackX + (maxIconSize - r.iconSize) / 2 : stackX;
      } else {
        // Stacked arrangements already center their OWN icon against their
        // OWN label internally (IconLabelBlock's own math) - centering the
        // whole block within stackWidth here is the right outer alignment,
        // not the maxIconSize column above (which assumes icon.x === 0,
        // only true for "beside").
        bx = outsideStackAlign === "center" ? stackX + (stackWidth - r.width) / 2 : stackX;
      }
      // Unlike an area's own headerIcon (which needs a "-icon"-suffixed id
      // distinct from the area's own separately-drawn CELL background
      // rect), an outside-resource item has no such competing rect at all -
      // the icon rect IS the item's only drawn shape, so it keeps the
      // item's own bare id and "outside-resource" kind, preserving every
      // existing selector/predicate that already filters on that kind
      // (e.g. predicates.js's scopeExcludesOutside).
      const box = placeIconLabelBox(r, "outside-resource", r.id, bx, y, resourceTextAlign);
      box.side = side;
      y += r.height + spacing.outsideStackGap;
      return box;
    });
  }
  const outsideLeftBoxes = placeOutsideStack(measuredOutsideLeft, spacing.domainPadding, outsideLeftWidth, "left");
  const outsideRightX = rightEdgeAfterPartitions + (hasScope ? spacing.scopeInset : 0) + spacing.outsideStackOffset;
  const outsideRightBoxes = placeOutsideStack(measuredOutsideRight, outsideRightX, outsideRightWidth, "right");

  const blockBottomWithScope = hasScope ? blockTopY + blockHeight + spacing.scopeInset : blockTopY + blockHeight;
  const outsideLeftBottom = outsideLeftBoxes.length
    ? outsideLeftBoxes[outsideLeftBoxes.length - 1]!.y + outsideLeftBoxes[outsideLeftBoxes.length - 1]!.height
    : blockTopY;
  const outsideRightBottom = outsideRightBoxes.length
    ? outsideRightBoxes[outsideRightBoxes.length - 1]!.y + outsideRightBoxes[outsideRightBoxes.length - 1]!.height
    : blockTopY;
  const domainHeight = Math.max(blockBottomWithScope, outsideLeftBottom, outsideRightBottom) + spacing.domainPadding;

  // Step 10: canvas-limit validation is N/A in v0.1 - CONTRACT.md §6 records
  // the designer's explicit decision that there is no maximum canvas size to
  // validate against yet.

  const domainBox: Box & { label: string | null } = { id: "domain", kind: "domain", label: domain.label ?? null, x: 0, y: 0, width: domainWidth, height: domainHeight };

  return {
    domain: domainBox,
    scope: scopeBox,
    partitions: { left: partitionLeftBox, right: partitionRightBox, center: centerBox },
    centerResources: centerResourceBoxes,
    rows,
    outsideLeft: outsideLeftBoxes,
    outsideRight: outsideRightBoxes,
    resourceTextAlign
  };
}

// Step 11: emit stable geometry and element IDs as one flat list - the
// shape Milestone 6's SVG observer and Milestone 7's assertion kernel will
// key off of. Nested boxes (an area's own label/resources) are already
// tagged with their own stable ids; this just walks the nested `layout`
// result into one array so tests and later stages don't need to know its
// tree shape.
export function flatten(layout: Layout): Box[] {
  const out: Box[] = [layout.domain];
  if (layout.scope) {
    out.push(layout.scope);
    if (layout.scope.headerIcon) out.push(layout.scope.headerIcon);
    for (const a of layout.scope.edgeAttachments ?? []) out.push(a.headerIcon);
  }
  out.push(layout.partitions.left, layout.partitions.right, layout.partitions.center);
  // Every resource-family box (center resources, a cell's own resources,
  // outward resources, area/crosscut decorations, outside-stack items) is
  // an IconLabelBlock now - its own OUTER box (icon+label union) is a
  // logical/measurement construct only, never itself drawn as a <rect>;
  // only its `headerIcon` child is (same convention an area's own header
  // has always used - see placeArea's headerIcon, never pushed as its own
  // separate entry either). Pushing the outer box here would assert a rect
  // render-svg.js never emits under that exact id.
  out.push(...layout.centerResources.map(r => r.headerIcon));
  for (const row of layout.rows) {
    out.push(row.left, row.right);
    // `row.left`/`row.right` are AreaBox | EmptyCellBox - only AreaBox has
    // resources/decoration/headerIcon, so narrow with `in` rather than a
    // truthy check the way the pre-TypeScript version could get away with.
    if ("resources" in row.left) out.push(...row.left.resources.map(r => r.headerIcon));
    if ("resources" in row.right) out.push(...row.right.resources.map(r => r.headerIcon));
    if ("headerIcon" in row.left && row.left.headerIcon) out.push(row.left.headerIcon);
    if ("headerIcon" in row.right && row.right.headerIcon) out.push(row.right.headerIcon);
    if ("decoration" in row.left && row.left.decoration) out.push(row.left.decoration.headerIcon);
    if ("decoration" in row.right && row.right.decoration) out.push(row.right.decoration.headerIcon);
    if (row.crosscut) out.push(row.crosscut);
    if (row.decoration) out.push(row.decoration.headerIcon);
    out.push(...row.outwardLeft.map(r => r.headerIcon), ...row.outwardRight.map(r => r.headerIcon));
  }
  for (const box of [...layout.outsideLeft, ...layout.outsideRight]) {
    out.push(box.headerIcon);
  }
  return out;
}
