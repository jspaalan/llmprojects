// Milestone 3, presentation side. Same two-layer approach as
// validate-content.js: schema (ajv) first, then semantic checks that need
// to correlate separate parts of the document (or, for selector-variant
// checking, a content document too) rather than one property in isolation.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import Ajv2020 from "ajv/dist/2020.js";
import { diagnostic } from "../../../shared/diagnostics.ts";
import { collectFinalIds } from "./model-walk.ts";
import { closest } from "../../../shared/suggest.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");

const presentationSchema = JSON.parse(readFileSync(path.join(root, "schemas/presentation-profile.schema.json"), "utf8"));
const ajv = new Ajv2020({ allErrors: true, strict: true, verbose: true });
const validateSchema = ajv.compile(presentationSchema);

function fromAjvError(error) {
  const path = error.instancePath || "/";
  if (error.keyword === "pattern" && path.endsWith("/selector")) {
    return diagnostic("KVD-PRES-INVALID-SELECTOR-SYNTAX", `${path}: "${error.data}" is not a valid selector (element | element.variant | element:state)`, path, { invalidValue: error.data });
  }
  return diagnostic("KVD-PRES-SCHEMA", `${path}: ${error.message}`, path, { invalidValue: error.data });
}

// brief §9's own worked example ("no cascade" - a duplicate selector is an
// error, not a silent override, per hard constraint #7 and CONTRACT.md's
// presentation section).
function checkDuplicateSelectors(doc) {
  const seen = new Map();
  const diagnostics = [];
  (doc.rules ?? []).forEach((rule, i) => {
    if (seen.has(rule.selector)) {
      diagnostics.push(diagnostic(
        "KVD-PRES-DUPLICATE-SELECTOR",
        `selector "${rule.selector}" is targeted by rules[${seen.get(rule.selector)}] and rules[${i}] - v0.1 has no cascade, so this is ambiguous rather than an override`,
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

// The brief's own worked diagnostic (§9) is exactly this check: a
// `crosscut.<variant>` (or `area.<variant>`/`resource.<variant>`) selector
// whose variant doesn't match any id actually present in the content it's
// meant to style. Optional because a presentation profile can be authored
// (and structurally validated) before any content uses it - only pass
// `content` when checking a specific pairing.
export function unknownSelectorVariantDiagnostics(presentationDoc, content) {
  if (!content) return [];
  const idsByKind = { area: new Set(), crosscut: new Set(), resource: new Set() };
  for (const entry of collectFinalIds(content)) {
    const kind = entry.kind === "center-resource" || entry.kind === "outsideLeft" || entry.kind === "outsideRight" ? "resource" : entry.kind;
    if (idsByKind[kind]) idsByKind[kind].add(entry.id.replace(/@(left|right)$/, ""));
  }
  const diagnostics = [];
  (presentationDoc.rules ?? []).forEach((rule, i) => {
    const m = /^(area|crosscut|resource)\.([a-zA-Z][a-zA-Z0-9_-]*)/.exec(rule.selector);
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
