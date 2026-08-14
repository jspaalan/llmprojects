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
  const gap = spacing.iconLabelGap ?? 8;
  const width = iconSize + (labelBox ? gap + labelBox.width : 0);
  const height = Math.max(iconSize, labelBox ? labelBox.height : 0);
  return { labelBox: null, header: { iconSize, iconProduct: area.icon, labelBox, width, height } };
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
  const iconLabelLayoutArea = layoutProfile.iconLabelLayout?.area ?? "none";
  const metrics = resolveMetrics(presentation);
  const domain = content.domain;
  const hasScope = !!domain.scope;
  const textBounds = layoutProfile.textBounds?.resource ?? null;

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
  const measuredOutsideLeft = outsideLeftItems.map(r => measureResource(r, metrics, spacing, textBounds));
  const measuredOutsideRight = outsideRightItems.map(r => measureResource(r, metrics, spacing, textBounds));
  const outsideLeftWidth = measuredOutsideLeft.reduce((m, r) => Math.max(m, r.width), 0);
  const outsideRightWidth = measuredOutsideRight.reduce((m, r) => Math.max(m, r.width), 0);

  // Step 6: place the three-column grid, left to right.
  let x = spacing.domainPadding;
  if (measuredOutsideLeft.length) x += outsideLeftWidth + spacing.outsideStackOffset;
  if (hasScope) x += spacing.scopeInset;

  const partitionLeftX = x;
  const partitionWidth = globalCellWidth + 2 * spacing.partitionInnerPadding + outwardZoneWidth;
  const centerX = partitionLeftX + partitionWidth;
  const partitionRightX = centerX + centerWidth;
  const rightEdgeAfterPartitions = partitionRightX + partitionWidth;

  let domainWidth = rightEdgeAfterPartitions;
  if (hasScope) domainWidth += spacing.scopeInset;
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
  const scopeBox = hasScope
    ? {
        id: "scope",
        kind: "scope",
        label: domain.scope.label ?? null,
        x: partitionLeftX - spacing.scopeInset,
        y: blockTopY - spacing.scopeInset,
        width: rightEdgeAfterPartitions - partitionLeftX + 2 * spacing.scopeInset,
        height: blockHeight + 2 * spacing.scopeInset
      }
    : null;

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
    if (measured.header) {
      const h = measured.header;
      headerIcon = { id: `${measured.id}${suffix}-icon`, product: h.iconProduct, x: contentX, y: ry, width: h.iconSize, height: h.iconSize };
      // Vertically centered against the icon, never against the whole
      // header height being taller for some OTHER reason - h.height is
      // already max(iconSize, labelBox.height), so this centers the
      // shorter of the two against the taller. Never horizontally centered
      // (SVG-CONTRACT.md's alignment addendum): an inline label always
      // starts immediately after the icon + iconLabelGap, regardless of
      // resourceTextAlign.
      if (h.labelBox) {
        labelBox = {
          text: measured.label, x: contentX + h.iconSize + (spacing.iconLabelGap ?? 8),
          y: ry + (h.height - h.labelBox.height) / 2, width: h.labelBox.width, height: h.labelBox.height
        };
      }
      ry += h.height + spacing.labelGap;
    } else if (measured.labelBox) {
      labelBox = { text: measured.label, x: contentX, y: ry, width: measured.labelBox.width, height: measured.labelBox.height };
      ry += labelBox.height + spacing.labelGap;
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
    // CONTRACT.md §2.13: a top-right badge straddling the area's own top
    // border (y centered ON boxY, not inset below it) - closer to how
    // Reference A actually draws it, and NOT incidentally: for whichever
    // area's own label is the widest content in the whole document (the one
    // that sets globalCellWidth for every area), that label already fills
    // its line edge to edge with zero horizontal slack, so a badge sharing
    // that same vertical band inevitably clips it (found visually - the
    // very first version sat fully inside the corner, at the label's own
    // height, and did exactly that). Straddling the border instead keeps
    // the badge's vertical span entirely above where the label starts
    // (boxY + cellPadding), so their x-ranges can overlap harmlessly since
    // their y-ranges never do.
    const decorationBox = measured.decoration
      ? {
          id: measured.decoration.id + suffix, kind: "area-decoration", product: measured.decoration.product, label: measured.decoration.label,
          x: boxX + boxW - spacing.cellPadding - measured.decoration.width, y: boxY - measured.decoration.height / 2,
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

  // Step 9: outside stacks - CONTRACT.md §2.10. Stack items left-aligned
  // within their own column; per-item horizontal centering within the
  // stack's own width is a presentation nicety not evidenced as required by
  // either reference and deferred (hard constraint #15).
  function placeOutsideStack(measuredList, stackX, side) {
    let y = blockTopY;
    return measuredList.map(r => {
      const box = { id: r.id, kind: "outside-resource", side, product: r.product, label: r.label, labelLines: r.labelLines, x: stackX, y, width: r.width, height: r.height };
      y += r.height + spacing.outsideStackGap;
      return box;
    });
  }
  const outsideLeftBoxes = placeOutsideStack(measuredOutsideLeft, spacing.domainPadding, "left");
  const outsideRightX = rightEdgeAfterPartitions + (hasScope ? spacing.scopeInset : 0) + spacing.outsideStackOffset;
  const outsideRightBoxes = placeOutsideStack(measuredOutsideRight, outsideRightX, "right");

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
  if (layout.scope) out.push(layout.scope);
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
  out.push(...layout.outsideLeft, ...layout.outsideRight);
  return out;
}
