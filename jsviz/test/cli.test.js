import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { writeFileSync, unlinkSync, readFileSync } from "node:fs";

const here = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(here, "..", "bin", "kaavando.js");
const DEMO = path.join(here, "..", "diagram.kaavandinho.json");
const V0_DEMO = path.join(here, "..", "diagram.json");

function run(args) {
  return execFileSync(process.execPath, [CLI, ...args], { encoding: "utf8" });
}

test("validate reports a valid Kaavandinho document", () => {
  const out = run(["validate", DEMO]);
  assert.match(out, /OK: .* valid Kaavandinho document/);
});

test("validate reports a valid v0 diagram", () => {
  const out = run(["validate", V0_DEMO]);
  assert.match(out, /OK: .* valid v0 diagram/);
});

test("render prints a well-formed SVG document to stdout", () => {
  const out = run(["render", DEMO]);
  assert.match(out, /^<\?xml version="1.0" encoding="UTF-8"\?>/);
  assert.match(out, /<svg[^>]*viewBox="0 0 1400 800"/);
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

test("validate fails loudly on structurally invalid documents", () => {
  const badPath = path.join(here, "cli-invalid.kaavandinho.json");
  writeFileSync(badPath, JSON.stringify({ language: "kaavandinho", canvas: { width: 100, height: 100 }, area: { content: { layout: "grid", grid: { columns: 1, rows: 1 }, elements: [{ kind: "node" }] } } }));
  try {
    assert.throws(() => run(["validate", badPath]), /Error/);
  } finally {
    unlinkSync(badPath);
  }
});
