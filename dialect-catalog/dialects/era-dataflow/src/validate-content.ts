// Milestone 3 (v0.1 scope, CONTRACT.md §0): structural (ajv, schemas/
// content.schema.json) + the semantic checks the schema alone can't express
// - `nodes` keys referencing a real node (v0.2: generalized from v0.1's
// humanRoles-only check), and each era's flow graph actually being a DAG
// (CONTRACT.md invariant 7; needed before layout.ts's longest-path
// layering can even run). Follows paired-partition-map/src/
// validate-content.ts's exact diagnostic shape/structure.
//
// `eraNodeIds` itself lives in ./node-ids.ts, not here - this file's own
// ajv dependency (plus the node:fs schema load) must never leak into
// layout.ts/render-svg.ts's RENDER path, which needs the browser-bundlable
// ./embed.ts entry to stay free of both. See browser/README.md.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { Ajv2020 } from "ajv/dist/2020.js";
import { diagnostic } from "../../../../kaavando-components/diagnostics.ts";
import { closest } from "../../../../kaavando-components/suggest.ts";
import { eraNodeIds } from "./node-ids.ts";
import type { ErrorObject } from "ajv";
import type { Diagnostic } from "../../../../kaavando-components/diagnostics.ts";
import type { ContentDoc } from "./content-model.ts";

export interface ValidationResult { valid: boolean; diagnostics: Diagnostic[] }

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const contentSchema = JSON.parse(readFileSync(path.join(root, "schemas/content.schema.json"), "utf8"));

const ajv = new Ajv2020({ allErrors: true, strict: true, verbose: true });
const validateSchema = ajv.compile(contentSchema);

function fromAjvError(error: ErrorObject): Diagnostic {
  const p = error.instancePath || "/";
  switch (error.keyword) {
    case "additionalProperties":
      return diagnostic("EDF-CONTENT-UNKNOWN-PROPERTY", `${p}: unexpected property "${error.params.additionalProperty}"`, p, { invalidValue: error.params.additionalProperty });
    case "required":
      return diagnostic("EDF-CONTENT-MISSING-PROPERTY", `${p}: missing required property "${error.params.missingProperty}"`, p, { suggestion: `add "${error.params.missingProperty}"` });
    case "maxItems":
    case "minItems":
      return diagnostic("EDF-CONTENT-CARDINALITY", `${p}: ${error.message}`, p, { invalidValue: Array.isArray(error.data) ? error.data.length : undefined });
    case "const":
      return diagnostic("EDF-CONTENT-CONST", `${p}: ${error.message}`, p, { invalidValue: error.data, allowedAlternatives: [error.params.allowedValue] });
    default:
      return diagnostic("EDF-CONTENT-SCHEMA", `${p}: ${error.message}`, p, { invalidValue: error.data });
  }
}

function checkNodesMeta(doc: ContentDoc): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  doc.eras.forEach((era, ei) => {
    const validIds = eraNodeIds(era);
    for (const id of Object.keys(era.nodes ?? {})) {
      if (validIds.includes(id)) continue;
      diagnostics.push(diagnostic(
        "EDF-CONTENT-UNKNOWN-NODE-META",
        `era "${era.era}": nodes["${id}"] is metadata for a node that is not any flow's from/to in this era`,
        `/eras/${ei}/nodes/${id}`,
        { invalidValue: id, allowedAlternatives: validIds, suggestion: closest(id, validIds) }
      ));
    }
  });
  return diagnostics;
}

// CONTRACT.md invariant 7: reject a self-loop outright (from === to has no
// defined arrow geometry - §3.7 draws bottom-center-to-top-center of TWO
// distinct node boxes), and reject any cycle via a plain DFS colored
// white/grey/black - layout.ts's longest-path layering (§3.2) is undefined
// on a cyclic graph, so this must be caught before layout ever runs, not
// discovered as an infinite loop or NaN geometry later.
function checkAcyclic(doc: ContentDoc): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  doc.eras.forEach((era, ei) => {
    era.flows.forEach((flow, fi) => {
      if (flow.from === flow.to) {
        diagnostics.push(diagnostic(
          "EDF-CONTENT-SELF-LOOP",
          `era "${era.era}": flow ${fi} has from === to === "${flow.from}" - a node cannot flow to itself`,
          `/eras/${ei}/flows/${fi}`,
          { invalidValue: flow.from }
        ));
      }
    });

    const adjacency = new Map<string, string[]>();
    for (const flow of era.flows) {
      if (!adjacency.has(flow.from)) adjacency.set(flow.from, []);
      adjacency.get(flow.from)!.push(flow.to);
    }
    const color = new Map<string, 0 | 1 | 2>(); // 0=unvisited (implicit), 1=in-progress, 2=done
    const cyclic = new Set<string>();
    const visit = (id: string): void => {
      if (color.get(id) === 2 || cyclic.has(id)) return;
      if (color.get(id) === 1) { cyclic.add(id); return; }
      color.set(id, 1);
      for (const next of adjacency.get(id) ?? []) visit(next);
      color.set(id, 2);
    };
    for (const id of eraNodeIds(era)) visit(id);
    if (cyclic.size > 0) {
      diagnostics.push(diagnostic(
        "EDF-CONTENT-CYCLE",
        `era "${era.era}": flows form a cycle involving ${[...cyclic].map(id => `"${id}"`).join(", ")} - era-dataflow requires a DAG (CONTRACT.md invariant 7)`,
        `/eras/${ei}/flows`,
        { invalidValue: [...cyclic] }
      ));
    }
  });
  return diagnostics;
}

export function validateContent(doc: ContentDoc): ValidationResult {
  const diagnostics: Diagnostic[] = [];
  if (!validateSchema(doc)) diagnostics.push(...(validateSchema.errors ?? []).map(fromAjvError));

  // As in paired-partition-map: semantic checks assume a structurally
  // valid document, since they index into eras/flows the schema already
  // guarantees exist in the right shape.
  if (diagnostics.length === 0) {
    diagnostics.push(...checkNodesMeta(doc));
    diagnostics.push(...checkAcyclic(doc));
  }

  return { valid: diagnostics.length === 0, diagnostics };
}
