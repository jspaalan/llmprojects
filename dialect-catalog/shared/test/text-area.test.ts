// One test per rung of the ladder described in text-area.ts's own header,
// in the same order the designer specified them (chat 2026-08-16) - plus
// the boundary cases between rungs, since those are exactly where a
// ladder implementation is most likely to pick the wrong tier.
import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveTextArea } from "../text-area.ts";
import { measureTextWidth, LINE_HEIGHT_EM } from "../text-layout.ts";

const FONT_SIZE = 16;

test("tier 1: text fits its allotted space on one line", () => {
  const result = resolveTextArea("Web servers", FONT_SIZE, { preferredWidth: 500 });
  assert.equal(result.kind, "single-line");
  assert.deepEqual(result.lines, ["Web servers"]);
  assert.equal(result.height, FONT_SIZE * LINE_HEIGHT_EM);
});

test("tier 2: doesn't fit one line, but wraps to fit the preferred space", () => {
  const text = "AWS Identity and Access Management";
  const width = measureTextWidth("AWS Identity", FONT_SIZE) + 5;
  const result = resolveTextArea(text, FONT_SIZE, { preferredWidth: width, preferredHeight: 500 });
  assert.equal(result.kind, "wrapped");
  assert.ok(result.lines.length > 1, `expected multiple lines, got ${JSON.stringify(result.lines)}`);
  assert.equal(result.lines.join(" "), text);
});

test("tier 3: doesn't fit the preferred space even wrapped, but fits once grown to the allowed max", () => {
  // Uniform-width words so wrapping is predictable: exactly 2 per line at
  // this width, so 8 words needs exactly 4 lines.
  const text = "aa bb cc dd ee ff gg hh";
  // Preferred space only allows 2 lines' worth of height - too little for
  // this text at this width - but maxHeight allows growing to 4.
  const width = measureTextWidth("aa bb", FONT_SIZE) + 5;
  const preferredHeight = 2 * FONT_SIZE * LINE_HEIGHT_EM;
  const maxHeight = 4 * FONT_SIZE * LINE_HEIGHT_EM;
  const result = resolveTextArea(text, FONT_SIZE, { preferredWidth: width, preferredHeight, maxHeight });
  assert.equal(result.kind, "grown");
  assert.equal(result.lines.join(" "), text);
  if (result.kind === "grown") {
    assert.ok(result.grewBy.height > 0, "expected the box to have grown taller than preferredHeight");
  }
});

test("tier 3 grows horizontally too, not only vertically, when maxWidth is given", () => {
  const text = "AWS Identity and Access Management";
  const preferredWidth = measureTextWidth("AWS", FONT_SIZE) + 5;
  const maxWidth = measureTextWidth(text, FONT_SIZE) + 5; // wide enough for one line
  const result = resolveTextArea(text, FONT_SIZE, { preferredWidth, maxWidth, preferredHeight: FONT_SIZE * LINE_HEIGHT_EM, maxHeight: FONT_SIZE * LINE_HEIGHT_EM });
  assert.equal(result.kind, "grown");
  assert.deepEqual(result.lines, [text]);
});

test("tier 4: doesn't fit even at the max grown size - truncated, with the full text preserved for a hover popup", () => {
  const text = "one two three four five six seven eight nine ten eleven twelve thirteen fourteen";
  const width = measureTextWidth("one two", FONT_SIZE) + 5;
  const result = resolveTextArea(text, FONT_SIZE, {
    preferredWidth: width, preferredHeight: FONT_SIZE * LINE_HEIGHT_EM,
    maxWidth: width, maxHeight: 2 * FONT_SIZE * LINE_HEIGHT_EM
  });
  assert.equal(result.kind, "truncated");
  if (result.kind === "truncated") {
    assert.equal(result.fullText, text);
    const lastLine = result.lines[result.lines.length - 1];
    assert.ok(lastLine !== undefined && lastLine.endsWith("…"));
  }
});

test("tier 4: no growth authorized at all (no maxWidth/maxHeight) - truncates directly against the preferred budget", () => {
  const text = "one two three four five six seven eight nine ten eleven twelve";
  const width = measureTextWidth("one two", FONT_SIZE) + 5;
  const result = resolveTextArea(text, FONT_SIZE, { preferredWidth: width, preferredHeight: FONT_SIZE * LINE_HEIGHT_EM });
  assert.equal(result.kind, "truncated");
});

test("a maxWidth/maxHeight equal to preferred does not count as growth (still tier 4, not tier 3)", () => {
  const text = "one two three four five six seven eight nine ten eleven twelve";
  const width = measureTextWidth("one two", FONT_SIZE) + 5;
  const preferredHeight = FONT_SIZE * LINE_HEIGHT_EM;
  const result = resolveTextArea(text, FONT_SIZE, { preferredWidth: width, preferredHeight, maxWidth: width, maxHeight: preferredHeight });
  assert.equal(result.kind, "truncated");
});

test("never produces zero lines, even under a pathologically tiny height budget", () => {
  const result = resolveTextArea("Web servers", FONT_SIZE, { preferredWidth: 10, preferredHeight: 1 });
  assert.ok(result.lines.length >= 1);
});

test("empty text resolves to a single empty line with zero measured width", () => {
  const result = resolveTextArea("", FONT_SIZE, { preferredWidth: 100 });
  assert.equal(result.kind, "single-line");
  assert.deepEqual(result.lines, [""]);
  assert.equal(result.width, 0);
});
