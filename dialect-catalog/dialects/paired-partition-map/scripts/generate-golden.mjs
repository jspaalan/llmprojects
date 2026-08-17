// Milestone 8: (re)generates the pinned SVG golden files under test/golden/.
// Deliberately lives OUTSIDE test/ - node's test runner treats every .js/
// .mjs file inside a directory literally named "test" as a test file, and
// this script has no test() calls, so it would otherwise "pass" trivially
// while silently rewriting the golden files as a side effect of every
// `npm test` run (a real bug caught the first time this ran - see
// golden.test.js's own history).
//
// Run manually (`node scripts/generate-golden.mjs` from this dialect's
// directory, or `npm run golden:update` from dialect-catalog/) - never as
// part of `npm test`. See golden.test.js's header for the review procedure
// this deliberately does NOT automate (brief: "Do not approve a golden
// merely because it was newly generated; changes require review of both
// geometric test results and the visual diff").
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { renderSVG } from "../src/render-svg.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const load = name => JSON.parse(readFileSync(path.join(root, "examples", name), "utf8"));

const layoutProfile = load("default.layout-profile.json");
const presentation = load("aws-light.presentation.json");

for (const name of ["reference-a", "reference-b", "asymmetric-row"]) {
  const svg = renderSVG(load(`${name}.content.json`), layoutProfile, presentation);
  writeFileSync(path.join(root, "test", "golden", `${name}.svg`), svg);
  console.log(`wrote test/golden/${name}.svg`);
}
