import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { validateContent } from "../src/validate-content.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const load = name => JSON.parse(readFileSync(path.join(root, "examples", name), "utf8"));
const clone = value => JSON.parse(JSON.stringify(value));

test("Reference A's content fixture is valid", () => {
  const result = validateContent(load("reference-a.content.json"));
  assert.deepEqual(result.diagnostics, []);
  assert.equal(result.valid, true);
});

test("a duplicate resource id across two different slices is reported for both occurrences", () => {
  const doc = clone(load("reference-a.content.json"));
  doc.domain.slices.find(s => s.id === "left").resources.push({ id: "waf", product: "aws.waf" });
  const result = validateContent(doc);
  assert.equal(result.valid, false);
  const dupes = result.diagnostics.filter(d => d.code === "KVD-CONTENT-DUPLICATE-ID" && d.invalidValue === "waf");
  assert.equal(dupes.length, 2, JSON.stringify(result.diagnostics, null, 2));
});

test("a resource whose product has no known asset mapping reports the code and the known-product list", () => {
  const doc = clone(load("reference-a.content.json"));
  doc.domain.slices.find(s => s.id === "left").resources[0].product = "aws.vpn-gateway";
  const result = validateContent(doc);
  assert.equal(result.valid, false);
  const d = result.diagnostics.find(d => d.code === "KVD-CONTENT-UNMAPPED-PRODUCT");
  assert.ok(d);
  assert.equal(d.invalidValue, "aws.vpn-gateway");
  assert.ok(d.allowedAlternatives.includes("aws.vpc-peering"));
});

test("the domain icon's product is also checked against the known-product list", () => {
  const doc = clone(load("reference-a.content.json"));
  doc.domain.icon.product = "aws.unknown-thing";
  const result = validateContent(doc);
  assert.equal(result.valid, false);
  const d = result.diagnostics.find(d => d.code === "KVD-CONTENT-UNMAPPED-PRODUCT");
  assert.ok(d);
  assert.match(d.message, /domain icon/);
});

test("an embedded slice's dangling ref is NOT a content-validity error (CONTRACT.md §2.7 - it's a render-time concern)", () => {
  const doc = clone(load("reference-a.content.json"));
  doc.domain.slices.find(s => s.mode === "embedded").embedded.ref = "does-not-exist";
  const result = validateContent(doc);
  assert.equal(result.valid, true, JSON.stringify(result.diagnostics, null, 2));
});
