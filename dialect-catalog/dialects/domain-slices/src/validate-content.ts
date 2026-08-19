// Milestone 3 (same "validator before renderer" process as
// paired-partition-map). Much smaller than that dialect's validator: no
// crosscut-membership resolution (nothing here plays that role), no
// mirroring-suffix collisions (no `cell each` equivalent) - just schema,
// duplicate ids, and product->asset mapping.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { Ajv2020 } from "ajv/dist/2020.js";
import { diagnostic } from "../../../../kaavando-components/diagnostics.ts";
import { closest } from "../../../../kaavando-components/suggest.ts";
import { collectFinalIds, collectResources } from "./model-walk.ts";
import type { ErrorObject } from "ajv";
import type { Diagnostic } from "../../../../kaavando-components/diagnostics.ts";
import type { ContentDoc } from "./content-model.ts";

export interface ValidationResult { valid: boolean; diagnostics: Diagnostic[] }

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");

const contentSchema = JSON.parse(readFileSync(path.join(root, "schemas/content.schema.json"), "utf8"));
const knownProducts: Set<string> = new Set(JSON.parse(readFileSync(path.join(root, "assets/known-products.json"), "utf8")).products);

const ajv = new Ajv2020({ allErrors: true, strict: true, verbose: true });
const validateSchema = ajv.compile(contentSchema);

// Same mapping strategy as paired-partition-map/src/validate-content.ts's
// fromAjvError - see that file's own comment for why it's deliberately
// narrow.
function fromAjvError(error: ErrorObject): Diagnostic {
  const path = error.instancePath || "/";
  switch (error.keyword) {
    case "additionalProperties":
      return diagnostic("KVD-CONTENT-UNKNOWN-PROPERTY", `${path}: unexpected property "${error.params.additionalProperty}"`, path, {
        invalidValue: error.params.additionalProperty
      });
    case "required":
      return diagnostic("KVD-CONTENT-MISSING-PROPERTY", `${path}: missing required property "${error.params.missingProperty}"`, path, {
        invalidValue: null,
        suggestion: `add "${error.params.missingProperty}"`
      });
    case "maxItems":
    case "minItems":
      return diagnostic("KVD-CONTENT-CARDINALITY", `${path}: ${error.message}`, path, { invalidValue: Array.isArray(error.data) ? error.data.length : undefined });
    case "pattern":
      return diagnostic("KVD-CONTENT-PATTERN", `${path}: "${error.data}" does not match the required format (${error.params.pattern})`, path, {
        invalidValue: error.data
      });
    case "const":
      return diagnostic("KVD-CONTENT-CONST", `${path}: ${error.message}`, path, {
        invalidValue: error.data,
        allowedAlternatives: [error.params.allowedValue]
      });
    default:
      return diagnostic("KVD-CONTENT-SCHEMA", `${path}: ${error.message}`, path, { invalidValue: error.data });
  }
}

function checkDuplicateIds(doc: ContentDoc): Diagnostic[] {
  const byId = new Map<string, { id: string; kind: string; path: string }[]>();
  for (const entry of collectFinalIds(doc)) {
    if (!byId.has(entry.id)) byId.set(entry.id, []);
    byId.get(entry.id)!.push(entry);
  }
  const diagnostics: Diagnostic[] = [];
  for (const [id, entries] of byId) {
    if (entries.length < 2) continue;
    for (const entry of entries) {
      diagnostics.push(diagnostic(
        "KVD-CONTENT-DUPLICATE-ID",
        `id "${id}" is used ${entries.length} times (${entries.map(e => e.kind).join(", ")}) - every element needs a unique id`,
        entry.path,
        { invalidValue: id }
      ));
    }
  }
  return diagnostics;
}

function checkProductMappings(doc: ContentDoc): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  for (const { resource, path: p } of collectResources(doc)) {
    if (!resource.product || knownProducts.has(resource.product)) continue;
    const alternatives = [...knownProducts].sort();
    const label = "id" in resource && resource.id ? `resource "${resource.id}"` : "domain icon";
    diagnostics.push(diagnostic(
      "KVD-CONTENT-UNMAPPED-PRODUCT",
      `product "${resource.product}" (${label}) has no known asset mapping`,
      `${p}/product`,
      { invalidValue: resource.product, allowedAlternatives: alternatives, suggestion: closest(resource.product, alternatives) }
    ));
  }
  return diagnostics;
}

// CONTRACT.md §2.7: whether an `embedded` slice's `ref` actually resolves
// to something is a render-time concern (render-svg.js's own `embeds`
// map), deliberately NOT checked here - content validity and render-time
// resolvability are different questions, same as an external file
// reference being syntactically well-formed vs. actually existing on disk.

export function validateContent(doc: ContentDoc): ValidationResult {
  const diagnostics: Diagnostic[] = [];
  if (!validateSchema(doc)) diagnostics.push(...(validateSchema.errors ?? []).map(fromAjvError));

  if (diagnostics.length === 0) {
    diagnostics.push(...checkDuplicateIds(doc));
    diagnostics.push(...checkProductMappings(doc));
  }

  return { valid: diagnostics.length === 0, diagnostics };
}
