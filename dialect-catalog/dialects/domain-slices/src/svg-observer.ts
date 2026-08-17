// Milestone 6: the independent observer for this dialect - MUST NOT import
// layout.js, presentation.js, render-svg.js, or measure.js (hard constraint
// #9), same rule as paired-partition-map/src/svg-observer.ts.
//
// One real difference from that file: SVG-CONTRACT.md §2/§8 here permit
// MULTIPLE <style> blocks (the root's own font embedding, plus one already
// inside every embedded diagram, un-deduplicated by design) and permit
// `<svg>` nested, not just at the root - so the "closed set" and "style
// count" checks below are shaped differently than paired-partition-map's,
// even though the underlying idea (allow-list scan, strict @font-face
// content check) is the same.
// `<g>` (2026-08-16): paired-partition-map's renderer now wraps icon+label
// pairs in a plain `<g>` for SVG-editor selectability (its own
// svg-observer.ts §1 addendum) - since this dialect embeds that SVG
// verbatim (CONTRACT.md §4), its own allow-list has to admit the same tag
// or every embed-composition test fails on a violation that isn't actually
// this dialect's own content.
const ALLOWED_TAGS = new Set(["svg", "g", "rect", "text", "tspan", "style"]);
const TAG_NAME_PATTERN = /<\/?([a-zA-Z][a-zA-Z0-9-]*)\b/g;
const FORBIDDEN_ATTR_PATTERN = /\son\w+\s*=|transform\s*=/gi;
const FONT_FACE_STYLE_PATTERN = /^@font-face\{font-family:"[^"]+";font-style:normal;font-weight:\d+;src:url\(data:font\/woff2;base64,[A-Za-z0-9+/]+=*\) format\("woff2"\);\}$/;

export interface SvgViolation { code: string; message: string; index: number }

export interface SceneElement {
  id: string;
  kind: string;
  tag: "rect" | "text" | "svg";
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
    violations.push({ code: "KVD-SVG-FORBIDDEN-ATTRIBUTE", message: `"${m[0].trim()}" is not permitted (SVG-CONTRACT.md §3 - no transforms, no event handlers)`, index: m.index });
  }
  // SVG-CONTRACT.md §8: every <style> block (root's own, plus one per
  // embedded diagram) MUST still match the exact font-face shape - multiple
  // occurrences are fine, arbitrary content in any of them is not.
  for (const block of svgText.matchAll(/<style>([\s\S]*?)<\/style>/g)) {
    if (!FONT_FACE_STYLE_PATTERN.test(block[1]!.trim())) {
      violations.push({ code: "KVD-SVG-FORBIDDEN-STYLE", message: "<style> content must be exactly one @font-face rule (SVG-CONTRACT.md §8)", index: block.index });
    }
  }
  return violations;
}

// Re-derives the canonical scene. An embedded slice's nested <svg> is one
// opaque element (data-kind="slice-embedded", per SVG-CONTRACT.md §2/§5) -
// this observer does not recurse into it; whatever's inside is that
// embedded diagram's own, separately testable concern.
export function observeSVG(svgText: string): Scene {
  const rootMatch = /<svg\s+([^>]*?)>/.exec(svgText);
  if (!rootMatch) throw new Error("no <svg> root element found");
  const rootAttrs = parseAttributes(rootMatch[1]!);
  const canvas = { width: Number(rootAttrs.width), height: Number(rootAttrs.height) };
  if (!Number.isFinite(canvas.width) || !Number.isFinite(canvas.height)) {
    throw new Error(`<svg> width/height must be numeric, got width="${rootAttrs.width}" height="${rootAttrs.height}"`);
  }

  const elements: SceneElement[] = [];
  const seenIds = new Set<string>();

  function addElement(tag: "rect" | "text" | "svg", attrString: string, lines: string[] | null): void {
    const attrs = parseAttributes(attrString);
    if (!attrs.id) throw new Error(`<${tag}> has no id attribute`);
    if (seenIds.has(attrs.id)) throw new Error(`duplicate element id "${attrs.id}" in SVG output`);
    seenIds.add(attrs.id);
    if (!attrs["data-kind"]) throw new Error(`element "${attrs.id}" has no data-kind attribute (SVG-CONTRACT.md §5)`);

    const x = Number(attrs.x), y = Number(attrs.y);
    const width = Number(attrs.width ?? attrs["data-width"]);
    const height = Number(attrs.height ?? attrs["data-height"]);
    if (![x, y, width, height].every(Number.isFinite)) {
      throw new Error(`element "${attrs.id}" has non-numeric geometry (x=${attrs.x} y=${attrs.y} width=${attrs.width ?? attrs["data-width"]} height=${attrs.height ?? attrs["data-height"]})`);
    }

    elements.push({ id: attrs.id, kind: attrs["data-kind"], tag, x, y, width, height, lines, text: lines === null ? null : lines.join("\n") });
  }

  const rectPattern = /<rect\s+([^>]*?)\/>/g;
  let m;
  while ((m = rectPattern.exec(svgText))) addElement("rect", m[1]!, null);

  const textPattern = /<text\s+([^>]*?)>([\s\S]*?)<\/text>/g;
  while ((m = textPattern.exec(svgText))) {
    const tspanMatches = [...m[2]!.matchAll(/<tspan\b[^>]*>([^<]*)<\/tspan>/g)];
    if (tspanMatches.length === 0) throw new Error(`<text> content must be one or more <tspan> lines, found none in: ${m[2]}`);
    addElement("text", m[1]!, tspanMatches.map(t => unescapeXmlText(t[1]!)));
  }

  // Nested <svg> (embedded slices, SVG-CONTRACT.md §5's `slice-embedded`) -
  // id/data-kind/x/y/width/height only; never recurse into the content
  // between its own tags (SVG-CONTRACT.md §2). Keyed on
  // data-kind="slice-embedded" specifically (not "any nested <svg>"), since
  // that's the one attribute the root <svg> never carries.
  const nestedSvgPattern = /<svg\s+([^>]*?data-kind="slice-embedded"[^>]*?)>/g;
  while ((m = nestedSvgPattern.exec(svgText))) addElement("svg", m[1]!, null);

  return { canvas, elements };
}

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
