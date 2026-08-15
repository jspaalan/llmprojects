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
import { collectRows, outwardEntries } from "./model-walk.js";
import { measureText, measureWrappedText, resolveMetrics, DEFAULT_DECORATION_ICON_SIZE } from "./measure.js";

function groupHeight(measuredList, spacing) {
  return measuredList.reduce((s, r) => s + r.height, 0) + Math.max(0, measuredList.length - 1) * spacing.resourceGap;
}

// `textBounds` (layoutProfile.textBounds?.resource, or null) governs every
// resource's label uniformly, regardless of where it ends up placed (area
// cell, center, outside stack, outward) - the same "resource" presentation
// selector already applies to all of them, so one wrap budget for all of
// them is the consistent choice (see layout-profile.schema.json's own
// description of why textBounds is per-element-TYPE, not per-placement).
// When textBounds is null (profile predates this field, or the dialect
// author chose not to set one), labels stay single-line/unbounded -
// existing profiles/fixtures behave exactly as before.
function measureResource(resource, metrics, spacing, textBounds, iconSizeFallback) {
  const iconSize = metrics.iconSizeForResource(resource.id, iconSizeFallback);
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
    id: resource.id,
    product: resource.product,
    label: resource.label ?? null,
    labelLines,
    iconSize,
    labelBox,
    width: Math.max(iconSize, labelBox ? labelBox.width : 0),
    height: iconSize + (labelBox ? spacing.labelGap + labelBox.height : 0)
  };
}

// Shared "inline" icon+label geometry: icon flush at one edge, label
// immediately beside it (iconLabelGap apart), vertically centered against
// whichever of the two is taller. This is the exact same visual pattern
// whether it's attached to an area's own top-left header
// (measureAreaHeader) or, per iconLabelLayout.outsideResource, an
// outsideLeft/outsideRight item's own icon+label pair
// (measureInlineResource) - factored out once rather than duplicated.
function measureInlineIconLabel(iconSize, labelBox, spacing) {
  const gap = spacing.iconLabelGap ?? 8;
  const width = iconSize + (labelBox ? gap + labelBox.width : 0);
  const height = Math.max(iconSize, labelBox ? labelBox.height : 0);
  return { iconSize, labelBox, width, height };
}

// layout-profile.schema.json's iconLabelLayout.area === "inline": an area
// authored with its own `icon` (content.schema.json) gets a small icon at
// its own top-left, its label placed to the right on the same line and
// vertically centered against the icon - rather than the plain
// label-only header every area used before this existed. `header.width`/
// `header.height` replace what `labelBox` alone contributed to the area's
// intrinsic size; `header.iconSize`/`header.labelBox` are what placeArea
// needs to actually position the icon rect and label text independently
// (unlike a resource's label, this one is never centered under the icon -
// SVG-CONTRACT.md's alignment addendum: inline labels sit beside a
// fixed-position icon, in their own sub-area, always left-aligned there).
function measureAreaHeader(area, metrics, spacing, iconLabelLayoutArea) {
  const labelBox = area.label ? measureText(area.label, metrics.fontSize) : null;
  if (!area.icon || iconLabelLayoutArea !== "inline") return { labelBox, header: null };
  const iconSize = metrics.iconSizeForArea(area.id);
  const inline = measureInlineIconLabel(iconSize, labelBox, spacing);
  return { labelBox: null, header: { ...inline, iconProduct: area.icon } };
}

// Same shape as measureAreaHeader, for CONTRACT.md §2.11's scope frame
// (e.g. a VPC) - a cross-cutting container spanning BOTH partitions, not
// scoped to one cell, but the same "top-left icon+label header" role.
// UNLIKE an area, a scope's OWN box size never depends on its header
// (CONTRACT.md §2.11: sized from the partition block it encloses, not
// from its own label) - so this only measures the header, it never feeds
// back into scopeBox's own width/height the way measureArea's
// contentWidth/contentHeight do.
function measureScopeHeader(scope, metrics, spacing, iconLabelLayoutScope) {
  const labelBox = scope.label ? measureText(scope.label, metrics.fontSize) : null;
  if (!scope.icon || iconLabelLayoutScope !== "inline") return { labelBox, header: null };
  const iconSize = metrics.iconSizeForScope();
  const inline = measureInlineIconLabel(iconSize, labelBox, spacing);
  return { labelBox: null, header: { ...inline, iconProduct: scope.icon } };
}

// iconLabelLayout.outsideResource === "inline" (layout-profile.schema.json):
// an outsideLeft/outsideRight item gets the same small-icon-then-label
// arrangement as an area's own inline header, instead of measureResource's
// icon-fills-the-box pattern - a real AWS reference draws standalone
// services sitting outside the VPC this way, not as a big colored box.
// `textBounds` wrapping still applies (same budget every other resource
// label gets - measure.js's own reasoning for a single per-dialect budget).
function measureInlineResource(resource, metrics, spacing, textBounds, iconSizeFallback) {
  const iconSize = metrics.iconSizeForResource(resource.id, iconSizeFallback);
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
  const inline = measureInlineIconLabel(iconSize, labelBox, spacing);
  return { id: resource.id, product: resource.product, label: resource.label ?? null, labelLines, ...inline, inline: true };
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
function placeScopeEdgeAttachments(measured, scopeX, scopeY, scopeWidth, scopeHeight, spacing) {
  const out = [];
  for (const edge of ["left", "right"]) {
    const items = measured.filter(a => a.edge === edge);
    const totalHeight = groupHeight(items, spacing);
    let y = scopeY + scopeHeight / 2 - totalHeight / 2;
    for (const a of items) {
      const iconX = edge === "left" ? scopeX - a.iconSize / 2 : scopeX + scopeWidth - a.iconSize / 2;
      const gap = spacing.iconLabelGap ?? 8;
      const headerIcon = { id: a.id, kind: "scope-edge-attachment", product: a.product, x: iconX, y, width: a.iconSize, height: a.iconSize };
      const labelBox = a.labelBox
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

function measureArea(area, metrics, spacing, textBounds, iconLabelLayoutArea) {
  const { labelBox, header } = measureAreaHeader(area, metrics, spacing, iconLabelLayoutArea);
  const headerWidth = header ? header.width : (labelBox ? labelBox.width : 0);
  const headerHeight = header ? header.height : (labelBox ? labelBox.height : 0);
  const resources = (area.resources ?? []).map(r => measureResource(r, metrics, spacing, textBounds));
  const contentWidth = Math.max(headerWidth, ...resources.map(r => r.width), 0);
  const contentHeight =
    (headerHeight > 0 ? headerHeight + spacing.labelGap : 0) +
    resources.reduce((s, r) => s + r.height, 0) +
    Math.max(0, resources.length - 1) * spacing.resourceGap;
  // CONTRACT.md §2.13: a top-right corner badge, NOT flow content - never
  // measured into contentWidth/contentHeight above, per the schema's own
  // "does not affect the area's own intrinsic width/height" note.
  const decoration = area.decoration ? measureResource(area.decoration, metrics, spacing, null, DEFAULT_DECORATION_ICON_SIZE) : null;
  return { id: area.id, label: area.label ?? null, labelBox, header, resources, decoration, contentWidth, contentHeight };
}

// "center" both axes per layout-profile.schema.json's own description of
// cellContentAlign ("wider/taller"); "start" places content flush at the
// area's own top-left inset. Each resource within an area is always
// horizontally centered on the area's own content column regardless of this
// setting - a per-resource alignment knob is not evidenced by either
// reference and would be premature (hard constraint #15).
function alignOffset(contentW, contentH, boxW, boxH, align) {
  if (align === "start") return { dx: 0, dy: 0 };
  return { dx: (boxW - contentW) / 2, dy: (boxH - contentH) / 2 };
}

export function computeLayout(content, layoutProfile, presentation) {
  const spacing = layoutProfile.spacing;
  const align = layoutProfile.alignment?.cellContentAlign ?? "center";
  const resourceTextAlign = layoutProfile.alignment?.resourceTextAlign ?? "start";
  const outsideStackAlign = layoutProfile.alignment?.outsideStackAlign ?? "start";
  const iconLabelLayoutArea = layoutProfile.iconLabelLayout?.area ?? "none";
  const outsideResourceLayout = layoutProfile.iconLabelLayout?.outsideResource ?? "stacked";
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
  const scopeEdgeAttachments = (domain.scope?.edgeAttachments ?? []).map(a => ({ ...measureInlineResource(a, metrics, spacing, textBounds), edge: a.edge }));
  const gapForEdgeAttachments = spacing.iconLabelGap ?? 8;
  const protrusion = items => items.reduce((m, a) => Math.max(m, a.iconSize / 2 + (a.labelBox ? gapForEdgeAttachments + a.labelBox.width : 0)), 0);
  const leftEdgeProtrusion = protrusion(scopeEdgeAttachments.filter(a => a.edge === "left"));
  const rightEdgeProtrusion = protrusion(scopeEdgeAttachments.filter(a => a.edge === "right"));

  const rowsInfo = collectRows(content);
  const measuredRows = rowsInfo.map(({ row, path, cellAreas }) => {
    const mirroredEntry = cellAreas.find(c => c.mirrored);
    const leftEntry = mirroredEntry ?? cellAreas.find(c => c.side === "left");
    const rightEntry = mirroredEntry ?? cellAreas.find(c => c.side === "right");
    const outward = outwardEntries(row, path).map(o => ({ ...measureResource(o.resource, metrics, spacing, textBounds), suffix: o.mirrored ? `@${o.side}` : "", side: o.side }));
    return {
      row,
      mirrored: !!mirroredEntry,
      leftMeasured: leftEntry ? measureArea(leftEntry.area, metrics, spacing, textBounds, iconLabelLayoutArea) : null,
      rightMeasured: rightEntry ? measureArea(rightEntry.area, metrics, spacing, textBounds, iconLabelLayoutArea) : null,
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
  const measuredCenterResources = centerResourcesRaw.map(r => measureResource(r, metrics, spacing, textBounds));
  const centerResourcesHeight =
    measuredCenterResources.reduce((s, r) => s + r.height, 0) +
    Math.max(0, measuredCenterResources.length - 1) * spacing.resourceGap;
  const centerResourcesWidth = measuredCenterResources.reduce((m, r) => Math.max(m, r.width), 0);

  const measuredDecorations = measuredRows.map(mr => {
    const crosscut = mr.row.crosscuts?.[0];
    return crosscut?.decoration ? measureResource(crosscut.decoration, metrics, spacing, textBounds) : null;
  });
  const maxDecorationWidth = measuredDecorations.reduce((m, d) => (d ? Math.max(m, d.width) : m), 0);

  // Step 5: center's width is its widest occupant, or the profile's floor,
  // whichever is larger (brief §6) - occupants are the before-rows center
  // resources AND any row's member-hull decoration, since a decoration also
  // has to fit in the same column.
  const centerWidth = Math.max(spacing.centerMinWidth, centerResourcesWidth, maxDecorationWidth);

  const outsideLeftItems = domain.outsideLeft ?? [];
  const outsideRightItems = domain.outsideRight ?? [];
  const measureOutside = r => outsideResourceLayout === "inline"
    ? measureInlineResource(r, metrics, spacing, textBounds)
    : measureResource(r, metrics, spacing, textBounds);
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

  const rowYs = [];
  {
    let y = rowsStartY;
    for (const h of rowHeights) {
      rowYs.push(y);
      y += h + spacing.rowGap;
    }
  }
  const lastRowBottom = rowHeights.length
    ? rowYs[rowYs.length - 1] + rowHeights[rowHeights.length - 1]
    : rowsStartY;
  const blockHeight = lastRowBottom - blockTopY + spacing.partitionInnerPadding;

  // Step 7: scope frame - CONTRACT.md §2.11, encloses partitions + center's
  // before-rows content, MUST NOT enclose outsideLeft/outsideRight (so it's
  // sized from the partition block alone, not from the outside stacks).
  let scopeBox = null;
  if (hasScope) {
    const scopeX = partitionLeftX - spacing.scopeInset;
    const scopeY = blockTopY - spacing.scopeInset;
    const { labelBox: plainLabelBox, header: scopeHeader } = measureScopeHeader(domain.scope, metrics, spacing, iconLabelLayoutScope);
    // Flush at the scope frame's own literal corner (0px), same
    // corner-pinning contract an area's header has (placeArea's
    // headerX/headerY) - v0.1 never rendered a scope's label at all, in
    // any mode, so this is the first time it exists, not a migration from
    // some other offset.
    let scopeLabelBox = null;
    let scopeHeaderIcon = null;
    if (scopeHeader) {
      scopeHeaderIcon = { id: "scope-icon", kind: "scope-icon", product: scopeHeader.iconProduct, x: scopeX, y: scopeY, width: scopeHeader.iconSize, height: scopeHeader.iconSize };
      if (scopeHeader.labelBox) {
        scopeLabelBox = {
          text: domain.scope.label, x: scopeX + scopeHeader.iconSize + (spacing.iconLabelGap ?? 8),
          y: scopeY + (scopeHeader.height - scopeHeader.labelBox.height) / 2, width: scopeHeader.labelBox.width, height: scopeHeader.labelBox.height
        };
      }
    } else if (plainLabelBox) {
      scopeLabelBox = { text: domain.scope.label, x: scopeX, y: scopeY, width: plainLabelBox.width, height: plainLabelBox.height };
    }
    const scopeWidth = rightEdgeAfterPartitions - partitionLeftX + 2 * spacing.scopeInset;
    const scopeHeight = blockHeight + 2 * spacing.scopeInset;
    scopeBox = {
      id: "scope",
      kind: "scope",
      label: domain.scope.label ?? null,
      x: scopeX,
      y: scopeY,
      width: scopeWidth,
      height: scopeHeight,
      headerIcon: scopeHeaderIcon,
      labelBox: scopeLabelBox,
      edgeAttachments: placeScopeEdgeAttachments(scopeEdgeAttachments, scopeX, scopeY, scopeWidth, scopeHeight, spacing)
    };
  }

  const partitionLeftBox = {
    id: "partition-left", kind: "partition", side: "left", label: domain.partitions.left?.label ?? null,
    x: partitionLeftX, y: blockTopY, width: partitionWidth, height: blockHeight
  };
  const partitionRightBox = {
    id: "partition-right", kind: "partition", side: "right", label: domain.partitions.right?.label ?? null,
    x: partitionRightX, y: blockTopY, width: partitionWidth, height: blockHeight
  };
  const centerBox = { id: "center", kind: "center", x: centerX, y: blockTopY, width: centerWidth, height: blockHeight };

  let cy = partitionContentTopY;
  const centerResourceBoxes = measuredCenterResources.map(r => {
    const box = {
      id: r.id, kind: "center-resource", product: r.product, label: r.label, labelLines: r.labelLines,
      x: centerX + centerWidth / 2 - r.width / 2, y: cy, width: r.width, height: r.height
    };
    cy += r.height + spacing.resourceGap;
    return box;
  });

  function placeArea(measured, boxX, boxY, boxW, boxH, suffix) {
    if (!measured) return null;
    const innerW = boxW - 2 * spacing.cellPadding;
    const innerH = boxH - 2 * spacing.cellPadding;
    const { dx, dy } = alignOffset(measured.contentWidth, measured.contentHeight, innerW, innerH, align);
    const contentX = boxX + spacing.cellPadding + dx;
    let ry = boxY + spacing.cellPadding + dy;
    let labelBox = null;
    let headerIcon = null;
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
      headerIcon = { id: `${measured.id}${suffix}-icon`, kind: "area-icon", product: h.iconProduct, x: headerX, y: headerY, width: h.iconSize, height: h.iconSize };
      // Vertically centered against the icon, never against the whole
      // header height being taller for some OTHER reason - h.height is
      // already max(iconSize, labelBox.height), so this centers the
      // shorter of the two against the taller. Never horizontally centered
      // (SVG-CONTRACT.md's alignment addendum): an inline label always
      // starts immediately after the icon + iconLabelGap, regardless of
      // resourceTextAlign.
      if (h.labelBox) {
        labelBox = {
          text: measured.label, x: headerX + h.iconSize + (spacing.iconLabelGap ?? 8),
          y: headerY + (h.height - h.labelBox.height) / 2, width: h.labelBox.width, height: h.labelBox.height
        };
      }
      ry = headerY + h.height + spacing.labelGap;
    } else if (measured.labelBox) {
      labelBox = { text: measured.label, x: headerX, y: headerY, width: measured.labelBox.width, height: measured.labelBox.height };
      ry = headerY + labelBox.height + spacing.labelGap;
    }
    const authoredMap = {};
    const resources = measured.resources.map(r => {
      const rx = contentX + (measured.contentWidth - r.width) / 2;
      const box = {
        id: r.id + suffix, kind: "resource", product: r.product, label: r.label, labelLines: r.labelLines,
        x: rx, y: ry, width: r.width, height: r.height
      };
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
      ? {
          id: measured.decoration.id + suffix, kind: "area-decoration", product: measured.decoration.product, label: measured.decoration.label,
          x: boxX + boxW - spacing.cellPadding - measured.decoration.width, y: boxY - measured.decoration.height,
          width: measured.decoration.width, height: measured.decoration.height
        }
      : null;
    const areaBox = {
      id: measured.id + suffix, kind: "area", label: measured.label,
      x: boxX, y: boxY, width: boxW, height: boxH, labelBox, headerIcon, resources, decoration: decorationBox
    };
    authoredMap[measured.id] = areaBox;
    areaBox.authoredMap = authoredMap;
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
  function placeOutwardGroup(measuredList, zoneX, zoneWidth, rowY, rowHeight, side) {
    const totalHeight = groupHeight(measuredList, spacing);
    let ry = rowY + rowHeight / 2 - totalHeight / 2;
    return measuredList.map(r => {
      const box = {
        id: r.id + r.suffix, kind: "outward-resource", side, product: r.product, label: r.label, labelLines: r.labelLines,
        x: zoneX + (zoneWidth - r.width) / 2, y: ry, width: r.width, height: r.height
      };
      ry += r.height + spacing.resourceGap;
      return box;
    });
  }

  const rows = measuredRows.map((mr, i) => {
    const rowY = rowYs[i];
    const rowHeight = rowHeights[i];
    const suffix = mr.mirrored ? "@left" : "";
    const suffixRight = mr.mirrored ? "@right" : "";
    const leftBox = placeArea(mr.leftMeasured, leftColumnX, rowY, globalCellWidth, rowHeight, suffix);
    const rightBox = placeArea(mr.rightMeasured, rightColumnX, rowY, globalCellWidth, rowHeight, suffixRight);
    const leftSlot = leftBox ?? {
      id: `${mr.row.id}-empty-left`, kind: "empty-cell",
      x: leftColumnX, y: rowY, width: globalCellWidth, height: rowHeight
    };
    const rightSlot = rightBox ?? {
      id: `${mr.row.id}-empty-right`, kind: "empty-cell",
      x: rightColumnX, y: rowY, width: globalCellWidth, height: rowHeight
    };

    const outwardLeft = placeOutwardGroup(mr.leftOutward, leftOutwardZoneX, globalOutwardWidth, rowY, rowHeight, "left");
    const outwardRight = placeOutwardGroup(mr.rightOutward, rightColumnX + globalCellWidth + spacing.outwardGap, globalOutwardWidth, rowY, rowHeight, "right");

    // Step 8: crosscut geometry from its bounds policy - CONTRACT.md §4.
    const crosscutSrc = mr.row.crosscuts?.[0];
    let crosscutBox = null;
    let decorationBox = null;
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
          .filter(Boolean);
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
          decorationBox = {
            id: crosscutSrc.decoration.id, kind: "crosscut-decoration", product: d.product, label: d.label, labelLines: d.labelLines,
            x: centerX + centerWidth / 2 - d.width / 2, y: rowY + rowHeight / 2 - d.height / 2,
            width: d.width, height: d.height
          };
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
  function placeOutsideStack(measuredList, stackX, stackWidth, side) {
    const maxIconSize = measuredList.reduce((m, r) => Math.max(m, r.iconSize ?? 0), 0);
    let y = blockTopY;
    return measuredList.map(r => {
      let box;
      if (r.inline) {
        // Aligning the ICON within an icon-sized column (maxIconSize), NOT
        // within the whole box's own width (stackWidth, which includes each
        // item's own label and so varies per item): an inline item's icon
        // is a small fixed size, so "center" here means every icon in the
        // stack shares one vertical line regardless of how wide any one
        // label is - centering against stackWidth instead would shift the
        // ICON itself further right for every item with a narrower label
        // than the stack's widest, the opposite of a shared line (found by
        // rendering and looking: icons visibly drifted apart). Since every
        // resource in practice shares one DEFAULT_ICON_SIZE unless a
        // presentation rule overrides a specific one, maxIconSize usually
        // equals every r.iconSize and this offset is simply 0 either way -
        // "center" only visibly differs from "start" for the rare case of
        // genuinely mixed icon sizes within one stack.
        const ix = outsideStackAlign === "center" ? stackX + (maxIconSize - r.iconSize) / 2 : stackX;
        // Unlike an area's own headerIcon (which needs a "-icon"-suffixed id
        // distinct from the area's own separately-drawn CELL background
        // rect), an outside-resource item has no such competing rect at all -
        // whether "stacked" or "inline", the icon rect IS the item's only
        // drawn shape, so it keeps the item's own bare id and "outside-resource"
        // kind, preserving every existing selector/predicate that already
        // filters on that kind (e.g. predicates.js's scopeExcludesOutside).
        const headerIcon = { id: r.id, kind: "outside-resource", product: r.product, x: ix, y, width: r.iconSize, height: r.iconSize };
        const labelBox = r.labelBox
          ? {
              text: r.label, x: ix + r.iconSize + (spacing.iconLabelGap ?? 8),
              y: y + (r.height - r.labelBox.height) / 2, width: r.labelBox.width, height: r.labelBox.height, lines: r.labelLines
            }
          : null;
        box = { id: r.id, kind: "outside-resource", side, x: ix, y, width: r.width, height: r.height, headerIcon, labelBox };
      } else {
        const bx = outsideStackAlign === "center" ? stackX + (stackWidth - r.width) / 2 : stackX;
        box = { id: r.id, kind: "outside-resource", side, product: r.product, label: r.label, labelLines: r.labelLines, x: bx, y, width: r.width, height: r.height };
      }
      y += r.height + spacing.outsideStackGap;
      return box;
    });
  }
  const outsideLeftBoxes = placeOutsideStack(measuredOutsideLeft, spacing.domainPadding, outsideLeftWidth, "left");
  const outsideRightX = rightEdgeAfterPartitions + (hasScope ? spacing.scopeInset : 0) + spacing.outsideStackOffset;
  const outsideRightBoxes = placeOutsideStack(measuredOutsideRight, outsideRightX, outsideRightWidth, "right");

  const blockBottomWithScope = hasScope ? blockTopY + blockHeight + spacing.scopeInset : blockTopY + blockHeight;
  const outsideLeftBottom = outsideLeftBoxes.length
    ? outsideLeftBoxes[outsideLeftBoxes.length - 1].y + outsideLeftBoxes[outsideLeftBoxes.length - 1].height
    : blockTopY;
  const outsideRightBottom = outsideRightBoxes.length
    ? outsideRightBoxes[outsideRightBoxes.length - 1].y + outsideRightBoxes[outsideRightBoxes.length - 1].height
    : blockTopY;
  const domainHeight = Math.max(blockBottomWithScope, outsideLeftBottom, outsideRightBottom) + spacing.domainPadding;

  // Step 10: canvas-limit validation is N/A in v0.1 - CONTRACT.md §6 records
  // the designer's explicit decision that there is no maximum canvas size to
  // validate against yet.

  const domainBox = { id: "domain", kind: "domain", label: domain.label ?? null, x: 0, y: 0, width: domainWidth, height: domainHeight };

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
export function flatten(layout) {
  const out = [layout.domain];
  if (layout.scope) {
    out.push(layout.scope);
    if (layout.scope.headerIcon) out.push(layout.scope.headerIcon);
    for (const a of layout.scope.edgeAttachments ?? []) out.push(a.headerIcon);
  }
  out.push(layout.partitions.left, layout.partitions.right, layout.partitions.center);
  out.push(...layout.centerResources);
  for (const row of layout.rows) {
    out.push(row.left, row.right);
    if (row.left.resources) out.push(...row.left.resources);
    if (row.right.resources) out.push(...row.right.resources);
    if (row.left.headerIcon) out.push(row.left.headerIcon);
    if (row.right.headerIcon) out.push(row.right.headerIcon);
    if (row.left.decoration) out.push(row.left.decoration);
    if (row.right.decoration) out.push(row.right.decoration);
    if (row.crosscut) out.push(row.crosscut);
    if (row.decoration) out.push(row.decoration);
    out.push(...row.outwardLeft, ...row.outwardRight);
  }
  // An inline outside-resource's own conceptual box (icon+label union) is
  // never itself drawn as a <rect> - only its headerIcon child is (same as
  // an area's own inline header - see placeArea's headerIcon, never added
  // to flatten() as its own separate entry either). Pushing the outer box
  // here for an inline item would assert a rect that render-svg.js never
  // emits under that exact id.
  for (const box of [...layout.outsideLeft, ...layout.outsideRight]) {
    out.push(box.headerIcon ?? box);
  }
  return out;
}
