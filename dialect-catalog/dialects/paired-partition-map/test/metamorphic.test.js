// Milestone 8: metamorphic tests (brief §16's list). "A paint-only theme
// change preserves the geometry hash" is already covered by
// test/presentation.test.js (Milestone 5) - not repeated here.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { computeLayout, flatten } from "../src/layout.ts";
import { geometryHash } from "../../../../kaavando-components/presentation.ts";
import { validateContent } from "../src/validate-content.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const load = name => JSON.parse(readFileSync(path.join(root, "examples", name), "utf8"));

const layoutProfile = load("default.layout-profile.json");
const presentation = load("aws-light.presentation.json");
const hashOf = doc => geometryHash(flatten(computeLayout(doc, layoutProfile, presentation)));

test("reordering an object's own keys has no effect on geometry (JSON key order carries no semantics)", () => {
  const content = load("reference-b.content.json");
  const reordered = JSON.parse(JSON.stringify(content));
  const resource = reordered.domain.partitions.rows[0].cells.area.resources[0];
  reordered.domain.partitions.rows[0].cells.area.resources[0] = { label: resource.label, product: resource.product, id: resource.id };
  assert.equal(hashOf(content), hashOf(reordered));
});

test("removing a row's right-side content preserves the left side's own geometry (CONTRACT.md §2.7)", () => {
  const content = load("reference-b.content.json");
  const before = computeLayout(content, layoutProfile, presentation);
  const rowBefore = before.rows.find(r => r.id === "public");

  const onlyLeft = JSON.parse(JSON.stringify(content));
  const row = onlyLeft.domain.partitions.rows.find(r => r.id === "public");
  row.cells = { mode: "independent", left: row.cells.area };
  delete row.crosscuts; // its members lived on both sides - drop it to isolate the cell-geometry claim
  const after = computeLayout(onlyLeft, layoutProfile, presentation);
  const rowAfter = after.rows.find(r => r.id === "public");

  assert.equal(rowAfter.left.y, rowBefore.left.y);
  assert.equal(rowAfter.left.height, rowBefore.left.height);
  assert.equal(rowAfter.left.width, rowBefore.left.width);
  assert.equal(rowAfter.right.kind, "empty-cell");
});

test("shrinking a label that is NOT the widest occupant changes only that resource's own box - partition width and every other row are untouched", () => {
  const content = load("reference-a.content.json");
  // Reference A's longest label is "Private subnet (Application)" (row
  // "application"); "Amazon Aurora" (row "database") is nowhere close to
  // width-determining, so shrinking it must not ripple anywhere else.
  const before = computeLayout(content, layoutProfile, presentation);

  const shrunk = JSON.parse(JSON.stringify(content));
  shrunk.domain.partitions.rows.find(r => r.id === "database").cells.area.resources[0].label = "DB";
  const after = computeLayout(shrunk, layoutProfile, presentation);

  assert.equal(after.partitions.left.width, before.partitions.left.width, "partition width must not change");
  assert.equal(after.domain.height, before.domain.height, "shrinking a label must never grow or shrink unrelated rows' total height");
  for (const rowId of ["public", "application"]) {
    assert.deepEqual(after.rows.find(r => r.id === rowId), before.rows.find(r => r.id === rowId));
  }
});

function swapPartitions(content) {
  const swapped = structuredClone(content);
  const p = swapped.domain.partitions;
  [p.left, p.right] = [p.right, p.left];
  for (const row of p.rows) {
    if (row.cells.mode === "independent") {
      const swappedCells = { mode: "independent" };
      if (row.cells.right) swappedCells.left = row.cells.right;
      if (row.cells.left) swappedCells.right = row.cells.left;
      row.cells = swappedCells;
    }
  }
  const newLeft = swapped.domain.outsideRight;
  const newRight = swapped.domain.outsideLeft;
  if (newLeft) swapped.domain.outsideLeft = newLeft; else delete swapped.domain.outsideLeft;
  if (newRight) swapped.domain.outsideRight = newRight; else delete swapped.domain.outsideRight;
  return swapped;
}

test("swapping partitions produces a mirrored diagram: independent-mode content and outside stacks move sides, canvas size is unchanged", () => {
  const content = {
    dialect: "paired-partition-map", dialectVersion: "0.1",
    domain: {
      partitions: {
        left: { label: "A" }, right: { label: "B" },
        rows: [{
          id: "only-left",
          cells: { mode: "independent", left: { id: "area-x", resources: [{ id: "res-x", product: "aws.ec2" }] } }
        }]
      },
      outsideLeft: [{ id: "out-1", product: "aws.s3" }]
    }
  };
  assert.deepEqual(validateContent(content).diagnostics, []);
  const swapped = swapPartitions(content);
  assert.deepEqual(validateContent(swapped).diagnostics, []);

  const before = computeLayout(content, layoutProfile, presentation);
  const after = computeLayout(swapped, layoutProfile, presentation);

  assert.equal(after.domain.width, before.domain.width);
  assert.equal(after.domain.height, before.domain.height);

  assert.equal(before.rows[0].left.kind, "area");
  assert.equal(before.rows[0].right.kind, "empty-cell");
  assert.equal(after.rows[0].right.kind, "area");
  assert.equal(after.rows[0].left.kind, "empty-cell");
  assert.equal(after.rows[0].right.height, before.rows[0].left.height);

  assert.equal(before.outsideLeft.length, 1);
  assert.equal(before.outsideRight.length, 0);
  assert.equal(after.outsideLeft.length, 0);
  assert.equal(after.outsideRight.length, 1);
});
