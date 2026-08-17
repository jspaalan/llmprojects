// The "TextArea" concept (named by the designer, chat 2026-08-16): the one
// place that owns EVERY outcome of "I have a string and a box, what do I
// actually draw" - not just wrapping (shared/text-layout.ts's own job),
// but the full decision ladder a caller needs before it can commit to a
// final box size:
//
//   1. the text fits its allotted space on ONE line               -> "single-line"
//   2. it doesn't fit one line, but wrapped fits the allotted space -> "wrapped"
//   3. it doesn't fit the allotted space even wrapped, but the box   -> "grown"
//      is allowed to grow (horizontally and/or vertically) up to
//      some max, and wrapped text fits THAT
//   4. it doesn't fit even at the max grown size, so it's           -> "truncated"
//      truncated with an ellipsis - the full text is carried on the
//      result so a capable renderer can still offer it as a hover
//      popup (SVG <title>, HTML title=... - deliberately NOT decided
//      here: this module knows nothing about SVG/HTML/PNG, that's
//      each renderer's own concern, per this repo's existing
//      dialect-agnostic-vs-dialect-specific split - see this file's
//      own module boundary note below)
//
// This is deliberately a SEPARATE, higher layer above text-layout.ts:
// text-layout.ts's wrapText() only ever answers "does this fit ONE fixed
// budget" - it has no notion of "try a bigger budget before giving up".
// resolveTextArea() below is the policy that tries progressively larger
// budgets in the order above and picks the first one that captures the
// whole string, falling back to truncation only when even the largest
// allowed budget can't. Two small, single-purpose layers (mechanism vs.
// policy) rather than one function trying to do both.
//
// Still dialect-agnostic and Node-built-in-free (same reasoning as
// text-layout.ts's own header: bundlable into a standalone file://
// page unmodified) - a dialect's layout-profile decides WHAT preferred/
// max box a given element type gets (paired-partition-map's
// `textBounds`, extended here with maxWidth/maxHeight), this module only
// decides what to do once that box is known.
import { wrapText, measureTextWidth, LINE_HEIGHT_EM, DEFAULT_MAX_LINES, DEFAULT_ELLIPSIS } from "./text-layout.ts";

export interface TextAreaBox {
  /** The space this text is normally allotted, before any growth. */
  preferredWidth: number;
  /**
   * Omit when the caller only ever bounds line count via `maxLines`
   * (e.g. no vertical layout pressure) rather than a real height budget.
   */
  preferredHeight?: number;
  /**
   * How far the box may grow past `preferredWidth` before this text is
   * truncated instead. Omitted, or equal to `preferredWidth` => no
   * horizontal growth is allowed (tier 3 never triggers on width alone).
   */
  maxWidth?: number;
  /**
   * How far the box may grow past `preferredHeight` before truncation.
   * Omitted, or equal to `preferredHeight` => no vertical growth allowed.
   */
  maxHeight?: number;
  /**
   * A hard line-count ceiling, independent of height - the same knob
   * text-layout.ts's wrapText() already exposes. Defaults to
   * DEFAULT_MAX_LINES. Combined with preferredHeight/maxHeight via
   * `Math.min` (whichever is more restrictive wins at each tier).
   */
  maxLines?: number;
  ellipsis?: string;
}

interface TextAreaResultBase {
  lines: string[];
  width: number;
  height: number;
}

export type TextAreaResult =
  | (TextAreaResultBase & { kind: "single-line" })
  | (TextAreaResultBase & { kind: "wrapped" })
  | (TextAreaResultBase & { kind: "grown"; grewBy: { width: number; height: number } })
  | (TextAreaResultBase & { kind: "truncated"; fullText: string });

// Never fewer than one line, even when the given height budget is smaller
// than a single line's own height - a text area that would otherwise
// vanish entirely under a too-tight height is worse than one that quietly
// overflows its box by a few pixels; the CALLER chose that budget, this
// function's job is to always produce something drawable.
function maxLinesForBudget(heightBudget: number | undefined, fontSize: number, explicitMaxLines: number | undefined): number {
  const cap = explicitMaxLines ?? DEFAULT_MAX_LINES;
  if (heightBudget === undefined) return cap;
  return Math.min(cap, Math.max(1, Math.floor(heightBudget / (fontSize * LINE_HEIGHT_EM))));
}

export function resolveTextArea(text: string, fontSize: number, box: TextAreaBox): TextAreaResult {
  const ellipsis = box.ellipsis ?? DEFAULT_ELLIPSIS;

  // Tier 1: the whole string is one line, and that line fits the
  // preferred width outright - the common case, never touches wrapText.
  const singleLineWidth = measureTextWidth(text, fontSize);
  if (singleLineWidth <= box.preferredWidth) {
    return { kind: "single-line", lines: [text], width: singleLineWidth, height: fontSize * LINE_HEIGHT_EM };
  }

  // Tier 2: wrapping within the PREFERRED box (no growth yet) captures
  // the whole string without needing to truncate anything.
  const preferredMaxLines = maxLinesForBudget(box.preferredHeight, fontSize, box.maxLines);
  const preferredFit = wrapText(text, { fontSize, maxWidthPx: box.preferredWidth, maxLines: preferredMaxLines, ellipsis });
  if (!preferredFit.truncated) {
    return { kind: "wrapped", lines: preferredFit.lines, width: preferredFit.width, height: preferredFit.height };
  }

  // Tier 3 (and, if this still isn't enough, tier 4): the preferred
  // budget wasn't enough - retry against however far the box is allowed
  // to grow. `canGrow` is false when the caller never authorized growth
  // in either axis, in which case there's nothing left to retry.
  const maxWidth = box.maxWidth ?? box.preferredWidth;
  const maxHeight = box.maxHeight ?? box.preferredHeight;
  const canGrow = maxWidth > box.preferredWidth || (maxHeight !== undefined && maxHeight !== box.preferredHeight);

  const grownFit = canGrow
    ? wrapText(text, { fontSize, maxWidthPx: maxWidth, maxLines: maxLinesForBudget(maxHeight, fontSize, box.maxLines), ellipsis })
    : preferredFit;

  if (canGrow && !grownFit.truncated) {
    return {
      kind: "grown",
      lines: grownFit.lines,
      width: grownFit.width,
      height: grownFit.height,
      grewBy: { width: Math.max(0, grownFit.width - box.preferredWidth), height: Math.max(0, grownFit.height - preferredFit.height) }
    };
  }

  // Tier 4: doesn't fit even at the largest budget this box allows
  // (which, when growth wasn't authorized at all, IS the preferred
  // budget) - wrapText has already applied "…" truncation for us.
  return { kind: "truncated", lines: grownFit.lines, width: grownFit.width, height: grownFit.height, fullText: text };
}
