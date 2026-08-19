// Milestone 6: the independent SVG observer (brief "Implement the observer
// separately from production geometry helpers... a shared bug must not
// automatically validate itself" - hard constraint #9).
//
// This file MUST NOT import layout.js, presentation.js, render-svg.js, or
// measure.js. It knows nothing about how a paired-partition-map document
// was measured or placed - it only knows the SVG-CONTRACT.md subset and
// re-derives a scene by parsing raw SVG text with its own small tag/attribute
// scanner. If render-svg.js and this file agreed by both calling into the
// same layout math, a bug in that shared math would pass both sides at
// once; keeping them textually and logically separate is the whole point.
// SVG-CONTRACT.md §1's closed element set, now including `<tspan>` (a
// `<text>` line, never independently addressable - no id/data-kind of its
// own), `<style>` (§8's font-embedding addendum, content strictly checked
// below - this is NOT a general "CSS is allowed" door), and `<g>` (§1's
// icon+label grouping addendum, 2026-08-16: render-svg.js wraps an
// icon+label pair so SVG editors treat them as one selectable/movable
// object - a purely structural wrapper this observer intentionally never
// scans INTO for scene elements, see addElement's rect/text-only patterns
// below; its own tag is still subject to the same forbidden-attribute scan
// as everything else, so a stray `transform=`/`on*=` on a `<g>` is still
// caught).
const ALLOWED_TAGS = new Set(["svg", "g", "rect", "text", "tspan", "style"]);
const TAG_NAME_PATTERN = /<\/?([a-zA-Z][a-zA-Z0-9-]*)\b/g;
const FORBIDDEN_ATTR_PATTERN = /\son\w+\s*=|transform\s*=/gi;
// Exactly what kaavando-components/embed-font.ts's interFontFaceStyleTag() produces -
// one line, one @font-face rule, a data: URI src. Deliberately strict: this
// is the only thing SVG-CONTRACT.md permits inside <style>, not "anything
// that looks like a font-face."
const FONT_FACE_STYLE_PATTERN = /^@font-face\{font-family:"[^"]+";font-style:normal;font-weight:\d+;src:url\(data:font\/woff2;base64,[A-Za-z0-9+/]+=*\) format\("woff2"\);\}$/;

export interface SvgViolation { code: string; message: string; index: number }

// One observed scene element - a <rect> or <text> tag, re-derived purely
// from its own serialized attributes (never anything layout.js computed).
export interface SceneElement {
  id: string;
  kind: string;
  variant: string | null;
  row: string | null;
  tag: "rect" | "text";
  x: number;
  y: number;
  width: number;
  height: number;
  lines: string[] | null;
  text: string | null;
}
export interface Scene { canvas: { width: number; height: number }; elements: SceneElement[] }

function parseAttributes(attrString: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const re = /([a-zA-Z_:][a-zA-Z0-9_:.-]*)\s*=\s*"([^"]*)"/g;
  let m;
  while ((m = re.exec(attrString))) attrs[m[1]!] = m[2]!;
  return attrs;
}

function unescapeXmlText(text: string): string {
  return text.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
}

// SVG-CONTRACT.md §1: only svg/rect/text/tspan/style are permitted, scanned
// as a genuine allow-list (any tag name not in ALLOWED_TAGS is a violation,
// not an enumerated blocklist that could miss something unanticipated) -
// plus `transform=` (§3: no transforms in v0.1), any `on*=` event-handler
// attribute, and §8's strict <style> content check.
export function validateSvgSubset(svgText: string): SvgViolation[] {
  const violations: SvgViolation[] = [];
  let m;
  TAG_NAME_PATTERN.lastIndex = 0;
  while ((m = TAG_NAME_PATTERN.exec(svgText))) {
    if (!ALLOWED_TAGS.has(m[1]!)) {
      violations.push({ code: "KVD-SVG-FORBIDDEN-ELEMENT", message: `<${m[1]}> is not in the verified SVG subset (SVG-CONTRACT.md §1)`, index: m.index });
    }
  }
  FORBIDDEN_ATTR_PATTERN.lastIndex = 0;
  while ((m = FORBIDDEN_ATTR_PATTERN.exec(svgText))) {
    violations.push({ code: "KVD-SVG-FORBIDDEN-ATTRIBUTE", message: `"${m[0].trim()}" is not permitted (SVG-CONTRACT.md §1/§3 - no transforms, no event handlers)`, index: m.index });
  }

  const styleBlocks = [...svgText.matchAll(/<style>([\s\S]*?)<\/style>/g)];
  if (styleBlocks.length > 1) {
    violations.push({ code: "KVD-SVG-FORBIDDEN-STYLE", message: `at most one <style> block is permitted (font embedding only, SVG-CONTRACT.md §8) - found ${styleBlocks.length}`, index: styleBlocks[1]!.index });
  }
  for (const block of styleBlocks) {
    if (!FONT_FACE_STYLE_PATTERN.test(block[1]!.trim())) {
      violations.push({ code: "KVD-SVG-FORBIDDEN-STYLE", message: "<style> content must be exactly one @font-face rule (SVG-CONTRACT.md §8) - arbitrary CSS is not part of the verified subset", index: block.index });
    }
  }
  return violations;
}

// Re-derives the canonical scene: { canvas: {width, height}, elements: [...] }.
// Each element is { id, kind, variant, x, y, width, height, text? } - x/y/
// width/height come straight from the tag's own attributes (rect) or from
// its x/y plus data-width/data-height (text, per SVG-CONTRACT.md §6).
// Malformed or out-of-subset input (missing id, non-numeric geometry,
// duplicate id) throws rather than silently producing a partial scene -
// an observer that can be fooled into skipping the bad part isn't
// trustworthy as a verification boundary.
export function observeSVG(svgText: string): Scene {
  const svgOpenMatch = /<svg\s+([^>]*)>/i.exec(svgText);
  if (!svgOpenMatch) throw new Error("no <svg> root element found");
  const svgAttrs = parseAttributes(svgOpenMatch[1]!);
  const canvas = { width: Number(svgAttrs.width), height: Number(svgAttrs.height) };
  if (!Number.isFinite(canvas.width) || !Number.isFinite(canvas.height)) {
    throw new Error(`<svg> width/height must be numeric, got width="${svgAttrs.width}" height="${svgAttrs.height}"`);
  }

  const elements: SceneElement[] = [];
  const seenIds = new Set<string>();

  function addElement(tag: "rect" | "text", attrString: string, lines: string[] | null): void {
    const attrs = parseAttributes(attrString);
    if (!attrs.id) throw new Error(`<${tag}> has no id attribute`);
    if (seenIds.has(attrs.id)) throw new Error(`duplicate element id "${attrs.id}" in SVG output`);
    seenIds.add(attrs.id);
    if (!attrs["data-kind"]) throw new Error(`element "${attrs.id}" has no data-kind attribute (SVG-CONTRACT.md §5)`);

    const x = Number(attrs.x), y = Number(attrs.y);
    const width = tag === "rect" ? Number(attrs.width) : Number(attrs["data-width"]);
    const height = tag === "rect" ? Number(attrs.height) : Number(attrs["data-height"]);
    if (![x, y, width, height].every(Number.isFinite)) {
      throw new Error(`element "${attrs.id}" has non-numeric geometry (x=${attrs.x} y=${attrs.y} width=${attrs.width ?? attrs["data-width"]} height=${attrs.height ?? attrs["data-height"]})`);
    }

    elements.push({
      id: attrs.id,
      kind: attrs["data-kind"],
      variant: attrs["data-variant"] ?? null,
      row: attrs["data-row"] ?? null,
      tag,
      x, y, width, height,
      lines,
      text: lines === null ? null : lines.join("\n")
    });
  }

  const rectPattern = /<rect\s+([^>]*?)\/>/g;
  let m;
  while ((m = rectPattern.exec(svgText))) addElement("rect", m[1]!, null);

  // A <text>'s inner content is one or more <tspan>s (render-svg.js's own
  // multi-line wrapping - SVG-CONTRACT.md §8), never raw text directly -
  // `[^<]*` inside each tspan is safe since a tspan never nests further tags.
  const textPattern = /<text\s+([^>]*?)>([\s\S]*?)<\/text>/g;
  while ((m = textPattern.exec(svgText))) {
    const tspanMatches = [...m[2]!.matchAll(/<tspan\b[^>]*>([^<]*)<\/tspan>/g)];
    if (tspanMatches.length === 0) throw new Error(`<text id="?"> content must be one or more <tspan> lines (SVG-CONTRACT.md §8), found none in: ${m[2]}`);
    addElement("text", m[1]!, tspanMatches.map(t => unescapeXmlText(t[1]!)));
  }

  return { canvas, elements };
}

// A rectangle-intersection check computed purely from the OBSERVED (parsed)
// scene, independent of whatever overlap logic layout.js may or may not
// have run - the same kind of double-check as brief hard constraint #8
// ("do not validate only the production compiler's internal geometry").
export function findOverlaps(elements: SceneElement[], kinds: string[]): [string, string][] {
  const boxes = elements.filter(e => kinds.includes(e.kind));
  const overlaps: [string, string][] = [];
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i]!, b = boxes[j]!;
      if (a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height) {
        overlaps.push([a.id, b.id]);
      }
    }
  }
  return overlaps;
}
