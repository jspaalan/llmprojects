// Milestone 3, presentation side - same two-layer approach as
// paired-partition-map/src/validate-presentation.ts (that file's own
// header explains the reasoning); this dialect's selector vocabulary is
// just `domain | resource`, so selector-variant checking is simpler: only
// `resource.<id>` variants are ever meaningful - `domain` has no variant at
// all (exactly one domain per document, never addressed by id), so a
// `domain.<anything>` selector is always unknown.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { Ajv2020 } from "ajv/dist/2020.js";
import { diagnostic } from "../../../../kaavando-components/diagnostics.ts";
import { closest } from "../../../../kaavando-components/suggest.ts";
import { collectFinalIds } from "./model-walk.ts";
import type { ErrorObject } from "ajv";
import type { Diagnostic } from "../../../../kaavando-components/diagnostics.ts";
import type { ContentDoc } from "./content-model.ts";

// Same reasoning as paired-partition-map/src/validate-presentation.ts's
// own PresentationProfileDoc - loosely typed on purpose, see that file.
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
    return diagnostic("KVD-PRES-INVALID-SELECTOR-SYNTAX", `${path}: "${error.data}" is not a valid selector (domain | resource | resource.<id>)`, path, { invalidValue: error.data });
  }
  return diagnostic("KVD-PRES-SCHEMA", `${path}: ${error.message}`, path, { invalidValue: error.data });
}

function checkDuplicateSelectors(doc: PresentationProfileDoc): Diagnostic[] {
  const seen = new Map<string, number>();
  const diagnostics: Diagnostic[] = [];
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

export function unknownSelectorVariantDiagnostics(presentationDoc: PresentationProfileDoc, content: ContentDoc | null | undefined): Diagnostic[] {
  if (!content) return [];
  const resourceIds = new Set(collectFinalIds(content).filter(e => e.kind === "resource").map(e => e.id));
  const idsByKind: Record<string, Set<string>> = { domain: new Set(), resource: resourceIds };
  const diagnostics: Diagnostic[] = [];
  (presentationDoc.rules ?? []).forEach((rule, i) => {
    const m = /^(domain|resource)\.([a-zA-Z][a-zA-Z0-9_-]*)/.exec(rule.selector);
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
