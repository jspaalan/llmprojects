#!/usr/bin/env node
// Bundles app.js and its static import graph (src/**) into one classic
// <script> (dist/app.bundle.js), so the browser demo can be opened directly
// via file:// - no local server, no build tooling beyond Node's stdlib.
//
// The source stays plain ES modules for development (import/export, one
// concept per file, now a mix of .js and .ts as the TypeScript migration
// converts files one at a time - see readSource() below for how .ts gets
// handled); this script is a small, dependency-free, regex-based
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
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { stripTypeScriptTypes } from "node:module";
import { transform as esbuildTransform } from "esbuild";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url))); // jsviz/
const ENTRY = "app.js";
const OUT = "dist/app.bundle.js";

// Two pages share this bundler: the main app (app.js/index.html/
// standalone.html) and the demo browser (demo/app.js/demo/index.html/
// demo/standalone.html, see docs/STANDALONE.md). Each gets its own bundle
// and its own standalone.html (with its own generated libavoid-js importmap
// block) built from the same buildBundle()/buildLibavoidImportMap()
// functions below, just called once per entry.
const BUNDLES = [
  { entry: ENTRY, out: OUT, standalone: "standalone.html" },
  { entry: "demo/app.js", out: "demo/dist/app.bundle.js", standalone: "demo/standalone.html" }
];

// A short fingerprint of the bundle's own content, logged to the console on
// load (see app.js) - the actual, oft-recurring failure mode this is for is
// testing the standalone file:// build after a fix and seeing the OLD
// behavior, because the browser served a cached copy of this (large,
// ~140KB+ WASM-embedding) script instead of reading it fresh off disk.
// Deliberately a hash of THIS BUILD'S OWN generated content, not a git
// commit hash: HEAD advances on every commit regardless of whether app.js/
// src/** actually changed, which would make test/bundle.test.js's exact
// byte-for-byte freshness comparison fail after any unrelated commit even
// though the bundle is still perfectly fresh. A content hash only changes
// when the thing it's fingerprinting does, matching that test's own
// definition of "stale" exactly.
function contentFingerprint(text) {
  return createHash("sha256").update(text).digest("hex").slice(0, 10);
}

const IMPORT_RE = /^import\s*\{([^}]*)\}\s*from\s*["']([^"']+)["'];?\s*$/gm;
// kaavando-components/text-layout.ts imports its per-character metrics
// table as a default JSON import (`with { type: "json" }`) - not covered
// by IMPORT_RE's named-import shape at all. Inlined as a literal at
// bundle-build time instead of being resolved as a __require'd module (a
// JSON file is data, not something with exports to register) - same
// handling dialect-catalog/tools/build-bundle.js already has for the
// identical import, needed here now that renderer.ts's wrapParagraphs.ts
// pulls that module in transitively.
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

// TypeScript source (the migration converts src/**/*.js to .ts file by
// file, same as dialect-catalog's own) needs its type syntax erased before
// the regex-based `transform()` above ever sees it - that function only
// understands the plain-JS import/export subset, nothing TS-specific.
// `node:module`'s stripTypeScriptTypes (built into Node itself, no new
// dependency - keeps this script's own "small, dependency-free" promise)
// does exactly that: blank out type annotations in place, preserving every
// other character's position, so line numbers in a stack trace still line
// up with the original .ts source. `mode: "strip"` (not "transform") is
// deliberate and matches tsconfig.json's own `erasableSyntaxOnly` - this
// project never uses a TS construct (enums, parameter properties, ...)
// that would need real down-leveling, only erasure.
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

// esbuild's transform() minifies a single self-contained script (whitespace,
// identifier renaming within each closure's own scope, dead-code
// elimination, comment stripping) - one devDependency, used ONLY at build
// time here in tools/, never shipped as a runtime dependency of the
// generated dist/*.bundle.js itself (that file stays a plain, dependency-
// free classic script either way - minifying it doesn't change what it IS,
// only how many bytes it takes: see docs/STANDALONE.md's own note on why
// this doesn't affect file:///CORS embeddability). `target: "es2020"` keeps
// parity with what this bundler's own hand-rolled __define/__require shim
// and the rest of this codebase already assume; `legalComments: "none"`
// drops every comment (nothing here carries a license header worth
// preserving).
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

  // Fingerprints the actual module content (not this stamp line itself, and
  // not header/footer, which never change) and logs it right after
  // __require is defined, before any module runs.
  const fingerprint = contentFingerprint(moduleChunks.join("\n"));
  const stamp = `  console.log(${JSON.stringify(`[Kaavando] bundle fingerprint ${fingerprint}`)});`;

  return [...header, stamp, ...moduleChunks, ...footer].join("\n") + "\n";
}

export async function buildBundle(entry = ENTRY) {
  const source = buildBundleSource(entry);
  const minified = await minifyBundle(source);
  const header = [
    "// GENERATED FILE - do not edit by hand. Minified - see git history for a",
    "// readable diff, or regenerate with `npm run build:bundle` (tools/",
    "// build-bundle.js) after changing app.js or src/**.\n"
  ].join("\n");
  return header + minified;
}

// libavoid-js embedding for the standalone (file://) build - see the
// comment above the generated <script type="importmap"> in standalone.html
// for why this is needed (in short: it's a real ES module, and its glue
// code refuses to fetch its .wasm companion from a file:// URL - both
// restrictions are sidestepped by using a `data:` URI instead of a path).
const LIBAVOID_DIST = "node_modules/libavoid-js/dist";
const LIBAVOID_EXPORT_MARKER = "export{Br as AvoidLib};";
const IMPORTMAP_START = "<!-- BEGIN GENERATED libavoid-js importmap (npm run build:bundle) -->";
const IMPORTMAP_END = "<!-- END GENERATED libavoid-js importmap -->";

export function buildLibavoidImportMap() {
  const wasm = readFileSync(path.join(ROOT, LIBAVOID_DIST, "libavoid.wasm"));
  const wasmDataUri = `data:application/wasm;base64,${wasm.toString("base64")}`;

  let glue = readFileSync(path.join(ROOT, LIBAVOID_DIST, "index.js"), "utf8");
  // Only ever used (inside the glue) as a fallback when no locateFile/wasm
  // source override is given - dead code here since we always provide one
  // below, but `import.meta` is a syntax error outside a real module unless
  // this file stays loaded as one (which the data: URI approach still does;
  // this replacement is just defensive against a future glue rewrite of
  // this fallback path, not strictly required today).
  glue = glue.replaceAll("import.meta.url", JSON.stringify(""));
  if (!glue.includes(LIBAVOID_EXPORT_MARKER)) {
    throw new Error(`${LIBAVOID_DIST}/index.js no longer ends with ${JSON.stringify(LIBAVOID_EXPORT_MARKER)} - update this embedding transform (likely a libavoid-js version bump changed its generated glue shape)`);
  }
  glue = glue.replace(LIBAVOID_EXPORT_MARKER, [
    `const __wasmDataUri = ${JSON.stringify(wasmDataUri)};`,
    "const __origLoad = Br.load.bind(Br);",
    "Br.load = (v) => __origLoad(v ?? __wasmDataUri); // default to the embedded wasm, but let a caller still override it",
    LIBAVOID_EXPORT_MARKER
  ].join("\n"));

  const moduleDataUri = `data:text/javascript;base64,${Buffer.from(glue, "utf8").toString("base64")}`;
  return JSON.stringify({ imports: { "libavoid-js": moduleDataUri } });
}

export function injectLibavoidImportMap(html, importMapJson) {
  const start = html.indexOf(IMPORTMAP_START);
  const end = html.indexOf(IMPORTMAP_END);
  if (start === -1 || end === -1) throw new Error(`standalone HTML is missing the ${IMPORTMAP_START} / ${IMPORTMAP_END} markers`);
  return html.slice(0, start + IMPORTMAP_START.length) +
    `\n  <script type="importmap">${importMapJson}</script>\n  ` +
    html.slice(end);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const importMapJson = buildLibavoidImportMap();
  for (const { entry, out, standalone } of BUNDLES) {
    const bundle = await buildBundle(entry);
    mkdirSync(path.dirname(path.join(ROOT, out)), { recursive: true });
    writeFileSync(path.join(ROOT, out), bundle);
    console.log(`Wrote ${out} (${bundle.length} bytes, ${collectModules(entry).size} modules)`);

    const standalonePath = path.join(ROOT, standalone);
    const updatedStandalone = injectLibavoidImportMap(readFileSync(standalonePath, "utf8"), importMapJson);
    writeFileSync(standalonePath, updatedStandalone);
    console.log(`Updated ${standalone}'s libavoid-js importmap (${updatedStandalone.length} bytes)`);
  }
}
