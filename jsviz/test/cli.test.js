import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { writeFileSync, unlinkSync, readFileSync } from "node:fs";

const here = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(here, "..", "bin", "kaavando.ts");
const DEMO = path.join(here, "..", "diagram.kaavando.json");
const V0_DEMO = path.join(here, "..", "diagram.json");
const DRAWIO_FIXTURE = path.join(here, "..", "fixtures", "sample.drawio.xml");

function run(args) {
  return execFileSync(process.execPath, [CLI, ...args], { encoding: "utf8" });
}

test("validate reports a valid kaavando-dsl-architecture document", () => {
  const out = run(["validate", DEMO]);
  assert.match(out, /OK: .* valid kaavando-dsl-architecture document/);
});

test("validate reports a valid v0 diagram", () => {
  const out = run(["validate", V0_DEMO]);
  assert.match(out, /OK: .* valid v0 diagram/);
});

test("render prints a well-formed SVG document to stdout", () => {
  const out = run(["render", DEMO]);
  assert.match(out, /^<\?xml version="1.0" encoding="UTF-8"\?>/);
  // Wider than the declared 1400x800 canvas: one of this demo's sibling-area
  // gaps gets widened into a corridor for its crossing connections - see
  // src/corridors.js and docs/ROUTING.md's "Corridor widening" (canvas
  // size becomes a minimum, not an exact one, once that happens).
  assert.match(out, /<svg[^>]*viewBox="0 0 1485 800"/);
  assert.match(out, /<\/svg>/);
});

test("render -o writes the SVG to a file", () => {
  const outPath = path.join(here, "cli-render-output.svg");
  try {
    const out = run(["render", DEMO, "-o", outPath]);
    assert.match(out, /Wrote/);
    const written = readFileSync(outPath, "utf8");
    assert.match(written, /<svg/);
  } finally {
    unlinkSync(outPath);
  }
});

test("import converts a draw.io export into a valid, renderable kaavando-dsl-architecture document", () => {
  const outPath = path.join(here, "cli-import-output.kaavando.json");
  try {
    const out = run(["import", DRAWIO_FIXTURE, "-o", outPath]);
    assert.match(out, /Wrote .* \(12 nodes, 3 edges, 1 warning\(s\)\)/);
    const validated = run(["validate", outPath]);
    assert.match(validated, /OK: .* valid kaavando-dsl-architecture document/);
    const rendered = run(["render", outPath]);
    assert.match(rendered, /<svg/);
  } finally {
    unlinkSync(outPath);
  }
});

test("import without -o prints the kaavando-dsl-architecture JSON to stdout", () => {
  const out = run(["import", DRAWIO_FIXTURE]);
  const doc = JSON.parse(out);
  assert.equal(doc.dialect, "kaavando-dsl-architecture");
  assert.ok(doc.area);
});

test("validate fails loudly on structurally invalid documents", () => {
  const badPath = path.join(here, "cli-invalid.kaavando.json");
  writeFileSync(badPath, JSON.stringify({ dialect: "kaavando-dsl-architecture", canvas: { width: 100, height: 100 }, area: { content: { layout: "grid", grid: { columns: 1, rows: 1 }, elements: [{ kind: "node" }] } } }));
  try {
    assert.throws(() => run(["validate", badPath]), /Error/);
  } finally {
    unlinkSync(badPath);
  }
});
