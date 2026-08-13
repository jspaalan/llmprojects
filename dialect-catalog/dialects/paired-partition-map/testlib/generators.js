// Milestone 8: property-based / metamorphic testing support (brief
// "Property-based and metamorphic tests: Generate valid programs within
// dialect hard limits and assert universal properties"). No fast-check or
// similar dependency is available in this environment, so this is a small,
// deliberately minimal from-scratch generator + shrinker - a seeded PRNG
// (mulberry32, public-domain algorithm) for reproducibility, a generator
// that only ever produces documents respecting CONTRACT.md's bounded
// parameters (§3), and a real shrink loop (not a stub) that reduces a
// failing generated document toward a minimal reproduction, per the
// brief's "generated failures shrink to small counterexamples."
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const KNOWN_PRODUCTS = JSON.parse(readFileSync(path.join(root, "assets/known-products.json"), "utf8")).products;

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randInt(rng, min, max) { return min + Math.floor(rng() * (max - min + 1)); }
function pick(rng, arr) { return arr[randInt(rng, 0, arr.length - 1)]; }
function chance(rng, p) { return rng() < p; }

// A single monotonically-increasing counter closed over per generateContent
// call - keeps every id in one generated document globally unique without
// the generator having to track a used-id set by hand.
function makeIdGen(rng) {
  let n = 0;
  return prefix => `${prefix}${n++}${chance(rng, 0.3) ? "x" : ""}`;
}

function genResource(rng, nextId) {
  const resource = { id: nextId("res"), product: pick(rng, KNOWN_PRODUCTS) };
  if (chance(rng, 0.7)) resource.label = `Resource ${resource.id}`;
  return resource;
}

function genArea(rng, nextId) {
  const area = { id: nextId("area") };
  if (chance(rng, 0.8)) area.label = `Area ${area.id}`;
  const count = randInt(rng, 1, 2);
  area.resources = Array.from({ length: count }, () => genResource(rng, nextId));
  return area;
}

// CONTRACT.md §2.6: a row MUST have at least one non-empty cell - never
// generates both sides absent.
function genCells(rng, nextId) {
  if (chance(rng, 0.5)) {
    return { mode: "mirrored", area: genArea(rng, nextId) };
  }
  const cells = { mode: "independent" };
  const bothAbsent = () => !cells.left && !cells.right;
  if (chance(rng, 0.7) || bothAbsent()) cells.left = genArea(rng, nextId);
  if (chance(rng, 0.7) || bothAbsent()) cells.right = genArea(rng, nextId);
  return cells;
}

function authoredIdsInCells(cells) {
  const areas = cells.mode === "mirrored" ? [cells.area] : [cells.left, cells.right].filter(Boolean);
  const ids = [];
  for (const area of areas) {
    ids.push(area.id);
    for (const r of area.resources) ids.push(r.id);
  }
  return ids;
}

function genRow(rng, nextId) {
  const cells = genCells(rng, nextId);
  const row = { id: nextId("row"), cells };
  if (chance(rng, 0.5)) {
    const available = authoredIdsInCells(cells);
    const bounds = pick(rng, ["member-hull", "row-span"]);
    const memberCount = randInt(rng, 1, available.length);
    const members = [...available].sort(() => rng() - 0.5).slice(0, memberCount);
    row.crosscuts = [{ id: nextId("crosscut"), bounds, label: `Crosscut ${row.id}`, members }];
  }
  return row;
}

// The one entry point tests use. `seed` makes generation fully reproducible
// (brief §16: "the same seed produces identical output"). Every field stays
// within CONTRACT.md §3's bounded parameters by construction, so a
// generated document is expected to always pass validate-content.js - if it
// ever doesn't, that is itself a real bug (in the generator or the
// validator) worth a shrunk repro, not a test to loosen.
export function generateContent(seed) {
  const rng = mulberry32(seed);
  const nextId = makeIdGen(rng);
  const rowCount = randInt(rng, 1, 4);
  const domain = {
    label: "Generated domain",
    partitions: {
      left: { label: "Left" },
      right: { label: "Right" },
      center: Array.from({ length: randInt(rng, 0, 2) }, () => ({ ...genResource(rng, nextId), slot: "before-rows" })),
      rows: Array.from({ length: rowCount }, () => genRow(rng, nextId))
    }
  };
  if (chance(rng, 0.6)) domain.scope = { label: "Generated scope" };
  if (chance(rng, 0.5)) domain.outsideLeft = Array.from({ length: randInt(rng, 1, 6) }, () => genResource(rng, nextId));
  if (chance(rng, 0.5)) domain.outsideRight = Array.from({ length: randInt(rng, 1, 6) }, () => genResource(rng, nextId));
  return { dialect: "paired-partition-map", dialectVersion: "0.1", domain };
}

// A handful of content-preserving-cardinality "make it smaller" moves,
// tried in order from most to least aggressive. Each candidate is only
// accepted if it (a) is still schema/semantically valid and (b) the
// property still fails on it - a real shrink loop, not a fixed reduction.
function* shrinkCandidates(doc) {
  const rows = doc.domain.partitions.rows;
  if (rows.length > 1) {
    for (let i = 0; i < rows.length; i++) {
      const next = structuredClone(doc);
      next.domain.partitions.rows.splice(i, 1);
      yield next;
    }
  }
  for (const side of ["outsideLeft", "outsideRight"]) {
    const list = doc.domain[side];
    if (list && list.length > 0) {
      const next = structuredClone(doc);
      next.domain[side] = list.slice(0, -1);
      if (next.domain[side].length === 0) delete next.domain[side];
      yield next;
    }
  }
  if (doc.domain.partitions.center.length > 0) {
    const next = structuredClone(doc);
    next.domain.partitions.center = next.domain.partitions.center.slice(0, -1);
    yield next;
  }
  for (let i = 0; i < rows.length; i++) {
    for (const areaRef of rows[i].cells.mode === "mirrored" ? [["area"]] : [["left"], ["right"]]) {
      const [key] = areaRef;
      const area = rows[i].cells[key];
      if (area && area.resources.length > 1) {
        const next = structuredClone(doc);
        next.domain.partitions.rows[i].cells[key].resources = area.resources.slice(0, -1);
        yield next;
      }
    }
  }
}

// Returns { doc, steps } - the smallest document reachable by repeatedly
// applying shrinkCandidates() that (still validates AND) still fails
// `property(doc)`, plus how many shrink steps it took. `isValid` is
// injected (rather than importing validate-content.js here) so this module
// stays a pure generator/shrinker utility, independent of which validator
// version is under test.
export function shrink(doc, property, isValid, maxSteps = 200) {
  let current = doc;
  let steps = 0;
  for (let i = 0; i < maxSteps; i++) {
    let smaller = null;
    for (const candidate of shrinkCandidates(current)) {
      if (isValid(candidate) && !property(candidate)) { smaller = candidate; break; }
    }
    if (!smaller) break;
    current = smaller;
    steps++;
  }
  return { doc: current, steps };
}
