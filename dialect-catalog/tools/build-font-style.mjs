#!/usr/bin/env node
// Generates dialects/era-dataflow/src/font-style.generated.ts, a plain
// string constant holding kaavando-components/embed-font.ts's interFontFaceStyleTag()
// output, precomputed ONCE rather than read at render time. render-svg.ts
// imports the constant instead of calling embed-font.ts itself, so its
// whole import graph never touches node:fs - the thing that makes
// dialects/era-dataflow/browser/embed.ts bundlable into a plain browser
// <script> (a browser can't read a file off disk the way embed-font.ts
// does). Font content never changes on its own - rerun this only if
// kaavando-components/fonts/inter/*.woff2 itself is ever replaced (same "generated,
// committed artifact" pattern as jsviz's dist/app.bundle.js).
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { interFontFaceStyleTag } from "../../kaavando-components/embed-font.ts";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url))); // dialect-catalog/
const OUT = "dialects/era-dataflow/src/font-style.generated.ts";

export function buildFontStyle() {
  return [
    "// GENERATED FILE - do not edit by hand.",
    "// Regenerate with `npm run build:font-style` (tools/build-font-style.mjs)",
    "// if kaavando-components/fonts/inter/*.woff2 itself is ever replaced. See that",
    "// script's own header for why this is precomputed rather than read at",
    "// render time via kaavando-components/embed-font.ts directly.",
    `export const FONT_STYLE_TAG = ${JSON.stringify(interFontFaceStyleTag())};`,
    ""
  ].join("\n");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const out = buildFontStyle();
  writeFileSync(path.join(ROOT, OUT), out);
  console.log(`Wrote ${OUT} (${out.length} bytes)`);
}
