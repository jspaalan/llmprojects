// Minimal, dependency-free, isomorphic XML parser. Sufficient for
// uncompressed mxGraph/draw.io documents (elements, attributes, text
// content, self-closing tags, comments, CDATA, the XML declaration). Not a
// general XML parser: no DTD, no namespaces, no external entities.
const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

export function decodeEntities(s) {
  return String(s).replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (m, body) => {
    if (body[0] === "#") {
      const code = body[1] === "x" || body[1] === "X" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[body] ?? m;
  });
}

export function parseXml(source) {
  let i = 0;
  const n = source.length;
  const ws = c => c === " " || c === "\t" || c === "\n" || c === "\r";

  function skipMisc() {
    for (;;) {
      while (i < n && ws(source[i])) i++;
      if (source.startsWith("<?", i)) { i = source.indexOf("?>", i) + 2; continue; }
      if (source.startsWith("<!--", i)) { i = source.indexOf("-->", i) + 3; continue; }
      if (source.startsWith("<!DOCTYPE", i)) { i = source.indexOf(">", i) + 1; continue; }
      break;
    }
  }

  function parseAttrs() {
    const attrs = {};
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

  function parseElement() {
    i++; // consume "<"
    const m = /^[^\s/>]+/.exec(source.slice(i));
    const tag = m[0];
    i += tag.length;
    const attrs = parseAttrs();
    if (source.startsWith("/>", i)) {
      i += 2;
      return { tag, attrs, children: [] };
    }
    if (source[i] !== ">") throw new Error(`Malformed tag <${tag}> at offset ${i}`);
    i++;
    const children = [];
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

export function findAll(node, tag) {
  const out = [];
  (function walk(el) {
    for (const c of el.children || []) {
      if (c.tag === tag) out.push(c);
      walk(c);
    }
  })(node);
  return out;
}

export function findChild(node, tag) {
  return (node.children || []).find(c => c.tag === tag) || null;
}
