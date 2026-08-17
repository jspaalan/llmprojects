// Minimal, dependency-free, isomorphic XML parser. Sufficient for
// uncompressed mxGraph/draw.io documents (elements, attributes, text
// content, self-closing tags, comments, CDATA, the XML declaration). Not a
// general XML parser: no DTD, no namespaces, no external entities.
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

export interface XmlText { text: string }
export interface XmlElement { tag: string; attrs: Record<string, string>; children: XmlNode[] }
export type XmlNode = XmlElement | XmlText;

export function decodeEntities(s: string): string {
  return String(s).replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (m, body: string) => {
    if (body[0] === "#") {
      const code = body[1] === "x" || body[1] === "X" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[body] ?? m;
  });
}

export function parseXml(source: string): XmlElement {
  let i = 0;
  const n = source.length;
  const ws = (c: string | undefined) => c === " " || c === "\t" || c === "\n" || c === "\r";

  function skipMisc(): void {
    for (;;) {
      while (i < n && ws(source[i])) i++;
      if (source.startsWith("<?", i)) { i = source.indexOf("?>", i) + 2; continue; }
      if (source.startsWith("<!--", i)) { i = source.indexOf("-->", i) + 3; continue; }
      if (source.startsWith("<!DOCTYPE", i)) { i = source.indexOf(">", i) + 1; continue; }
      break;
    }
  }

  function parseAttrs(): Record<string, string> {
    const attrs: Record<string, string> = {};
    for (;;) {
      while (i < n && ws(source[i])) i++;
      if (source[i] === ">" || source.startsWith("/>", i) || i >= n) break;
      const m = /^[^\s=/>]+/.exec(source.slice(i));
      if (!m) break;
      const name = m[0];
      i += name.length;
      while (i < n && ws(source[i])) i++;
      let value = "";
      if (source[i] === "=") {
        i++;
        while (i < n && ws(source[i])) i++;
        const quote = source[i];
        if (quote === '"' || quote === "'") {
          i++;
          const end = source.indexOf(quote, i);
          value = decodeEntities(source.slice(i, end));
          i = end + 1;
        }
      }
      attrs[name] = value;
    }
    return attrs;
  }

  function parseElement(): XmlElement {
    i++; // consume "<"
    const m = /^[^\s/>]+/.exec(source.slice(i));
    const tag = m![0];
    i += tag.length;
    const attrs = parseAttrs();
    if (source.startsWith("/>", i)) {
      i += 2;
      return { tag, attrs, children: [] };
    }
    if (source[i] !== ">") throw new Error(`Malformed tag <${tag}> at offset ${i}`);
    i++;
    const children: XmlNode[] = [];
    for (;;) {
      if (i >= n) throw new Error(`Unclosed tag <${tag}>`);
      if (source.startsWith("</", i)) { i = source.indexOf(">", i) + 1; break; }
      if (source.startsWith("<!--", i)) { i = source.indexOf("-->", i) + 3; continue; }
      if (source.startsWith("<![CDATA[", i)) {
        const end = source.indexOf("]]>", i);
        children.push({ text: source.slice(i + 9, end) });
        i = end + 3;
        continue;
      }
      if (source[i] === "<") { children.push(parseElement()); continue; }
      const end = source.indexOf("<", i);
      const raw = end === -1 ? source.slice(i) : source.slice(i, end);
      i = end === -1 ? n : end;
      if (raw.trim()) children.push({ text: decodeEntities(raw) });
    }
    return { tag, attrs, children };
  }

  skipMisc();
  if (source[i] !== "<") throw new Error("No root element found");
  return parseElement();
}

export function findAll(node: XmlElement, tag: string): XmlElement[] {
  const out: XmlElement[] = [];
  (function walk(el: XmlElement) {
    for (const c of el.children || []) {
      if ("tag" in c && c.tag === tag) out.push(c);
      if ("tag" in c) walk(c);
    }
  })(node);
  return out;
}

export function findChild(node: XmlElement, tag: string): XmlElement | null {
  return (node.children || []).find((c): c is XmlElement => "tag" in c && c.tag === tag) || null;
}
