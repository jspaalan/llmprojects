// v0.4 (CONTRACT.md §0.4, designer direction): color is now a genuine
// STATUS channel - grey means unchanged, green means new, red means
// changed, retired stays its own light-grey/dashed treatment. Unit-level
// coverage of resolveNodeStyle()/resolveFlowStyle() directly, since the
// full render/layout tests only exercise a handful of these combinations
// through real fixtures.
import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveNodeStyle, resolveFlowStyle } from "../src/presentation.ts";

test("resolveNodeStyle: no status (undefined) is the neutral grey, solid", () => {
  const style = resolveNodeStyle(undefined);
  assert.equal(style.fill, "#64748B");
  assert.equal(style.dashed, false);
});

test("resolveNodeStyle: \"coexisting\" renders identically to no status - grey, solid", () => {
  assert.deepEqual(resolveNodeStyle("coexisting"), resolveNodeStyle(undefined));
});

test("resolveNodeStyle: \"new\" is green, solid - distinct from \"changed\"'s red", () => {
  const style = resolveNodeStyle("new");
  assert.equal(style.fill, "#16A34A");
  assert.equal(style.dashed, false);
  assert.notEqual(style.fill, resolveNodeStyle("changed").fill);
});

test("resolveNodeStyle: \"changed\" is red, solid", () => {
  const style = resolveNodeStyle("changed");
  assert.equal(style.fill, "#DC2626");
  assert.equal(style.dashed, false);
});

test("resolveNodeStyle: \"retired\" is a light, muted grey, dashed - distinct from the plain unchanged grey", () => {
  const style = resolveNodeStyle("retired");
  assert.equal(style.dashed, true);
  assert.notEqual(style.fill, resolveNodeStyle(undefined).fill, "retired must not reuse the exact same fill as plain unchanged");
});

test("resolveFlowStyle: no status is the neutral grey stroke, solid", () => {
  const style = resolveFlowStyle(undefined);
  assert.equal(style.dashed, false);
});

test("resolveFlowStyle: \"changed\" is red, solid - the SAME red family as a changed node", () => {
  const flowStyle = resolveFlowStyle("changed");
  const nodeStyle = resolveNodeStyle("changed");
  assert.equal(flowStyle.stroke, "#DC2626");
  assert.equal(flowStyle.dashed, false);
  assert.equal(flowStyle.stroke, nodeStyle.fill, "flow and node 'changed' should read as the same red");
});

test("resolveFlowStyle: \"retired\" dashes the line but keeps the SAME grey as an unchanged flow - deliberately not a cross/X mark", () => {
  const retired = resolveFlowStyle("retired");
  const unchanged = resolveFlowStyle(undefined);
  assert.equal(retired.dashed, true);
  assert.equal(retired.stroke, unchanged.stroke);
});

test("v0.6: resolveFlowStyle(\"new\") is green and solid, the same green as a new node's own fill", () => {
  const style = resolveFlowStyle("new");
  const nodeStyle = resolveNodeStyle("new");
  assert.equal(style.stroke, "#16A34A");
  assert.equal(style.dashed, false);
  assert.equal(style.stroke, nodeStyle.fill);
});

test("v0.6: resolveFlowStyle(\"new\") is distinct from resolveFlowStyle(\"changed\")", () => {
  const newStyle = resolveFlowStyle("new");
  const changedStyle = resolveFlowStyle("changed");
  assert.notEqual(newStyle.stroke, changedStyle.stroke);
});
