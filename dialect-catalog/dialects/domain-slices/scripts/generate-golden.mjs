// Regenerates test/golden/reference-a.svg (the composed reproduction) -
// deliberately outside test/ (see testlib/compose-reference-a.js's own
// header for why). Run manually: `node scripts/generate-golden.mjs` from
// this dialect's directory, or `npm run golden:update:domain-slices` from
// dialect-catalog/. Same review discipline as paired-partition-map's own
// scripts/generate-golden.mjs: never approve a regenerated golden without
// rasterizing and looking first.
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { renderComposedReferenceA } from "../testlib/compose-reference-a.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");

const { svg } = renderComposedReferenceA();
writeFileSync(path.join(root, "test/golden/reference-a.svg"), svg);
console.log("wrote test/golden/reference-a.svg");
