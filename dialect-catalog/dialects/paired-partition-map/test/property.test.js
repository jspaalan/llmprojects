// Milestone 8: property-based tests over generated documents (brief §16),
// using testlib/generators.js's from-scratch seeded generator/shrinker (no
// fast-check available in this environment - see generators.js's header).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { generateContent, shrink } from "../testlib/generators.js";
import { validateContent } from "../src/validate-content.ts";
import { computeLayout, flatten } from "../src/layout.ts";
import { renderSVG } from "../src/render-svg.ts";
import { observeSVG } from "../src/svg-observer.ts";
import { equalPartitionWidth, rowCellsAligned, noOverlap } from "../src/predicates.ts";
import { geometryHash } from "../../../../kaavando-components/presentation.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const load = name => JSON.parse(readFileSync(path.join(root, "examples", name), "utf8"));
const layoutProfile = load("default.layout-profile.json");
const presentation = load("aws-light.presentation.json");

const isValid = doc => validateContent(doc).valid;

// The universal properties from brief §16 that apply to an edge-free
// dialect: no forbidden overlaps, corresponding row cells align, equal-width
// partitions remain equal. ("Edges avoid obstacles" / "marker contacts are
// valid" don't apply - CONTRACT.md §5, same note as Milestones 6-7.)
function satisfiesAllProperties(doc) {
  if (!isValid(doc)) return false;
  const scene = observeSVG(renderSVG(doc, layoutProfile, presentation));
  return (
    equalPartitionWidth(scene).pass &&
    rowCellsAligned(scene).pass &&
    noOverlap(scene, ["area"]).pass &&
    noOverlap(scene, ["resource", "center-resource", "outside-resource", "crosscut-decoration", "outward-resource", "area-decoration"]).pass
  );
}

const SEED_COUNT = 60;

test(`${SEED_COUNT} generated documents (seeds 0..${SEED_COUNT - 1}) are all valid and satisfy every geometric invariant`, () => {
  const failingSeeds = [];
  for (let seed = 0; seed < SEED_COUNT; seed++) {
    if (!satisfiesAllProperties(generateContent(seed))) failingSeeds.push(seed);
  }
  assert.deepEqual(failingSeeds, [], `seeds with a failing property (would need shrinking - see generators.js's shrink()): ${failingSeeds.join(", ")}`);
});

test("generation is deterministic: the same seed produces byte-identical content (brief §16: 'the same seed produces identical output')", () => {
  for (const seed of [0, 7, 41, 123]) {
    assert.deepEqual(generateContent(seed), generateContent(seed));
  }
});

test("layout determinism holds for generated documents too, not just the hand-authored references", () => {
  for (let seed = 0; seed < 15; seed++) {
    const doc = generateContent(seed);
    const a = computeLayout(doc, layoutProfile, presentation);
    const b = computeLayout(doc, layoutProfile, presentation);
    assert.equal(geometryHash(flatten(a)), geometryHash(flatten(b)), `seed ${seed}`);
  }
});

// "Test the tests" (hard constraint #12/brief §15): prove the shrinker in
// testlib/generators.js actually reduces a failing case, using a deliberately FALSE
// property (real generated documents routinely have crosscuts with more
// than one member - member-hull/row-span both allow it) as a controlled
// failure to shrink toward a minimal repro.
test("shrink() reduces a failing generated document toward a minimal reproduction", () => {
  const atMostOneMemberPerCrosscut = doc => doc.domain.partitions.rows.every(r => (r.crosscuts ?? []).every(c => c.members.length <= 1));

  let failingDoc = null;
  for (let seed = 0; seed < 200; seed++) {
    const doc = generateContent(seed);
    if (isValid(doc) && !atMostOneMemberPerCrosscut(doc)) { failingDoc = doc; break; }
  }
  assert.ok(failingDoc, "expected at least one of the first 200 seeds to violate this deliberately false property");

  const { doc: shrunk, steps } = shrink(failingDoc, atMostOneMemberPerCrosscut, isValid);
  assert.ok(steps > 0, "the shrinker should have taken at least one step");
  assert.equal(isValid(shrunk), true, "the shrunk document must still be valid content");
  assert.equal(atMostOneMemberPerCrosscut(shrunk), false, "the shrunk document must still violate the property - a shrink that stops failing isn't a valid repro");
  assert.equal(shrunk.domain.partitions.rows.length, 1, "shrinking should reduce to a single row");
  assert.ok(!shrunk.domain.outsideLeft && !shrunk.domain.outsideRight, "shrinking should remove outside stacks entirely");
});
