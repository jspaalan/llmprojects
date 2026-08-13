import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { validatePresentation } from "../src/validate-presentation.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const load = name => JSON.parse(readFileSync(path.join(root, "examples", name), "utf8"));
const clone = value => JSON.parse(JSON.stringify(value));

test("aws-light presentation fixture validates on its own", () => {
  assert.deepEqual(validatePresentation(load("aws-light.presentation.json")).diagnostics, []);
});

test("aws-light's selectors all resolve against Reference A's content", () => {
  const result = validatePresentation(load("aws-light.presentation.json"), { content: load("reference-a.content.json") });
  assert.deepEqual(result.diagnostics, []);
});

test("a duplicate selector is rejected (no cascade in v0.1)", () => {
  const doc = clone(load("aws-light.presentation.json"));
  doc.rules.push({ selector: "domain", properties: { fill: "#ff0000" } });
  const result = validatePresentation(doc);
  assert.equal(result.valid, false);
  assert.ok(result.diagnostics.some(d => d.code === "KVD-PRES-DUPLICATE-SELECTOR"));
});

test("a `domain.<variant>` selector is always unknown - domain has no addressable variant", () => {
  const doc = clone(load("aws-light.presentation.json"));
  doc.rules.push({ selector: "domain.left", properties: { fill: "#ff0000" } });
  const result = validatePresentation(doc, { content: load("reference-a.content.json") });
  assert.equal(result.valid, false);
  const d = result.diagnostics.find(d => d.code === "KVD-PRES-UNKNOWN-SELECTOR-VARIANT");
  assert.ok(d);
  assert.deepEqual(d.allowedAlternatives, []);
});

test("resource.<id> resolves against actual resource ids in the given content, with a suggestion for a typo", () => {
  const doc = clone(load("aws-light.presentation.json"));
  doc.rules.push({ selector: "resource.pering", properties: { fill: "#ff0000" } }); // typo of "peering"
  const result = validatePresentation(doc, { content: load("reference-a.content.json") });
  assert.equal(result.valid, false);
  const d = result.diagnostics.find(d => d.code === "KVD-PRES-UNKNOWN-SELECTOR-VARIANT");
  assert.ok(d);
  assert.equal(d.suggestion, "peering");
});
