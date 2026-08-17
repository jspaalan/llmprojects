// Verifies examples/reference-a.content.json and reference-b.content.json
// against CONTRACT.md §7's own traceability spot-check table, row by row -
// the exit criterion for Milestone 1 ("a human can classify every intended
// element in both reference diagrams using the contract") re-expressed as
// an executable check, so a future content-fixture edit can't silently
// drift away from what the two real AWS reference images actually show.
// content.schema.json cardinality/structure is already covered elsewhere
// (content-schema.test.js, validate-content.test.js) - this file checks
// CONTENT (labels, products, which construct each maps to), not shape.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { validateContent } from "../src/validate-content.ts";
import { computeLayout } from "../src/layout.ts";
import { renderSVG } from "../src/render-svg.ts";
import { observeSVG } from "../src/svg-observer.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const load = name => JSON.parse(readFileSync(path.join(root, "examples", name), "utf8"));

const layoutProfile = load("default.layout-profile.json");
const presentation = load("aws-light.presentation.json");

function row(content, id) {
  return content.domain.partitions.rows.find(r => r.id === id);
}

test("Reference A content matches CONTRACT.md §7's traceability table, element by element", () => {
  const content = load("reference-a.content.json");
  assert.deepEqual(validateContent(content).diagnostics, []);
  const d = content.domain;

  assert.equal(d.label, "AWS Cloud", `domain`);
  assert.equal(d.scope.label, "Production VPC", `scope`);

  assert.equal(d.partitions.center.length, 1);
  assert.deepEqual(
    { product: d.partitions.center[0].product, label: d.partitions.center[0].label, slot: d.partitions.center[0].slot },
    { product: "aws.elastic-load-balancing", label: "Application Load Balancer", slot: "before-rows" }
  );

  assert.equal(d.partitions.left.label, "Availability Zone 1");
  assert.equal(d.partitions.right.label, "Availability Zone 2");

  // Row 1 ("Public subnet" / "EC2 instances (Web)"): area inside cell each,
  // resource inside area, member-hull crosscut ("Auto Scaling Group").
  const publicRow = row(content, "public");
  assert.equal(publicRow.cells.mode, "mirrored");
  assert.equal(publicRow.cells.area.label, "Public subnet");
  assert.equal(publicRow.cells.area.resources[0].label, "EC2 instances (Web)");
  assert.equal(publicRow.crosscuts[0].bounds, "member-hull");
  assert.equal(publicRow.crosscuts[0].label, "Auto Scaling Group");

  // Row 2 ("Private subnet (Application)" / "EC2 instances (App)"): same
  // shape, also member-hull.
  const applicationRow = row(content, "application");
  assert.equal(applicationRow.cells.area.label, "Private subnet (Application)");
  assert.equal(applicationRow.cells.area.resources[0].label, "EC2 instances (App)");
  assert.equal(applicationRow.crosscuts[0].bounds, "member-hull");

  // Row 3 ("Private subnet (DB)" / "Amazon Aurora"): CONTRACT.md §7 - "no
  // crosscut on this row, confirms crosscuts are optional per row."
  const databaseRow = row(content, "database");
  assert.equal(databaseRow.cells.area.label, "Private subnet (DB)");
  assert.equal(databaseRow.cells.area.resources[0].label, "Amazon Aurora");
});

test("Reference A: row 'database' really has no crosscut (not just an empty array vs. undefined quirk)", () => {
  const content = load("reference-a.content.json");
  const databaseRow = row(content, "database");
  assert.ok(!databaseRow.crosscuts || databaseRow.crosscuts.length === 0);
});

test("Reference A: outside stacks match CONTRACT.md §7 exactly (2 left, 5 right - Open Question 1's count)", () => {
  const content = load("reference-a.content.json");
  assert.deepEqual(content.domain.outsideLeft.map(r => r.label), ["Peering", "Route tables"]);
  assert.deepEqual(content.domain.outsideRight.map(r => r.label), [
    "AWS WAF", "Amazon S3 Bucket", "Amazon ES", "AWS Identity and Access Management", "IAM roles and permissions"
  ]);
});

test("Reference A: every area has exactly one 'Network ACL' decoration, per CONTRACT.md §2.13 (OQ3, resolved 2026-08-14)", () => {
  const content = load("reference-a.content.json");
  const areas = [
    content.domain.partitions.rows.find(r => r.id === "public").cells.area,
    content.domain.partitions.rows.find(r => r.id === "application").cells.area,
    content.domain.partitions.rows.find(r => r.id === "database").cells.area
  ];
  for (const area of areas) {
    assert.equal(area.decoration?.product, "aws.network-acl", `area "${area.id}" is missing its Network ACL decoration`);
  }

  // Cross-check at the rendered/observed level too, not just the source
  // JSON - proves it actually holds all the way through the pipeline, one
  // per mirrored side (so 6 total: 3 areas x @left/@right).
  const scene = observeSVG(renderSVG(content, layoutProfile, presentation));
  const decorations = scene.elements.filter(e => e.kind === "area-decoration");
  assert.equal(decorations.length, 6, JSON.stringify(decorations.map(d => d.id)));
});

test("Reference B content matches CONTRACT.md §7's traceability table, element by element", () => {
  const content = load("reference-b.content.json");
  assert.deepEqual(validateContent(content).diagnostics, []);
  const d = content.domain;

  assert.equal(d.scope.label, "VPC");

  // "two stacked center icons... both slot: before-rows"
  assert.equal(d.partitions.center.length, 2);
  assert.ok(d.partitions.center.every(r => r.slot === "before-rows"));

  // "Availability Zone x2 (identical label) - confirms partition labels MAY be identical"
  assert.equal(d.partitions.left.label, "Availability Zone");
  assert.equal(d.partitions.right.label, "Availability Zone");
  assert.equal(d.partitions.left.label, d.partitions.right.label);

  const publicRow = row(content, "public");
  assert.equal(publicRow.cells.area.label, "Public subnet");
  assert.equal(publicRow.cells.area.resources[0].label, "Web servers");
  assert.equal(publicRow.crosscuts[0].bounds, "row-span");
  assert.equal(publicRow.crosscuts[0].label, "Security group");

  const privateRow = row(content, "private");
  assert.equal(privateRow.cells.area.label, "Private subnet");
  assert.equal(privateRow.cells.area.resources[0].label, "Database servers");
  assert.equal(privateRow.crosscuts[0].bounds, "row-span");
  assert.equal(privateRow.crosscuts[0].label, "Security group");
});

test("Reference B: outside stack matches CONTRACT.md §7 exactly (unlabeled S3 bucket icon, outsideLeft only, no outsideRight) - 'S3 gateway' now lives in scope.edgeAttachments, a different construct (border-straddling, not a floating stack - see that commit)", () => {
  const content = load("reference-b.content.json");
  assert.equal(content.domain.outsideLeft.length, 1);
  assert.ok(content.domain.outsideLeft.some(r => r.product === "aws.s3"), "the unlabeled S3 bucket icon");
  assert.equal(content.domain.outsideRight, undefined);

  assert.ok(content.domain.scope.edgeAttachments.some(a => a.label === "S3 gateway" && a.edge === "left"));
  assert.ok(content.domain.scope.edgeAttachments.some(a => a.label === "Transit gateway" && a.edge === "left"));
});

for (const [name, file] of [["Reference A", "reference-a.content.json"], ["Reference B", "reference-b.content.json"]]) {
  test(`${name}: every crosscut's bounds type actually produces the geometry CONTRACT.md §4 describes for that type`, () => {
    const content = load(file);
    const layout = computeLayout(content, layoutProfile, presentation);
    for (const r of layout.rows) {
      if (!r.crosscut) continue;
      if (r.crosscut.bounds === "row-span") {
        // spans the full row - at least as wide as one full partition column plus the center gap
        assert.ok(r.crosscut.width >= layout.partitions.left.width + layout.partitions.center.width);
      } else {
        // member-hull - strictly narrower than the full row span
        const fullRowWidth = (layout.partitions.right.x + layout.partitions.right.width) - layout.partitions.left.x;
        assert.ok(r.crosscut.width < fullRowWidth);
      }
    }
  });
}
