// Milestone 7: each predicate gets a valid-fixture pass AND a deliberately
// broken mutant that it must catch (hard constraint #12: "Every important
// test must kill a matching mutant. Passing a good fixture alone does not
// validate a test.") Mutants corrupt the rendered SVG text directly (same
// technique as test/svg.test.js's Milestone 6 corruption tests), so each
// predicate is proven to fire from the observed scene, not from re-running
// production layout.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { renderSVG } from "../src/render-svg.ts";
import { observeSVG } from "../src/svg-observer.ts";
import { equalPartitionWidth, rowCellsAligned, noOverlap, crosscutContainsMembers, scopeExcludesOutside } from "../src/predicates.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const load = name => JSON.parse(readFileSync(path.join(root, "examples", name), "utf8"));

const layoutProfile = load("default.layout-profile.json");
const presentation = load("aws-light.presentation.json");

function sceneFor(contentFile) {
  return observeSVG(renderSVG(load(contentFile), layoutProfile, presentation));
}

function replaceAttr(svg, elementIdMatch, attr, newValue) {
  const re = new RegExp(`(id="${elementIdMatch}"[^>]*\\s${attr}=")([^"]+)(")`);
  const replaced = svg.replace(re, (m, pre, old, post) => `${pre}${newValue}${post}`);
  assert.notEqual(replaced, svg, `corruption regex for ${elementIdMatch}.${attr} did not match anything`);
  return replaced;
}

test("equalPartitionWidth: passes on both references", () => {
  assert.equal(equalPartitionWidth(sceneFor("reference-a.content.json")).pass, true);
  assert.equal(equalPartitionWidth(sceneFor("reference-b.content.json")).pass, true);
});

test("equalPartitionWidth: mutant - widening partition-right alone is caught with the right code and both boxes", () => {
  const svg = renderSVG(load("reference-b.content.json"), layoutProfile, presentation);
  const corrupted = replaceAttr(svg, "partition-right", "width", "9999");
  const result = equalPartitionWidth(observeSVG(corrupted));
  assert.equal(result.pass, false);
  assert.equal(result.findings[0].code, "KVD-GEOM-UNEQUAL-PARTITIONS");
  assert.deepEqual(result.findings[0].elementIds.sort(), ["partition-left", "partition-right"]);
});

test("rowCellsAligned: passes on both references (every row is mirrored, both sides always present)", () => {
  assert.equal(rowCellsAligned(sceneFor("reference-a.content.json")).pass, true);
  assert.equal(rowCellsAligned(sceneFor("reference-b.content.json")).pass, true);
});

test("rowCellsAligned: mutant - shifting one side's y alone is caught, naming that row", () => {
  const svg = renderSVG(load("reference-b.content.json"), layoutProfile, presentation);
  const corrupted = replaceAttr(svg, "public-subnet@left", "y", "500");
  const result = rowCellsAligned(observeSVG(corrupted));
  assert.equal(result.pass, false);
  assert.equal(result.findings[0].code, "KVD-GEOM-ROW-MISALIGNED");
  assert.match(result.findings[0].message, /row "public"/);
});

test("noOverlap: passes for areas and for resources on all three fixtures", () => {
  for (const file of ["reference-a.content.json", "reference-b.content.json", "asymmetric-row.content.json"]) {
    const scene = sceneFor(file);
    assert.equal(noOverlap(scene, ["area"]).pass, true, file);
    assert.equal(noOverlap(scene, ["resource", "center-resource", "outside-resource", "crosscut-decoration", "outward-resource", "area-decoration"]).pass, true, file);
  }
});

test("noOverlap: mutant - dragging one row's area into another row's space is caught", () => {
  const svg = renderSVG(load("reference-b.content.json"), layoutProfile, presentation);
  const publicLeftTag = svg.match(/<rect id="public-subnet@left"[^>]*\/>/)[0];
  const publicLeftY = Number(publicLeftTag.match(/\sy="([0-9.]+)"/)[1]);
  const corrupted = replaceAttr(svg, "private-subnet@left", "y", String(publicLeftY));
  const result = noOverlap(observeSVG(corrupted), ["area"]);
  assert.equal(result.pass, false);
  assert.equal(result.findings[0].code, "KVD-GEOM-ILLEGAL-OVERLAP");
  assert.deepEqual(result.findings[0].elementIds.sort(), ["private-subnet@left", "public-subnet@left"]);
});

test("crosscutContainsMembers: Reference A's member-hull crosscut contains both its resolved member instances", () => {
  const scene = sceneFor("reference-a.content.json");
  const result = crosscutContainsMembers(scene, "asg-web", ["web@left", "web@right"]);
  assert.equal(result.pass, true);
});

test("crosscutContainsMembers: mutant - shrinking the hull below one member's extent is caught", () => {
  const svg = renderSVG(load("reference-a.content.json"), layoutProfile, presentation);
  const hullTag = svg.match(/<rect id="asg-web"[^>]*\/>/)[0];
  const hullWidth = Number(hullTag.match(/\swidth="([0-9.]+)"/)[1]);
  const corrupted = replaceAttr(svg, "asg-web", "width", String(hullWidth / 4));
  const result = crosscutContainsMembers(observeSVG(corrupted), "asg-web", ["web@left", "web@right"]);
  assert.equal(result.pass, false);
  assert.equal(result.findings[0].code, "KVD-GEOM-CROSSCUT-MISSING-MEMBER");
});

test("scopeExcludesOutside: passes on Reference A (scope present, both outside stacks present)", () => {
  const result = scopeExcludesOutside(sceneFor("reference-a.content.json"));
  assert.equal(result.pass, true);
});

test("scopeExcludesOutside: passes trivially when there is no scope at all (CONTRACT.md §2.11: scope MAY be absent)", () => {
  const result = scopeExcludesOutside(sceneFor("asymmetric-row.content.json"));
  assert.equal(result.pass, true);
});

test("scopeExcludesOutside: mutant - dragging an outside item's x into the scope's span is caught", () => {
  const svg = renderSVG(load("reference-a.content.json"), layoutProfile, presentation);
  const scopeTag = svg.match(/<rect id="scope"[^>]*\/>/)[0];
  const scopeX = Number(scopeTag.match(/\sx="([0-9.]+)"/)[1]);
  const corrupted = replaceAttr(svg, "peering", "x", String(scopeX + 5));
  const result = scopeExcludesOutside(observeSVG(corrupted));
  assert.equal(result.pass, false);
  assert.equal(result.findings[0].code, "KVD-GEOM-SCOPE-LEAKS-OUTSIDE");
});
