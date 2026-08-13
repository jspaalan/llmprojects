// Milestone 3, presentation side - same two-layer approach as
// paired-partition-map/src/validate-presentation.js (that file's own
// header explains the reasoning); this dialect's selector vocabulary is
// just `domain | resource`, so selector-variant checking is simpler: only
// `resource.<id>` variants are ever meaningful - `domain` has no variant at
// all (exactly one domain per document, never addressed by id), so a
// `domain.<anything>` selector is always unknown.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import Ajv2020 from "ajv/dist/2020.js";
import { diagnostic } from "../../../shared/diagnostics.js";
import { closest } from "../../../shared/suggest.js";
import { collectFinalIds } from "./model-walk.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");

const presentationSchema = JSON.parse(readFileSync(path.join(root, "schemas/presentation-profile.schema.json"), "utf8"));
const ajv = new Ajv2020({ allErrors: true, strict: true, verbose: true });
const validateSchema = ajv.compile(presentationSchema);

function fromAjvError(error) {
  const path = error.instancePath || "/";
  if (error.keyword === "pattern" && path.endsWith("/selector")) {
    return diagnostic("KVD-PRES-INVALID-SELECTOR-SYNTAX", `${path}: "${error.data}" is not a valid selector (domain | resource | resource.<id>)`, path, { invalidValue: error.data });
  }
  return diagnostic("KVD-PRES-SCHEMA", `${path}: ${error.message}`, path, { invalidValue: error.data });
}

function checkDuplicateSelectors(doc) {
  const seen = new Map();
  const diagnostics = [];
  (doc.rules ?? []).forEach((rule, i) => {
    if (seen.has(rule.selector)) {
      diagnostics.push(diagnostic(
        "KVD-PRES-DUPLICATE-SELECTOR",
        `selector "${rule.selector}" is targeted by rules[${seen.get(rule.selector)}] and rules[${i}] - v0.1 has no cascade`,
        `/rules/${i}/selector`,
        { invalidValue: rule.selector }
      ));
    } else {
      seen.set(rule.selector, i);
    }
  });
  return diagnostics;
}

function collectTokenRefs(doc) {
  const refs = [];
  const visit = (value, p) => {
    if (value && typeof value === "object") {
      if (typeof value.token === "string" && Object.keys(value).length === 1) refs.push({ token: value.token, path: p });
      else for (const [k, v] of Object.entries(value)) visit(v, `${p}/${k}`);
    }
  };
  visit(doc.typography, "/typography");
  (doc.rules ?? []).forEach((rule, i) => visit(rule.properties, `/rules/${i}/properties`));
  return refs;
}

function checkTokenReferences(doc) {
  const known = new Set(Object.keys(doc.tokens ?? {}));
  const diagnostics = [];
  for (const { token, path: p } of collectTokenRefs(doc)) {
    if (known.has(token)) continue;
    const alternatives = [...known].sort();
    diagnostics.push(diagnostic(
      "KVD-PRES-UNKNOWN-TOKEN",
      `${p}: token "${token}" is not declared in "tokens"`,
      p,
      { invalidValue: token, allowedAlternatives: alternatives, suggestion: closest(token, alternatives) }
    ));
  }
  return diagnostics;
}

export function unknownSelectorVariantDiagnostics(presentationDoc, content) {
  if (!content) return [];
  const resourceIds = new Set(collectFinalIds(content).filter(e => e.kind === "resource").map(e => e.id));
  const idsByKind = { domain: new Set(), resource: resourceIds };
  const diagnostics = [];
  (presentationDoc.rules ?? []).forEach((rule, i) => {
    const m = /^(domain|resource)\.([a-zA-Z][a-zA-Z0-9_-]*)/.exec(rule.selector);
    if (!m) return;
    const [, elementKind, variant] = m;
    if (idsByKind[elementKind].has(variant)) return;
    const alternatives = [...idsByKind[elementKind]].sort();
    diagnostics.push(diagnostic(
      "KVD-PRES-UNKNOWN-SELECTOR-VARIANT",
      `${elementKind}.${variant}: no such ${elementKind} in the given content`,
      `/rules/${i}/selector`,
      { invalidValue: `${elementKind}.${variant}`, allowedAlternatives: alternatives.map(a => `${elementKind}.${a}`), suggestion: closest(variant, alternatives) }
    ));
  });
  return diagnostics;
}

export function validatePresentation(doc, { content } = {}) {
  const diagnostics = [];
  if (!validateSchema(doc)) diagnostics.push(...validateSchema.errors.map(fromAjvError));

  if (diagnostics.length === 0) {
    diagnostics.push(...checkDuplicateSelectors(doc));
    diagnostics.push(...checkTokenReferences(doc));
    diagnostics.push(...unknownSelectorVariantDiagnostics(doc, content));
  }

  return { valid: diagnostics.length === 0, diagnostics };
}
