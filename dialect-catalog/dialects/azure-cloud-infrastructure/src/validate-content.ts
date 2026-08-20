// Milestone 3: structural (ajv, schemas/content.schema.json) + the semantic
// checks the schema alone can't express - global id uniqueness (invariant
// 2), every AccessPath.target resolving to a real id (invariant 9), and
// every Resource.product resolving against assets/known-azure-products.json
// (invariant 4) - paired-partition-map's own `checkProductMappings`
// precedent, copied directly. Follows era-dataflow/paired-partition-map's
// own diagnostic shape/structure exactly.
//
// `collectContainerTree`/`collectActorIds` live in ./node-ids.ts, not here
// - this file's own ajv dependency (plus the node:fs schema/registry load)
// must never leak into layout.ts/render-svg.ts's RENDER path (no browser-
// bundlable entry point this round - see CONTRACT.md §0.2 - but keeping
// the same split as every other dialect costs nothing and keeps the door
// open).
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { Ajv2020 } from "ajv/dist/2020.js";
import { diagnostic } from "../../../../kaavando-components/diagnostics.ts";
import { closest } from "../../../../kaavando-components/suggest.ts";
import { collectContainerTree, collectActorIds } from "./node-ids.ts";
import { isResource } from "./content-model.ts";
import type { ErrorObject } from "ajv";
import type { Diagnostic } from "../../../../kaavando-components/diagnostics.ts";
import type { ContentDoc } from "./content-model.ts";

export interface ValidationResult { valid: boolean; diagnostics: Diagnostic[] }

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const contentSchema = JSON.parse(readFileSync(path.join(root, "schemas/content.schema.json"), "utf8"));
const knownProducts: Set<string> = new Set(Object.keys(JSON.parse(readFileSync(path.join(root, "assets/known-azure-products.json"), "utf8")).products));

const ajv = new Ajv2020({ allErrors: true, strict: true, verbose: true });
const validateSchema = ajv.compile(contentSchema);

function fromAjvError(error: ErrorObject): Diagnostic {
  const p = error.instancePath || "/";
  switch (error.keyword) {
    case "additionalProperties":
      return diagnostic("ACI-CONTENT-UNKNOWN-PROPERTY", `${p}: unexpected property "${error.params.additionalProperty}"`, p, { invalidValue: error.params.additionalProperty });
    case "required":
      return diagnostic("ACI-CONTENT-MISSING-PROPERTY", `${p}: missing required property "${error.params.missingProperty}"`, p, { suggestion: `add "${error.params.missingProperty}"` });
    case "maxItems":
    case "minItems":
      return diagnostic("ACI-CONTENT-CARDINALITY", `${p}: ${error.message}`, p, { invalidValue: Array.isArray(error.data) ? error.data.length : undefined });
    case "const":
      return diagnostic("ACI-CONTENT-CONST", `${p}: ${error.message}`, p, { invalidValue: error.data, allowedAlternatives: [error.params.allowedValue] });
    case "oneOf":
      return diagnostic("ACI-CONTENT-AMBIGUOUS-NODE", `${p}: does not match exactly one of Container or Resource - a Container needs kind+children, a Resource needs product, never both`, p, { invalidValue: error.data });
    default:
      return diagnostic("ACI-CONTENT-SCHEMA", `${p}: ${error.message}`, p, { invalidValue: error.data });
  }
}

// Invariant 2: containers, resources, and actors all share one id space.
function checkUniqueIds(doc: ContentDoc): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  const seen = new Map<string, number>();
  const allIds = [...collectContainerTree(doc).map(e => e.id), ...collectActorIds(doc)];
  for (const id of allIds) seen.set(id, (seen.get(id) ?? 0) + 1);
  for (const [id, count] of seen) {
    if (count > 1) {
      diagnostics.push(diagnostic(
        "ACI-CONTENT-DUPLICATE-ID",
        `id "${id}" is used ${count} times - every container/resource/actor id must be unique across the whole document`,
        "/",
        { invalidValue: id }
      ));
    }
  }
  return diagnostics;
}

// Invariant 9: every AccessPath.target must name a real container or
// resource id somewhere in the tree (actors cannot target other actors -
// an access path always points INTO the cloud, never actor-to-actor).
function checkAccessPathTargets(doc: ContentDoc): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  const validTargets = collectContainerTree(doc).map(e => e.id);
  (doc.actors ?? []).forEach((actor, ai) => {
    actor.accessPaths.forEach((path_, pi) => {
      if (validTargets.includes(path_.target)) return;
      diagnostics.push(diagnostic(
        "ACI-CONTENT-UNKNOWN-ACCESS-PATH-TARGET",
        `actor "${actor.label}": accessPaths[${pi}].target "${path_.target}" is not any container/resource id in this document`,
        `/actors/${ai}/accessPaths/${pi}/target`,
        { invalidValue: path_.target, allowedAlternatives: validTargets, suggestion: closest(path_.target, validTargets) }
      ));
    });
  });
  return diagnostics;
}

// Invariant 4: every Resource.product must resolve against
// assets/known-azure-products.json - mirrors paired-partition-map/src/
// validate-content.ts's own checkProductMappings exactly.
function checkProductMappings(doc: ContentDoc): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  const knownList = [...knownProducts];
  for (const { id, node } of collectContainerTree(doc)) {
    if (!isResource(node)) continue;
    if (knownProducts.has(node.product)) continue;
    diagnostics.push(diagnostic(
      "ACI-CONTENT-UNMAPPED-PRODUCT",
      `resource "${id}": product "${node.product}" is not in assets/known-azure-products.json`,
      `/`,
      { invalidValue: node.product, allowedAlternatives: knownList, suggestion: closest(node.product, knownList) }
    ));
  }
  return diagnostics;
}

export function validateContent(doc: ContentDoc): ValidationResult {
  const diagnostics: Diagnostic[] = [];
  if (!validateSchema(doc)) diagnostics.push(...(validateSchema.errors ?? []).map(fromAjvError));

  // As in every other dialect: semantic checks assume a structurally valid
  // document, since they index into containers/actors the schema already
  // guarantees exist in the right shape.
  if (diagnostics.length === 0) {
    diagnostics.push(...checkUniqueIds(doc));
    diagnostics.push(...checkAccessPathTargets(doc));
    diagnostics.push(...checkProductMappings(doc));
  }

  return { valid: diagnostics.length === 0, diagnostics };
}
