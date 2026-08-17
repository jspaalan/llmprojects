// Reusable by both scripts/generate-golden.mjs and test/*.test.js - not
// under test/ itself (same reason testlib/generators.js in
// paired-partition-map lives outside test/: node's test runner treats
// every file in a directory literally named "test" as a test file).
//
// Demonstrates CONTRACT.md §4's SVG-level composition end to end: renders
// paired-partition-map@0.1's own "VPC-only" reference-a fixture (unmodified
// dialect, unmodified pipeline) to a standalone SVG, then supplies it as
// this dialect's `embeds.vpc` so domain-slices can inline it into the outer
// "AWS Cloud" frame - the first real proof the catalog's composability
// thesis (brief §1) actually works, not just that it's designed to.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { computeLayout as computeVpcLayout } from "../../paired-partition-map/src/layout.ts";
import { renderSVG as renderVpcSVG } from "../../paired-partition-map/src/render-svg.ts";
import { renderSVG as renderDomainSlicesSVG } from "../src/render-svg.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const domainSlicesRoot = path.join(here, "..");
const pairedPartitionMapRoot = path.join(here, "../../paired-partition-map");

function loadJson(root, relativePath) {
  return JSON.parse(readFileSync(path.join(root, relativePath), "utf8"));
}

export function renderComposedReferenceA() {
  const vpcContent = loadJson(pairedPartitionMapRoot, "examples/reference-a-vpc-only.content.json");
  const vpcLayoutProfile = loadJson(pairedPartitionMapRoot, "examples/default.layout-profile.json");
  const vpcPresentation = loadJson(pairedPartitionMapRoot, "examples/aws-light.presentation.json");
  const vpcLayout = computeVpcLayout(vpcContent, vpcLayoutProfile, vpcPresentation);
  const vpcSvg = renderVpcSVG(vpcContent, vpcLayoutProfile, vpcPresentation);

  const outerContent = loadJson(domainSlicesRoot, "examples/reference-a.content.json");
  const outerLayoutProfile = loadJson(domainSlicesRoot, "examples/default.layout-profile.json");
  const outerPresentation = loadJson(domainSlicesRoot, "examples/aws-light.presentation.json");

  const svg = renderDomainSlicesSVG(outerContent, outerLayoutProfile, outerPresentation, {
    embeds: { vpc: { svg: vpcSvg, width: vpcLayout.domain.width, height: vpcLayout.domain.height } }
  });

  return { svg, vpcSvg };
}
