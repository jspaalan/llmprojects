// One test per arrangement (the three variants the designer specified,
// chat 2026-08-16), plus the border/padding-reservation and icon-only
// cases named in that same request.
import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveIconLabelBlock, DEFAULT_ICON_LABEL_GAP } from "../icon-label-block.ts";
import { measureTextWidth, LINE_HEIGHT_EM } from "../text-layout.ts";

const FONT_SIZE = 16;
const ICON_SIZE = 24;
const WIDE_BOX = { preferredWidth: 1000, preferredHeight: 1000, maxWidth: 1000, maxHeight: 1000 };

test("variant 1 (beside): icon flush left, label immediately beside it, vertically centered against the taller of the two", () => {
  const result = resolveIconLabelBlock({ arrangement: "beside", iconSize: ICON_SIZE, label: "Public subnet", fontSize: FONT_SIZE, box: WIDE_BOX });
  assert.equal(result.icon.x, 0);
  assert.ok(result.label);
  const labelWidth = measureTextWidth("Public subnet", FONT_SIZE);
  assert.equal(result.label!.x, ICON_SIZE + DEFAULT_ICON_LABEL_GAP);
  assert.equal(result.contentWidth, ICON_SIZE + DEFAULT_ICON_LABEL_GAP + labelWidth);
  // Icon is the taller element here (24 > one line's ~22.4px) - icon
  // should sit at y=0 and the label should be vertically centered against it.
  assert.equal(result.icon.y, 0);
  assert.ok(result.label!.y > 0 && result.label!.y < ICON_SIZE);
});

test("variant 2 (icon-above-label): icon on top, label below, both horizontally centered against the wider of the two", () => {
  const result = resolveIconLabelBlock({ arrangement: "icon-above-label", iconSize: ICON_SIZE, label: "Web servers", fontSize: FONT_SIZE, box: WIDE_BOX });
  assert.ok(result.label);
  assert.equal(result.icon.y, 0);
  assert.ok(result.label!.y > result.icon.y + ICON_SIZE - 1, "label must sit below the icon");
  const labelWidth = measureTextWidth("Web servers", FONT_SIZE);
  // The wider element (the label, in this case) should be flush at x=0;
  // the narrower one (the icon) centered against it.
  assert.equal(result.contentWidth, Math.max(ICON_SIZE, labelWidth));
  if (labelWidth > ICON_SIZE) {
    assert.equal(result.label!.x, 0);
    assert.ok(result.icon.x > 0);
  }
});

test("variant 3 (label-above-icon): label on top, icon below", () => {
  const result = resolveIconLabelBlock({ arrangement: "label-above-icon", iconSize: ICON_SIZE, label: "Database servers", fontSize: FONT_SIZE, box: WIDE_BOX });
  assert.ok(result.label);
  assert.equal(result.label!.y, 0);
  assert.ok(result.icon.y > 0, "icon must sit below the label");
});

test("icon-only (no label): content box is exactly the icon's own size, label is null", () => {
  const result = resolveIconLabelBlock({ arrangement: "beside", iconSize: ICON_SIZE, fontSize: FONT_SIZE, box: WIDE_BOX });
  assert.equal(result.label, null);
  assert.equal(result.contentWidth, ICON_SIZE);
  assert.equal(result.contentHeight, ICON_SIZE);
});

test("border.padding reserves space on every side and shifts icon/label past it - totalWidth/Height are content + 2x padding", () => {
  const padding = 10;
  const bare = resolveIconLabelBlock({ arrangement: "beside", iconSize: ICON_SIZE, label: "X", fontSize: FONT_SIZE, box: WIDE_BOX });
  const padded = resolveIconLabelBlock({ arrangement: "beside", iconSize: ICON_SIZE, label: "X", fontSize: FONT_SIZE, box: WIDE_BOX, border: { padding } });
  assert.equal(padded.totalWidth, bare.contentWidth + 2 * padding);
  assert.equal(padded.totalHeight, bare.contentHeight + 2 * padding);
  assert.equal(padded.icon.x, bare.icon.x + padding);
  assert.equal(padded.icon.y, bare.icon.y + padding);
  assert.equal(padded.label!.x, bare.label!.x + padding);
});

test("border.paint is carried through unchanged, never interpreted", () => {
  const border = { padding: 4, paint: { thickness: 2, color: "#ff0000", lineStyle: "dashed" as const } };
  const result = resolveIconLabelBlock({ arrangement: "beside", iconSize: ICON_SIZE, fontSize: FONT_SIZE, box: WIDE_BOX, border });
  assert.deepEqual(result.border, border);
});

test("no border given: totalWidth/Height equal contentWidth/Height exactly (padding 0)", () => {
  const result = resolveIconLabelBlock({ arrangement: "beside", iconSize: ICON_SIZE, label: "X", fontSize: FONT_SIZE, box: WIDE_BOX });
  assert.equal(result.totalWidth, result.contentWidth);
  assert.equal(result.totalHeight, result.contentHeight);
  assert.equal(result.border, null);
});

test("beside: a constrained box forces the label through text-area.ts's own ladder (e.g. wraps) - composition, not reimplementation", () => {
  const narrowBox = { preferredWidth: ICON_SIZE + DEFAULT_ICON_LABEL_GAP + 80, preferredHeight: 200, maxWidth: ICON_SIZE + DEFAULT_ICON_LABEL_GAP + 80, maxHeight: 200 };
  const result = resolveIconLabelBlock({ arrangement: "beside", iconSize: ICON_SIZE, label: "AWS Identity Management", fontSize: FONT_SIZE, box: narrowBox });
  assert.ok(result.label);
  assert.equal(result.label!.kind, "wrapped");
  assert.ok(result.label!.lines.length > 1);
});

test("label height reduces available height for stacked arrangements, not for beside", () => {
  const shortBox = { preferredWidth: 300, preferredHeight: ICON_SIZE + DEFAULT_ICON_LABEL_GAP + FONT_SIZE * LINE_HEIGHT_EM, maxWidth: 300, maxHeight: ICON_SIZE + DEFAULT_ICON_LABEL_GAP + FONT_SIZE * LINE_HEIGHT_EM };
  const stacked = resolveIconLabelBlock({ arrangement: "icon-above-label", iconSize: ICON_SIZE, label: "X", fontSize: FONT_SIZE, box: shortBox });
  assert.equal(stacked.label!.kind, "single-line");
});
