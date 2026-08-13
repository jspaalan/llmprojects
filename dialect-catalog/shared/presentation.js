// Milestone 5: the closed presentation subset (brief "Milestone 5:
// implement the closed presentation subset"). schemas/presentation-profile.
// schema.json (Milestone 2) and validate-presentation.js (Milestone 3)
// already enforce the closed selector vocabulary, finite per-element
// property set, explicit units, and no-cascade/no-duplicate-selector rules.
// What's still missing is the actual style RESOLUTION step (turning a
// presentation profile + an element's kind/variant into concrete computed
// properties) and the metric/paint split the brief's exit criterion is
// stated in terms of: "two paint profiles with identical metrics produce
// identical geometry hashes, while a metric change causes explicit
// remeasurement."
import { createHash } from "node:crypto";

// v0.1's closed property vocabulary (presentation-profile.schema.json's
// `rule.properties`), tagged per brief §7 - metric-affecting properties
// change measured layout (see measure.js's use of iconSize/typography.size);
// paint-only properties never do.
export const METRIC_PROPERTIES = ["borderWidth", "iconSize"];
export const PAINT_PROPERTIES = ["fill", "borderColor", "borderStyle", "accentColor", "icon"];

export function resolveValue(value, tokens) {
  if (value && typeof value === "object" && typeof value.token === "string") return tokens[value.token];
  return value;
}

function resolveProperties(properties, tokens) {
  const out = {};
  for (const [k, v] of Object.entries(properties ?? {})) out[k] = resolveValue(v, tokens);
  return out;
}

// No cascade (brief §8/§Milestone 5: "no source-order cascade"): an element
// selects at most one rule. `element.variant` is used when a matching
// variant rule exists; otherwise `element` alone; otherwise no rule applies
// at all (typography defaults still apply on top, for text-bearing kinds).
// validate-presentation.js's checkDuplicateSelectors already guarantees at
// most one rule per exact selector string, so this lookup is unambiguous.
export function computedPropertiesFor(elementKind, variant, presentationDoc) {
  const tokens = presentationDoc?.tokens ?? {};
  const rules = presentationDoc?.rules ?? [];
  const rule = (variant && rules.find(r => r.selector === `${elementKind}.${variant}`)) || rules.find(r => r.selector === elementKind) || null;
  return rule ? resolveProperties(rule.properties, tokens) : {};
}

// A deep, key-order-independent JSON serialization for hashing. Note this is
// NOT `JSON.stringify(value, Object.keys(value).sort())` - that form's
// second argument is a top-level property ALLOWLIST applied recursively at
// every depth, not a deep sort; it would silently drop every nested field
// whose name isn't itself a sorted top-level key (a real bug caught by this
// module's own tests: two fingerprints producing an identical hash for
// clearly different inputs, because everything but the two outer keys had
// been filtered away).
function sortKeysDeep(value) {
  if (Array.isArray(value)) return value.map(sortKeysDeep);
  if (value && typeof value === "object") {
    return Object.keys(value).sort().reduce((acc, k) => { acc[k] = sortKeysDeep(value[k]); return acc; }, {});
  }
  return value;
}

function canonicalize(value) {
  return JSON.stringify(sortKeysDeep(value));
}

// A stable digest of only the metric-affecting surface of a presentation
// profile: typography (family/size always affect measurement) plus every
// rule's metric-affecting properties. Two profiles with the same
// metricFingerprint MUST make measure.js measure identically (same
// fontSize, same per-selector iconSize/borderWidth) - this is the
// pre-layout half of the exit criterion, checkable without running layout
// at all.
export function metricFingerprint(presentationDoc) {
  const tokens = presentationDoc.tokens ?? {};
  const typography = {
    family: presentationDoc.typography.family,
    size: resolveValue(presentationDoc.typography.size, tokens)
  };
  const rules = (presentationDoc.rules ?? [])
    .map(r => {
      const metric = {};
      for (const key of METRIC_PROPERTIES) {
        if (r.properties[key] !== undefined) metric[key] = resolveValue(r.properties[key], tokens);
      }
      return Object.keys(metric).length ? { selector: r.selector, ...metric } : null;
    })
    .filter(Boolean)
    .sort((a, b) => a.selector.localeCompare(b.selector));
  const hash = createHash("sha256");
  hash.update(canonicalize({ typography, rules }));
  return hash.digest("hex");
}

// The paint-only counterpart - two profiles differing ONLY here are
// expected (required, by this milestone's exit criterion) to still produce
// identical geometry.
export function paintFingerprint(presentationDoc) {
  const tokens = presentationDoc.tokens ?? {};
  const typographyColor = resolveValue(presentationDoc.typography.color, tokens);
  const rules = (presentationDoc.rules ?? [])
    .map(r => {
      const paint = {};
      for (const key of PAINT_PROPERTIES) {
        if (r.properties[key] !== undefined) paint[key] = resolveValue(r.properties[key], tokens);
      }
      return Object.keys(paint).length ? { selector: r.selector, ...paint } : null;
    })
    .filter(Boolean)
    .sort((a, b) => a.selector.localeCompare(b.selector));
  const hash = createHash("sha256");
  hash.update(canonicalize({ typographyColor, rules }));
  return hash.digest("hex");
}

// A stable digest of computed geometry (src/layout.js's flatten() output) -
// the authoritative, post-layout half of the exit criterion. Deliberately
// hashes only x/y/width/height/kind/id, not content fields like `label` or
// `product`: those are constant across presentation variants of the same
// content document, and including them would make this a content hash
// rather than a geometry hash.
export function geometryHash(elements) {
  const canonical = elements
    .map(e => ({ id: e.id, kind: e.kind, x: +e.x.toFixed(6), y: +e.y.toFixed(6), width: +e.width.toFixed(6), height: +e.height.toFixed(6) }))
    .sort((a, b) => a.id.localeCompare(b.id));
  const hash = createHash("sha256");
  hash.update(JSON.stringify(canonical));
  return hash.digest("hex");
}
