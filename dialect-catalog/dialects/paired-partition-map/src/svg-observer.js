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
const ALLOWED_TAGS = new Set(["svg", "rect", "text"]);
const FORBIDDEN_TAG_PATTERN = /<(script|animate|animateTransform|animateMotion|filter|foreignObject|image|path|line|g)\b/gi;
const FORBIDDEN_ATTR_PATTERN = /\son\w+\s*=|transform\s*=/gi;

function parseAttributes(attrString) {
  const attrs = {};
  const re = /([a-zA-Z_:][a-zA-Z0-9_:.-]*)\s*=\s*"([^"]*)"/g;
  let m;
  while ((m = re.exec(attrString))) attrs[m[1]] = m[2];
  return attrs;
}

function unescapeXmlText(text) {
  return text.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
}

// SVG-CONTRACT.md §1: only <svg>, <rect>, <text> are permitted. Scans the
// raw text (not a parsed tree - a forbidden tag hiding inside, say, a CDATA
// section or a malformed self-closing form should still be caught) for
// anything outside that allow-list, plus `transform=` (§3: no transforms in
// v0.1) and any `on*=` event-handler attribute.
export function validateSvgSubset(svgText) {
  const violations = [];
  let m;
  FORBIDDEN_TAG_PATTERN.lastIndex = 0;
  while ((m = FORBIDDEN_TAG_PATTERN.exec(svgText))) {
    violations.push({ code: "KVD-SVG-FORBIDDEN-ELEMENT", message: `<${m[1]}> is not in the verified SVG subset (SVG-CONTRACT.md §1)`, index: m.index });
  }
  FORBIDDEN_ATTR_PATTERN.lastIndex = 0;
  while ((m = FORBIDDEN_ATTR_PATTERN.exec(svgText))) {
    violations.push({ code: "KVD-SVG-FORBIDDEN-ATTRIBUTE", message: `"${m[0].trim()}" is not permitted (SVG-CONTRACT.md §1/§3 - no transforms, no event handlers)`, index: m.index });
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
export function observeSVG(svgText) {
  const svgOpenMatch = /<svg\s+([^>]*)>/i.exec(svgText);
  if (!svgOpenMatch) throw new Error("no <svg> root element found");
  const svgAttrs = parseAttributes(svgOpenMatch[1]);
  const canvas = { width: Number(svgAttrs.width), height: Number(svgAttrs.height) };
  if (!Number.isFinite(canvas.width) || !Number.isFinite(canvas.height)) {
    throw new Error(`<svg> width/height must be numeric, got width="${svgAttrs.width}" height="${svgAttrs.height}"`);
  }

  const elements = [];
  const seenIds = new Set();
  const tagPattern = /<(rect|text)\s+([^>]*?)\/?>(?:([^<]*)<\/text>)?/g;
  let m;
  while ((m = tagPattern.exec(svgText))) {
    const [, tag, attrString, textContent] = m;
    const attrs = parseAttributes(attrString);
    if (!attrs.id) throw new Error(`<${tag}> at index ${m.index} has no id attribute`);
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
      text: textContent !== undefined ? unescapeXmlText(textContent) : null
    });
  }

  return { canvas, elements };
}

// A rectangle-intersection check computed purely from the OBSERVED (parsed)
// scene, independent of whatever overlap logic layout.js may or may not
// have run - the same kind of double-check as brief hard constraint #8
// ("do not validate only the production compiler's internal geometry").
export function findOverlaps(elements, kinds) {
  const boxes = elements.filter(e => kinds.includes(e.kind));
  const overlaps = [];
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j];
      if (a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height) {
        overlaps.push([a.id, b.id]);
      }
    }
  }
  return overlaps;
}
