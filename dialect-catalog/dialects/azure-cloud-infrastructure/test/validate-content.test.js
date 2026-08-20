import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { validateContent } from "../src/validate-content.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const example = JSON.parse(readFileSync(path.join(root, "examples/mylly-ai-architecture.content.json"), "utf8"));

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

test("the shipped example is valid end to end (schema + semantic checks)", () => {
  const result = validateContent(example);
  assert.equal(result.valid, true, JSON.stringify(result.diagnostics, null, 2));
});

test("a duplicate id (container vs. resource) is rejected", () => {
  const doc = clone(example);
  doc.containers[0].children.push({ id: "rg", label: "Duplicate", product: "azure.key-vault" }); // "rg" is the outer container's own id
  const result = validateContent(doc);
  assert.equal(result.valid, false);
  assert.ok(result.diagnostics.some(d => d.code === "ACI-CONTENT-DUPLICATE-ID"));
});

test("an accessPath.target that doesn't exist is rejected, with a closest() suggestion", () => {
  const doc = clone(example);
  doc.actors[0].accessPaths[0].target = "bastionn"; // typo of the real id "bastion"
  const result = validateContent(doc);
  assert.equal(result.valid, false);
  const diag = result.diagnostics.find(d => d.code === "ACI-CONTENT-UNKNOWN-ACCESS-PATH-TARGET");
  assert.ok(diag);
  assert.equal(diag.suggestion, "bastion");
});

test("a product not in known-azure-products.json is rejected", () => {
  const doc = clone(example);
  doc.containers[0].children.push({ id: "mystery", label: "Mystery", product: "azure.does-not-exist" });
  const result = validateContent(doc);
  assert.equal(result.valid, false);
  assert.ok(result.diagnostics.some(d => d.code === "ACI-CONTENT-UNMAPPED-PRODUCT"));
});

test("an actor can target a resource nested several levels deep, not just a top-level container", () => {
  const doc = clone(example);
  doc.actors[0].accessPaths[0].target = "app"; // nested rg > vnet > subnet-app > app
  const result = validateContent(doc);
  assert.equal(result.valid, true, JSON.stringify(result.diagnostics, null, 2));
});

test("semantic checks do not run when the document is already structurally invalid (avoids indexing into malformed data)", () => {
  const result = validateContent({ dialect: "azure-cloud-infrastructure", dialectVersion: "0.1", containers: "not-an-array" });
  assert.equal(result.valid, false);
  assert.ok(!result.diagnostics.some(d => d.code === "ACI-CONTENT-DUPLICATE-ID" || d.code === "ACI-CONTENT-UNMAPPED-PRODUCT"));
});
