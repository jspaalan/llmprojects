#!/usr/bin/env node
// Bundles dialects/era-dataflow/browser/embed.ts and its static import
// graph into one classic <script> (dist/embed.bundle.js), so ANY plain
// HTML page can drop it in with no ES module loader, no bundler of its
// own, no node_modules - see browser/README.md for the embedding recipe.
// This is a deliberate copy of jsviz/tools/build-bundle.js's own core
// algorithm (collectModules/transform/buildBundle - hard constraint #15:
// no premature shared-tooling abstraction between two separate npm
// packages for a ~100-line, dependency-free script), trimmed of that
// file's jsviz/-specific libavoid-js/elkjs importmap machinery, which
// era-dataflow's browser entry has no equivalent need for: after moving
// eraNodeIds to node-ids.ts and precomputing FONT_STYLE_TAG (tools/
// build-font-style.mjs), embed.ts's whole import graph is 100% relative
// imports with zero bare npm specifiers and zero node:fs/node:crypto use -
// nothing here needs a data: URI or an import map at all.
//
// The source stays plain ES modules for development (import/export, one
// concept per file); this script is a small, dependency-free, regex-based
// transform, not a general bundler. It only has to handle the subset of
// ESM actually used here: named imports (`import { a, b } from "./x.ts"`,
// no default/namespace/dynamic imports, no aliasing) and named exports
// (`export function f`, `export const X = ...`). If that subset ever
// grows, this script's regexes need to grow with it - `npm run
// build:embed` and test/embed-bundle.test.js will fail loudly rather than
// silently emitting a broken bundle.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { stripTypeScriptTypes } from "node:module";
import { transform as esbuildTransform } from "esbuild";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url))); // dialect-catalog/
const ENTRY = "dialects/era-dataflow/browser/embed.ts";
const OUT = "dialects/era-dataflow/dist/embed.bundle.js";

const IMPORT_RE = /^import\s*\{([^}]*)\}\s*from\s*["']([^"']+)["'];?\s*$/gm;
// kaavando-components/text-layout.ts imports its per-character metrics table as a
// default JSON import (`with { type: "json" }`) - a real dependency, not
// covered by IMPORT_RE's named-import shape at all. Inlined as a literal
// at bundle-build time instead of being resolved as a __require'd module
// (a JSON file is data, not something with exports to register).
const JSON_IMPORT_RE = /^import\s+(\w+)\s+from\s*["']([^"']+\.json)["']\s*(?:with\s*\{[^}]*\})?;?\s*$/gm;

function resolveSpecifier(fromFile, specifier) {
  return path.posix.normalize(path.posix.join(path.posix.dirname(fromFile), specifier));
}

function transform(file, source) {
  const exported = [];
  let body = source.replace(JSON_IMPORT_RE, (whole, name, specifier) => {
    const jsonPath = resolveSpecifier(file, specifier);
    const data = readFileSync(path.join(ROOT, jsonPath), "utf8");
    return `const ${name} = ${data};`;
  });
  body = body.replace(IMPORT_RE, (whole, names, specifier) => {
    if (names.includes(" as ")) throw new Error(`${file}: import aliasing ("as") is not supported by build-bundle.js yet`);
    return `const {${names}} = __require(${JSON.stringify(resolveSpecifier(file, specifier))});`;
  });
  body = body.replace(/^export\s+((?:async\s+)?function\s+(\w+))/gm, (whole, decl, name) => { exported.push(name); return decl; });
  body = body.replace(/^export\s+(const\s+(\w+))/gm, (whole, decl, name) => { exported.push(name); return decl; });
  if (/^export\s+default\b/m.test(body)) throw new Error(`${file}: default exports are not supported by build-bundle.js yet`);
  return { body, exported };
}

// Same reasoning as jsviz/tools/build-bundle.js's own readSource(): every
// file here is TypeScript, so this always strips - `mode: "strip"` matches
// tsconfig.json's own `erasableSyntaxOnly`.
function readSource(file) {
  const raw = readFileSync(path.join(ROOT, file), "utf8");
  return file.endsWith(".ts") ? stripTypeScriptTypes(raw, { mode: "strip" }) : raw;
}

function collectModules(entry) {
  const modules = new Map();
  const stack = [entry];
  while (stack.length) {
    const file = stack.pop();
    if (modules.has(file)) continue;
    const source = readSource(file);
    modules.set(file, transform(file, source));
    for (const m of source.matchAll(IMPORT_RE)) stack.push(resolveSpecifier(file, m[2]));
  }
  return modules;
}

// esbuild's transform() minifies the already-assembled, self-contained
// script (whitespace, per-closure identifier renaming, dead-code
// elimination, comment stripping) - a build-time-only devDependency, never
// part of the shipped dist/embed.bundle.js's own runtime graph (it's still
// a plain, dependency-free classic script either way - see
// jsviz/tools/build-bundle.js's own minifyBundle() for the identical
// reasoning, deliberately duplicated per this file's own header comment on
// why these two bundlers stay separate). `legalComments: "none"` drops
// every comment; nothing here carries a license header worth preserving.
async function minifyBundle(code) {
  const result = await esbuildTransform(code, { minify: true, target: "es2020", legalComments: "none" });
  return result.code;
}

function buildBundleSource(entry) {
  const modules = collectModules(entry);
  const header = [
    "(function () {",
    "  const __modules = {};",
    "  const __cache = {};",
    "  function __define(id, factory) { __modules[id] = factory; }",
    "  function __require(id) {",
    "    if (!__cache[id]) { const module = { exports: {} }; __cache[id] = module; __modules[id](module); }",
    "    return __cache[id].exports;",
    "  }"
  ];
  const moduleChunks = [];
  for (const [id, { body, exported }] of modules) {
    moduleChunks.push(`  __define(${JSON.stringify(id)}, function (module) {`, body);
    if (exported.length) moduleChunks.push(`    Object.assign(module.exports, { ${exported.join(", ")} });`);
    moduleChunks.push("  });");
  }
  const footer = [`  __require(${JSON.stringify(entry)});`, "})();"];

  return [...header, ...moduleChunks, ...footer].join("\n") + "\n";
}

export async function buildBundle(entry = ENTRY) {
  const source = buildBundleSource(entry);
  const minified = await minifyBundle(source);
  const header = [
    "// GENERATED FILE - do not edit by hand. Minified - see git history for a",
    "// readable diff, or regenerate with `npm run build:embed` (tools/",
    "// build-bundle.js) after changing browser/embed.ts or src/**.\n"
  ].join("\n");
  return header + minified;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const bundle = await buildBundle();
  mkdirSync(path.dirname(path.join(ROOT, OUT)), { recursive: true });
  writeFileSync(path.join(ROOT, OUT), bundle);
  console.log(`Wrote ${OUT} (${bundle.length} bytes, ${collectModules(ENTRY).size} modules)`);
}
