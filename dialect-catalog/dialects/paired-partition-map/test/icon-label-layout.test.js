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
import { computeLayout, flatten } from "../src/layout.js";
import { renderSVGFromLayout } from "../src/render-svg.js";
import { observeSVG, findOverlaps } from "../src/svg-observer.js";
import { noOverlap } from "../src/predicates.js";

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
  const layoutProfile = load("default.layout-profile.json"); // area: "inline"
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
  const layoutProfile = load("default.layout-profile.json"); // resourceTextAlign: "center", iconLabelLayout.area: "inline"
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

// Second feedback round: iconLabelLayout.outsideResource ("inline" - a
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

test("outsideResource: \"stacked\" (the schema default) keeps renderResource's original icon-fills-the-box rendering - no headerIcon on the box", () => {
  const layoutProfile = load("default.layout-profile.json");
  const stackedProfile = { ...layoutProfile, iconLabelLayout: { ...layoutProfile.iconLabelLayout, outsideResource: "stacked" } };
  const content = contentWithOutsideRight([{ id: "waf", product: "aws.waf", label: "AWS WAF" }]);
  const layout = computeLayout(content, stackedProfile, presentation);
  assert.equal(layout.outsideRight[0].headerIcon, undefined);
});

test("outsideResource: \"inline\" (this dialect's own default) gives each item a headerIcon distinct from its label, and every icon shares the same x when outsideStackAlign is \"center\" regardless of label width", () => {
  const layoutProfile = load("default.layout-profile.json"); // outsideResource: "inline", outsideStackAlign: "center"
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
