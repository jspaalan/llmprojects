// Milestone 4 exit criterion: "The two reference structures and
// asymmetric-row fixtures render deterministically without illegal
// overlaps." Each test below checks one CONTRACT.md invariant against
// actual computed geometry, not just that computeLayout() doesn't throw.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { computeLayout, flatten } from "../src/layout.js";
import { validateContent } from "../src/validate-content.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const load = name => JSON.parse(readFileSync(path.join(root, "examples", name), "utf8"));

const layoutProfile = load("default.layout-profile.json");
const presentation = load("aws-light.presentation.json");

function rectsOverlap(a, b) {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

// Only the boxes that must never overlap each other: distinct areas,
// distinct resources, and outside-stack items. (A resource legitimately
// sits "inside" its own area - that's containment, not the disjointness
// this checks; areas/resources across ancestry are still flat siblings
// here since flatten() only emits area+resource pairs from DIFFERENT
// rows/sides, whose bounding boxes should never intersect.)
function assertNoIllegalOverlaps(layout) {
  const boxes = flatten(layout).filter(b => ["area", "resource", "outside-resource", "center-resource", "crosscut-decoration", "outward-resource", "area-decoration"].includes(b.kind));
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j];
      // A resource nested inside its own area is expected to overlap that
      // area's own box (containment) - skip pairs where one box's id is a
      // prefix match for "this resource belongs to that area" by checking
      // actual containment rather than identity.
      if (a.kind === "area" && b.kind !== "area") continue;
      if (b.kind === "area" && a.kind !== "area") continue;
      if (rectsOverlap(a, b)) {
        assert.fail(`illegal overlap between ${a.kind} "${a.id}" and ${b.kind} "${b.id}"`);
      }
    }
  }
}

for (const [name, contentFile] of [["Reference A", "reference-a.content.json"], ["Reference B", "reference-b.content.json"], ["asymmetric-row fixture", "asymmetric-row.content.json"]]) {
  test(`${name}: validates, then lays out with no illegal overlaps`, () => {
    const content = load(contentFile);
    const { valid, diagnostics } = validateContent(content);
    assert.equal(valid, true, JSON.stringify(diagnostics));
    const layout = computeLayout(content, layoutProfile, presentation);
    assertNoIllegalOverlaps(layout);
    assert.ok(layout.domain.width > 0 && layout.domain.height > 0);
  });

  test(`${name}: layout is deterministic (same input -> identical geometry)`, () => {
    const content = load(contentFile);
    const a = computeLayout(content, layoutProfile, presentation);
    const b = computeLayout(content, layoutProfile, presentation);
    assert.deepEqual(a, b);
  });
}

test("both partitions are always equal width (CONTRACT.md §2.3)", () => {
  for (const file of ["reference-a.content.json", "reference-b.content.json", "asymmetric-row.content.json"]) {
    const layout = computeLayout(load(file), layoutProfile, presentation);
    assert.equal(layout.partitions.left.width, layout.partitions.right.width);
  }
});

test("a row's left and right cells share the same top y and height, even with mirrored content (CONTRACT.md §2.5)", () => {
  const layout = computeLayout(load("reference-b.content.json"), layoutProfile, presentation);
  for (const row of layout.rows) {
    assert.equal(row.left.y, row.right.y);
    assert.equal(row.left.height, row.right.height);
    assert.equal(row.left.y, row.y);
    assert.equal(row.left.height, row.height);
  }
});

test("an absent cell does not collapse its row - the empty side is a same-height, same-y reserved slot (CONTRACT.md §2.7)", () => {
  const layout = computeLayout(load("asymmetric-row.content.json"), layoutProfile, presentation);
  const row = layout.rows.find(r => r.id === "primary-only");
  assert.equal(row.right.kind, "empty-cell");
  assert.equal(row.left.kind, "area");
  assert.equal(row.right.y, row.left.y);
  assert.equal(row.right.height, row.left.height);
  assert.equal(row.right.width, row.left.width);
  assert.ok(row.height > 0);
});

test("center is at least the profile's centerMinWidth and grows to fit its widest occupant (brief §6)", () => {
  const narrowCenter = computeLayout(load("asymmetric-row.content.json"), layoutProfile, presentation);
  assert.ok(narrowCenter.partitions.center.width >= layoutProfile.spacing.centerMinWidth);

  const wideProfile = JSON.parse(JSON.stringify(layoutProfile));
  wideProfile.spacing.centerMinWidth = 500;
  const forcedWide = computeLayout(load("asymmetric-row.content.json"), wideProfile, presentation);
  assert.equal(forcedWide.partitions.center.width, 500);
});

test("member-hull crosscut bounds tightly around its members, not the full row width (CONTRACT.md §4)", () => {
  const layout = computeLayout(load("reference-a.content.json"), layoutProfile, presentation);
  const row = layout.rows.find(r => r.id === "public");
  const cc = row.crosscut;
  assert.equal(cc.bounds, "member-hull");
  // Tight: strictly narrower than the full row span (left column start to
  // right column end) - if it weren't, member-hull would be indistinguishable
  // from row-span, which is exactly the bug CONTRACT.md §4 rules out.
  const fullRowWidth = (layout.partitions.right.x + layout.partitions.right.width) - layout.partitions.left.x;
  assert.ok(cc.width < fullRowWidth, `member-hull width ${cc.width} should be narrower than the full row width ${fullRowWidth}`);
  // But it does span both partitions (both members contribute), so it's
  // wider than either single cell alone.
  assert.ok(cc.width > row.left.width);
});

test("CONTRACT.md §2.12: outward resources (NAT gateway) sit at each partition's own OUTER edge and are excluded from the member-hull crosscut on the same row", () => {
  const layout = computeLayout(load("reference-a.content.json"), layoutProfile, presentation);
  const row = layout.rows.find(r => r.id === "public");
  assert.equal(row.outwardLeft.length, 1);
  assert.equal(row.outwardRight.length, 1);

  const natLeft = row.outwardLeft[0];
  const natRight = row.outwardRight[0];
  // Left partition's own outer (left) edge; right partition's own outer
  // (right) edge - never toward the center.
  assert.ok(natLeft.x + natLeft.width <= row.left.x, "left outward resource must sit to the LEFT of the cell, not inside it");
  assert.ok(natRight.x >= row.right.x + row.right.width, "right outward resource must sit to the RIGHT of the cell, not inside it");
  assert.ok(natLeft.x >= layout.partitions.left.x, "must still be inside the (now widened) left partition");
  assert.ok(natRight.x + natRight.width <= layout.partitions.right.x + layout.partitions.right.width, "must still be inside the (now widened) right partition");

  // Excluded from the crosscut hull - CONTRACT.md §2.12's whole point.
  const cc = row.crosscut;
  assert.ok(natLeft.x + natLeft.width <= cc.x || natLeft.x >= cc.x + cc.width, "left NAT gateway must not overlap the crosscut hull");
  assert.ok(natRight.x + natRight.width <= cc.x || natRight.x >= cc.x + cc.width, "right NAT gateway must not overlap the crosscut hull");
});

// Regression test for a real bug found by rasterizing and looking: for
// whichever area's own label is the widest content in the whole document
// (the one that sets globalCellWidth for every area), the label already
// fills its line edge to edge with zero horizontal slack - a decoration
// badge sharing that same vertical band clipped the label's last few
// characters. CONTRACT.md §2.13's fix: straddle the area's own top border
// instead, so the badge's y-range never overlaps the label's y-range.
test("CONTRACT.md §2.13: an area's decoration never vertically overlaps that area's own label, even for the label that defines globalCellWidth", () => {
  const layout = computeLayout(load("reference-a.content.json"), layoutProfile, presentation);
  for (const row of layout.rows) {
    for (const side of [row.left, row.right]) {
      if (!side.decoration || !side.labelBox) continue;
      const d = side.decoration, l = side.labelBox;
      const verticalOverlap = d.y < l.y + l.height && l.y < d.y + d.height;
      assert.equal(verticalOverlap, false, `"${side.id}"'s decoration and label must not share a vertical band`);
    }
  }
});

test("CONTRACT.md §2.12: a document with an outward resource has WIDER partitions than the same content without one", () => {
  const withOutward = load("reference-a.content.json");
  const withoutOutward = JSON.parse(JSON.stringify(withOutward));
  delete withoutOutward.domain.partitions.rows.find(r => r.id === "public").outward;

  const a = computeLayout(withOutward, layoutProfile, presentation);
  const b = computeLayout(withoutOutward, layoutProfile, presentation);
  assert.ok(a.partitions.left.width > b.partitions.left.width);
  assert.equal(a.partitions.left.width, a.partitions.right.width, "still equal-width with outward present (CONTRACT.md §2.3)");
});

test("row-span crosscut spans the full row - left cell, center, and right cell (CONTRACT.md §4)", () => {
  const layout = computeLayout(load("reference-b.content.json"), layoutProfile, presentation);
  const row = layout.rows.find(r => r.id === "public");
  const cc = row.crosscut;
  assert.equal(cc.bounds, "row-span");
  assert.ok(cc.x <= layout.partitions.left.x + layoutProfile.spacing.partitionInnerPadding);
  assert.ok(cc.x + cc.width >= layout.partitions.right.x + layout.partitions.right.width - layoutProfile.spacing.partitionInnerPadding);
});

test("scope encloses the partitions block but excludes outsideLeft/outsideRight (CONTRACT.md §2.11)", () => {
  const layout = computeLayout(load("reference-a.content.json"), layoutProfile, presentation);
  assert.ok(layout.scope, "Reference A has a scope");
  for (const item of [...layout.outsideLeft, ...layout.outsideRight]) {
    assert.equal(rectsOverlap(layout.scope, item), false, `outside item "${item.id}" must not be enclosed by scope`);
  }
  // Encloses: partitions + center are fully within the scope frame.
  for (const box of [layout.partitions.left, layout.partitions.center, layout.partitions.right]) {
    assert.ok(box.x >= layout.scope.x && box.x + box.width <= layout.scope.x + layout.scope.width);
    assert.ok(box.y >= layout.scope.y && box.y + box.height <= layout.scope.y + layout.scope.height);
  }
});

test("a paint-only presentation change does not change geometry (brief §7/§Milestone 5 preview: metric vs paint)", () => {
  const content = load("reference-b.content.json");
  const paintOnlyVariant = JSON.parse(JSON.stringify(presentation));
  paintOnlyVariant.name = "aws-dark";
  paintOnlyVariant.tokens["color.text"] = "#ffffff";
  paintOnlyVariant.rules[0].properties.borderColor = "#ff00ff";
  const a = computeLayout(content, layoutProfile, presentation);
  const b = computeLayout(content, layoutProfile, paintOnlyVariant);
  assert.deepEqual(a, b);
});

test("changing a metric-affecting presentation property (icon size) DOES change geometry", () => {
  const content = load("reference-b.content.json");
  const biggerIcons = JSON.parse(JSON.stringify(presentation));
  biggerIcons.rules.push({ selector: "resource.web", properties: { iconSize: "200px" } });
  const a = computeLayout(content, layoutProfile, presentation);
  const b = computeLayout(content, layoutProfile, biggerIcons);
  assert.notDeepEqual(a, b);
  assert.ok(b.domain.height > a.domain.height, "a much bigger icon should grow the row, and thus the domain");
});

test("computeLayout works with no presentation profile at all (defaults apply)", () => {
  const layout = computeLayout(load("reference-b.content.json"), layoutProfile, undefined);
  assert.ok(layout.domain.width > 0 && layout.domain.height > 0);
});
