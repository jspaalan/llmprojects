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
// No real glyph-metrics/font-shaping library is wired up (same documented
// limitation as the per-dialect measure.js modules that call into this one -
// still on the brief's own "Decisions that remain open" list: "whether text
// is tested using glyph outlines, measured ink rectangles, or both"). A
// single flat average-glyph-width multiplier (this module's first version)
// undershoots badly for uppercase/wide-letter-heavy short strings - "AWS
// WAF" measured comfortably under budget by the average but its real "W"/
// "F" glyphs still poked past the box (found visually, after font embedding
// finally made this specific box visible enough to notice - CONTRACT.md's
// Addendum). A per-character-class table is still an approximation, but a
// much better one: narrow characters (i, l, punctuation) and wide ones
// (M, W, uppercase generally) get their own multiplier instead of being
// averaged away. Every value is deliberately biased conservative (wide) -
// an overestimate wastes a little box space; an underestimate is what
// causes real visible overflow.
const CHAR_WIDTH_EM = {
  space: 0.30,
  veryNarrow: 0.32, // i l j I ' . , : ; ! | - the narrowest common glyphs
  narrow: 0.42, // f t r - the next-narrowest common lowercase letters
  digit: 0.60,
  upper: 0.72, // uppercase letters generally, other than the very-wide ones below
  veryWide: 0.98, // M W m w - the widest common glyphs in most sans faces
  default: 0.56 // lowercase default and anything else not classified above
};
const VERY_NARROW_CHARS = new Set([..."iIljI'.,:;!|"]);
const NARROW_CHARS = new Set([..."ftr"]);
const VERY_WIDE_CHARS = new Set([..."MWmw"]);

function charWidthEm(ch) {
  if (ch === " ") return CHAR_WIDTH_EM.space;
  if (VERY_NARROW_CHARS.has(ch)) return CHAR_WIDTH_EM.veryNarrow;
  if (VERY_WIDE_CHARS.has(ch)) return CHAR_WIDTH_EM.veryWide;
  if (NARROW_CHARS.has(ch)) return CHAR_WIDTH_EM.narrow;
  if (ch >= "0" && ch <= "9") return CHAR_WIDTH_EM.digit;
  if (ch >= "A" && ch <= "Z") return CHAR_WIDTH_EM.upper;
  return CHAR_WIDTH_EM.default;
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

export function measureTextWidth(text, fontSize) {
  let sumEm = 0;
  for (const ch of text) sumEm += charWidthEm(ch);
  return sumEm * fontSize;
}

function fitsWidth(text, fontSize, maxWidthPx) {
  return measureTextWidth(text, fontSize) <= maxWidthPx;
}

// Breaks one word that alone exceeds maxWidthPx into the largest
// character-level chunks that each fit - "jos whitespace ei ole, väkisin
// sopivasta kohdasta." Never returns an empty chunk (a maxWidthPx too
// small even for one character still gets that one character, rather than
// looping forever) - callers with a pathologically small maxWidthPx get a
// very tall, very literal wrap rather than a silent hang.
function forceBreakWord(word, fontSize, maxWidthPx) {
  const chunks = [];
  let rest = word;
  while (rest.length > 0) {
    let take = rest.length;
    while (take > 1 && !fitsWidth(rest.slice(0, take), fontSize, maxWidthPx)) take--;
    chunks.push(rest.slice(0, take));
    rest = rest.slice(take);
  }
  return chunks;
}

// Greedy word-wrap with a hard line cap and "…" truncation of whatever
// doesn't fit (this module's whole reason to exist). Returns
// { lines: string[], width, height, truncated }: `width`/`height` are the
// wrapped block's own measured box (width = widest produced line; height =
// lines.length * fontSize * LINE_HEIGHT_EM); `truncated` is true iff real
// content was cut off (not merely wrapped).
export function wrapText(text, options) {
  const {
    fontSize,
    maxWidthPx,
    maxLines = DEFAULT_MAX_LINES,
    ellipsis = DEFAULT_ELLIPSIS
  } = options;

  const words = text.split(/\s+/).filter(Boolean);
  const lines = [];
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
function truncateWithEllipsis(line, fontSize, maxWidthPx, ellipsis) {
  if (fitsWidth(line + ellipsis, fontSize, maxWidthPx)) return line + ellipsis;
  const lastSpace = line.lastIndexOf(" ");
  let candidate = lastSpace > 0 ? line.slice(0, lastSpace) : line;
  while (candidate.length > 0 && !fitsWidth(candidate + ellipsis, fontSize, maxWidthPx)) {
    candidate = candidate.slice(0, -1);
  }
  return candidate + ellipsis;
}
