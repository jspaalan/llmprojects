import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { validatePresentation } from "../src/validate-presentation.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const load = name => JSON.parse(readFileSync(path.join(root, "examples", name), "utf8"));
const clone = value => JSON.parse(JSON.stringify(value));

test("the aws-light presentation fixture validates on its own (no content pairing)", () => {
  const result = validatePresentation(load("aws-light.presentation.json"));
  assert.deepEqual(result.diagnostics, []);
});

test("aws-light's selectors all resolve against Reference B's content", () => {
  const result = validatePresentation(load("aws-light.presentation.json"), { content: load("reference-b.content.json") });
  assert.deepEqual(result.diagnostics, []);
});

test("brief §9's own worked example: a near-miss selector variant reports the code and the real crosscut ids", () => {
  const presentation = clone(load("aws-light.presentation.json"));
  presentation.rules.find(r => r.selector.startsWith("crosscut.")).selector = "crosscut.security-group"; // typo for security-boundary-public
  const result = validatePresentation(presentation, { content: load("reference-b.content.json") });
  assert.equal(result.valid, false);
  const d = result.diagnostics.find(d => d.code === "KVD-PRES-UNKNOWN-SELECTOR-VARIANT");
  assert.ok(d, JSON.stringify(result.diagnostics, null, 2));
  assert.equal(d.invalidValue, "crosscut.security-group");
  assert.ok(d.allowedAlternatives.includes("crosscut.security-boundary-public"));
  assert.ok(d.allowedAlternatives.includes("crosscut.security-boundary-private"));
});

test("a duplicate selector is rejected (no cascade in v0.1)", () => {
  const presentation = clone(load("aws-light.presentation.json"));
  presentation.rules.push({ selector: "partition", properties: { fill: "#ffffff" } });
  const result = validatePresentation(presentation);
  assert.equal(result.valid, false);
  const d = result.diagnostics.find(d => d.code === "KVD-PRES-DUPLICATE-SELECTOR");
  assert.ok(d);
  assert.equal(d.invalidValue, "partition");
});

test("an unknown token reference is rejected with the declared token list", () => {
  const presentation = clone(load("aws-light.presentation.json"));
  presentation.typography.color = { token: "color.txt" }; // typo for color.text
  const result = validatePresentation(presentation);
  assert.equal(result.valid, false);
  const d = result.diagnostics.find(d => d.code === "KVD-PRES-UNKNOWN-TOKEN");
  assert.ok(d);
  assert.equal(d.invalidValue, "color.txt");
  assert.ok(d.allowedAlternatives.includes("color.text"));
  assert.equal(d.suggestion, "color.text");
});

test("an invalid selector syntax (descendant combinator) is rejected at the schema layer", () => {
  const presentation = clone(load("aws-light.presentation.json"));
  presentation.rules[0].selector = "partition area"; // not in { element | element.variant | element:state }
  const result = validatePresentation(presentation);
  assert.equal(result.valid, false);
  assert.ok(result.diagnostics.some(d => d.code === "KVD-PRES-INVALID-SELECTOR-SYNTAX"));
});

test("a length property without units is rejected (brief §8 hard requirement)", () => {
  const presentation = clone(load("aws-light.presentation.json"));
  presentation.typography.size = "16"; // missing "px"
  const result = validatePresentation(presentation);
  assert.equal(result.valid, false);
});

test("borderWidth/iconSize/typography.size all accept a token reference, not only a literal length", () => {
  const presentation = clone(load("aws-light.presentation.json"));
  presentation.typography.size = { token: "stroke.thin" };
  const result = validatePresentation(presentation);
  assert.deepEqual(result.diagnostics, []);
});
