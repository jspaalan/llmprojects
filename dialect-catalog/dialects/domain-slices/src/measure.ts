// Same role as paired-partition-map/src/measure.ts - delegates the actual
// text measurement to ../../../../kaavando-components/text-area.ts's resolveTextArea()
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
import { LINE_HEIGHT_EM } from "../../../../kaavando-components/text-layout.ts";
import { resolveTextArea } from "../../../../kaavando-components/text-area.ts";

export { LINE_HEIGHT_EM };
export const DEFAULT_FONT_SIZE = 16;
export const DEFAULT_ICON_SIZE = 48;

// Same reasoning as paired-partition-map/src/measure.ts's own local types -
// only the subset of a presentation profile this module actually reads.
interface TokenRef { token: string }
type LengthValue = string | TokenRef | undefined;
interface PresentationRule { selector: string; properties?: { iconSize?: LengthValue; [key: string]: unknown } }
interface PresentationProfile { tokens?: Record<string, string>; typography?: { size?: LengthValue }; rules?: PresentationRule[] }

export interface TextBox { width: number; height: number }
export interface WrappedTextBox { lines: string[]; width: number; height: number; truncated: boolean }
export interface TextBoundsSpec { maxWidth: number; maxLines?: number }

export interface Metrics {
  fontSize: number;
  iconSizeForResource: (resourceId: string) => number;
}

export function measureText(text: string | null | undefined, fontSize: number): TextBox {
  if (!text) return { width: 0, height: 0 };
  const result = resolveTextArea(text, fontSize, { preferredWidth: Infinity });
  return { width: result.width, height: result.height };
}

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

export function resolveMetrics(presentation: PresentationProfile | null | undefined): Metrics {
  const tokens = presentation?.tokens ?? {};
  const fontSize = presentation ? resolveLength(presentation.typography?.size, tokens, DEFAULT_FONT_SIZE) : DEFAULT_FONT_SIZE;
  const rules = presentation?.rules ?? [];

  function iconSizeForResource(resourceId: string): number {
    const rule = rules.find(r => r.selector === `resource.${resourceId}`);
    const raw = rule?.properties?.iconSize;
    return raw !== undefined ? resolveLength(raw, tokens, DEFAULT_ICON_SIZE) : DEFAULT_ICON_SIZE;
  }

  return { fontSize, iconSizeForResource };
}
