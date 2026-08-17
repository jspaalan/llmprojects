// The "IconLabelBlock" concept (name coined here, chat 2026-08-16, per the
// designer's own request: "tälle käsitteelle pitää keksiä hyvä nimi") - the
// ONE reusable primitive for "an icon plus an optional text label", in
// every arrangement this catalog's dialects actually need:
//
//   "beside"            icon | label   (side by side, icon first)
//   "icon-above-label"  icon over label (stacked, icon on top)
//   "label-above-icon"  label over icon (stacked, label on top)
//
// This is the generalization the dialect-catalog README's own "Concept
// vocabulary" table flagged as a known gap when it was written: this
// codebase had TWO separate, inconsistent implementations of "icon plus
// label" (an "inline" side-by-side pair built from
// measureInlineIconLabel(), used only for area/scope headers and outside-
// resource items; and an older "stacked" pair where the icon and label
// share ONE rect stretched to the label's own width - which is exactly
// the bug diagnosed in chat: a resource's label sat inside one big solid
// box with no separate, correctly-sized icon at all). This module
// replaces both with one arrangement-driven implementation, so future
// dialect code reaches for ONE concept instead of reinventing a third
// variant under time pressure.
//
// Composes shared/text-area.ts for the label (never shared/text-layout.ts
// directly) - the label is exactly the kind of "string that needs a
// decision ladder against a budget" text-area.ts exists for, and an
// IconLabelBlock's own job is entirely about CARVING UP its available
// space into "the icon's fixed square" plus "whatever's left over, as the
// label's own TextAreaBox" per arrangement - domain logic specific to
// this composition, so it lives here rather than being re-derived by
// every caller.
//
// Still dialect-agnostic and Node-built-in-free, same reasoning as
// text-layout.ts/text-area.ts's own headers.
import { resolveTextArea } from "./text-area.ts";
import type { TextAreaResult } from "./text-area.ts";

export type IconLabelArrangement = "beside" | "icon-above-label" | "label-above-icon";

export const DEFAULT_ICON_LABEL_GAP = 8;

// A border's TWO distinct jobs, kept as two distinct fields rather than
// one flat bag of properties, because they're resolved by two entirely
// different layers of this codebase:
//   - `padding` is GEOMETRY: how much extra space to reserve around the
//     icon+label duo before anything else may draw there. This module
//     computes with it directly (see totalWidth/totalHeight below) - it's
//     exactly the kind of pure layout math text-area.ts/this file already
//     own.
//   - `paint` is PRESENTATION: stroke thickness/color/line style. This
//     module does NOT resolve these from a presentation profile's tokens/
//     selectors - shared/presentation.js and render-svg.js's paintAttrs()
//     already do exactly that, for every other bordered element in this
//     codebase (area/scope/partition/crosscut). Duplicating that
//     resolution here would create a second, inconsistent path to the
//     same values. `paint` exists purely so the INTENT travels alongside
//     the geometry it affects, in one object, instead of every caller
//     threading border color/width/style through a separate parameter -
//     resolveIconLabelBlock() below copies it onto the result unchanged,
//     never reads its contents.
export interface IconLabelBorder {
  padding: number;
  paint?: {
    thickness?: number;
    color?: string;
    lineStyle?: "solid" | "dashed";
  };
}

// The space available to the icon+label duo, BEFORE border padding is
// subtracted - same preferred/max/maxLines shape text-area.ts's
// TextAreaBox uses for the label alone, because this is that same ladder
// one level up: "does the whole duo fit as given, or does it need to
// grow, and how far". `height` fields are optional for the same reason
// TextAreaBox's are: some callers only ever cap by width/maxLines.
export interface IconLabelBlockBox {
  preferredWidth: number;
  preferredHeight?: number;
  maxWidth?: number;
  maxHeight?: number;
  maxLines?: number;
}

export interface IconLabelBlockOptions {
  arrangement: IconLabelArrangement;
  iconSize: number;
  /** Gap between icon and label along the arrangement's own axis. */
  gap?: number;
  /** Absent or empty => icon-only (see the `label: null` result field). */
  label?: string;
  fontSize: number;
  box: IconLabelBlockBox;
  border?: IconLabelBorder;
}

export interface IconLabelBlockLayout {
  arrangement: IconLabelArrangement;
  /** Icon's rect, relative to this block's own (0,0) origin - already
   * shifted past border.padding, so a caller draws it exactly as given. */
  icon: { x: number; y: number; size: number };
  /** null when no label text was given - an icon-only block. */
  label: (TextAreaResult & { x: number; y: number }) | null;
  /** The icon+label duo's own tight bounding box - no border padding. */
  contentWidth: number;
  contentHeight: number;
  /** contentWidth/Height inflated by border.padding on every side - what
   * a caller should reserve/draw as this block's OUTER box. Equal to
   * contentWidth/Height when no border was given (padding 0). */
  totalWidth: number;
  totalHeight: number;
  /** Carried through unchanged from options.border - see IconLabelBorder's
   * own header for why this module never reads it. */
  border: IconLabelBorder | null;
}

function labelBoxFor(arrangement: IconLabelArrangement, iconSize: number, gap: number, box: IconLabelBlockBox): { preferredWidth: number; preferredHeight?: number; maxWidth?: number; maxHeight?: number; maxLines?: number } {
  if (arrangement === "beside") {
    // The label gets whatever's left of the width after the icon+gap;
    // height is shared with the icon (same row), so it passes through
    // unchanged.
    const reserve = iconSize + gap;
    return {
      preferredWidth: Math.max(0, box.preferredWidth - reserve),
      preferredHeight: box.preferredHeight,
      maxWidth: box.maxWidth !== undefined ? Math.max(0, box.maxWidth - reserve) : undefined,
      maxHeight: box.maxHeight,
      maxLines: box.maxLines
    };
  }
  // Stacked arrangements: the label gets the full width (same column as
  // the icon), but height is reduced by the icon+gap it stacks against.
  const reserve = iconSize + gap;
  return {
    preferredWidth: box.preferredWidth,
    preferredHeight: box.preferredHeight !== undefined ? Math.max(0, box.preferredHeight - reserve) : undefined,
    maxWidth: box.maxWidth,
    maxHeight: box.maxHeight !== undefined ? Math.max(0, box.maxHeight - reserve) : undefined,
    maxLines: box.maxLines
  };
}

export function resolveIconLabelBlock(options: IconLabelBlockOptions): IconLabelBlockLayout {
  const { arrangement, iconSize, fontSize } = options;
  const gap = options.gap ?? DEFAULT_ICON_LABEL_GAP;
  const hasLabel = Boolean(options.label);

  const labelResult = hasLabel
    ? resolveTextArea(options.label as string, fontSize, labelBoxFor(arrangement, iconSize, hasLabel ? gap : 0, options.box))
    : null;
  const labelWidth = labelResult?.width ?? 0;
  const labelHeight = labelResult?.height ?? 0;
  const effectiveGap = hasLabel ? gap : 0;

  let contentWidth: number;
  let contentHeight: number;
  let icon: { x: number; y: number; size: number };
  let label: (TextAreaResult & { x: number; y: number }) | null = null;

  if (arrangement === "beside") {
    // Icon flush at the left edge, label immediately beside it, both
    // vertically centered against whichever of the two is taller - the
    // same rule this codebase's existing "Header" concept already uses
    // for area/scope headers (measureInlineIconLabel), now named and
    // generalized here rather than left as a one-off.
    contentWidth = iconSize + effectiveGap + labelWidth;
    contentHeight = Math.max(iconSize, labelHeight);
    icon = { x: 0, y: (contentHeight - iconSize) / 2, size: iconSize };
    if (labelResult) label = { ...labelResult, x: iconSize + effectiveGap, y: (contentHeight - labelHeight) / 2 };
  } else {
    // Stacked arrangements: unlike "beside", there's no established
    // left-flush precedent to inherit - both stacked variants are new
    // (chat 2026-08-16). Horizontally CENTERING the narrower of icon/
    // label against the wider one is the deliberate choice here (matches
    // how a toolbox palette icon sits centered above its own caption,
    // rather than left-aligned against a caption that may be much wider
    // or narrower than the icon itself).
    contentWidth = Math.max(iconSize, labelWidth);
    contentHeight = iconSize + effectiveGap + labelHeight;
    const iconX = (contentWidth - iconSize) / 2;
    const labelX = (contentWidth - labelWidth) / 2;
    if (arrangement === "icon-above-label") {
      icon = { x: iconX, y: 0, size: iconSize };
      if (labelResult) label = { ...labelResult, x: labelX, y: iconSize + effectiveGap };
    } else {
      icon = { x: iconX, y: labelHeight + effectiveGap, size: iconSize };
      if (labelResult) label = { ...labelResult, x: labelX, y: 0 };
    }
  }

  const padding = options.border?.padding ?? 0;
  if (padding > 0) {
    icon = { ...icon, x: icon.x + padding, y: icon.y + padding };
    if (label) label = { ...label, x: label.x + padding, y: label.y + padding };
  }

  return {
    arrangement,
    icon,
    label,
    contentWidth,
    contentHeight,
    totalWidth: contentWidth + 2 * padding,
    totalHeight: contentHeight + 2 * padding,
    border: options.border ?? null
  };
}
