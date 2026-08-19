// Milestone 5 exit criterion: "Two paint profiles with identical metrics
// produce identical geometry hashes, while a metric change causes explicit
// remeasurement." Checked two ways: the cheap pre-layout fingerprint check
// (src/presentation.js), and the authoritative post-layout geometry hash
// (also src/presentation.js, over src/layout.js's flatten() output).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { computeLayout, flatten } from "../src/layout.ts";
import { validatePresentation } from "../src/validate-presentation.ts";
import { validateContent } from "../src/validate-content.ts";
import { computedPropertiesFor, metricFingerprint, paintFingerprint, geometryHash } from "../../../../kaavando-components/presentation.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const load = name => JSON.parse(readFileSync(path.join(root, "examples", name), "utf8"));

const layoutProfile = load("default.layout-profile.json");
const content = load("reference-b.content.json");
const light = load("aws-light.presentation.json");
const dark = load("aws-dark.presentation.json");

test("aws-dark validates on its own and against Reference B's content", () => {
  assert.deepEqual(validatePresentation(dark).diagnostics, []);
  assert.deepEqual(validatePresentation(dark, { content }).diagnostics, []);
});

test("aws-light and aws-dark share an identical metric fingerprint (same fontSize, same iconSize, same borderWidth)", () => {
  assert.equal(metricFingerprint(light), metricFingerprint(dark));
});

test("aws-light and aws-dark have DIFFERENT paint fingerprints (different colors)", () => {
  assert.notEqual(paintFingerprint(light), paintFingerprint(dark));
});

test("identical metrics -> identical geometry hash, even though the profiles are named/colored differently", () => {
  const layoutLight = computeLayout(content, layoutProfile, light);
  const layoutDark = computeLayout(content, layoutProfile, dark);
  assert.equal(geometryHash(flatten(layoutLight)), geometryHash(flatten(layoutDark)));
});

test("a metric-affecting change (icon size) changes the metric fingerprint AND the geometry hash", () => {
  const biggerIcon = JSON.parse(JSON.stringify(light));
  biggerIcon.rules.find(r => r.selector === "resource.storage").properties.iconSize = "90px";
  assert.notEqual(metricFingerprint(light), metricFingerprint(biggerIcon));

  const before = computeLayout(content, layoutProfile, light);
  const after = computeLayout(content, layoutProfile, biggerIcon);
  assert.notEqual(geometryHash(flatten(before)), geometryHash(flatten(after)));
});

test("a paint-only change (border style) leaves the metric fingerprint AND the geometry hash unchanged", () => {
  const solidBorder = JSON.parse(JSON.stringify(light));
  solidBorder.rules.find(r => r.selector === "partition").properties.borderStyle = "solid";
  assert.equal(metricFingerprint(light), metricFingerprint(solidBorder));

  const before = computeLayout(content, layoutProfile, light);
  const after = computeLayout(content, layoutProfile, solidBorder);
  assert.equal(geometryHash(flatten(before)), geometryHash(flatten(after)));
});

test("computedPropertiesFor resolves a variant rule when one exists, falling back to the bare element rule otherwise", () => {
  const publicArea = computedPropertiesFor("area", "public-subnet", light);
  assert.equal(publicArea.fill, "#e9f3df"); // token(color.public) resolved
  assert.equal(publicArea.accentColor, "#2e8b18");

  // "area.some-other-id" has no matching rule and no bare "area" rule in
  // aws-light either - resolves to no properties at all, not an error (an
  // element with no matching rule keeps only typography defaults, exactly
  // how CSS's "unstyled element" case behaves, minus the cascade).
  assert.deepEqual(computedPropertiesFor("area", "some-other-id", light), {});

  const anyPartition = computedPropertiesFor("partition", "left", light);
  assert.equal(anyPartition.borderColor, "#147eba"); // falls back to the bare "partition" rule
});

test("token references resolve to their concrete values, not the {token: ...} wrapper", () => {
  const crosscutProps = computedPropertiesFor("crosscut", "security-boundary-public", light);
  assert.equal(crosscutProps.borderColor, "#e02020");
  assert.equal(crosscutProps.borderWidth, "1px");
});

test("geometryHash is stable across repeated computeLayout calls on the same inputs", () => {
  const a = computeLayout(content, layoutProfile, light);
  const b = computeLayout(content, layoutProfile, light);
  assert.equal(geometryHash(flatten(a)), geometryHash(flatten(b)));
});
