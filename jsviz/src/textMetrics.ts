// Shared between renderer.js (which wraps a label to a box's width when
// drawing) and importers/toArchitectureDsl.js (which needs to know, ahead of
// rendering, how many lines a label will wrap to in order to size a box
// tall enough for them). The two must agree, or the importer would size
// boxes for a wrap the renderer doesn't actually produce.
//
// There are no real font metrics available here - this runs in Node (CLI)
// as well as the browser, with no canvas/DOM to measure text width against.
// This average-glyph-width approximation is only precise enough to decide
// where to wrap/how many lines result, not to lay out pixel-perfect lines.
export const AVG_CHAR_WIDTH = 0.58;

export function wrapLines(label: string | string[], fontSize: number, maxWidth: number | null | undefined): string[] {
  const paragraphs = Array.isArray(label) ? label : String(label).split("\n");
  if (!maxWidth || maxWidth <= 0) return paragraphs;
  const maxChars = Math.max(1, Math.floor(maxWidth / (fontSize * AVG_CHAR_WIDTH)));
  const out = [];
  for (const paragraph of paragraphs) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    if (!words.length) { out.push(""); continue; }
    let line = "";
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (candidate.length > maxChars && line) { out.push(line); line = word; }
      else line = candidate;
    }
    out.push(line);
  }
  return out;
}
