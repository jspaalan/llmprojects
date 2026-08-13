// Schema-only smoke tests, same "test the tests" principle as
// paired-partition-map/test/content-schema.test.js.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import Ajv2020 from "ajv/dist/2020.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");

const schema = JSON.parse(readFileSync(path.join(root, "schemas/content.schema.json"), "utf8"));
const referenceA = JSON.parse(readFileSync(path.join(root, "examples/reference-a.content.json"), "utf8"));

const ajv = new Ajv2020({ allErrors: true, strict: true });
const validate = ajv.compile(schema);

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

test("the schema itself compiles under strict mode", () => {
  assert.equal(typeof validate, "function");
});

test("Reference A's content fixture is valid", () => {
  assert.equal(validate(referenceA), true, JSON.stringify(validate.errors, null, 2));
});

test("CONTRACT.md §2.2: a 6th slice is rejected (max 5)", () => {
  const doc = clone(referenceA);
  doc.domain.slices.push({ id: "extra", mode: "resources", resources: [] });
  assert.equal(doc.domain.slices.length, 4);
  for (let i = 0; i < 2; i++) doc.domain.slices.push({ id: `extra-${i}`, mode: "resources", resources: [] });
  assert.equal(doc.domain.slices.length, 6);
  assert.equal(validate(doc), false);
});

test("CONTRACT.md §2.3: a slice with neither resources nor embedded is rejected", () => {
  const doc = clone(referenceA);
  doc.domain.slices[0] = { id: "left", mode: "resources" };
  assert.equal(validate(doc), false);
});

test("CONTRACT.md §2.3: a slice with BOTH resources and embedded is rejected", () => {
  const doc = clone(referenceA);
  doc.domain.slices[0].embedded = { ref: "x" };
  assert.equal(validate(doc), false);
});

test("CONTRACT.md §3: a 7th resource in one slice is rejected (max 6)", () => {
  const doc = clone(referenceA);
  const rightSlice = doc.domain.slices.find(s => s.id === "right");
  for (let i = 0; i < 2; i++) rightSlice.resources.push({ id: `extra-${i}`, product: "aws.s3" });
  assert.equal(rightSlice.resources.length, 7);
  assert.equal(validate(doc), false);
});

test("an unknown top-level property is rejected", () => {
  const doc = clone(referenceA);
  doc.domain.edges = [];
  assert.equal(validate(doc), false);
});
