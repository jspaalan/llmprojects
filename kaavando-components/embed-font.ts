// Embeds a font directly into an SVG's <style> as a base64 @font-face data
// URI, so every viewer renders identical glyphs regardless of what's
// installed locally - the root cause of the text-overflow bug this module
// exists to close off (see shared/text-layout.js's header and
// shared/fonts/inter/SOURCE.md). Same base64-data-URI technique commonly
// used to embed webfonts in CSS/HTML (e.g.
// https://dev.solita.fi/2022/03/28/embed-google-webfonts.html), applied to
// an SVG <style> block instead.
//
// Unlike text-layout.js, this module DOES use Node's `fs`/`path` - it runs
// at SVG-generation time in Node, not inside a hypothetical future
// in-browser live editor, so there is no bundling constraint to keep it
// pure. If a browser-side renderer needs font embedding later, it would
// read the same .woff2 via `fetch`/import instead of this function.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));

// The literal string SVG-CONTRACT.md documents as the ONLY permitted
// <style> content in the verified subset - svg-observer.js's
// validateSvgSubset() checks emitted output against exactly this shape.
// Kept as one exported function (not "any font you like") deliberately:
// this dialect embeds exactly one curated, license-cleared font
// (shared/fonts/inter/SOURCE.md) rather than exposing an open-ended
// font-embedding API that would need its own licensing review every time
// a profile author picked a new `typography.family`.
export function interFontFaceStyleTag(): string {
  const woff2 = readFileSync(path.join(here, "fonts/inter/Inter-Regular-latin.woff2"));
  const base64 = woff2.toString("base64");
  return `<style>@font-face{font-family:"Inter";font-style:normal;font-weight:400;src:url(data:font/woff2;base64,${base64}) format("woff2");}</style>`;
}
