// Generates shared/fonts/inter/metrics.json: real per-character advance
// widths (in em units - fraction of font size) read directly from the
// SAME font file shared/embed-font.js embeds into every rendered SVG.
// Replaces text-layout.js's earlier hand-tuned character-class heuristic
// (narrow/default/uppercase/very-wide buckets) with the font's own actual
// numbers - closing the loop the brief's own "Decisions that remain open"
// left unresolved ("whether text is tested using glyph outlines, measured
// ink rectangles, or both").
//
// `fontkit` is a devDependency used ONLY here, at generation time - the
// output is a static JSON file with no further dependency, so
// shared/text-layout.js itself stays exactly as dependency-free/bundlable
// as its own header already requires (no runtime font-parsing).
//
// Run manually: `node shared/scripts/generate-font-metrics.mjs` from
// dialect-catalog/, or `npm run fonts:generate-metrics`. Re-run only if
// shared/fonts/inter/Inter-Regular-latin.woff2 itself is ever replaced.
import { openSync } from "fontkit";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const fontPath = path.join(here, "../fonts/inter/Inter-Regular-latin.woff2");
const outPath = path.join(here, "../fonts/inter/metrics.json");

const font = openSync(fontPath);

// Printable ASCII (0x20 space .. 0x7E tilde) covers every character any
// current content fixture in this catalog actually uses, plus the ellipsis
// shared/text-layout.js's own DEFAULT_ELLIPSIS truncates with - the one
// character genuinely needed outside that range.
const chars = [];
for (let code = 0x20; code <= 0x7e; code++) chars.push(String.fromCodePoint(code));
chars.push("…");

const metrics = {};
for (const ch of chars) {
  const glyph = font.glyphForCodePoint(ch.codePointAt(0));
  metrics[ch] = Number((glyph.advanceWidth / font.unitsPerEm).toFixed(4));
}

writeFileSync(outPath, `${JSON.stringify({ font: "Inter", unitsPerEm: font.unitsPerEm, generatedFrom: "Inter-Regular-latin.woff2", metrics }, null, 2)}\n`);
console.log(`wrote ${path.relative(process.cwd(), outPath)} (${Object.keys(metrics).length} characters)`);
