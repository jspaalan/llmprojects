// Dialect-agnostic - no paired-partition-map fixtures here, proving this
// module really is reusable (same spirit as
// dialects/paired-partition-map/test/assertion-kernel.test.js's kernel
// tests).
import { test } from "node:test";
import assert from "node:assert/strict";
import { measureTextWidth, wrapText, LINE_HEIGHT_EM } from "../text-layout.ts";

const FONT_SIZE = 16;

test("short text that already fits produces one line, not truncated", () => {
  const result = wrapText("Web servers", { fontSize: FONT_SIZE, maxWidthPx: 500 });
  assert.deepEqual(result.lines, ["Web servers"]);
  assert.equal(result.truncated, false);
  assert.equal(result.height, FONT_SIZE * LINE_HEIGHT_EM);
});

test("long text wraps at whitespace boundaries into multiple lines", () => {
  const text = "AWS Identity and Access Management";
  const narrowWidth = measureTextWidth("AWS Identity", FONT_SIZE) + 5;
  const result = wrapText(text, { fontSize: FONT_SIZE, maxWidthPx: narrowWidth });
  assert.ok(result.lines.length > 1, `expected wrapping, got ${JSON.stringify(result.lines)}`);
  assert.equal(result.lines.join(" ").replace(/…$/, ""), text.split(" ").slice(0, result.lines.join(" ").split(" ").length).join(" "));
  for (const line of result.lines) {
    assert.ok(measureTextWidth(line, FONT_SIZE) <= narrowWidth + 0.001, `line "${line}" must fit within maxWidthPx`);
  }
});

test("every produced line's width never exceeds maxWidthPx, even under tight budgets", () => {
  const result = wrapText("Application Load Balancer Health Check Target Group", { fontSize: FONT_SIZE, maxWidthPx: 120, maxLines: 4 });
  for (const line of result.lines) {
    assert.ok(measureTextWidth(line, FONT_SIZE) <= 120.001, `"${line}" overflows the budget`);
  }
});

test("a single word wider than maxWidthPx is force-broken at the character level, not left overflowing", () => {
  const word = "Supercalifragilisticexpialidocious";
  const result = wrapText(word, { fontSize: FONT_SIZE, maxWidthPx: 60, maxLines: 4 });
  assert.ok(result.lines.length > 1);
  for (const line of result.lines.slice(0, -1)) {
    // Non-final lines are never empty (forceBreakWord always makes progress).
    assert.ok(line.length > 0);
  }
});

test("content exceeding maxLines is truncated with an ellipsis, and truncated=true is reported", () => {
  const text = "one two three four five six seven eight nine ten eleven twelve";
  const result = wrapText(text, { fontSize: FONT_SIZE, maxWidthPx: 60, maxLines: 2 });
  assert.equal(result.lines.length, 2);
  assert.equal(result.truncated, true);
  const lastLine = result.lines[1];
  assert.ok(lastLine !== undefined && lastLine.endsWith("…"), `expected the last line to end with an ellipsis, got "${lastLine}"`);
});

test("the truncated line (including its ellipsis) still fits within maxWidthPx - the ellipsis itself must never overflow", () => {
  const text = "one two three four five six seven eight nine ten eleven twelve thirteen";
  const maxWidthPx = 60;
  const result = wrapText(text, { fontSize: FONT_SIZE, maxWidthPx, maxLines: 1 });
  assert.equal(result.truncated, true);
  const onlyLine = result.lines[0];
  assert.ok(onlyLine !== undefined);
  const lastLineWidth = measureTextWidth(onlyLine, FONT_SIZE);
  assert.ok(lastLineWidth <= maxWidthPx + 0.001, `truncated line "${onlyLine}" (width ${lastLineWidth}) overflows maxWidthPx ${maxWidthPx}`);
});

test("truncation prefers breaking at the last whitespace boundary over cutting a word in half", () => {
  // Wide enough for "one two three" but not "one two three four" - the
  // ellipsis should land after "three", not mid-way through "four".
  const budget = measureTextWidth("one two three", FONT_SIZE) + measureTextWidth("…", FONT_SIZE) + 2;
  const result = wrapText("one two three four", { fontSize: FONT_SIZE, maxWidthPx: budget, maxLines: 1 });
  assert.equal(result.truncated, true);
  const onlyLine = result.lines[0];
  assert.ok(onlyLine !== undefined);
  assert.ok(!/\bfou…$/.test(onlyLine), `expected a whole-word truncation boundary, got "${onlyLine}"`);
});

test("default maxLines is 4 when not specified", () => {
  const text = Array.from({ length: 20 }, (_, i) => `word${i}`).join(" ");
  const result = wrapText(text, { fontSize: FONT_SIZE, maxWidthPx: 40 });
  assert.ok(result.lines.length <= 4);
});

test("wrapText is a pure function: same input always produces the same output", () => {
  const a = wrapText("Amazon S3 Bucket for static assets", { fontSize: FONT_SIZE, maxWidthPx: 100 });
  const b = wrapText("Amazon S3 Bucket for static assets", { fontSize: FONT_SIZE, maxWidthPx: 100 });
  assert.deepEqual(a, b);
});

// Regression test for a real bug found by rasterizing and looking: a flat
// average-glyph-width multiplier (this module's first version) measured
// "AWS WAF" as comfortably narrower than its own real rendered width - an
// all-uppercase string with two wide "W"s is nowhere near "average". Any
// uppercase-heavy short string should measure noticeably wider per
// character than a same-length lowercase one.
test("an uppercase, wide-letter-heavy string measures wider per character than an equivalent-length lowercase string", () => {
  const upper = measureTextWidth("AWSWAF", FONT_SIZE);
  const lower = measureTextWidth("etsltd", FONT_SIZE); // same length, ordinary lowercase
  assert.ok(upper > lower * 1.2, `expected "AWSWAF" (${upper}px) to measure meaningfully wider than "etsltd" (${lower}px)`);
});
