// The standalone (file://) builds work from generated, committed bundles
// (dist/app.bundle.js, demo/dist/app.bundle.js) rather than being built on
// the fly, so they have to be kept honest: this fails loudly if a source
// change wasn't followed by `npm run build:bundle`, rather than silently
// shipping a stale bundle. Runs the same checks for both pages sharing
// tools/build-bundle.js (see BUNDLES there) - the main app and the demo
// browser (docs/STANDALONE.md).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { buildBundle, buildLibavoidImportMap, injectLibavoidImportMap } from "../tools/build-bundle.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(here, "..");

const PAGES = [
  { label: "main app", entry: "app.js", out: "dist/app.bundle.js", standalone: "standalone.html" },
  { label: "demo browser", entry: "demo/app.js", out: "demo/dist/app.bundle.js", standalone: "demo/standalone.html" }
];

for (const { label, entry, out, standalone } of PAGES) {
  test(`${label}: ${out} is up to date with ${entry} and src/**`, async () => {
    const fresh = await buildBundle(entry);
    const committed = readFileSync(path.join(ROOT, out), "utf8");
    assert.equal(committed, fresh, `${out} is stale — run \`npm run build:bundle\``);
  });

  test(`${label}: the bundle is syntactically valid, self-contained classic-script JS`, () => {
    const bundle = readFileSync(path.join(ROOT, out), "utf8");
    assert.doesNotThrow(() => new Function(bundle), "bundle must parse as a plain (non-module) script");
    assert.doesNotMatch(bundle, /^\s*import /m);
    assert.doesNotMatch(bundle, /^\s*export /m);
  });

  test(`${label}: ${standalone}'s generated libavoid-js importmap is up to date with node_modules/libavoid-js`, () => {
    const committed = readFileSync(path.join(ROOT, standalone), "utf8");
    const fresh = injectLibavoidImportMap(committed, buildLibavoidImportMap());
    assert.equal(committed, fresh, `${standalone}'s libavoid-js importmap is stale — run \`npm run build:bundle\``);
  });
}
