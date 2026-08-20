#!/usr/bin/env node
// Precomputes an embeddable SVG "sprite sheet" from the curated icon SVGs in
// ../assets/icons/ (see that directory's own LICENSE-NOTICE.md), so
// src/render-svg.ts never touches node:fs at render time - the same
// "precompute once into a generated .ts module" pattern
// tools/build-font-style.mjs already established for era-dataflow's own
// embedded font (src/font-style.generated.ts).
//
// Each source icon is a complete, standalone <svg> (18x18 viewBox) with its
// own internal <defs> (gradients, occasionally a clip-path) referenced by
// id via url(#...). Concatenating many such files as-is into one document
// would collide: two icons both defining an id like "b1ebad3..." (real
// example from this pack) become ambiguous once both sit in the same
// <defs>. Every id (and every url(#...)/clip-path="url(#...)" reference to
// one) is rewritten with a per-icon prefix (azico-<slug>--<originalId>)
// before the icon's own inner markup is wrapped in a <symbol id="azico-
// <slug>" viewBox="0 0 18 18">, so any number of icons - and any number of
// repeated <use> instances of the same icon - can coexist in one output
// SVG safely.
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(HERE); // dialects/azure-cloud-infrastructure/
const ICONS_DIR = path.join(ROOT, "assets/icons");
const OUT = path.join(ROOT, "src/icons.generated.ts");

const ID_ATTR_RE = /\bid="([^"]+)"/g;
const URL_REF_RE = /url\(#([^)]+)\)/g;

function buildSymbol(slug, svgSource) {
  const innerMatch = svgSource.match(/<svg[^>]*>([\s\S]*)<\/svg>\s*$/);
  if (!innerMatch) throw new Error(`${slug}.svg: could not find an <svg>...</svg> wrapper to strip`);
  let inner = innerMatch[1];

  const ids = new Set();
  for (const m of svgSource.matchAll(ID_ATTR_RE)) ids.add(m[1]);

  const prefix = `azico-${slug}--`;
  for (const id of ids) {
    const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    inner = inner.replace(new RegExp(`id="${escaped}"`, "g"), `id="${prefix}${id}"`);
    inner = inner.replace(new RegExp(`url\\(#${escaped}\\)`, "g"), `url(#${prefix}${id})`);
  }
  // Defensive: fail loudly rather than silently ship a broken icon if some
  // url(#...) reference didn't match any id= this icon itself declared
  // (would indicate a malformed source SVG, not something to paper over).
  for (const m of inner.matchAll(URL_REF_RE)) {
    if (!m[1].startsWith(prefix)) throw new Error(`${slug}.svg: url(#${m[1]}) does not resolve to any id="" this icon itself declares`);
  }

  return `<symbol id="azico-${slug}" viewBox="0 0 18 18">${inner}</symbol>`;
}

export function buildIconDefs() {
  const files = readdirSync(ICONS_DIR).filter(f => f.endsWith(".svg")).sort();
  const symbols = files.map(f => buildSymbol(path.basename(f, ".svg"), readFileSync(path.join(ICONS_DIR, f), "utf8")));
  return `<defs>${symbols.join("")}</defs>`;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const defs = buildIconDefs();
  const header = [
    "// GENERATED FILE - do not edit by hand.",
    "// Regenerate with `npm run build:azure-icons` (scripts/build-icons.mjs)",
    "// after adding/changing an icon under assets/icons/ or",
    "// assets/known-azure-products.json.",
    "",
    "// One precomputed <defs> block holding one <symbol id=\"azico-<slug>\"> per",
    "// curated icon (see scripts/build-icons.mjs's own header for why ids are",
    "// rewritten) - render-svg.ts embeds this once per document and draws each",
    "// resource as <use href=\"#azico-<slug>\" .../>.",
    `export const ICON_DEFS = ${JSON.stringify(defs)};`,
    ""
  ].join("\n");
  writeFileSync(OUT, header);
  console.log(`Wrote src/icons.generated.ts (${defs.length} bytes of sprite sheet, ${readdirSync(ICONS_DIR).filter(f => f.endsWith(".svg")).length} icons)`);
}
