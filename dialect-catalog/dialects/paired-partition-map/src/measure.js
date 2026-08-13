// Milestone 4 step 1: "measure labels and atomic assets" (brief §Milestone 4).
//
// This dialect has no real font-metrics or icon-rasterization library wired
// up yet - "whether text is tested using glyph outlines, measured ink
// rectangles, or both" is explicitly left open by the brief itself
// ("Decisions that remain open"). Rather than block layout on that decision,
// text width is a deterministic, documented approximation delegated to
// ../../../shared/text-layout.js (dialect-agnostic: the wrapping ALGORITHM
// is universal, only the width budget a given element gets is this
// dialect's own concern - see layout-profile.schema.json's `textBounds`).
// Icon size is a single scalar from the layout profile / presentation
// metrics, not a rasterized asset.
import { measureTextWidth, wrapText, LINE_HEIGHT_EM } from "../../../shared/text-layout.js";

export { LINE_HEIGHT_EM };

export const DEFAULT_FONT_SIZE = 16;
export const DEFAULT_ICON_SIZE = 48;

// Unbounded, single-line measurement - still used for area/crosscut labels,
// which have no `textBounds` entry (and hence no wrapping) yet; see
// CONTRACT.md's Addendum on why this landed for resource labels first.
export function measureText(text, fontSize) {
  if (!text) return { width: 0, height: 0 };
  return {
    width: measureTextWidth(text, fontSize),
    height: fontSize * LINE_HEIGHT_EM
  };
}

// Bounded, potentially multi-line measurement. `textBounds` is
// `{ maxWidth, maxLines? }` - when omitted entirely, callers should use
// `measureText` instead (this function requires a real maxWidth to wrap
// against). Returns `{ lines, width, height, truncated }` - `lines` is what
// render-svg.js emits as one `<tspan>` per entry.
export function measureWrappedText(text, fontSize, textBounds) {
  if (!text) return { lines: [], width: 0, height: 0, truncated: false };
  return wrapText(text, { fontSize, maxWidthPx: textBounds.maxWidth, maxLines: textBounds.maxLines });
}

export function resolveLength(value, tokens, fallback) {
  let v = value;
  if (v && typeof v === "object" && typeof v.token === "string") v = tokens[v.token];
  if (typeof v !== "string") return fallback;
  const m = /^([0-9]+(?:\.[0-9]+)?)px$/.exec(v);
  return m ? parseFloat(m[1]) : fallback;
}

// Pulls the subset of a presentation profile that affects MEASUREMENT
// (brief §7's metric-affecting/paint-only split) - fill/borderColor/
// accentColor/icon/borderStyle never reach this module. `presentation` is
// optional: layout must be computable (with a documented default look) even
// before a presentation profile has been chosen (brief §7's pipeline runs
// presentation metrics through layout, but Milestone 5 hasn't produced a
// profile-authoring workflow yet).
export function resolveMetrics(presentation) {
  const tokens = presentation?.tokens ?? {};
  const fontSize = presentation ? resolveLength(presentation.typography?.size, tokens, DEFAULT_FONT_SIZE) : DEFAULT_FONT_SIZE;
  const rules = presentation?.rules ?? [];

  function iconSizeForResource(resourceId) {
    const rule = rules.find(r => r.selector === `resource.${resourceId}`);
    const raw = rule?.properties?.iconSize;
    return raw !== undefined ? resolveLength(raw, tokens, DEFAULT_ICON_SIZE) : DEFAULT_ICON_SIZE;
  }

  return { fontSize, iconSizeForResource };
}
