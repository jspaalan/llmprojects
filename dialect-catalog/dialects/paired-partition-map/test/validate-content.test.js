// Milestone 3 exit criterion: "An LLM can repair every deliberately invalid
// sample using only validator output." Each negative test below checks not
// just that validation fails, but that the diagnostic carries what a repair
// needs: a stable code, the invalid value, and (where the brief's own
// worked example shows it) allowed alternatives / a suggestion.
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

test("Reference A's content fixture (member-hull crosscuts, 3 rows, 5 outsideRight items) is valid", () => {
  const result = validateContent(load("reference-a.content.json"));
  assert.deepEqual(result.diagnostics, []);
  assert.equal(result.valid, true);
});

test("Reference B's content fixture (row-span crosscuts, 2 rows) is valid", () => {
  const result = validateContent(load("reference-b.content.json"));
  assert.deepEqual(result.diagnostics, []);
  assert.equal(result.valid, true);
});

test("unknown crosscut bounds variant reports the code and the two allowed alternatives", () => {
  const doc = clone(load("reference-b.content.json"));
  doc.domain.partitions.rows[0].crosscuts[0].bounds = "cell-hull";
  const result = validateContent(doc);
  assert.equal(result.valid, false);
  const d = result.diagnostics.find(d => d.code === "KVD-CONTENT-ENUM");
  assert.ok(d, JSON.stringify(result.diagnostics));
  assert.equal(d.invalidValue, "cell-hull");
  assert.deepEqual(d.allowedAlternatives.sort(), ["member-hull", "row-span"]);
});

test("duplicate resource id within one area is reported for both occurrences", () => {
  const doc = clone(load("reference-b.content.json"));
  doc.domain.partitions.rows[0].cells.area.resources.push({ id: "web", product: "aws.ec2" });
  const result = validateContent(doc);
  assert.equal(result.valid, false);
  // This row is cell-each mirrored, so the authored id "web" (now used by
  // two resources) derives duplicates on BOTH sides: "web@left" x2 and
  // "web@right" x2, four diagnostics in total.
  const dupes = result.diagnostics.filter(d => d.code === "KVD-CONTENT-DUPLICATE-ID" && (d.invalidValue === "web@left" || d.invalidValue === "web@right"));
  assert.equal(dupes.length, 4, JSON.stringify(result.diagnostics, null, 2));
});

test("two mirrored areas in different rows sharing the same authored id collide after @left/@right derivation", () => {
  // Reference A's two subnet areas have distinct ids ("public-subnet",
  // "private-subnet-app") specifically to avoid this - renaming one to
  // match the other reproduces the exact collision TRACEABILITY.md's ID
  // resolution rule warns about.
  const doc = clone(load("reference-a.content.json"));
  doc.domain.partitions.rows[1].cells.area.id = "public-subnet";
  const result = validateContent(doc);
  assert.equal(result.valid, false);
  const dupes = result.diagnostics.filter(d => d.code === "KVD-CONTENT-DUPLICATE-ID" && d.invalidValue === "public-subnet@left");
  assert.equal(dupes.length, 2, "both the row-0 and row-1 area should be implicated");
});

test("a crosscut referencing an unauthored member reports the code and the row's actual valid ids", () => {
  const doc = clone(load("reference-b.content.json"));
  doc.domain.partitions.rows[0].crosscuts[0].members = ["webb"]; // typo
  const result = validateContent(doc);
  assert.equal(result.valid, false);
  const d = result.diagnostics.find(d => d.code === "KVD-CONTENT-UNKNOWN-MEMBER");
  assert.ok(d);
  assert.equal(d.invalidValue, "webb");
  assert.ok(d.allowedAlternatives.includes("web"));
  assert.equal(d.suggestion, "web", "the typo should resolve to a suggestion, mirroring the brief's own worked diagnostic");
});

test("CONTRACT.md §2.12: a crosscut MUST NOT be able to claim an outward resource as a member - that's the whole point of outward existing", () => {
  const doc = clone(load("reference-b.content.json"));
  doc.domain.partitions.rows[0].outward = { mode: "mirrored", resources: [{ id: "nat", product: "aws.nat-gateway" }] };
  doc.domain.partitions.rows[0].crosscuts[0].members = ["nat"]; // trying to claim the outward resource
  const result = validateContent(doc);
  assert.equal(result.valid, false);
  const d = result.diagnostics.find(d => d.code === "KVD-CONTENT-UNKNOWN-MEMBER");
  assert.ok(d, JSON.stringify(result.diagnostics, null, 2));
  assert.equal(d.invalidValue, "nat");
  assert.ok(!d.allowedAlternatives.includes("nat"), "outward resource ids must never appear as a valid crosscut-member suggestion");
});

test("CONTRACT.md §2.12: outward resource ids still participate in duplicate-id detection", () => {
  const doc = clone(load("reference-b.content.json"));
  doc.domain.partitions.rows[0].outward = { mode: "mirrored", resources: [{ id: "web", product: "aws.nat-gateway" }] }; // reuses the row's own resource id
  const result = validateContent(doc);
  assert.equal(result.valid, false);
  const dupes = result.diagnostics.filter(d => d.code === "KVD-CONTENT-DUPLICATE-ID" && (d.invalidValue === "web@left" || d.invalidValue === "web@right"));
  assert.equal(dupes.length, 4, JSON.stringify(result.diagnostics, null, 2));
});

test("a resource whose product has no known asset mapping reports the code and the known-product list", () => {
  const doc = clone(load("reference-b.content.json"));
  doc.domain.partitions.rows[0].cells.area.resources[0].product = "aws.ec2-instance"; // not in assets/known-products.json
  const result = validateContent(doc);
  assert.equal(result.valid, false);
  const d = result.diagnostics.find(d => d.code === "KVD-CONTENT-UNMAPPED-PRODUCT");
  assert.ok(d);
  assert.equal(d.invalidValue, "aws.ec2-instance");
  assert.ok(d.allowedAlternatives.includes("aws.ec2"));
});

test("a document with both cells.left and cells.right absent is rejected before semantic checks even run", () => {
  const doc = clone(load("reference-b.content.json"));
  doc.domain.partitions.rows[0].cells = { mode: "independent" };
  const result = validateContent(doc);
  assert.equal(result.valid, false);
  // Semantic checks are skipped once the schema itself fails (see
  // validate-content.js) - no KVD-CONTENT-UNKNOWN-MEMBER noise about the
  // crosscut that's still there but now has no row content to check against.
  assert.ok(result.diagnostics.every(d => d.code !== "KVD-CONTENT-UNKNOWN-MEMBER"));
});

// Two Milestone 3 checklist categories deliberately have no test here:
//
// - "invalid partition references": doesn't apply to this dialect's fixed
//   two-partition model. `left`/`right` are schema-fixed object keys, not a
//   name referenced elsewhere in the document, so there is no dangling
//   reference to construct - see src/validate-content.js's comment.
// - "canvas infeasibility detectable before rendering": CONTRACT.md §6
//   records the designer's explicit decision that v0.1 declares no maximum
//   canvas size, so nothing is infeasible against yet.
