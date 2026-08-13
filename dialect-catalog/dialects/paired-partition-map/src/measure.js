// Milestone 4 step 1: "measure labels and atomic assets" (brief §Milestone 4).
//
// This dialect has no real font-metrics or icon-rasterization library wired
// up yet - "whether text is tested using glyph outlines, measured ink
// rectangles, or both" is explicitly left open by the brief itself
// ("Decisions that remain open"). Rather than block layout on that decision,
// text width here is a deterministic, documented approximation (average
// glyph width as a fraction of font size); icon size is a single scalar from
// the layout profile / presentation metrics, not a rasterized asset. Both
// are drop-in replaceable behind this module's two functions once a real
// measurement backend exists - nothing outside measure.js knows the
// approximation is in use.
const AVG_GLYPH_WIDTH_EM = 0.55;
export const LINE_HEIGHT_EM = 1.25;

export const DEFAULT_FONT_SIZE = 16;
export const DEFAULT_ICON_SIZE = 48;

export function measureText(text, fontSize) {
  if (!text) return { width: 0, height: 0 };
  return {
    width: text.length * fontSize * AVG_GLYPH_WIDTH_EM,
    height: fontSize * LINE_HEIGHT_EM
  };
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
