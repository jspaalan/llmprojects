// Milestone 3, presentation side. Same two-layer approach as
// validate-content.js: schema (ajv) first, then semantic checks that need
// to correlate separate parts of the document (or, for selector-variant
// checking, a content document too) rather than one property in isolation.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { Ajv2020 } from "ajv/dist/2020.js";
import { diagnostic } from "../../../../kaavando-components/diagnostics.ts";
import { collectFinalIds } from "./model-walk.ts";
import { closest } from "../../../../kaavando-components/suggest.ts";
import type { ErrorObject } from "ajv";
import type { Diagnostic } from "../../../../kaavando-components/diagnostics.ts";
import type { ContentDoc } from "./content-model.ts";

// presentation-profile.schema.json's own shape is only PARTLY modeled here -
// collectTokenRefs below recurses into arbitrary nested objects looking for
// `{token: "..."}` refs, so `typography`/a rule's `properties` are
// deliberately left as loosely-typed as the schema itself allows, rather
// than re-declared as a closed shape this file would then have to keep in
// sync with presentation-profile.schema.json by hand.
export interface PresentationRuleDoc { selector: string; properties?: Record<string, unknown> }
export interface PresentationProfileDoc { tokens?: Record<string, string>; typography?: Record<string, unknown>; rules?: PresentationRuleDoc[] }
export interface ValidationResult { valid: boolean; diagnostics: Diagnostic[] }

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");

const presentationSchema = JSON.parse(readFileSync(path.join(root, "schemas/presentation-profile.schema.json"), "utf8"));
const ajv = new Ajv2020({ allErrors: true, strict: true, verbose: true });
const validateSchema = ajv.compile(presentationSchema);

function fromAjvError(error: ErrorObject): Diagnostic {
  const path = error.instancePath || "/";
  if (error.keyword === "pattern" && path.endsWith("/selector")) {
    return diagnostic("KVD-PRES-INVALID-SELECTOR-SYNTAX", `${path}: "${error.data}" is not a valid selector (element | element.variant | element:state)`, path, { invalidValue: error.data });
  }
  return diagnostic("KVD-PRES-SCHEMA", `${path}: ${error.message}`, path, { invalidValue: error.data });
}

// brief §9's own worked example ("no cascade" - a duplicate selector is an
// error, not a silent override, per hard constraint #7 and CONTRACT.md's
// presentation section).
function checkDuplicateSelectors(doc: PresentationProfileDoc): Diagnostic[] {
  const seen = new Map<string, number>();
  const diagnostics: Diagnostic[] = [];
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

interface TokenRefEntry { token: string; path: string }

function collectTokenRefs(doc: PresentationProfileDoc): TokenRefEntry[] {
  const refs: TokenRefEntry[] = [];
  const visit = (value: unknown, p: string): void => {
    if (value && typeof value === "object") {
      const obj = value as Record<string, unknown>;
      if (typeof obj.token === "string" && Object.keys(obj).length === 1) refs.push({ token: obj.token, path: p });
      else for (const [k, v] of Object.entries(obj)) visit(v, `${p}/${k}`);
    }
  };
  visit(doc.typography, "/typography");
  (doc.rules ?? []).forEach((rule, i) => visit(rule.properties, `/rules/${i}/properties`));
  return refs;
}

function checkTokenReferences(doc: PresentationProfileDoc): Diagnostic[] {
  const known = new Set(Object.keys(doc.tokens ?? {}));
  const diagnostics: Diagnostic[] = [];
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
export function unknownSelectorVariantDiagnostics(presentationDoc: PresentationProfileDoc, content: ContentDoc | null | undefined): Diagnostic[] {
  if (!content) return [];
  const idsByKind: Record<string, Set<string>> = { area: new Set(), crosscut: new Set(), resource: new Set() };
  for (const entry of collectFinalIds(content)) {
    const kind = entry.kind === "center-resource" || entry.kind === "outsideLeft" || entry.kind === "outsideRight" ? "resource" : entry.kind;
    if (idsByKind[kind]) idsByKind[kind].add(entry.id.replace(/@(left|right)$/, ""));
  }
  const diagnostics: Diagnostic[] = [];
  (presentationDoc.rules ?? []).forEach((rule, i) => {
    const m = /^(area|crosscut|resource)\.([a-zA-Z][a-zA-Z0-9_-]*)/.exec(rule.selector);
    if (!m) return;
    const [, elementKind, variant] = m as unknown as [string, string, string];
    if (idsByKind[elementKind]!.has(variant)) return;
    const alternatives = [...idsByKind[elementKind]!].sort();
    diagnostics.push(diagnostic(
      "KVD-PRES-UNKNOWN-SELECTOR-VARIANT",
      `${elementKind}.${variant}: no such ${elementKind} in the given content`,
      `/rules/${i}/selector`,
      { invalidValue: `${elementKind}.${variant}`, allowedAlternatives: alternatives.map(a => `${elementKind}.${a}`), suggestion: closest(variant, alternatives) }
    ));
  });
  return diagnostics;
}

export function validatePresentation(doc: PresentationProfileDoc, { content }: { content?: ContentDoc | null } = {}): ValidationResult {
  const diagnostics: Diagnostic[] = [];
  if (!validateSchema(doc)) diagnostics.push(...(validateSchema.errors ?? []).map(fromAjvError));

  if (diagnostics.length === 0) {
    diagnostics.push(...checkDuplicateSelectors(doc));
    diagnostics.push(...checkTokenReferences(doc));
    diagnostics.push(...unknownSelectorVariantDiagnostics(doc, content));
  }

  return { valid: diagnostics.length === 0, diagnostics };
}
