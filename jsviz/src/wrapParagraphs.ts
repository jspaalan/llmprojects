// Thin adapter over kaavando-components/text-layout.ts's wrapText() that
// restores the two behaviors this package's own labels have always had but
// wrapText() doesn't provide natively:
//
// 1. Multi-paragraph input: a label containing its own "\n"s is treated as
//    separate paragraphs, each wrapped independently (wrapText() collapses
//    all whitespace, including newlines, when packing words - it has no
//    paragraph concept of its own). Exercised by the demo's own "Explicit
//    multi-paragraph text" case.
// 2. Unbounded line count: neither renderer.ts's buildLabel() nor
//    importers/toArchitectureDsl.ts's measureLeafHeight() has ever had a
//    height budget or a truncation/ellipsis concept - a label just grows
//    the box taller, however many lines it takes. wrapText()'s own default
//    (DEFAULT_MAX_LINES = 4, then "…" truncation) would be a real behavior
//    change here, so this always passes an effectively-unbounded maxLines.
//
// This lives here, not inside kaavando-components itself, because neither
// behavior has been asked for as a general component feature yet - see
// AGENTS.md/CLAUDE.md's own "no premature abstraction" stance.
import { wrapText } from "../../kaavando-components/text-layout.ts";

export function wrapLabel(label: string | string[], fontSize: number, maxWidth: number | null | undefined): string[] {
  const paragraphs = Array.isArray(label) ? label : String(label).split("\n");
  if (!maxWidth || maxWidth <= 0) return paragraphs;
  return paragraphs.flatMap(paragraph => {
    if (!paragraph) return [""];
    return wrapText(paragraph, { fontSize, maxWidthPx: maxWidth, maxLines: Number.MAX_SAFE_INTEGER }).lines;
  });
}
