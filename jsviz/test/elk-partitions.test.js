// renderElkPartitionedComparisonDiagram tests the relaxation in docs/
// SPEC.md §12 and docs/ROADMAP.md's "Partitioned ELK experiment": ELK
// freely arranges the elements tagged with each flat, non-overlapping
// partition rectangle (src/elkLayout.js's layoutWithElkPartitions), then
// libavoid (not ELK) routes every connection over the result. Assertions
// parse the actual rendered SVG, per this project's standing rule that
// positioning claims must be verified programmatically, not by eye.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { resolveDocument } from "../src/areas.ts";
import { renderElkPartitionedComparisonDiagram } from "../src/renderer.ts";
import { serialize } from "../src/vdom.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = path.join(here, "..", "examples", "elk-partitions-demo.kaavando.json");

function boxOf(svg, id) {
  const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`<g data-element-id="${escaped}"[^>]*><rect x="([\\d.-]+)" y="([\\d.-]+)" width="([\\d.-]+)" height="([\\d.-]+)"`);
  const m = svg.match(re);
  if (!m) throw new Error(`no box found for data-element-id="${id}"`);
  const [, x, y, width, height] = m.map(Number);
  return { x, y, width, height };
}

function boxInside(box, container, slack = 0.5) {
  return box.x >= container.x - slack && box.y >= container.y - slack &&
    box.x + box.width <= container.x + container.width + slack &&
    box.y + box.height <= container.y + container.height + slack;
}

function segmentsCross(a1, a2, b, shrink = 0.5) {
  const minX = Math.min(a1.x, a2.x), maxX = Math.max(a1.x, a2.x);
  const minY = Math.min(a1.y, a2.y), maxY = Math.max(a1.y, a2.y);
  return maxX > b.x + shrink && minX < b.x + b.width - shrink && maxY > b.y + shrink && minY < b.y + b.height - shrink;
}

test("every partition-tagged element ends up inside its own partition's box, never another's", async () => {
  const doc = JSON.parse(readFileSync(FIXTURE, "utf8"));
  const resolved = resolveDocument(doc);
  const svg = serialize(await renderElkPartitionedComparisonDiagram(resolved));

  const allElements = [...resolved.elements, ...resolved.overlays.flatMap(o => o.elements || [])];
  const tagged = allElements.filter(el => el.partition != null);
  assert.ok(tagged.length > 0, "fixture must actually exercise tagged elements");

  for (const el of tagged) {
    const box = boxOf(svg, el.id);
    const ownPartition = resolved.partitions.get(el.partition).box;
    assert.ok(boxInside(box, ownPartition), `"${el.id}" must stay inside partition "${el.partition}"`);
    for (const [otherId, other] of resolved.partitions) {
      if (otherId === el.partition) continue;
      assert.equal(boxInside(box, other.box), false, `"${el.id}" must not end up inside foreign partition "${otherId}"`);
    }
  }
});

test("an element with no partition keeps its normal kaavando-dsl-architecture-resolved position", async () => {
  const doc = JSON.parse(readFileSync(FIXTURE, "utf8"));
  const resolved = resolveDocument(doc);
  const svg = serialize(await renderElkPartitionedComparisonDiagram(resolved));

  const box = boxOf(svg, "notes");
  const original = resolved.boxes.get("notes");
  assert.deepEqual(box, original, "an untagged element must not be moved by the ELK partition layout");
});

test("every connection, including the one crossing partitions, avoids unrelated elements", async () => {
  const doc = JSON.parse(readFileSync(FIXTURE, "utf8"));
  const resolved = resolveDocument(doc);
  const svg = serialize(await renderElkPartitionedComparisonDiagram(resolved));

  const allElements = [...resolved.elements, ...resolved.overlays.flatMap(o => o.elements || [])];
  const boxes = new Map(allElements.map(el => [el.id, boxOf(svg, el.id)]));

  const paths = [...svg.matchAll(/<path d="([^"]*)"[^>]*class="connection"[^>]*data-connection="([^"]*)"/g)]
    .map(([, d, key]) => ({ key, points: [...d.matchAll(/[ML] ([\d.-]+) ([\d.-]+)/g)].map(([, x, y]) => ({ x: Number(x), y: Number(y) })) }));
  assert.equal(paths.length, resolved.connections.length);

  for (const connection of resolved.connections) {
    const { points } = paths.find(p => p.key === connection.id);
    assert.ok(points.length >= 2, `connection "${connection.id}" must have a real route`);
    for (const [id, box] of boxes) {
      if (id === connection.from.element || id === connection.to.element) continue;
      for (let i = 0; i < points.length - 1; i++) {
        assert.equal(segmentsCross(points[i], points[i + 1], box), false, `connection "${connection.id}" cuts through unrelated element "${id}"`);
      }
    }
  }
});

test("resolveDocument rejects overlapping partitions", () => {
  const doc = {
    dialect: "kaavando-dsl-architecture", dialectVersion: "1.0", canvas: { width: 400, height: 400 },
    area: { columns: ["1fr"], rows: ["1fr"], map: [["root"]], areas: { root: { content: { layout: "grid", grid: { columns: 1, rows: 1 }, elements: [] } } } },
    partitions: [
      { id: "a", box: { x: 0, y: 0, width: 200, height: 400 } },
      { id: "b", box: { x: 150, y: 0, width: 200, height: 400 } }
    ]
  };
  assert.throws(() => resolveDocument(doc), /overlap/);
});

test("resolveDocument rejects an element tagged with an undeclared partition", () => {
  const doc = {
    dialect: "kaavando-dsl-architecture", dialectVersion: "1.0", canvas: { width: 400, height: 400 },
    area: {
      columns: ["1fr"], rows: ["1fr"], map: [["root"]],
      areas: { root: { content: { layout: "grid", grid: { columns: 1, rows: 1 }, elements: [
        { id: "e1", kind: "node", label: "E1", partition: "missing", position: { c: 0, r: 0, w: 1, h: 1 } }
      ] } } }
    }
  };
  assert.throws(() => resolveDocument(doc), /undeclared partition/);
});
