// Point 2 of the DSL-specific alignment/layout feedback round (see git log
// for the resourceTextAlign commit's own header for Point 1): real AWS
// reference diagrams consistently draw container-like elements (a VPC, a
// subnet) with a small icon and its label side by side, left-aligned -
// distinct from a resource's own "icon fills the box, label centered near
// the bottom" pattern. layout-profile.schema.json's iconLabelLayout.area
// captures this as a per-element-TYPE default (same precedent as
// textBounds.resource), additive on top of an area's new optional `icon`
// field (content.schema.json) - existing content/profiles that never set
// either one keep rendering exactly as v0.1 always has.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { computeLayout, flatten } from "../src/layout.ts";
import { renderSVGFromLayout } from "../src/render-svg.ts";
import { observeSVG, findOverlaps } from "../src/svg-observer.ts";
import { noOverlap } from "../src/predicates.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const load = name => JSON.parse(readFileSync(path.join(root, "examples", name), "utf8"));

const presentation = load("aws-light.presentation.json");

function contentWithAreaIcon() {
  return {
    dialect: "paired-partition-map", dialectVersion: "0.1",
    domain: {
      partitions: {
        left: { label: "Site A" }, right: { label: "Site B" }, center: [],
        rows: [{
          id: "row-1",
          cells: {
            mode: "mirrored",
            area: {
              id: "public-subnet", label: "Public subnet", icon: "aws.vpc-subnet-public",
              resources: [{ id: "web", product: "aws.ec2", label: "Web servers" }]
            }
          }
        }]
      }
    }
  };
}

test("an area's icon is ignored (label-only header, no headerIcon) when the profile's iconLabelLayout.area is \"none\" (the default)", () => {
  const layoutProfile = load("default.layout-profile.json");
  delete layoutProfile.iconLabelLayout; // simulate a profile authored before this field existed
  const layout = computeLayout(contentWithAreaIcon(), layoutProfile, presentation);
  const area = layout.rows[0].left;
  assert.equal(area.headerIcon, null);
  assert.ok(area.labelBox, "label-only header should still render");
});

test("an area with no icon still gets a label-only header even when the profile's iconLabelLayout.area is \"inline\"", () => {
  const layoutProfile = load("default.layout-profile.json"); // area: "beside"
  const content = contentWithAreaIcon();
  delete content.domain.partitions.rows[0].cells.area.icon;
  const layout = computeLayout(content, layoutProfile, presentation);
  const area = layout.rows[0].left;
  assert.equal(area.headerIcon, null);
  assert.ok(area.labelBox);
});

test("an area with an icon under iconLabelLayout.area: \"inline\" gets a headerIcon box, vertically centered against its label", () => {
  const layoutProfile = load("default.layout-profile.json");
  const layout = computeLayout(contentWithAreaIcon(), layoutProfile, presentation);
  const area = layout.rows[0].left;
  assert.ok(area.headerIcon, "expected a headerIcon box");
  assert.ok(area.labelBox);
  // Label sits strictly to the right of the icon, with the profile's own
  // iconLabelGap between them (not touching, not overlapping).
  assert.equal(area.labelBox.x, area.headerIcon.x + area.headerIcon.width + layoutProfile.spacing.iconLabelGap);
  // Vertically centered against each other: the shorter of the two (here,
  // the label, since DEFAULT_FONT_SIZE * LINE_HEIGHT_EM < the icon's 24px)
  // sits centered within the taller one's own vertical span.
  const iconMid = area.headerIcon.y + area.headerIcon.height / 2;
  const labelMid = area.labelBox.y + area.labelBox.height / 2;
  assert.ok(Math.abs(iconMid - labelMid) < 0.01, `expected vertically centered, got iconMid=${iconMid} labelMid=${labelMid}`);
});

test("the rendered SVG emits the header icon as its own <rect data-kind=\"area-icon\"> and the label's <tspan> starts at the label box's own left edge (never centered, regardless of resourceTextAlign)", () => {
  const layoutProfile = load("default.layout-profile.json"); // resourceTextAlign: "center", iconLabelLayout.area: "beside"
  const layout = computeLayout(contentWithAreaIcon(), layoutProfile, presentation);
  const svg = renderSVGFromLayout(layout, presentation);

  const iconTag = svg.match(/<rect[^>]*data-kind="area-icon"[^>]*\/>/);
  assert.ok(iconTag, svg);

  const area = layout.rows[0].left;
  const labelTag = svg.match(new RegExp(`<text id="${area.id}-label"[^]*?</text>`))[0];
  assert.match(labelTag, /text-anchor="start"/);
  assert.match(labelTag, new RegExp(`<tspan x="${Math.round(area.labelBox.x * 1000) / 1000}"`));
});

test("a headerIcon never overlaps its own area's label or its first resource", () => {
  const layoutProfile = load("default.layout-profile.json");
  const layout = computeLayout(contentWithAreaIcon(), layoutProfile, presentation);
  const svg = renderSVGFromLayout(layout, presentation);
  const scene = observeSVG(svg);
  const overlaps = findOverlaps(scene.elements.filter(e => ["area-icon", "resource"].includes(e.kind)), ["area-icon", "resource"]);
  assert.deepEqual(overlaps, []);
});

// Two rows whose own content widths genuinely differ (a short "Web
// servers" label vs. a much longer "Database servers behind a private
// subnet" one) - the exact condition that exposes the header-drift bug
// below (a single-area fixture, or two areas of EQUAL width, never
// triggers cellContentAlign's dx at all, so it can't catch this).
function contentWithTwoDifferentWidthAreas() {
  return {
    dialect: "paired-partition-map", dialectVersion: "0.1",
    domain: {
      partitions: {
        left: { label: "Site A" }, right: { label: "Site B" }, center: [],
        rows: [
          {
            id: "row-1",
            cells: {
              mode: "independent",
              left: {
                id: "narrow-area", label: "Web tier", icon: "aws.vpc-subnet-public",
                resources: [{ id: "web", product: "aws.ec2", label: "Web servers" }]
              }
            }
          },
          {
            id: "row-2",
            cells: {
              mode: "independent",
              left: {
                id: "wide-area", label: "DB tier", icon: "aws.vpc-subnet-private",
                resources: [{ id: "db", product: "aws.aurora", label: "Database servers behind a private subnet" }]
              }
            }
          }
        ]
      }
    }
  };
}

// Regression test for a real bug, found not by eyeballing a render but by
// directly computing headerIcon.x/y against every area in
// reference-a.content.json: public-subnet/private-subnet-db (each
// narrower than their sibling private-subnet-app, which sets the shared
// column width every area stretches to) had their header drift 25-41px
// right of their own left edge - private-subnet-app itself showed 0px
// drift purely because it happened to be the widest area, which is why
// this stayed invisible in every prior visual check (eyeballing one row
// in isolation can't reveal a bug whose symptom is "wrong relative to a
// sibling"). Root cause: placeArea reused contentX/ry (the RESOURCES' own
// cellContentAlign-centered coordinates) for the header too.
//
// CORRECTED once already: the first version of this test asserted
// headerIcon.x === area.x + cellPadding - internally consistent (every
// area got the SAME offset), so it passed, but it was still asserting the
// wrong number. The actual requirement (stated explicitly, more than
// once) is 0px of ANY gap - the header sits flush at the area's own
// literal corner, not inset by cellPadding at all (cellPadding still
// governs the RESOURCES below the header, unchanged - it's just never the
// header's own offset). A test that encodes the wrong expected value
// cannot catch the bug that value itself represents - this is why "the
// test passes" was not the same claim as "the geometry is right", and
// exactly the failure mode a directly-computed regression test is meant
// to rule out, so getting the expected value itself wrong here was a real
// gap in this test, not just a wording issue.
test("DSL contract: an area with icon+label explicated via iconLabelLayout.area:\"inline\" renders that icon+label sub-area flush against the area's own literal top-left corner - x/y exactly boxX/boxY, 0px of any gap, never cellPadding's usual inset and never cellContentAlign's centering offset", () => {
  const layoutProfile = load("default.layout-profile.json"); // cellContentAlign: "center", iconLabelLayout.area: "beside"
  const content = contentWithTwoDifferentWidthAreas();
  const layout = computeLayout(content, layoutProfile, presentation);

  const narrow = layout.rows[0].left;
  const wide = layout.rows[1].left;
  // Precondition: the two areas' own content widths must actually differ,
  // and share a column (globalCellWidth) wider than the narrower one's own
  // content - otherwise cellContentAlign's dx is 0 for both and this test
  // would pass even with the drift-from-sibling-width bug still present.
  assert.ok(narrow.width === wide.width, "both areas share globalCellWidth");
  assert.ok(narrow.headerIcon.width < wide.width - layoutProfile.spacing.cellPadding * 2, "narrow area's header must be narrower than the shared column for dx to be nonzero");

  for (const area of [narrow, wide]) {
    assert.equal(area.headerIcon.x, area.x, `${area.id}.headerIcon.x`);
    assert.equal(area.headerIcon.y, area.y, `${area.id}.headerIcon.y`);
  }
});

// A DIFFERENT DSL construct from the test above - a plain text-only title
// (no icon authored, or iconLabelLayout.area: "none"), the header pattern
// every area has had since before iconLabelLayout existed. Included
// because placeArea's fix applies to both branches identically (same
// headerX/headerY variable is shared by both) - not a claim that this is
// the icon+label case, just proof the same 0px-flush-at-the-corner
// contract also holds for v0.1's original title-only header.
test("DSL contract: an area's plain label-only title (no icon authored) is ALSO flush at the area's own literal top-left corner (0px gap) - the same corner-pinning code path serves this older, icon-less header pattern too", () => {
  const layoutProfile = load("default.layout-profile.json");
  const noneProfile = { ...layoutProfile, iconLabelLayout: { area: "none" } };
  const content = contentWithTwoDifferentWidthAreas();
  const layout = computeLayout(content, noneProfile, presentation);

  const narrow = layout.rows[0].left;
  const wide = layout.rows[1].left;
  assert.ok(narrow.labelBox.width < wide.width - layoutProfile.spacing.cellPadding * 2, "narrow area's title must be narrower than the shared column for dx to be nonzero");
  for (const area of [narrow, wide]) {
    assert.equal(area.labelBox.x, area.x, `${area.id}.labelBox.x`);
    assert.equal(area.labelBox.y, area.y, `${area.id}.labelBox.y`);
  }
});

test("a fixture with no area.icon authored (asymmetric-row - reference-a/b now DO author one, see their own commit) is byte-identical whether or not iconLabelLayout.area is \"inline\" - the feature is fully additive", () => {
  const layoutProfile = load("default.layout-profile.json");
  const content = load("asymmetric-row.content.json");
  const layout = computeLayout(content, layoutProfile, presentation);
  const svgWithInline = renderSVGFromLayout(layout, presentation);

  const noneProfile = { ...layoutProfile, iconLabelLayout: { area: "none" } };
  const layoutNone = computeLayout(content, noneProfile, presentation);
  const svgNone = renderSVGFromLayout(layoutNone, presentation);

  assert.equal(svgWithInline, svgNone);
});

// Second feedback round: iconLabelLayout.outsideResource ("beside" - a
// standalone outsideLeft/outsideRight item gets a small icon + label beside
// it, same pattern as an area's own header) and alignment.outsideStackAlign
// ("center" - every item's icon shares one vertical line instead of
// v0.1's ragged left-aligned box edges). Both found from a real AWS
// reference diagram, not invented speculatively - see the commit introducing
// them for the full reasoning and a rasterized before/after.
function contentWithOutsideRight(items) {
  return {
    dialect: "paired-partition-map", dialectVersion: "0.1",
    domain: {
      partitions: {
        left: { label: "Site A" }, right: { label: "Site B" }, center: [],
        rows: [{ id: "row-1", cells: { mode: "independent", left: { id: "a", resources: [{ id: "r", product: "aws.ec2" }] } } }]
      },
      outsideRight: items
    }
  };
}

// Pre-2026-08-17, "stacked" meant "no headerIcon at all - one rect shared
// by icon and label, stretched to the label's own width" - a real bug
// (layout.js's measureResource has the full diagnosis), not a legitimate
// third rendering mode worth preserving. Every outsideResource arrangement
// (including the renamed "icon-above-label", ex-"stacked") now goes
// through kaavando-components/icon-label-block.ts, so EVERY arrangement always has a
// real, correctly-sized headerIcon - this test now checks that positively
// instead of checking for the old bug's absence of one.
test("outsideResource: \"icon-above-label\" (was \"stacked\") gives each item a real, icon-sized headerIcon - not a rect stretched to the label's own width", () => {
  const layoutProfile = load("default.layout-profile.json");
  const stackedProfile = { ...layoutProfile, iconLabelLayout: { ...layoutProfile.iconLabelLayout, outsideResource: "icon-above-label" } };
  const content = contentWithOutsideRight([{ id: "waf", product: "aws.waf", label: "AWS WAF" }]);
  const layout = computeLayout(content, stackedProfile, presentation);
  const waf = layout.outsideRight[0];
  assert.ok(waf.headerIcon, "expected a headerIcon box");
  assert.equal(waf.headerIcon.width, waf.headerIcon.height, "the icon itself must stay a square, never stretched to the label's own width");
  assert.ok(waf.labelBox, "expected a separate labelBox too");
});

test("outsideResource: \"inline\" (this dialect's own default) gives each item a headerIcon distinct from its label, and every icon shares the same x when outsideStackAlign is \"center\" regardless of label width", () => {
  const layoutProfile = load("default.layout-profile.json"); // outsideResource: "beside", outsideStackAlign: "center"
  const content = contentWithOutsideRight([
    { id: "waf", product: "aws.waf", label: "AWS WAF" },
    { id: "iam", product: "aws.iam", label: "AWS Identity and Access Management" }
  ]);
  const layout = computeLayout(content, layoutProfile, presentation);
  const [waf, iam] = layout.outsideRight;
  assert.ok(waf.headerIcon && iam.headerIcon);
  // "AWS Identity and Access Management" is a far wider label than "AWS WAF" -
  // if centering were applied to the whole icon+label box (the bug this
  // regression test guards against - found by rendering and looking, see
  // the commit's own history), the two icons would land at different x.
  assert.equal(waf.headerIcon.x, iam.headerIcon.x);
});

test("outsideResource inline items never overlap each other's icon or label", () => {
  const layoutProfile = load("default.layout-profile.json");
  const content = contentWithOutsideRight([
    { id: "waf", product: "aws.waf", label: "AWS WAF" },
    { id: "s3", product: "aws.s3", label: "Amazon S3 Bucket" },
    { id: "iam", product: "aws.iam", label: "AWS Identity and Access Management" }
  ]);
  const layout = computeLayout(content, layoutProfile, presentation);
  const svg = renderSVGFromLayout(layout, presentation);
  const scene = observeSVG(svg);
  assert.deepEqual(noOverlap(scene, ["outside-resource", "resource-label"]).findings, []);
});

test("an outsideRight fixture with a single item (no width variance to expose the centering bug) is byte-identical whether outsideStackAlign is \"start\" or \"center\" - sanity check that centering a uniform-width stack is a true no-op", () => {
  const layoutProfile = load("default.layout-profile.json");
  const content = contentWithOutsideRight([{ id: "waf", product: "aws.waf", label: "AWS WAF" }]);

  const centerLayout = computeLayout(content, layoutProfile, presentation);
  const startProfile = { ...layoutProfile, alignment: { ...layoutProfile.alignment, outsideStackAlign: "start" } };
  const startLayout = computeLayout(content, startProfile, presentation);

  assert.equal(renderSVGFromLayout(centerLayout, presentation), renderSVGFromLayout(startLayout, presentation));
});

// Third feedback round: v0.1 never rendered domain.scope.label at all, in
// ANY mode - CONTRACT.md §2.11 always allowed the field, but render-svg.ts
// simply never drew it. A scope is a cross-cutting container spanning BOTH
// partitions (e.g. a VPC enclosing every Availability Zone), playing the
// same "top-left icon+label header" role an area plays for one partition's
// own cell - reuses the identical corner-pinning geometry (0px flush at
// the scope frame's own literal corner), not a separate implementation.
function contentWithScope(scope) {
  return {
    dialect: "paired-partition-map", dialectVersion: "0.1",
    domain: {
      scope,
      partitions: {
        left: { label: "Site A" }, right: { label: "Site B" }, center: [],
        rows: [{ id: "row-1", cells: { mode: "independent", left: { id: "a", resources: [{ id: "r", product: "aws.ec2" }] } } }]
      }
    }
  };
}

test("a scope's label renders even with iconLabelLayout.scope: \"none\" (the default) and no icon authored - regression test for v0.1's real, always-present gap: no prior version ever rendered a scope's label in ANY mode", () => {
  const layoutProfile = load("default.layout-profile.json");
  const noneProfile = { ...layoutProfile, iconLabelLayout: { ...layoutProfile.iconLabelLayout, scope: "none" } };
  const layout = computeLayout(contentWithScope({ label: "VPC" }), noneProfile, presentation);
  assert.equal(layout.scope.headerIcon, null);
  assert.ok(layout.scope.labelBox, "scope label must render even in label-only mode");
  const svg = renderSVGFromLayout(layout, presentation);
  assert.match(svg, /<text id="scope-label"[^]*?>VPC</);
});

test("DSL contract: a scope with icon+label explicated via iconLabelLayout.scope:\"inline\" renders that icon+label flush against the scope frame's own literal corner (x/y exactly scope.x/scope.y, 0px of any gap)", () => {
  const layoutProfile = load("default.layout-profile.json"); // iconLabelLayout.scope: "beside"
  const layout = computeLayout(contentWithScope({ label: "VPC", icon: "aws.vpc" }), layoutProfile, presentation);
  assert.ok(layout.scope.headerIcon, "expected a scope headerIcon");
  assert.equal(layout.scope.headerIcon.x, layout.scope.x);
  assert.equal(layout.scope.headerIcon.y, layout.scope.y);
});

test("a scope header (icon+label) never overlaps the partition block it encloses", () => {
  const layoutProfile = load("default.layout-profile.json");
  const layout = computeLayout(contentWithScope({ label: "VPC", icon: "aws.vpc" }), layoutProfile, presentation);
  const svg = renderSVGFromLayout(layout, presentation);
  const scene = observeSVG(svg);
  assert.deepEqual(noOverlap(scene, ["scope-icon", "scope-label", "partition"]).findings, []);
});

test("a fixture with no scope authored is byte-identical whether or not iconLabelLayout.scope is \"inline\" - the feature is fully additive", () => {
  const layoutProfile = load("default.layout-profile.json");
  const content = load("asymmetric-row.content.json"); // no domain.scope
  const layout = computeLayout(content, layoutProfile, presentation);
  const svgWithInline = renderSVGFromLayout(layout, presentation);

  const noneProfile = { ...layoutProfile, iconLabelLayout: { ...layoutProfile.iconLabelLayout, scope: "none" } };
  const layoutNone = computeLayout(content, noneProfile, presentation);
  const svgNone = renderSVGFromLayout(layoutNone, presentation);

  assert.equal(svgWithInline, svgNone);
});

// Point 3 of the same feedback round: domain.scope.edgeAttachments - a
// gateway-style resource straddling the scope frame's own border, a
// DIFFERENT construct from domain.outsideLeft/outsideRight (which float
// in their own column with no relationship to the scope's border at all).
function contentWithScopeAndEdgeAttachments(edgeAttachments) {
  return {
    dialect: "paired-partition-map", dialectVersion: "0.1",
    domain: {
      scope: { label: "VPC", edgeAttachments },
      partitions: {
        left: { label: "Site A" }, right: { label: "Site B" }, center: [],
        rows: [{ id: "row-1", cells: { mode: "independent", left: { id: "a", resources: [{ id: "r", product: "aws.ec2" }] } } }]
      }
    }
  };
}

test("an edge attachment's icon is centered exactly ON the scope frame's own border line, half inside/half outside", () => {
  const layoutProfile = load("default.layout-profile.json");
  const content = contentWithScopeAndEdgeAttachments([{ id: "tgw", product: "aws.transit-gateway", label: "Transit gateway", edge: "left" }]);
  const layout = computeLayout(content, layoutProfile, presentation);
  const a = layout.scope.edgeAttachments[0];
  const iconCenterX = a.headerIcon.x + a.headerIcon.width / 2;
  assert.equal(iconCenterX, layout.scope.x, "left-edge attachment's icon must be centered exactly on scope.x");
});

test("a left-edge attachment's label sits to the LEFT of its icon (outward, away from the scope's own content); a right-edge one sits to the RIGHT", () => {
  const layoutProfile = load("default.layout-profile.json");
  const leftContent = contentWithScopeAndEdgeAttachments([{ id: "tgw", product: "aws.transit-gateway", label: "Transit gateway", edge: "left" }]);
  const leftLayout = computeLayout(leftContent, layoutProfile, presentation);
  const leftAttachment = leftLayout.scope.edgeAttachments[0];
  assert.ok(leftAttachment.labelBox.x + leftAttachment.labelBox.width <= leftAttachment.headerIcon.x, "left-edge label must end at or before the icon's own left edge");

  const rightContent = contentWithScopeAndEdgeAttachments([{ id: "tgw", product: "aws.transit-gateway", label: "Transit gateway", edge: "right" }]);
  const rightLayout = computeLayout(rightContent, layoutProfile, presentation);
  const rightAttachment = rightLayout.scope.edgeAttachments[0];
  assert.ok(rightAttachment.labelBox.x >= rightAttachment.headerIcon.x + rightAttachment.headerIcon.width, "right-edge label must start at or after the icon's own right edge");
});

test("multiple edge attachments on the same edge stack vertically without overlapping each other, and never overlap the partition block behind them", () => {
  const layoutProfile = load("default.layout-profile.json");
  const content = contentWithScopeAndEdgeAttachments([
    { id: "tgw", product: "aws.transit-gateway", label: "Transit gateway", edge: "left" },
    { id: "s3gw", product: "aws.s3-gateway", label: "S3 gateway", edge: "left" }
  ]);
  const layout = computeLayout(content, layoutProfile, presentation);
  const svg = renderSVGFromLayout(layout, presentation);
  const scene = observeSVG(svg);
  assert.deepEqual(noOverlap(scene, ["scope-edge-attachment", "partition"]).findings, []);
});

test("a scope with no edgeAttachments authored renders byte-identical to one with an explicit empty array - the feature is fully additive", () => {
  const layoutProfile = load("default.layout-profile.json");
  const withEmpty = computeLayout(contentWithScopeAndEdgeAttachments([]), layoutProfile, presentation);
  const withoutField = computeLayout({ ...contentWithScopeAndEdgeAttachments([]), domain: { ...contentWithScopeAndEdgeAttachments([]).domain, scope: { label: "VPC" } } }, layoutProfile, presentation);
  assert.equal(renderSVGFromLayout(withEmpty, presentation), renderSVGFromLayout(withoutField, presentation));
});
