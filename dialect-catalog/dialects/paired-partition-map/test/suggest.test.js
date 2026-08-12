import { test } from "node:test";
import assert from "node:assert/strict";
import { closest } from "../src/suggest.js";

test("finds a single-character typo", () => {
  assert.equal(closest("color.txt", ["color.text", "color.public"]), "color.text");
});

test("finds a near-miss compound word (brief §9's own example)", () => {
  assert.equal(closest("security-group", ["security-boundary", "scaling-group"]), "scaling-group");
});

test("returns null rather than a misleading guess when nothing is close", () => {
  assert.equal(closest("completely-unrelated-value", ["web", "database"]), null);
});

test("returns null for an empty candidate list", () => {
  assert.equal(closest("anything", []), null);
});
