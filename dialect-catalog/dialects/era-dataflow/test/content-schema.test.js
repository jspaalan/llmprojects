// Schema-only smoke tests, same "test the tests" principle as the other
// two dialects' content-schema.test.js.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import Ajv2020 from "ajv/dist/2020.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");

const schema = JSON.parse(readFileSync(path.join(root, "schemas/content.schema.json"), "utf8"));
const valluMigration = JSON.parse(readFileSync(path.join(root, "examples/vallu-migration.content.json"), "utf8"));
const humanRoleDemo = JSON.parse(readFileSync(path.join(root, "examples/human-role-demo.content.json"), "utf8"));
const retirementDemo = JSON.parse(readFileSync(path.join(root, "examples/retirement-demo.content.json"), "utf8"));
const annotatedChain = JSON.parse(readFileSync(path.join(root, "examples/annotated-chain.content.json"), "utf8"));

const ajv = new Ajv2020({ allErrors: true, strict: true });
const validate = ajv.compile(schema);

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

test("the schema itself compiles under strict mode", () => {
  assert.equal(typeof validate, "function");
});

test("vallu-migration.content.json is valid", () => {
  assert.equal(validate(valluMigration), true, JSON.stringify(validate.errors, null, 2));
});

test("human-role-demo.content.json is valid", () => {
  assert.equal(validate(humanRoleDemo), true, JSON.stringify(validate.errors, null, 2));
});

test("retirement-demo.content.json is valid", () => {
  assert.equal(validate(retirementDemo), true, JSON.stringify(validate.errors, null, 2));
});

test("CONTRACT.md §2.1: a 9th era is rejected (max 8)", () => {
  const doc = clone(valluMigration);
  for (let i = 0; i < 5; i++) doc.eras.push(clone(doc.eras[0]));
  assert.equal(doc.eras.length, 9);
  assert.equal(validate(doc), false);
});

test("CONTRACT.md §2.2: an era with zero flows is rejected", () => {
  const doc = clone(valluMigration);
  doc.eras[0].flows = [];
  assert.equal(validate(doc), false);
});

test("a flow missing messageType is rejected", () => {
  const doc = clone(valluMigration);
  delete doc.eras[0].flows[0].messageType;
  assert.equal(validate(doc), false);
});

test("a flow with an unknown property is rejected", () => {
  const doc = clone(valluMigration);
  doc.eras[0].flows[0].label = "not messageType";
  assert.equal(validate(doc), false);
});

test("a document with an unknown top-level property is rejected", () => {
  const doc = clone(valluMigration);
  doc.nodes = []; // "nodes" only exists per-era, not at the document root
  assert.equal(validate(doc), false);
});

test("dialect/dialectVersion are fixed consts", () => {
  const doc = clone(valluMigration);
  doc.dialect = "paired-partition-map";
  assert.equal(validate(doc), false);
});

test("v0.2: a node metadata entry with an unknown property is rejected", () => {
  const doc = clone(valluMigration);
  doc.eras[0].nodes["Vallu v1"].color = "red";
  assert.equal(validate(doc), false);
});

test("v0.2: an empty node metadata entry ({}) is rejected (nothing to say, don't say it)", () => {
  const doc = clone(valluMigration);
  doc.eras[0].nodes["Vallu v1"] = {};
  assert.equal(validate(doc), false);
});

test("v0.2: status must be one of new/coexisting/retired", () => {
  const doc = clone(valluMigration);
  doc.eras[0].nodes["Vallu v1"].status = "deprecated";
  assert.equal(validate(doc), false);
});

test("v0.2: kind must be one of system/humanRole", () => {
  const doc = clone(valluMigration);
  doc.eras[0].nodes["Vallu v1"].kind = "database";
  assert.equal(validate(doc), false);
});

test("annotated-chain.content.json is valid", () => {
  assert.equal(validate(annotatedChain), true, JSON.stringify(validate.errors, null, 2));
});

test("v0.3: flow.trigger is optional but validates when present", () => {
  const doc = clone(valluMigration);
  doc.eras[0].flows[0].trigger = "manual";
  assert.equal(validate(doc), true, JSON.stringify(validate.errors, null, 2));
});

test("v0.3: flow.note longer than 3 characters is rejected", () => {
  const doc = clone(valluMigration);
  doc.eras[0].flows[0].note = "1234";
  assert.equal(validate(doc), false);
});

test("v0.3: nodeMeta.note longer than 3 characters is rejected", () => {
  const doc = clone(valluMigration);
  doc.eras[0].nodes["Vallu v1"].note = "1234";
  assert.equal(validate(doc), false);
});

test("v0.3: nodeMeta.note validates alongside other metadata on the same node", () => {
  const doc = clone(valluMigration);
  doc.eras[0].nodes["Vallu v1"].note = "1";
  assert.equal(validate(doc), true, JSON.stringify(validate.errors, null, 2));
});

test("v0.5: nodeMeta.stereotype is optional but validates when present", () => {
  const doc = clone(valluMigration);
  doc.eras[0].nodes["Vallu v1"].stereotype = "<<system>>";
  assert.equal(validate(doc), true, JSON.stringify(validate.errors, null, 2));
});

test("v0.5: nodeMeta.stereotype longer than 30 characters is rejected", () => {
  const doc = clone(valluMigration);
  doc.eras[0].nodes["Vallu v1"].stereotype = "x".repeat(31);
  assert.equal(validate(doc), false);
});

test("v0.5: nodeMeta.stereotype cannot be an empty string", () => {
  const doc = clone(valluMigration);
  doc.eras[0].nodes["Vallu v1"].stereotype = "";
  assert.equal(validate(doc), false);
});

test("stereotype-demo.content.json is valid", () => {
  const stereotypeDemo = JSON.parse(readFileSync(path.join(root, "examples/stereotype-demo.content.json"), "utf8"));
  assert.equal(validate(stereotypeDemo), true, JSON.stringify(validate.errors, null, 2));
});

test("v0.6: flow.status accepts \"new\" alongside \"changed\"/\"retired\"", () => {
  const doc = clone(valluMigration);
  doc.eras[0].flows[0].status = "new";
  assert.equal(validate(doc), true, JSON.stringify(validate.errors, null, 2));
});

test("v0.6: flow.status still rejects an unknown value", () => {
  const doc = clone(valluMigration);
  doc.eras[0].flows[0].status = "coexisting"; // valid for a node, not for a flow
  assert.equal(validate(doc), false);
});

test("v0.7: top-level legend is optional but validates when present", () => {
  const doc = clone(valluMigration);
  doc.legend = true;
  assert.equal(validate(doc), true, JSON.stringify(validate.errors, null, 2));
});

test("v0.7: legend must be a boolean, not a string/number", () => {
  const doc = clone(valluMigration);
  doc.legend = "true";
  assert.equal(validate(doc), false);
});

test("legend-demo.content.json is valid", () => {
  const legendDemo = JSON.parse(readFileSync(path.join(root, "examples/legend-demo.content.json"), "utf8"));
  assert.equal(validate(legendDemo), true, JSON.stringify(validate.errors, null, 2));
});
