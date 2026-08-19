// Milestone 4 step 1: "measure labels and atomic assets" (brief §Milestone 4).
//
// This dialect has no real font-metrics or icon-rasterization library wired
// up yet - "whether text is tested using glyph outlines, measured ink
// rectangles, or both" is explicitly left open by the brief itself
// ("Decisions that remain open"). Rather than block layout on that decision,
// text width is a deterministic, documented approximation delegated to
// ../../../../kaavando-components/text-area.ts's resolveTextArea() (dialect-agnostic: the
// wrapping/growth/truncation LADDER is universal, only the width/height
// budget a given element gets is this dialect's own concern - see
// layout-profile.schema.json's `textBounds`). Icon size is a single scalar
// from the layout profile / presentation metrics, not a rasterized asset.
//
// measureText/measureWrappedText's own shapes are unchanged on purpose -
// layout.js still expects exactly {width,height} and
// {lines,width,height,truncated} respectively (its own header/edge-
// attachment/outside-resource measuring functions build on top of THESE
// two, not on resolveTextArea() directly - see layout.js's own
// measureInlineIconLabel), so this file is the one place adapting
// resolveTextArea()'s richer discriminated-union result (single-line/
// wrapped/grown/truncated) back to those two narrower legacy shapes.
import { LINE_HEIGHT_EM } from "../../../../kaavando-components/text-layout.ts";
import { resolveTextArea } from "../../../../kaavando-components/text-area.ts";

export { LINE_HEIGHT_EM };

// A presentation profile's own shape is presentation-profile.schema.json's
// concern, not re-derived here in full (only the subset this module's own
// resolveLength/resolveMetrics actually reads) - `undefined` throughout is
// deliberate: layout must be computable even before a profile exists (this
// file's own resolveMetrics comment), and a rule's `properties` legitimately
// carries paint-only fields (fill, borderColor, ...) this module never
// touches, hence `[key: string]: unknown` rather than enumerating them here.
interface TokenRef { token: string }
type LengthValue = string | TokenRef | undefined;
interface PresentationRule { selector: string; properties?: { iconSize?: LengthValue; [key: string]: unknown } }
interface PresentationProfile { tokens?: Record<string, string>; typography?: { size?: LengthValue }; rules?: PresentationRule[] }

export interface TextBox { width: number; height: number }
export interface WrappedTextBox { lines: string[]; width: number; height: number; truncated: boolean }
export interface TextBoundsSpec { maxWidth: number; maxLines?: number }

export interface Metrics {
  fontSize: number;
  iconSizeForResource: (resourceId: string, fallback?: number) => number;
  iconSizeForArea: (areaId: string, fallback?: number) => number;
  iconSizeForScope: (fallback?: number) => number;
}

export const DEFAULT_FONT_SIZE = 16;
export const DEFAULT_ICON_SIZE = 48;
// CONTRACT.md §2.13: an area.decoration badge straddles the area's own top
// border, so its default size must fit within the available clearance
// above where the area's own label begins (boxY + cellPadding) without
// resorting to a wider straddle than the layout profile's rowGap leaves
// room for - see layout.js's placeArea for the exact math. Deliberately
// smaller than DEFAULT_ICON_SIZE regardless: a "Network ACL" badge is
// visually a small compliance/networking marker, not a primary resource.
export const DEFAULT_DECORATION_ICON_SIZE = 24;
// layout-profile.schema.json's iconLabelLayout "inline" pattern (small icon,
// label beside it) - deliberately the same small scale as a decoration
// badge, not DEFAULT_ICON_SIZE: an inline header icon is a small marker
// identifying the container (a VPC, a subnet), not a primary resource the
// diagram is about.
export const DEFAULT_INLINE_ICON_SIZE = 24;

// Unbounded, single-line measurement - still used for area/crosscut labels,
// which have no `textBounds` entry (and hence no wrapping) yet; see
// CONTRACT.md's Addendum on why this landed for resource labels first.
export function measureText(text: string | null | undefined, fontSize: number): TextBox {
  if (!text) return { width: 0, height: 0 };
  const result = resolveTextArea(text, fontSize, { preferredWidth: Infinity });
  return { width: result.width, height: result.height };
}

// Bounded, potentially multi-line measurement. `textBounds` is
// `{ maxWidth, maxLines? }` - when omitted entirely, callers should use
// `measureText` instead (this function requires a real maxWidth to wrap
// against). Returns `{ lines, width, height, truncated }` - `lines` is what
// render-svg.js emits as one `<tspan>` per entry. No `maxWidth`/`maxHeight`
// growth is offered here (only tiers 1/2/4 of resolveTextArea()'s own
// ladder are ever reached) - `textBounds` has no separate "preferred vs.
// max" concept yet; wiring that through (tier 3, "grown") is the next,
// still-open step, not done in this pass.
export function measureWrappedText(text: string | null | undefined, fontSize: number, textBounds: TextBoundsSpec): WrappedTextBox {
  if (!text) return { lines: [], width: 0, height: 0, truncated: false };
  const result = resolveTextArea(text, fontSize, { preferredWidth: textBounds.maxWidth, maxLines: textBounds.maxLines });
  return { lines: result.lines, width: result.width, height: result.height, truncated: result.kind === "truncated" };
}

export function resolveLength(value: LengthValue, tokens: Record<string, string>, fallback: number): number {
  const v = value && typeof value === "object" ? tokens[value.token] : value;
  if (typeof v !== "string") return fallback;
  const m = /^([0-9]+(?:\.[0-9]+)?)px$/.exec(v);
  return m ? parseFloat(m[1]!) : fallback;
}

// Pulls the subset of a presentation profile that affects MEASUREMENT
// (brief §7's metric-affecting/paint-only split) - fill/borderColor/
// accentColor/icon/borderStyle never reach this module. `presentation` is
// optional: layout must be computable (with a documented default look) even
// before a presentation profile has been chosen (brief §7's pipeline runs
// presentation metrics through layout, but Milestone 5 hasn't produced a
// profile-authoring workflow yet).
export function resolveMetrics(presentation: PresentationProfile | null | undefined): Metrics {
  const tokens = presentation?.tokens ?? {};
  const fontSize = presentation ? resolveLength(presentation.typography?.size, tokens, DEFAULT_FONT_SIZE) : DEFAULT_FONT_SIZE;
  const rules = presentation?.rules ?? [];

  // `fallback` lets a caller ask for a different default when no
  // presentation rule overrides it - CONTRACT.md §2.13's area.decoration
  // badge is deliberately smaller by default than a primary resource icon
  // (see DEFAULT_DECORATION_ICON_SIZE below), while still respecting an
  // explicit `resource.<id>` rule if a profile author sets one.
  function iconSizeForResource(resourceId: string, fallback = DEFAULT_ICON_SIZE): number {
    const rule = rules.find(r => r.selector === `resource.${resourceId}`);
    const raw = rule?.properties?.iconSize;
    return raw !== undefined ? resolveLength(raw, tokens, fallback) : fallback;
  }

  // Same selector convention as iconSizeForResource above, keyed off
  // `area.<id>` (the selector paintAttrs("area", variant, presentation)
  // already resolves against) rather than inventing a separate namespace.
  function iconSizeForArea(areaId: string, fallback = DEFAULT_INLINE_ICON_SIZE): number {
    const rule = rules.find(r => r.selector === `area.${areaId}`);
    const raw = rule?.properties?.iconSize;
    return raw !== undefined ? resolveLength(raw, tokens, fallback) : fallback;
  }

  // Same selector convention again, keyed off the bare "scope" selector
  // (paintAttrs("scope", null, presentation)'s own selector) - there is
  // only ever one scope per domain, so no per-id variant is needed.
  function iconSizeForScope(fallback = DEFAULT_INLINE_ICON_SIZE): number {
    const rule = rules.find(r => r.selector === "scope");
    const raw = rule?.properties?.iconSize;
    return raw !== undefined ? resolveLength(raw, tokens, fallback) : fallback;
  }

  return { fontSize, iconSizeForResource, iconSizeForArea, iconSizeForScope };
}
