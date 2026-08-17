// Shared, dialect-agnostic text measurement and wrapping (brief §1's own
// vision: "an existing and continuously growing library... dialects
// compose from"). Every future dialect needs some answer to "what happens
// when a label doesn't fit its box" - the WRAPPING ALGORITHM here is
// universal; how much room a given label gets in a given dialect's given
// element type is NOT (that's each dialect's own layout-profile concern -
// see paired-partition-map/schemas/layout-profile.schema.json's
// `textBounds`).
//
// Deliberately dependency-free and free of any Node built-in (no `fs`,
// `path`, `process`, ...) - pure computation over strings and numbers only,
// so this module can later be bundled as-is into a single standalone HTML
// page (the same file://-loadable, no-CORS pattern jsviz/docs/STANDALONE.md
// already uses for that project) without needing a Node-specific shim.
//
// Real per-character advance widths, read directly from the SAME font file
// shared/embed-font.js embeds into every rendered SVG
// (shared/scripts/generate-font-metrics.mjs generates this JSON from
// shared/fonts/inter/Inter-Regular-latin.woff2 - see that script's own
// header). This finally closes the loop the brief's own "Decisions that
// remain open" left unresolved ("whether text is tested using glyph
// outlines, measured ink rectangles, or both") - not an approximation of a
// font we hope resembles the real one, but the real one's own numbers.
//
// This module still stays free of Node built-ins and any *runtime*
// font-parsing dependency (fontkit is a devDependency used only by the
// generation script) - importing a static JSON file is plain ES module
// loading, not filesystem access, so the "bundlable into one standalone
// page" goal in this file's own header still holds.
//
// A prior version of this module used a hand-tuned character-class
// heuristic (narrow/default/uppercase/very-wide buckets) instead - it was
// closer than a single flat average (which undershot badly for
// uppercase/wide-letter-heavy strings like "AWS WAF" - CONTRACT.md's
// Addendum), but still a guess. `FALLBACK_WIDTH_EM` reuses that same
// heuristic's own overall average as a safety net for any character
// outside the generated table (non-Latin text - not evidenced as needed by
// any current fixture, see known-products.json's assets).
import metricsData from "./fonts/inter/metrics.json" with { type: "json" };

const CHAR_WIDTH_EM: Record<string, number> = metricsData.metrics;
const FALLBACK_WIDTH_EM = 0.56;

function charWidthEm(ch: string): number {
  return CHAR_WIDTH_EM[ch] ?? FALLBACK_WIDTH_EM;
}

// 1.25 (a common CSS default line-height) left zero headroom below the
// baseline - a label with no descenders at all (no g/j/p/q/y) still landed
// flush against its box's bottom edge (found visually, same font-embedding
// visibility improvement). Bumped for the same reason the width table above
// is conservative: a real descender, or any font metric slightly taller
// than our estimate, must still fit.
export const LINE_HEIGHT_EM = 1.4;
export const DEFAULT_MAX_LINES = 4;
export const DEFAULT_ELLIPSIS = "…";

export function measureTextWidth(text: string, fontSize: number): number {
  let sumEm = 0;
  for (const ch of text) sumEm += charWidthEm(ch);
  return sumEm * fontSize;
}

function fitsWidth(text: string, fontSize: number, maxWidthPx: number): boolean {
  return measureTextWidth(text, fontSize) <= maxWidthPx;
}

// Breaks one word that alone exceeds maxWidthPx into the largest
// character-level chunks that each fit - "jos whitespace ei ole, väkisin
// sopivasta kohdasta." Never returns an empty chunk (a maxWidthPx too
// small even for one character still gets that one character, rather than
// looping forever) - callers with a pathologically small maxWidthPx get a
// very tall, very literal wrap rather than a silent hang.
function forceBreakWord(word: string, fontSize: number, maxWidthPx: number): string[] {
  const chunks: string[] = [];
  let rest = word;
  while (rest.length > 0) {
    let take = rest.length;
    while (take > 1 && !fitsWidth(rest.slice(0, take), fontSize, maxWidthPx)) take--;
    chunks.push(rest.slice(0, take));
    rest = rest.slice(take);
  }
  return chunks;
}

export interface WrapTextOptions {
  fontSize: number;
  maxWidthPx: number;
  maxLines?: number;
  ellipsis?: string;
}

export interface WrappedText {
  lines: string[];
  width: number;
  height: number;
  truncated: boolean;
}

// Greedy word-wrap with a hard line cap and "…" truncation of whatever
// doesn't fit (this module's whole reason to exist). `width`/`height` are
// the wrapped block's own measured box (width = widest produced line;
// height = lines.length * fontSize * LINE_HEIGHT_EM); `truncated` is true
// iff real content was cut off (not merely wrapped) - shared/text-area.ts
// is the layer that turns this boolean into a real "grow, then truncate,
// then offer a hover popup" policy; this function only ever wraps against
// ONE fixed maxWidthPx/maxLines budget, it has no notion of "try again
// bigger".
export function wrapText(text: string, options: WrapTextOptions): WrappedText {
  const {
    fontSize,
    maxWidthPx,
    maxLines = DEFAULT_MAX_LINES,
    ellipsis = DEFAULT_ELLIPSIS
  } = options;

  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  let truncated = false;

  const pushCurrent = () => { if (current) { lines.push(current); current = ""; } };

  outer: for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (fitsWidth(candidate, fontSize, maxWidthPx)) {
      current = candidate;
      continue;
    }
    // Doesn't fit as-is. Flush whatever's on the current line first.
    pushCurrent();
    if (lines.length >= maxLines) { truncated = true; break outer; }
    if (fitsWidth(word, fontSize, maxWidthPx)) {
      current = word;
    } else {
      // The word alone is wider than the whole budget - force-break it
      // character-by-character across as many lines as remain.
      for (const chunk of forceBreakWord(word, fontSize, maxWidthPx)) {
        if (lines.length >= maxLines) { truncated = true; break outer; }
        lines.push(chunk);
      }
    }
  }
  pushCurrent();
  if (lines.length > maxLines) { lines.length = maxLines; truncated = true; }

  if (truncated) {
    const last = lines[lines.length - 1] ?? "";
    lines[lines.length - 1] = truncateWithEllipsis(last, fontSize, maxWidthPx, ellipsis);
  }

  const width = lines.reduce((m, l) => Math.max(m, measureTextWidth(l, fontSize)), 0);
  const height = lines.length * fontSize * LINE_HEIGHT_EM;
  return { lines, width, height, truncated };
}

// Trims `line` (preferring the last whitespace boundary, falling back to a
// hard character trim if even one word plus the ellipsis doesn't fit) until
// `line + ellipsis` fits within maxWidthPx. The ellipsis itself always gets
// to keep its own room - a truncated line that itself still overflows would
// just move this module's bug into its own fallback path.
function truncateWithEllipsis(line: string, fontSize: number, maxWidthPx: number, ellipsis: string): string {
  if (fitsWidth(line + ellipsis, fontSize, maxWidthPx)) return line + ellipsis;
  const lastSpace = line.lastIndexOf(" ");
  let candidate = lastSpace > 0 ? line.slice(0, lastSpace) : line;
  while (candidate.length > 0 && !fitsWidth(candidate + ellipsis, fontSize, maxWidthPx)) {
    candidate = candidate.slice(0, -1);
  }
  return candidate + ellipsis;
}
