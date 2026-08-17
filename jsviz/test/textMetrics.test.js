import { test } from "node:test";
import assert from "node:assert/strict";
import { wrapLines } from "../src/textMetrics.ts";

test("returns paragraphs unchanged when there is no width constraint", () => {
  assert.deepEqual(wrapLines("a b c", 14, 0), ["a b c"]);
  assert.deepEqual(wrapLines(["line1", "line2"], 14, null), ["line1", "line2"]);
});

test("wraps long text onto multiple lines at a narrow width", () => {
  const lines = wrapLines("This label is far too long to fit on one line", 14, 60);
  assert.ok(lines.length > 1);
  assert.equal(lines.join(" "), "This label is far too long to fit on one line");
});

test("preserves explicit paragraph breaks as separate wrap units", () => {
  const lines = wrapLines("Short\nAnother short one that might still wrap", 14, 500);
  assert.equal(lines[0], "Short");
});

test("a single overlong word is kept whole rather than sliced mid-word", () => {
  const lines = wrapLines("Supercalifragilisticexpialidocious", 14, 10);
  assert.deepEqual(lines, ["Supercalifragilisticexpialidocious"]);
});
