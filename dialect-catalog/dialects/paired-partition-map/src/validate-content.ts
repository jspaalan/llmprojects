// Milestone 3: the validator, built before any renderer exists (doc/spec/
// llm_generated_diagram_dsl_system_brief.md, "Milestone 3: build the
// validator before the renderer"). Two layers:
//
// 1. Structural (schemas/content.schema.json via ajv) - catches shape
//    violations: wrong types, unknown properties, cardinality (row count,
//    outside-stack count), enum values (crosscut bounds), pattern mismatches
//    (product id format).
// 2. Semantic (this file, not expressible in plain JSON Schema because it
//    requires correlating separate parts of the document): duplicate final
//    ids, crosscut member resolution against what's actually authored in
//    that row, and product->asset mapping against assets/known-products.json.
//
// Every diagnostic follows src/diagnostics.js's shape. See TRACEABILITY.md
// for which content each check enforces and why.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { Ajv2020 } from "ajv/dist/2020.js";
import { diagnostic } from "../../../../kaavando-components/diagnostics.ts";
import { collectRows, authoredIdsInRow, collectFinalIds, collectResources } from "./model-walk.ts";
import { closest } from "../../../../kaavando-components/suggest.ts";
import type { ErrorObject } from "ajv";
import type { Diagnostic } from "../../../../kaavando-components/diagnostics.ts";
import type { ContentDoc } from "./content-model.ts";

export interface ValidationResult { valid: boolean; diagnostics: Diagnostic[] }

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");

const contentSchema = JSON.parse(readFileSync(path.join(root, "schemas/content.schema.json"), "utf8"));
const knownProducts: Set<string> = new Set(JSON.parse(readFileSync(path.join(root, "assets/known-products.json"), "utf8")).products);

// strictRequired disabled - see test/content-schema.test.js's comment: a
// false positive for content.schema.json's "at least one of left/right"
// anyOf pattern, not a real looseness in the schema.
const ajv = new Ajv2020({ allErrors: true, strict: true, strictRequired: false, verbose: true });
const validateSchema = ajv.compile(contentSchema);

// Maps one ajv error into our diagnostic shape. Deliberately narrow: only
// the keywords content.schema.json actually uses get a specific code with
// allowed-alternatives/suggestion; anything else (e.g. a nested oneOf
// branch's own internal errors, which ajv reports verbosely) falls back to
// a generic code. Known limitation, recorded rather than silently
// papered over: a `cells` oneOf mismatch reports which branch's
// sub-schema failed, not a single crisp "you used the wrong mode" message -
// good enough for v0.1, worth revisiting if real use shows it's not.
function fromAjvError(error: ErrorObject): Diagnostic {
  const path = error.instancePath || "/";
  switch (error.keyword) {
    case "enum":
      return diagnostic("KVD-CONTENT-ENUM", `${path}: ${error.message}`, path, {
        invalidValue: error.data,
        allowedAlternatives: error.params.allowedValues,
        suggestion: closest(String(error.data), error.params.allowedValues)
      });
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
        `id "${id}" is used ${entries.length} times (${entries.map(e => e.kind).join(", ")}) - every rendered element needs a unique id, including after cell-each mirroring derives "@left"/"@right" instances (see TRACEABILITY.md)`,
        entry.path,
        { invalidValue: id }
      ));
    }
  }
  return diagnostics;
}

function checkCrosscutMembers(doc: ContentDoc): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  for (const rowEntry of collectRows(doc)) {
    const validIds = [...authoredIdsInRow(rowEntry)].sort();
    (rowEntry.row.crosscuts ?? []).forEach((crosscut, ci) => {
      (crosscut.members ?? []).forEach((member, mi) => {
        if (validIds.includes(member)) return;
        diagnostics.push(diagnostic(
          "KVD-CONTENT-UNKNOWN-MEMBER",
          `crosscut "${crosscut.id}" references member "${member}", which is not authored in row "${rowEntry.row.id}"`,
          `${rowEntry.path}/crosscuts/${ci}/members/${mi}`,
          { invalidValue: member, allowedAlternatives: validIds, suggestion: closest(member, validIds) }
        ));
      });
    });
  }
  return diagnostics;
}

function checkProductMappings(doc: ContentDoc): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  for (const { resource, path: p } of collectResources(doc)) {
    if (!resource.product || knownProducts.has(resource.product)) continue;
    const alternatives = [...knownProducts].sort();
    diagnostics.push(diagnostic(
      "KVD-CONTENT-UNMAPPED-PRODUCT",
      `product "${resource.product}" (resource "${resource.id}") has no known asset mapping`,
      `${p}/product`,
      { invalidValue: resource.product, allowedAlternatives: alternatives, suggestion: closest(resource.product, alternatives) }
    ));
  }
  return diagnostics;
}

// Canvas infeasibility (brief Milestone 3's checklist) is deliberately NOT
// checked here: CONTRACT.md §6 records the designer's explicit decision
// that v0.1 declares no maximum canvas size, so there is nothing yet to be
// infeasible against. Revisit together if/when that decision changes.
//
// "Invalid partition references" (also on the brief's checklist) doesn't
// apply to this dialect's fixed two-partition model: `left`/`right` are
// schema-fixed object keys, not a name a document references elsewhere, so
// there is no dangling-reference case to construct - noted here rather than
// silently omitted.

export function validateContent(doc: ContentDoc): ValidationResult {
  const diagnostics: Diagnostic[] = [];
  if (!validateSchema(doc)) diagnostics.push(...(validateSchema.errors ?? []).map(fromAjvError));

  // Semantic checks assume a structurally valid document (they index into
  // arrays/objects the schema already guarantees exist in the right shape);
  // running them against a structurally invalid one would mostly just
  // produce confusing secondary errors on top of the real ones.
  if (diagnostics.length === 0) {
    diagnostics.push(...checkDuplicateIds(doc));
    diagnostics.push(...checkCrosscutMembers(doc));
    diagnostics.push(...checkProductMappings(doc));
  }

  return { valid: diagnostics.length === 0, diagnostics };
}
