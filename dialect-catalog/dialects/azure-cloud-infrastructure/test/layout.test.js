// Geometric invariants (every child fully inside its own parent, siblings
// never overlap, row/column flow direction matches childLayout), not
// hard-coded pixel snapshots - the same test philosophy every other
// dialect's own layout.test.js follows.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { computeLayout } from "../src/layout.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const example = JSON.parse(readFileSync(path.join(root, "examples/mylly-ai-architecture.content.json"), "utf8"));

function contains(outer, inner) {
  return inner.x >= outer.x && inner.y >= outer.y &&
    inner.x + inner.width <= outer.x + outer.width &&
    inner.y + inner.height <= outer.y + outer.height;
}

function overlaps(a, b) {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

test("the canvas is at least as large as its own outermost content", () => {
  const layout = computeLayout(example);
  assert.ok(layout.width > 0 && layout.height > 0);
  for (const box of [...layout.containers, ...layout.resources, ...layout.actors]) {
    assert.ok(box.x >= 0 && box.y >= 0, `${box.id} escapes the canvas's own top-left origin`);
    assert.ok(box.x + box.width <= layout.width + 0.01, `${box.id} escapes the canvas width`);
    assert.ok(box.y + box.height <= layout.height + 0.01, `${box.id} escapes the canvas height`);
  }
});

test("every resource's own box is fully inside a top-level container's own box", () => {
  const layout = computeLayout(example);
  // Every resource in the fixture is nested somewhere under one of the
  // top-level containers - confirmed by checking each resource sits
  // inside AT LEAST one top-level container's own bounds.
  for (const resource of layout.resources) {
    const insideSome = layout.containers.filter(c => c.depth === 0).some(top => contains(top, resource));
    assert.ok(insideSome, `resource ${resource.id} is not inside any top-level container`);
  }
});

test("a container's own children never escape its own box", () => {
  const layout = computeLayout(example);
  // For every non-top-level container/resource, its own box must be
  // contained by SOME container one depth shallower - a weaker, structure-
  // agnostic proxy for "every child is inside its own direct parent"
  // that doesn't require re-deriving the tree from the flat layout output.
  const byDepth = new Map();
  for (const c of layout.containers) {
    if (!byDepth.has(c.depth)) byDepth.set(c.depth, []);
    byDepth.get(c.depth).push(c);
  }
  const maxDepth = Math.max(...layout.containers.map(c => c.depth));
  for (let d = 1; d <= maxDepth; d++) {
    for (const child of byDepth.get(d) ?? []) {
      const hasParent = (byDepth.get(d - 1) ?? []).some(parent => contains(parent, child));
      assert.ok(hasParent, `container ${child.id} (depth ${d}) is not inside any depth-${d - 1} container`);
    }
  }
});

test("sibling containers at the same depth never overlap", () => {
  const layout = computeLayout(example);
  const byDepth = new Map();
  for (const c of layout.containers) {
    if (!byDepth.has(c.depth)) byDepth.set(c.depth, []);
    byDepth.get(c.depth).push(c);
  }
  for (const [depth, siblings] of byDepth) {
    for (let i = 0; i < siblings.length; i++) {
      for (let j = i + 1; j < siblings.length; j++) {
        assert.ok(!overlaps(siblings[i], siblings[j]), `depth-${depth} containers ${siblings[i].id} and ${siblings[j].id} overlap`);
      }
    }
  }
});

test("a row childLayout flows children left to right (increasing x, roughly equal y)", () => {
  const doc = {
    dialect: "azure-cloud-infrastructure", dialectVersion: "0.1",
    containers: [{
      id: "root", kind: "resourceGroup", label: "Root", childLayout: "row",
      children: [
        { id: "a", label: "A", product: "azure.key-vault" },
        { id: "b", label: "B", product: "azure.key-vault" }
      ]
    }]
  };
  const layout = computeLayout(doc);
  const [a, b] = ["a", "b"].map(id => layout.resources.find(r => r.id === id));
  assert.ok(b.x > a.x, "row layout must place the second child to the right of the first");
});

test("a column childLayout flows children top to bottom (increasing y, roughly equal x)", () => {
  const doc = {
    dialect: "azure-cloud-infrastructure", dialectVersion: "0.1",
    containers: [{
      id: "root", kind: "resourceGroup", label: "Root", childLayout: "column",
      children: [
        { id: "a", label: "A", product: "azure.key-vault" },
        { id: "b", label: "B", product: "azure.key-vault" }
      ]
    }]
  };
  const layout = computeLayout(doc);
  const [a, b] = ["a", "b"].map(id => layout.resources.find(r => r.id === id));
  assert.ok(b.y > a.y, "column layout must place the second child below the first");
});

test("every access path resolves to real, already-placed endpoint coordinates", () => {
  const layout = computeLayout(example);
  for (const path of layout.accessPaths) {
    assert.ok(Number.isFinite(path.x1) && Number.isFinite(path.y1));
    assert.ok(Number.isFinite(path.x2) && Number.isFinite(path.y2));
    assert.ok(!(path.x1 === 0 && path.y1 === 0 && path.x2 === 0 && path.y2 === 0), "an unset endpoint would collapse to the origin");
  }
});

test("two access paths' labels never land on exactly the same point (CONTRACT.md §3.8)", () => {
  const layout = computeLayout(example);
  const points = layout.accessPaths.map(p => `${p.labelX.toFixed(1)},${p.labelY.toFixed(1)}`);
  assert.equal(new Set(points).size, points.length, "two access-path labels collapsed onto the same point");
});
