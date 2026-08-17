import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { validateContent } from "../src/validate-content.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");

const valluMigration = JSON.parse(readFileSync(path.join(root, "examples/vallu-migration.content.json"), "utf8"));
const humanRoleDemo = JSON.parse(readFileSync(path.join(root, "examples/human-role-demo.content.json"), "utf8"));
const retirementDemo = JSON.parse(readFileSync(path.join(root, "examples/retirement-demo.content.json"), "utf8"));
const annotatedChain = JSON.parse(readFileSync(path.join(root, "examples/annotated-chain.content.json"), "utf8"));

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

test("vallu-migration.content.json passes validation with no diagnostics", () => {
  const result = validateContent(valluMigration);
  assert.deepEqual(result.diagnostics, []);
  assert.equal(result.valid, true);
});

test("human-role-demo.content.json passes validation with no diagnostics", () => {
  const result = validateContent(humanRoleDemo);
  assert.equal(result.valid, true);
});

test("retirement-demo.content.json passes validation with no diagnostics", () => {
  const result = validateContent(retirementDemo);
  assert.equal(result.valid, true);
});

test("annotated-chain.content.json passes validation with no diagnostics", () => {
  const result = validateContent(annotatedChain);
  assert.deepEqual(result.diagnostics, []);
  assert.equal(result.valid, true);
});

test("v0.2 (CONTRACT.md invariant 6): nodes[id] referencing an unknown node id is rejected, with a suggestion", () => {
  const doc = clone(humanRoleDemo);
  doc.eras[0].nodes["Aprover"] = { kind: "humanRole" }; // typo, "Approver" is the real id
  const result = validateContent(doc);
  assert.equal(result.valid, false);
  const diag = result.diagnostics.find(d => d.code === "EDF-CONTENT-UNKNOWN-NODE-META");
  assert.ok(diag, "expected an EDF-CONTENT-UNKNOWN-NODE-META diagnostic");
  assert.equal(diag.suggestion, "Approver");
});

test("CONTRACT.md invariant 7: a self-loop (from === to) is rejected", () => {
  const doc = clone(valluMigration);
  doc.eras[0].flows.push({ from: "Vallu v1", to: "Vallu v1", messageType: "self-ping" });
  const result = validateContent(doc);
  assert.equal(result.valid, false);
  assert.ok(result.diagnostics.some(d => d.code === "EDF-CONTENT-SELF-LOOP"));
});

test("CONTRACT.md invariant 7: a cycle across more than one flow is rejected", () => {
  const doc = clone(valluMigration);
  // era 0 currently: Vallu v1 -> export -> planning. Add planning -> Vallu v1 to close a cycle.
  doc.eras[0].flows.push({ from: "current planning system", to: "Vallu v1", messageType: "feedback loop" });
  const result = validateContent(doc);
  assert.equal(result.valid, false);
  assert.ok(result.diagnostics.some(d => d.code === "EDF-CONTENT-CYCLE"));
});

test("a structurally invalid document (schema failure) is reported and semantic checks are skipped", () => {
  const doc = clone(valluMigration);
  delete doc.eras[0].flows[0].to;
  const result = validateContent(doc);
  assert.equal(result.valid, false);
  assert.ok(result.diagnostics.every(d => d.code.startsWith("EDF-CONTENT-") && d.code !== "EDF-CONTENT-CYCLE" && d.code !== "EDF-CONTENT-UNKNOWN-NODE-META"));
});
