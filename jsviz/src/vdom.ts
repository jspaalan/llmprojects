// Minimal isomorphic SVG vnode tree: the display-list layer described in
// docs/SPEC.md §9. The renderer builds plain {tag, attrs, children} objects
// here; serialize() turns them into an XML string (Node/CLI), toDom() turns
// them into real SVG DOM nodes (browser). Neither the renderer nor this
// module touches `document` directly except inside toDom's own recursion.
//
// `MinimalDocument`/`MinimalNode` are a deliberately small duck-typed
// shape, not the real DOM lib.Document/Node/Element types - this module
// runs in Node (CLI, no DOM at all) as well as the browser, and adding
// "dom" to tsconfig.json's `lib` just for this one file's toDom() would
// pull real DOM globals into every other file in the project too.
export interface VNode { tag: string; attrs?: Record<string, unknown>; children: VChild[] }
export interface VText { text: string }
export type VChild = VNode | VText;

interface MinimalNode { /* opaque - callers only ever append/return it */ }
interface MinimalElement extends MinimalNode { setAttribute(name: string, value: string): void; appendChild(child: MinimalNode): void }
interface MinimalDocument {
  createTextNode(data: string): MinimalNode;
  createElementNS(ns: string, tag: string): MinimalElement;
}

const NS = "http://www.w3.org/2000/svg";
const VOID_TAGS = new Set(["path", "line", "rect", "use", "circle"]);

export function h(tag: string, attrs: Record<string, unknown> = {}, children: (VChild | null | undefined | false)[] | VChild = []): VNode {
  const list = Array.isArray(children) ? children : [children];
  return { tag, attrs, children: list.filter((c): c is VChild => Boolean(c)) };
}

export function text(value: unknown): VText {
  return { text: String(value) };
}

function isText(node: VChild): node is VText {
  return (node as VText).text != null;
}

export function serialize(node: VChild): string {
  if (isText(node)) return escapeText(node.text);
  const attrs = Object.entries(node.attrs || {})
    .filter(([, value]) => value != null)
    .map(([key, value]) => ` ${key}="${escapeAttr(value)}"`)
    .join("");
  const children = (node.children || []).map(serialize).join("");
  if (!children && VOID_TAGS.has(node.tag)) return `<${node.tag}${attrs}/>`;
  return `<${node.tag}${attrs}>${children}</${node.tag}>`;
}

export function toDom(node: VChild, doc: MinimalDocument = (globalThis as unknown as { document: MinimalDocument }).document): MinimalNode {
  if (isText(node)) return doc.createTextNode(node.text);
  const el = doc.createElementNS(NS, node.tag);
  Object.entries(node.attrs || {}).forEach(([key, value]) => { if (value != null) el.setAttribute(key, String(value)); });
  (node.children || []).forEach(child => el.appendChild(toDom(child, doc)));
  return el;
}

const escapeAttr = (value: unknown): string => String(value).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const escapeText = (value: unknown): string => String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
