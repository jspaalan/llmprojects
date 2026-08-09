// Minimal isomorphic SVG vnode tree: the display-list layer described in
// docs/SPEC.md §9. The renderer builds plain {tag, attrs, children} objects
// here; serialize() turns them into an XML string (Node/CLI), toDom() turns
// them into real SVG DOM nodes (browser). Neither the renderer nor this
// module touches `document` directly except inside toDom's own recursion.
const NS = "http://www.w3.org/2000/svg";
const VOID_TAGS = new Set(["path", "line", "rect", "use", "circle"]);

export function h(tag, attrs = {}, children = []) {
  return { tag, attrs, children: Array.isArray(children) ? children.filter(Boolean) : [children].filter(Boolean) };
}

export function text(value) {
  return { text: String(value) };
}

export function serialize(node) {
  if (node.text != null) return escapeText(node.text);
  const attrs = Object.entries(node.attrs || {})
    .filter(([, value]) => value != null)
    .map(([key, value]) => ` ${key}="${escapeAttr(value)}"`)
    .join("");
  const children = (node.children || []).map(serialize).join("");
  if (!children && VOID_TAGS.has(node.tag)) return `<${node.tag}${attrs}/>`;
  return `<${node.tag}${attrs}>${children}</${node.tag}>`;
}

export function toDom(node, doc = globalThis.document) {
  if (node.text != null) return doc.createTextNode(node.text);
  const el = doc.createElementNS(NS, node.tag);
  Object.entries(node.attrs || {}).forEach(([key, value]) => { if (value != null) el.setAttribute(key, value); });
  (node.children || []).forEach(child => el.appendChild(toDom(child, doc)));
  return el;
}

const escapeAttr = value => String(value).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const escapeText = value => String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
