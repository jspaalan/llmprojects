#!/usr/bin/env node
// Bundles app.js and its static import graph (src/**) into one classic
// <script> (dist/app.bundle.js), so the browser demo can be opened directly
// via file:// - no local server, no build tooling beyond Node's stdlib.
//
// The source stays plain ES modules for development (import/export, one
// concept per file); this script is a small, dependency-free, regex-based
// transform, not a general bundler. It only has to handle the subset of ESM
// actually used here: named imports (`import { a, b } from "./x.js"`, no
// default/namespace/dynamic imports, no aliasing, no import.meta outside
// tests) and named exports (`export function f`, `export const X = ...`).
// If that subset ever grows, this script's regexes need to grow with it -
// `npm run build:bundle` and the check in test/bundle.test.js will fail
// loudly rather than silently emitting a broken bundle.
//
// Each module is wrapped in its own closure and registered under its
// repo-relative path, CommonJS-in-the-browser style, so module-private
// helpers with the same name in different files (there are several, e.g.
// `round`) never collide. Import specifiers are resolved to that same
// repo-relative path at build time, so the runtime needs no path
// resolution logic at all - just a lazy require() over a flat module map.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url))); // jsviz/
const ENTRY = "app.js";
const OUT = "dist/app.bundle.js";

const IMPORT_RE = /^import\s*\{([^}]*)\}\s*from\s*["']([^"']+)["'];?\s*$/gm;

function resolveSpecifier(fromFile, specifier) {
  return path.posix.normalize(path.posix.join(path.posix.dirname(fromFile), specifier));
}

function transform(file, source) {
  const exported = [];
  let body = source.replace(IMPORT_RE, (whole, names, specifier) => {
    if (names.includes(" as ")) throw new Error(`${file}: import aliasing ("as") is not supported by build-bundle.js yet`);
    return `const {${names}} = __require(${JSON.stringify(resolveSpecifier(file, specifier))});`;
  });
  body = body.replace(/^export\s+((?:async\s+)?function\s+(\w+))/gm, (whole, decl, name) => { exported.push(name); return decl; });
  body = body.replace(/^export\s+(const\s+(\w+))/gm, (whole, decl, name) => { exported.push(name); return decl; });
  if (/^export\s+default\b/m.test(body)) throw new Error(`${file}: default exports are not supported by build-bundle.js yet`);
  return { body, exported };
}

function collectModules(entry) {
  const modules = new Map();
  const stack = [entry];
  while (stack.length) {
    const file = stack.pop();
    if (modules.has(file)) continue;
    const source = readFileSync(path.join(ROOT, file), "utf8");
    modules.set(file, transform(file, source));
    for (const m of source.matchAll(IMPORT_RE)) stack.push(resolveSpecifier(file, m[2]));
  }
  return modules;
}

export function buildBundle() {
  const modules = collectModules(ENTRY);
  const chunks = [
    "// GENERATED FILE - do not edit by hand.",
    "// Regenerate with `npm run build:bundle` (tools/build-bundle.js) after changing app.js or src/**.",
    "(function () {",
    "  const __modules = {};",
    "  const __cache = {};",
    "  function __define(id, factory) { __modules[id] = factory; }",
    "  function __require(id) {",
    "    if (!__cache[id]) { const module = { exports: {} }; __cache[id] = module; __modules[id](module); }",
    "    return __cache[id].exports;",
    "  }"
  ];
  for (const [id, { body, exported }] of modules) {
    chunks.push(`  __define(${JSON.stringify(id)}, function (module) {`, body);
    if (exported.length) chunks.push(`    Object.assign(module.exports, { ${exported.join(", ")} });`);
    chunks.push("  });");
  }
  chunks.push(`  __require(${JSON.stringify(ENTRY)});`, "})();");
  return chunks.join("\n") + "\n";
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const bundle = buildBundle();
  mkdirSync(path.join(ROOT, "dist"), { recursive: true });
  writeFileSync(path.join(ROOT, OUT), bundle);
  console.log(`Wrote ${OUT} (${bundle.length} bytes, ${collectModules(ENTRY).size} modules)`);
}
