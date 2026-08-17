// Same role as paired-partition-map/src/measure.js - delegates the actual
// text measurement to ../../../shared/text-area.ts's resolveTextArea()
// (dialect-agnostic; text-area.ts itself composes text-layout.ts's
// wrapText) and only keeps this dialect's own presentation-metric
// resolution (resolveLength/resolveMetrics), which is small enough, and
// tied closely enough to each dialect's own selector vocabulary, that
// sharing it isn't worth the abstraction yet (hard constraint #15).
//
// measureText/measureWrappedText's own shapes are unchanged on purpose -
// this dialect's layout.js still expects exactly {width,height} and
// {lines,width,height,truncated} respectively, so this file is the one
// place adapting resolveTextArea()'s richer discriminated-union result
// (single-line/wrapped/grown/truncated) back to those two narrower
// legacy shapes, rather than every call site in layout.js doing it.
import { LINE_HEIGHT_EM } from "../../../shared/text-layout.ts";
import { resolveTextArea } from "../../../shared/text-area.ts";

export { LINE_HEIGHT_EM };
export const DEFAULT_FONT_SIZE = 16;
export const DEFAULT_ICON_SIZE = 48;

export function measureText(text, fontSize) {
  if (!text) return { width: 0, height: 0 };
  const result = resolveTextArea(text, fontSize, { preferredWidth: Infinity });
  return { width: result.width, height: result.height };
}

export function measureWrappedText(text, fontSize, textBounds) {
  if (!text) return { lines: [], width: 0, height: 0, truncated: false };
  const result = resolveTextArea(text, fontSize, { preferredWidth: textBounds.maxWidth, maxLines: textBounds.maxLines });
  return { lines: result.lines, width: result.width, height: result.height, truncated: result.kind === "truncated" };
}

export function resolveLength(value, tokens, fallback) {
  let v = value;
  if (v && typeof v === "object" && typeof v.token === "string") v = tokens[v.token];
  if (typeof v !== "string") return fallback;
  const m = /^([0-9]+(?:\.[0-9]+)?)px$/.exec(v);
  return m ? parseFloat(m[1]) : fallback;
}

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
