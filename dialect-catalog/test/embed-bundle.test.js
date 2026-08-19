// The embeddable browser bundle (dialects/era-dataflow/browser/embed.ts ->
// dist/embed.bundle.js) works from a generated, committed file rather than
// being built on the fly, so it has to be kept honest - same pattern as
// jsviz/test/bundle.test.js's own. Also actually EXECUTES the bundle (a
// plain classic script, no ES module machinery) and calls the global it
// defines, so a real regression in the bundling process (a stray import/
// export line, a JSON import mishandled) fails the suite instead of only
// showing up as a red error box in a browser - see browser/README.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import vm from "node:vm";
import { buildBundle } from "../tools/build-bundle.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(here, "..");
const COMMITTED = path.join(ROOT, "dialects/era-dataflow/dist/embed.bundle.js");

test("dist/embed.bundle.js is up to date with browser/embed.ts and src/**", async () => {
  const fresh = await buildBundle();
  const committed = readFileSync(COMMITTED, "utf8");
  assert.equal(committed, fresh, "dist/embed.bundle.js is stale — run `npm run build:embed`");
});

test("the bundle is syntactically valid, self-contained classic-script JS", () => {
  const bundle = readFileSync(COMMITTED, "utf8");
  assert.doesNotThrow(() => new Function(bundle), "bundle must parse as a plain (non-module) script");
  assert.doesNotMatch(bundle, /^\s*import /m);
  assert.doesNotMatch(bundle, /^\s*export /m);
});

test("the bundle never actually resolves node:fs or ajv (browser-safe by construction)", () => {
  // Checks functional usage (an actual require/__require call), not mere
  // mentions - this file's own comments talk ABOUT ajv/node:fs (explaining
  // why they're excluded), which would otherwise false-positive here.
  const bundle = readFileSync(COMMITTED, "utf8");
  assert.doesNotMatch(bundle, /__require\(["']node:/);
  assert.doesNotMatch(bundle, /__require\(["'][^"']*ajv/);
});

test("executing the bundle defines window.EraDataflow.renderSvg, and it actually renders", () => {
  const bundle = readFileSync(COMMITTED, "utf8");
  const sandbox = {};
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(bundle, sandbox);

  assert.equal(typeof sandbox.EraDataflow?.renderSvg, "function");

  const doc = JSON.parse(readFileSync(path.join(ROOT, "dialects/era-dataflow/examples/retirement-demo.content.json"), "utf8"));
  const svg = sandbox.EraDataflow.renderSvg(doc);
  assert.match(svg, /^<svg/);
  assert.match(svg, /<\/svg>$/);
  assert.ok(svg.includes("Legacy Warehouse"));
  assert.ok(svg.includes('stroke-dasharray="6 4"'), "the retired node's dashed style must round-trip through the bundle");
});
