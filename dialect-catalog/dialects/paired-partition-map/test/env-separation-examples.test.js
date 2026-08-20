// Two example content files added for the azure-cloud-infrastructure
// dialect's own sibling work (see that dialect's CONTRACT.md References
// section): the PROD/TEST environment-separation comparison is reproduced
// with THIS dialect instead of a new one, since comparing two structurally
// mirrored things side by side is exactly what paired-partition-map is
// for. No new schema/layout/render code - just two content files, a small
// dedicated presentation profile (env-separation.presentation.json, since
// aws-light.presentation.json has no "scope" rule and would render the
// subscription-per-environment variant's own outer subscription boxes
// invisibly), and one new registry entry (azure.resource-group) in
// known-products.json.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { validateContent } from "../src/validate-content.ts";
import { renderSVG } from "../src/render-svg.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const dir = path.join(root, "examples");

const layoutProfile = JSON.parse(readFileSync(path.join(dir, "default.layout-profile.json"), "utf8"));
const presentation = JSON.parse(readFileSync(path.join(dir, "env-separation.presentation.json"), "utf8"));

for (const name of ["env-separation-subscription-per-env", "env-separation-shared-subscription"]) {
  const content = JSON.parse(readFileSync(path.join(dir, `${name}.content.json`), "utf8"));

  test(`${name}.content.json is valid`, () => {
    const result = validateContent(content);
    assert.equal(result.valid, true, JSON.stringify(result.diagnostics, null, 2));
  });

  test(`${name}.content.json renders to well-formed SVG`, () => {
    const svg = renderSVG(content, layoutProfile, presentation);
    assert.match(svg, /^<svg/);
    assert.match(svg, /<\/svg>\s*$/);
  });
}

test("subscription-per-environment: both subscription areas render their own distinct label", () => {
  const content = JSON.parse(readFileSync(path.join(dir, "env-separation-subscription-per-env.content.json"), "utf8"));
  const svg = renderSVG(content, layoutProfile, presentation);
  assert.match(svg, /myllyai-prod/);
  assert.match(svg, /myllyai-test/);
});

test("shared-subscription: the domain scope renders one shared subscription label", () => {
  const content = JSON.parse(readFileSync(path.join(dir, "env-separation-shared-subscription.content.json"), "utf8"));
  const svg = renderSVG(content, layoutProfile, presentation);
  assert.match(svg, /Azure subscription: myllyai</);
});
