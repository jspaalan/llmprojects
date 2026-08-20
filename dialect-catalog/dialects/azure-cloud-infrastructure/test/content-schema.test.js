// Schema-only smoke tests, same "test the tests" principle as every other
// dialect's own content-schema.test.js.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import Ajv2020 from "ajv/dist/2020.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");

const schema = JSON.parse(readFileSync(path.join(root, "schemas/content.schema.json"), "utf8"));
const example = JSON.parse(readFileSync(path.join(root, "examples/mylly-ai-architecture.content.json"), "utf8"));

const ajv = new Ajv2020({ allErrors: true, strict: true });
const validate = ajv.compile(schema);

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

test("the schema itself compiles under strict mode", () => {
  assert.equal(typeof validate, "function");
});

test("mylly-ai-architecture.content.json is valid", () => {
  assert.equal(validate(example), true, JSON.stringify(validate.errors, null, 2));
});

test("CONTRACT.md invariant 1: a 5th top-level container is rejected (max 4)", () => {
  const doc = clone(example);
  doc.containers.push(clone(doc.containers[0]));
  doc.containers.push(clone(doc.containers[0]));
  assert.equal(doc.containers.length, 5);
  assert.equal(validate(doc), false);
});

test("CONTRACT.md invariant 1: zero top-level containers is rejected (min 1)", () => {
  const doc = clone(example);
  doc.containers = [];
  assert.equal(validate(doc), false);
});

test("CONTRACT.md invariant 3: an unknown container kind is rejected", () => {
  const doc = { dialect: "azure-cloud-infrastructure", dialectVersion: "0.1", containers: [
    { id: "x", kind: "vpc", label: "X", children: [{ id: "r", label: "R", product: "azure.key-vault" }] }
  ] };
  assert.equal(validate(doc), false);
});

test("CONTRACT.md invariant 4: a Resource cannot also have children", () => {
  const doc = { dialect: "azure-cloud-infrastructure", dialectVersion: "0.1", containers: [
    { id: "x", kind: "resourceGroup", label: "X", children: [
      { id: "r", label: "R", product: "azure.key-vault", children: [] }
    ] }
  ] };
  assert.equal(validate(doc), false);
});

test("CONTRACT.md invariant 4: a Container cannot also have a product", () => {
  const doc = { dialect: "azure-cloud-infrastructure", dialectVersion: "0.1", containers: [
    { id: "x", kind: "resourceGroup", label: "X", product: "azure.key-vault", children: [
      { id: "r", label: "R", product: "azure.key-vault" }
    ] }
  ] };
  assert.equal(validate(doc), false);
});

test("a product not shaped like azure.<slug> is rejected", () => {
  const doc = clone(example);
  doc.containers[0].children.push({ id: "bad", label: "Bad", product: "not-namespaced" });
  assert.equal(validate(doc), false);
});

test("CONTRACT.md invariant 5: childLayout only accepts row or column", () => {
  const doc = clone(example);
  doc.containers[0].childLayout = "diagonal";
  assert.equal(validate(doc), false);
});

test("CONTRACT.md invariant 6: an empty children array is rejected (min 1)", () => {
  const doc = clone(example);
  doc.containers[0].children = [];
  assert.equal(validate(doc), false);
});

test("CONTRACT.md invariant 8: an unknown actor kind is rejected", () => {
  const doc = clone(example);
  doc.actors[0].kind = "robot";
  assert.equal(validate(doc), false);
});

test("CONTRACT.md invariant 10: accessPath.style only accepts solid or dashed", () => {
  const doc = clone(example);
  doc.actors[0].accessPaths[0].style = "dotted";
  assert.equal(validate(doc), false);
});

test("actors is optional - a document with none is still valid", () => {
  const doc = clone(example);
  delete doc.actors;
  assert.equal(validate(doc), true, JSON.stringify(validate.errors, null, 2));
});

test("a 7th accessPath on one actor is rejected (max 4)", () => {
  const doc = clone(example);
  const path = doc.actors[0].accessPaths[0];
  doc.actors[0].accessPaths = [path, path, path, path, path];
  assert.equal(validate(doc), false);
});

test("an unknown top-level property is rejected (additionalProperties: false)", () => {
  const doc = clone(example);
  doc.unexpected = true;
  assert.equal(validate(doc), false);
});
