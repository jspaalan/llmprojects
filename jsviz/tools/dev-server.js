#!/usr/bin/env node
// A minimal static file server for local development (index.html and
// demo/index.html both need one - see docs/STANDALONE.md - since browsers
// refuse ES module imports from a bare file:// URL). Python's `http.server`
// worked fine for this before the TypeScript migration, but its built-in
// MIME guesser maps ".ts" to "text/vnd.trolltech.linguist" (Qt Linguist
// translation source) on many systems, not JavaScript - browsers enforce
// strict MIME checking on `<script type="module">` imports and refuse to
// load a .ts file served that way, breaking every page that imports
// src/**/*.ts. Node has no such legacy mapping and is already this
// project's only real dependency, so this replaces the python3 suggestion
// rather than trying to reconfigure python's mimetypes registry.
//
// Fixing the MIME type alone isn't enough, though: unlike Node, a browser
// cannot execute TypeScript syntax at all (confirmed the hard way - it
// throws `Uncaught SyntaxError: Unexpected token 'export'` on the very
// first `export interface` it hits). Every .ts file is therefore run
// through `node:module`'s stripTypeScriptTypes on the way out, the exact
// same call tools/build-bundle.js already uses for the file:// bundle -
// `mode: "strip"` matches tsconfig.json's own `erasableSyntaxOnly`, since
// this project never needs real down-leveling, only erasure.
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url))); // jsviz/
const PORT = Number(process.argv[2]) || 8080;

// src/wrapParagraphs.ts imports kaavando-components/text-layout.ts by a
// plain relative path ("../../kaavando-components/..."), same as every
// other cross-package import in this repo (build-demo-data.js's own
// dialect-catalog import, era-dataflow's own imports of this same
// package) - a repo-root sibling of jsviz/, not nested inside it. Node's
// own module loader (used by the bundled/standalone build, and by
// build-demo-data.js itself) resolves that fine on disk; a BROWSER
// resolves the same relative specifier against the page's own URL, which
// only ever has jsviz/ itself as this server's root - so the resulting
// request lands on "/kaavando-components/..." with nothing there. Mount
// it explicitly, by URL prefix, from its real location one level up -
// this is a live-dev-only concern; the bundled build has no such gap
// (esbuild/this repo's own bundler inline everything into one file, no
// runtime path resolution at all).
const SIBLING_MOUNTS = { "/kaavando-components/": path.join(path.dirname(ROOT), "kaavando-components") };

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".ts": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".wasm": "application/wasm",
  ".svg": "image/svg+xml",
  ".xml": "application/xml; charset=utf-8"
};

async function handle(req, res) {
  const url = new URL(req.url, "http://localhost");
  let relPath = decodeURIComponent(url.pathname);
  if (relPath.endsWith("/")) relPath += "index.html";

  const mount = Object.entries(SIBLING_MOUNTS).find(([prefix]) => relPath.startsWith(prefix));
  const base = mount ? mount[1] : ROOT;
  const filePath = mount ? path.join(base, relPath.slice(mount[0].length)) : path.join(base, relPath);
  if (!filePath.startsWith(base + path.sep)) { res.writeHead(403).end("Forbidden"); return; }
  try {
    const info = await stat(filePath);
    if (info.isDirectory()) { res.writeHead(302, { Location: url.pathname + "/" }).end(); return; }
    const isTs = filePath.endsWith(".ts");
    const body = isTs ? stripTypeScriptTypes(await readFile(filePath, "utf8"), { mode: "strip" }) : await readFile(filePath);
    const type = MIME_TYPES[path.extname(filePath)] || "application/octet-stream";
    res.writeHead(200, { "Content-Type": type }).end(body);
  } catch (cause) {
    if (cause.code === "ENOENT") res.writeHead(404).end("Not found");
    else { res.writeHead(500).end("Server error"); console.error(cause); }
  }
}

createServer((req, res) => { handle(req, res).catch(cause => { res.writeHead(500).end("Server error"); console.error(cause); }); })
  .listen(PORT, () => console.log(`Serving ${ROOT} at http://localhost:${PORT}/`));
