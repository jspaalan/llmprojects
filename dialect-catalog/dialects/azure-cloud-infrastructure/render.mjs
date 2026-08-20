#!/usr/bin/env node
// CLI entry point: `node render.mjs input.content.json output.svg`.
// Validates first (CONTRACT.md's own content model, plus the semantic
// checks schema alone can't express) and prints diagnostics + exits
// non-zero on invalid content, rather than rendering something wrong
// silently (hard constraint #14). See AUTHORING.md's own "Using this
// dialect from Node" section.
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { validateContent } from "./src/validate-content.ts";
import { renderSvg } from "./src/render-svg.ts";

function main() {
  const [, , inputPath, outputPath] = process.argv;
  if (!inputPath || !outputPath) {
    console.error("Usage: node render.mjs <input.content.json> <output.svg>");
    process.exit(2);
  }

  const doc = JSON.parse(readFileSync(path.resolve(process.cwd(), inputPath), "utf8"));
  const result = validateContent(doc);
  if (!result.valid) {
    console.error(`${inputPath} is invalid:`);
    for (const d of result.diagnostics) {
      console.error(`  ${d.code} ${d.path}: ${d.message}${d.suggestion ? ` (did you mean "${d.suggestion}"?)` : ""}`);
    }
    process.exit(1);
  }

  const svg = renderSvg(doc);
  writeFileSync(path.resolve(process.cwd(), outputPath), svg);
  console.log(`Wrote ${outputPath} (${svg.length} bytes)`);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
