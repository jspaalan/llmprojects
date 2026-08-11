// The standalone (file://) build works from a generated, committed bundle
// (dist/app.bundle.js) rather than being built on the fly, so it has to be
// kept honest: this fails loudly if a source change wasn't followed by
// `npm run build:bundle`, rather than silently shipping a stale bundle.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { buildBundle, buildLibavoidImportMap, injectLibavoidImportMap } from "../tools/build-bundle.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const COMMITTED = path.join(here, "..", "dist", "app.bundle.js");
const STANDALONE = path.join(here, "..", "standalone.html");

test("dist/app.bundle.js is up to date with app.js and src/**", () => {
  const fresh = buildBundle();
  const committed = readFileSync(COMMITTED, "utf8");
  assert.equal(committed, fresh, "dist/app.bundle.js is stale — run `npm run build:bundle`");
});

test("the bundle is syntactically valid, self-contained classic-script JS", () => {
  const bundle = readFileSync(COMMITTED, "utf8");
  assert.doesNotThrow(() => new Function(bundle), "bundle must parse as a plain (non-module) script");
  assert.doesNotMatch(bundle, /^\s*import /m);
  assert.doesNotMatch(bundle, /^\s*export /m);
});

test("standalone.html's generated libavoid-js importmap is up to date with node_modules/libavoid-js", () => {
  const committed = readFileSync(STANDALONE, "utf8");
  const fresh = injectLibavoidImportMap(committed, buildLibavoidImportMap());
  assert.equal(committed, fresh, "standalone.html's libavoid-js importmap is stale — run `npm run build:bundle`");
});
