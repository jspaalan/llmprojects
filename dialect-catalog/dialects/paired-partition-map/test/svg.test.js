// Milestone 6 exit criterion: "Deliberately corrupting the final SVG
// without changing the production scene model is detected by the
// observer." src/svg-observer.ts is required to import nothing from
// layout.js/presentation.js/render-svg.js/measure.js (hard constraint #9) -
// checked directly below, not just asserted in a comment.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { computeLayout, flatten } from "../src/layout.js";
import { renderSVG, renderSVGFromLayout } from "../src/render-svg.js";
import { observeSVG, validateSvgSubset, findOverlaps } from "../src/svg-observer.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const load = name => JSON.parse(readFileSync(path.join(root, "examples", name), "utf8"));

const layoutProfile = load("default.layout-profile.json");
const presentation = load("aws-light.presentation.json");

// render-svg.js rounds every coordinate to 3 decimal places (n() in
// render-svg.js) before serializing; the unrounded computeLayout() value it
// came from can differ in the 13th decimal place from floating-point
// arithmetic order alone. Round both sides the same way before comparing.
const round3 = v => Math.round(v * 1000) / 1000;

// Regression test for a real bug found by actually rasterizing rendered
// output (this repo's CLAUDE.md lesson: "don't trust validate passing... as
// evidence of correctness - render and look at it"). aws-light's partition
// rule sets fill: "transparent" (content authors and the brief's own §8
// example both write this word); Inkscape's SVG renderer does not
// recognize the bare `transparent` keyword as a fill value and fell back to
// solid black, turning both partition boxes into giant black rectangles.
// `none` is the form every renderer is guaranteed to understand.
test("a presentation rule's fill:\"transparent\" is serialized as SVG fill=\"none\", not the literal word transparent", () => {
  const svg = renderSVG(load("reference-b.content.json"), layoutProfile, presentation);
  const partitionTag = svg.match(/<rect id="partition-left"[^>]*\/>/)[0];
  assert.match(partitionTag, /fill="none"/);
  assert.doesNotMatch(partitionTag, /fill="transparent"/);
});

// Regression test for a real bug found by rasterizing and looking (this
// repo's CLAUDE.md lesson again, this time from a colleague's screenshot
// rather than our own spot-check): every <text> is missing
// dominant-baseline, so SVG's default "alphabetic" baseline treats y as the
// text BASELINE rather than the box top layout.js computed - glyphs render
// well above the intended position, landing flush against (or above) the
// enclosing area's own top edge instead of respecting cellPadding.
test("every <text> element sets dominant-baseline=\"text-before-edge\" so y is its box's top, not the glyph baseline (SVG-CONTRACT.md §6)", () => {
  const svg = renderSVG(load("reference-b.content.json"), layoutProfile, presentation);
  const textTags = svg.match(/<text[^>]*>/g);
  assert.ok(textTags.length > 0);
  for (const tag of textTags) {
    assert.match(tag, /dominant-baseline="text-before-edge"/, tag);
  }
});

// The default profile (loaded above) sets alignment.resourceTextAlign: "center" -
// resource labels get text-anchor="middle" (SVG-CONTRACT.md §6's alignment addendum), but
// area labels have no such per-profile knob in v0.1 and stay text-anchor="start" always.
test("area labels stay text-anchor=\"start\" regardless of the profile's resourceTextAlign, resource labels follow it", () => {
  const svg = renderSVG(load("reference-b.content.json"), layoutProfile, presentation);
  const areaLabelTags = svg.match(/<text[^>]*data-kind="area-label"[^>]*>/g);
  assert.ok(areaLabelTags.length > 0);
  for (const tag of areaLabelTags) assert.match(tag, /text-anchor="start"/, tag);

  // reference-b's outsideLeft carries "s3-gateway", which the default
  // profile's iconLabelLayout.outsideResource: "beside" renders always
  // text-anchor="start" (see icon-label-layout.test.js) - "resource-label"
  // is shared across every resource-family kind (cell resource, outside,
  // outward, decorations, ...), so scope this assertion to an actual CELL
  // resource id ("web"/"database") to avoid asserting something that isn't
  // true of every "resource-label" tag in the document.
  const cellResourceLabelTags = svg.match(/<text id="(web|database)@(left|right)-label"[^>]*>/g);
  assert.ok(cellResourceLabelTags.length > 0);
  for (const tag of cellResourceLabelTags) assert.match(tag, /text-anchor="middle"/, tag);
});

// The parent <text>'s own x/data-width must keep meaning "box's left edge/width" even
// when text-anchor="middle" - src/svg-observer.ts's whole box model depends on this, and
// it's the reason centering is done via each <tspan>'s own x rather than the parent's.
test("a centered resource label's own x/data-width still equal the label box's left edge/width, only its <tspan>s move", () => {
  const layout = computeLayout(load("reference-b.content.json"), layoutProfile, presentation);
  const svg = renderSVGFromLayout(layout, presentation);
  const resourceBox = layout.rows[0].left.resources[0];
  const tag = svg.match(new RegExp(`<text id="${resourceBox.id}-label"[^]*?</text>`))[0];
  const expectedX = round3(resourceBox.x);
  assert.match(tag, new RegExp(`x="${expectedX}"`));
  assert.match(tag, new RegExp(`data-width="${round3(resourceBox.width)}"`));
  const tspanXs = [...tag.matchAll(/<tspan x="([\d.]+)"/g)].map(m => Number(m[1]));
  assert.ok(tspanXs.every(x => x > expectedX), "centered tspan x should sit right of the box's own left edge");
});

// Regression test for a second, related bug: "hanging" is a real SVG
// baseline keyword, so the previous version of this test above passed
// while a colleague still saw resource labels overflowing past the BOTTOM
// of their box - `hanging` looks plausible ("sounds like top-aligned") but
// is actually the Devanagari-style hanging baseline near cap-height, not
// literally the top of the em box. `text-before-edge` is.
test("dominant-baseline is never the misleadingly-named \"hanging\" keyword", () => {
  const svg = renderSVG(load("reference-b.content.json"), layoutProfile, presentation);
  assert.doesNotMatch(svg, /dominant-baseline="hanging"/);
});

test("src/svg-observer.ts imports nothing from the production geometry modules (hard constraint #9)", () => {
  const src = readFileSync(path.join(root, "src/svg-observer.ts"), "utf8");
  const importSpecifiers = [...src.matchAll(/^\s*import\b.*?from\s+["']([^"']+)["']/gm)].map(m => m[1]);
  // Matched by basename, extension stripped - the TypeScript migration is
  // converting these one at a time (some are already .ts, some still .js),
  // and a forbidden list hardcoded to one extension would silently stop
  // detecting a real violation the moment a module's own extension changed
  // out from under it (exactly the kind of gap a whole-suite "still green"
  // check wouldn't surface - found while converting model-walk.ts).
  const specBasenames = importSpecifiers.map(spec => spec.replace(/\.(js|ts)$/, "").split("/").pop());
  for (const forbidden of ["layout", "presentation", "render-svg", "measure", "model-walk"]) {
    assert.ok(
      !specBasenames.includes(forbidden),
      `svg-observer.ts must not import ${forbidden} - it has to observe the SVG artifact independently (found imports: ${importSpecifiers.join(", ")})`
    );
  }
});

for (const [name, contentFile] of [["Reference A", "reference-a.content.json"], ["Reference B", "reference-b.content.json"], ["asymmetric-row fixture", "asymmetric-row.content.json"]]) {
  test(`${name}: renders to a conformant SVG (only the verified subset)`, () => {
    const svg = renderSVG(load(contentFile), layoutProfile, presentation);
    assert.deepEqual(validateSvgSubset(svg), []);
  });

  test(`${name}: the observer's parsed canvas and element geometry round-trips the production layout`, () => {
    const content = load(contentFile);
    const layout = computeLayout(content, layoutProfile, presentation);
    const svg = renderSVGFromLayout(layout, presentation);
    const observed = observeSVG(svg);

    assert.equal(observed.canvas.width, round3(layout.domain.width));
    assert.equal(observed.canvas.height, round3(layout.domain.height));

    const observedById = new Map(observed.elements.map(e => [e.id, e]));
    const expectedRects = flatten(layout).filter(e => e.kind !== "empty-cell" && e.kind !== "domain");
    for (const expected of expectedRects) {
      const found = observedById.get(expected.id);
      assert.ok(found, `expected element "${expected.id}" not found in observed SVG scene`);
      assert.equal(found.x, round3(expected.x), `${expected.id}.x`);
      assert.equal(found.y, round3(expected.y), `${expected.id}.y`);
      assert.equal(found.width, round3(expected.width), `${expected.id}.width`);
      assert.equal(found.height, round3(expected.height), `${expected.id}.height`);
    }
  });

  test(`${name}: no two areas overlap, and no two resources overlap, verified purely from the OBSERVED (re-parsed) scene`, () => {
    const svg = renderSVG(load(contentFile), layoutProfile, presentation);
    const { elements } = observeSVG(svg);
    // Checked as two separate same-kind-family passes, not one mixed pass:
    // a resource legitimately sits INSIDE its own area (containment, not an
    // illegal overlap) - see layout.test.js's identical reasoning. What
    // must never happen is two *different* areas overlapping, or two
    // *different* resources (from different areas/rows/stacks) overlapping.
    assert.deepEqual(findOverlaps(elements, ["area"]), []);
    assert.deepEqual(findOverlaps(elements, ["resource", "center-resource", "outside-resource", "crosscut-decoration", "outward-resource", "area-decoration"]), []);
  });
}

test("corrupting a rect's width attribute (without touching content/layoutProfile/presentation) is detected: the observed geometry no longer matches production", () => {
  const content = load("reference-b.content.json");
  const layout = computeLayout(content, layoutProfile, presentation);
  const svg = renderSVGFromLayout(layout, presentation);

  const productionWebWidth = layout.rows.find(r => r.id === "public").left.resources[0].width;
  const corrupted = svg.replace(/(id="web@left"[^>]*width=")([0-9.]+)(")/, (m, pre, val, post) => `${pre}${Number(val) + 500}${post}`);
  assert.notEqual(corrupted, svg, "the corruption regex must actually have matched something");

  const observed = observeSVG(corrupted);
  const observedWeb = observed.elements.find(e => e.id === "web@left");
  assert.notEqual(observedWeb.width, productionWebWidth, "the observer must report the corrupted (wrong) width, not the original production value");
});

test("injecting a forbidden <script> tag is flagged by validateSvgSubset, even though the production scene model never changed", () => {
  const svg = renderSVG(load("reference-b.content.json"), layoutProfile, presentation);
  assert.deepEqual(validateSvgSubset(svg), []);

  const corrupted = svg.replace("</svg>", '<script>alert(document.cookie)</script></svg>');
  const violations = validateSvgSubset(corrupted);
  assert.ok(violations.some(v => v.code === "KVD-SVG-FORBIDDEN-ELEMENT" && v.message.includes("script")));
});

test("deleting an element's id is detected: the observer refuses to silently produce a partial scene", () => {
  const svg = renderSVG(load("reference-b.content.json"), layoutProfile, presentation);
  const corrupted = svg.replace(/id="web@left"\s*/, "");
  assert.throws(() => observeSVG(corrupted), /no id attribute/);
});

test("injecting a transform= attribute is flagged (v0.1's verified subset has no transforms - SVG-CONTRACT.md §3)", () => {
  const svg = renderSVG(load("reference-b.content.json"), layoutProfile, presentation);
  const corrupted = svg.replace('<rect id="partition-left"', '<rect transform="translate(10,10)" id="partition-left"');
  const violations = validateSvgSubset(corrupted);
  assert.ok(violations.some(v => v.code === "KVD-SVG-FORBIDDEN-ATTRIBUTE"));
});

test("a duplicate id in the SVG output is detected rather than silently overwriting the first element", () => {
  const svg = renderSVG(load("reference-b.content.json"), layoutProfile, presentation);
  const partitionLeftTag = svg.match(/<rect id="partition-left"[^>]*\/>/)[0];
  const corrupted = svg + "\n" + partitionLeftTag;
  assert.throws(() => observeSVG(corrupted), /duplicate element id/);
});
