// Smoke-tests schemas/content.schema.json itself, per the brief's own
// "test the tests" principle (doc/spec/llm_generated_diagram_dsl_system_brief.md
// §15): a schema nobody has tried to violate is not yet trustworthy. This is
// NOT the Milestone 3 validator (which will wrap this with reference
// resolution, hard-limit checks, and structured diagnostics) - it only
// confirms the schema shape itself accepts the intended Reference B content
// and rejects the specific invariants CONTRACT.md §2 declares MUST hold.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import Ajv2020 from "ajv/dist/2020.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");

const schema = JSON.parse(readFileSync(path.join(root, "schemas/content.schema.json"), "utf8"));
const referenceB = JSON.parse(readFileSync(path.join(root, "examples/reference-b.content.json"), "utf8"));

// strictRequired is disabled specifically: AJV's strict mode wants every
// name in a `required` array to appear in a `properties` object at the
// exact same schema level, but the "at least one of left/right" pattern
// (content.schema.json's cellsIndependent) necessarily splits `required`
// across anyOf branches that don't repeat the parent's `properties` - a
// false positive for this valid, common "one-of-several-optional-fields"
// shape, not a real looseness in the schema itself.
const ajv = new Ajv2020({ allErrors: true, strict: true, strictRequired: false });
const validate = ajv.compile(schema);

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

test("the schema itself compiles under strict mode", () => {
  assert.equal(typeof validate, "function");
});

test("Reference B's hand-authored content fixture is valid", () => {
  const ok = validate(referenceB);
  assert.equal(ok, true, JSON.stringify(validate.errors, null, 2));
});

test("CONTRACT.md §2.4: a 5th row is rejected (max 4)", () => {
  const doc = clone(referenceB);
  for (let i = 0; i < 3; i++) {
    doc.domain.partitions.rows.push({
      id: `extra-${i}`,
      cells: { mode: "mirrored", area: { id: `extra-area-${i}` } }
    });
  }
  assert.equal(doc.domain.partitions.rows.length, 5);
  assert.equal(validate(doc), false);
});

test("CONTRACT.md §2.6: a row with neither left nor right cell content is rejected", () => {
  const doc = clone(referenceB);
  doc.domain.partitions.rows[0].cells = { mode: "independent" };
  assert.equal(validate(doc), false);
});

test("a row mixing mirrored and independent modes in one `cells` object is rejected", () => {
  const doc = clone(referenceB);
  doc.domain.partitions.rows[0].cells = {
    mode: "mirrored",
    area: { id: "x" },
    left: { id: "y" }
  };
  assert.equal(validate(doc), false);
});

test("CONTRACT.md §4: a crosscut bounds policy other than member-hull/row-span is rejected", () => {
  const doc = clone(referenceB);
  doc.domain.partitions.rows[0].crosscuts[0].bounds = "cell-hull";
  assert.equal(validate(doc), false);
});

test("CONTRACT.md §3: a 7th outsideLeft item is rejected (max 6)", () => {
  const doc = clone(referenceB);
  // Push however many are needed to reach exactly 7, rather than a fixed
  // count - referenceB's own outsideLeft length is content, not a schema
  // constant, and has already changed once (its former "S3 gateway" item
  // moved to scope.edgeAttachments - a different construct entirely, see
  // that commit) without this test's own intent changing at all.
  while (doc.domain.outsideLeft.length < 7) doc.domain.outsideLeft.push({ id: `extra-${doc.domain.outsideLeft.length}`, product: "aws.s3" });
  assert.equal(doc.domain.outsideLeft.length, 7);
  assert.equal(validate(doc), false);
});

test("a resource with an unnamespaced product id (no dot) is rejected", () => {
  const doc = clone(referenceB);
  doc.domain.partitions.rows[0].cells.area.resources[0].product = "ec2";
  assert.equal(validate(doc), false);
});

test("a center resource with a slot other than before-rows is rejected", () => {
  const doc = clone(referenceB);
  doc.domain.partitions.center[0].slot = "after-rows";
  assert.equal(validate(doc), false);
});

test("an unknown top-level property is rejected (additionalProperties: false)", () => {
  const doc = clone(referenceB);
  doc.domain.edges = [];
  assert.equal(validate(doc), false);
});

test("CONTRACT.md §2.12: a row's outward (mode: mirrored) is accepted", () => {
  const doc = clone(referenceB);
  doc.domain.partitions.rows[0].outward = { mode: "mirrored", resources: [{ id: "nat", product: "aws.nat-gateway" }] };
  assert.equal(validate(doc), true, JSON.stringify(validate.errors, null, 2));
});

test("CONTRACT.md §2.12: outward mode: independent with only one side present is accepted", () => {
  const doc = clone(referenceB);
  doc.domain.partitions.rows[0].outward = { mode: "independent", left: [{ id: "nat-left", product: "aws.nat-gateway" }] };
  assert.equal(validate(doc), true, JSON.stringify(validate.errors, null, 2));
});

test("CONTRACT.md §2.12: outward mode: independent with NEITHER side present is rejected", () => {
  const doc = clone(referenceB);
  doc.domain.partitions.rows[0].outward = { mode: "independent" };
  assert.equal(validate(doc), false);
});

test("CONTRACT.md §2.12: a 4th outward resource on one side is rejected (max 3)", () => {
  const doc = clone(referenceB);
  doc.domain.partitions.rows[0].outward = {
    mode: "mirrored",
    resources: [0, 1, 2, 3].map(i => ({ id: `nat-${i}`, product: "aws.nat-gateway" }))
  };
  assert.equal(validate(doc), false);
});
