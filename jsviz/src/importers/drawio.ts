// Parser for draw.io / mxGraph XML exports (and LeanIX's free-draw export,
// which is the same format plus <object factSheetType=...> wrappers). Ported
// from the standalone Python tool at VR-Suunta/leanix-parser/leanix_parser.py
// - see that tool's README for the rationale behind each heuristic. Only
// uncompressed XML is supported (an <mxfile><diagram> whose body is a
// base64+deflate blob is not decoded).
import { parseXml, findAll, findChild, decodeEntities } from "./xml.ts";
import type { XmlElement } from "./xml.ts";

const _BLOCK_BREAK = /<\s*br\s*\/?\s*>|<\/\s*(?:div|p|li|tr)\s*>/gi;
const _TAGS = /<[^>]+>/g;
const _WS = /[ \t ]+/g;

export function htmlToText(value: string | undefined): string {
  if (!value) return "";
  let text = value.replace(_BLOCK_BREAK, "\n");
  text = text.replace(_TAGS, "");
  text = decodeEntities(text);
  text = text.replace(_WS, " ");
  return text.split("\n").map(s => s.trim()).filter(Boolean).join("\n");
}

export type StyleValue = string | true;
export type StyleMap = Record<string, StyleValue>;

export function parseStyle(style: string | undefined): StyleMap {
  const result: StyleMap = {};
  for (const token of String(style || "").split(";")) {
    const t = token.trim();
    if (!t) continue;
    const idx = t.indexOf("=");
    if (idx === -1) result[t] = true;
    else result[t.slice(0, idx)] = t.slice(idx + 1);
  }
  return result;
}

const _NO_ARROW = new Set<StyleValue>(["none", ""]);
const _ER_CARDINALITY: Record<string, string> = {
  ERone: "1", ERmandOne: "1", ERzeroToOne: "0..1",
  ERmany: "N", ERoneToMany: "1..N", ERzeroToMany: "0..N"
};

export type EdgeDirection = "association" | "bidirectional" | "forward" | "backward" | "undirected";

export function edgeDirection(startArrow: StyleValue | undefined, endArrow: StyleValue | undefined): EdgeDirection {
  const kind = (name: StyleValue | undefined, fallback: "none" | "arrow"): "none" | "arrow" | "er" => {
    if (name == null) return fallback;
    if (_NO_ARROW.has(name)) return "none";
    if (typeof name === "string" && _ER_CARDINALITY[name]) return "er";
    return "arrow";
  };
  const start = kind(startArrow, "none");
  const end = kind(endArrow, "arrow");
  if ((start === "er" || end === "er") && start !== "arrow" && end !== "arrow") return "association";
  if (start === "arrow" && end === "arrow") return "bidirectional";
  if (end === "arrow") return "forward";
  if (start === "arrow") return "backward";
  return "undirected";
}

const ROOT_IDS = new Set(["0", "1"]);

function iterCells(root: XmlElement): [XmlElement, XmlElement | null][] {
  const wrapped = new Set<XmlElement>();
  const out: [XmlElement, XmlElement | null][] = [];
  for (const tag of ["object", "UserObject"]) {
    for (const el of findAll(root, tag)) {
      const cell = findChild(el, "mxCell");
      if (cell) { wrapped.add(cell); out.push([cell, el]); }
    }
  }
  for (const cell of findAll(root, "mxCell")) {
    if (!wrapped.has(cell)) out.push([cell, null]);
  }
  return out;
}

function num(v: string | undefined, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export interface Point { x: number; y: number }
export interface Bounds extends Point { width: number; height: number }

interface Geometry_ { geometry: Bounds | null; relative: boolean; waypoints: Point[]; sourcePoint: Point | null; targetPoint: Point | null }

function geometryOf(cell: XmlElement): Geometry_ {
  const g = findChild(cell, "mxGeometry");
  if (!g) return { geometry: null, relative: false, waypoints: [], sourcePoint: null, targetPoint: null };
  const geometry = { x: num(g.attrs.x), y: num(g.attrs.y), width: num(g.attrs.width), height: num(g.attrs.height) };
  const relative = g.attrs.relative === "1";
  const waypoints: Point[] = [];
  let sourcePoint: Point | null = null, targetPoint: Point | null = null;
  for (const child of g.children || []) {
    if ("tag" in child && child.tag === "Array" && child.attrs.as === "points") {
      for (const pt of child.children || []) {
        if ("tag" in pt && pt.tag === "mxPoint") waypoints.push({ x: num(pt.attrs.x), y: num(pt.attrs.y) });
      }
    } else if ("tag" in child && child.tag === "mxPoint") {
      const p = { x: num(child.attrs.x), y: num(child.attrs.y) };
      if (child.attrs.as === "sourcePoint") sourcePoint = p;
      else if (child.attrs.as === "targetPoint") targetPoint = p;
    }
  }
  return { geometry, relative, waypoints, sourcePoint, targetPoint };
}

interface CellRecord {
  id: string;
  parent: string | undefined;
  isVertex: boolean;
  isEdge: boolean;
  label: string;
  style: StyleMap;
  geometry: Bounds | null;
  relative: boolean;
  waypoints: Point[];
  sourcePoint: Point | null;
  targetPoint: Point | null;
  source: string | undefined;
  target: string | undefined;
  wrapper: Record<string, string> | null;
  bounds?: Bounds | null;
  container?: string | null;
}

interface ParsedDiagram {
  nodes: Map<string, CellRecord>;
  edges: Map<string, CellRecord>;
  edgeChildren: Map<string, CellRecord[]>;
}

function parseDiagram(xmlText: string): ParsedDiagram {
  const root = parseXml(xmlText);
  const model = root.tag === "mxGraphModel" ? root : findAll(root, "mxGraphModel")[0];
  if (!model) throw new Error("No mxGraphModel element found");

  const raw = new Map<string, CellRecord>();
  for (const [cell, wrapper] of iterCells(model)) {
    const cid = cell.attrs.id || wrapper?.attrs.id;
    if (!cid || ROOT_IDS.has(cid)) continue;
    const { geometry, relative, waypoints, sourcePoint, targetPoint } = geometryOf(cell);
    let value = cell.attrs.value;
    if (!value && wrapper) value = wrapper.attrs.label;
    raw.set(cid, {
      id: cid,
      parent: cell.attrs.parent,
      isVertex: cell.attrs.vertex === "1",
      isEdge: cell.attrs.edge === "1",
      label: htmlToText(value),
      style: parseStyle(cell.attrs.style),
      geometry, relative, waypoints, sourcePoint, targetPoint,
      source: cell.attrs.source,
      target: cell.attrs.target,
      wrapper: wrapper ? wrapper.attrs : null
    });
  }

  function absoluteBounds(rec: CellRecord): Bounds | null {
    if (!rec.geometry || rec.relative) return null;
    let x = rec.geometry.x, y = rec.geometry.y;
    let pid = rec.parent;
    const seen = new Set<string>();
    while (pid && !ROOT_IDS.has(pid) && !seen.has(pid)) {
      seen.add(pid);
      const parent = raw.get(pid);
      if (!parent || !parent.geometry) break;
      x += parent.geometry.x; y += parent.geometry.y;
      pid = parent.parent;
    }
    return { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100, width: rec.geometry.width, height: rec.geometry.height };
  }
  for (const rec of raw.values()) rec.bounds = absoluteBounds(rec);

  const nodes = new Map<string, CellRecord>(), edges = new Map<string, CellRecord>(), edgeChildren = new Map<string, CellRecord[]>();
  for (const [cid, rec] of raw) {
    if (rec.isEdge) edges.set(cid, rec);
    else if (rec.isVertex) {
      const parent = rec.parent;
      const parentRec = parent ? raw.get(parent) : undefined;
      if (parent && parentRec && parentRec.isEdge) {
        if (!edgeChildren.has(parent)) edgeChildren.set(parent, []);
        edgeChildren.get(parent)!.push(rec);
      } else nodes.set(cid, rec);
    }
  }

  function contains(outer: Bounds, inner: Bounds, margin = 1): boolean {
    return outer.x - margin <= inner.x && outer.y - margin <= inner.y &&
      outer.x + outer.width + margin >= inner.x + inner.width &&
      outer.y + outer.height + margin >= inner.y + inner.height;
  }
  for (const [cid, rec] of nodes) {
    if (rec.parent && !ROOT_IDS.has(rec.parent) && nodes.has(rec.parent)) { rec.container = rec.parent; continue; }
    rec.container = null;
    const b = rec.bounds;
    if (!b) continue;
    let best: string | null = null, bestArea: number | null = null;
    for (const [oid, other] of nodes) {
      if (oid === cid || !other.bounds) continue;
      const ob = other.bounds;
      const area = ob.width * ob.height;
      if (area <= b.width * b.height) continue;
      if (contains(ob, b) && (bestArea == null || area < bestArea)) { best = oid; bestArea = area; }
    }
    rec.container = best;
  }

  return { nodes, edges, edgeChildren };
}

function classifyNode(rec: CellRecord): string {
  const wrapper = rec.wrapper || {};
  if (wrapper.type === "factSheet") return "factSheet";
  if (rec.style.shape) return String(rec.style.shape);
  if (rec.style.text) return "text";
  return "box";
}

const idSortKey = (cid: string): [number, string | number] => /^\d+$/.test(cid) ? [0, Number(cid)] : [1, cid];

export interface FactSheetRef { type: string; id?: string; label?: string }
export interface VisualProps { fillColor?: StyleValue; strokeColor?: StyleValue; fontColor?: StyleValue; dashed?: StyleValue }

export interface DrawioNode {
  id: string;
  kind: string;
  label: string;
  bounds: Bounds | null;
  container: string | null;
  children: string[];
  style: StyleMap;
  factSheet?: FactSheetRef;
  link?: string;
  visual?: VisualProps;
}

function nodeToJson(rec: CellRecord, childrenIds: Iterable<string>): DrawioNode {
  const wrapper = rec.wrapper || {};
  const out: DrawioNode = {
    id: rec.id,
    kind: classifyNode(rec),
    label: rec.label,
    bounds: rec.bounds ?? null,
    container: rec.container ?? null,
    children: [...childrenIds].sort((a, b) => a < b ? -1 : a > b ? 1 : 0),
    style: rec.style
  };
  if (wrapper.factSheetType) out.factSheet = { type: wrapper.factSheetType, id: wrapper.factSheetId, label: wrapper.label };
  if (wrapper.link) out.link = wrapper.link;
  const visual: VisualProps = {};
  for (const key of ["fillColor", "strokeColor", "fontColor", "dashed"] as const) {
    const v = rec.style[key];
    if (v != null) visual[key] = v;
  }
  if (Object.keys(visual).length) out.visual = visual;
  return out;
}

export interface ArrowInfo { type: string; cardinality?: string }

function arrowInfo(name: StyleValue | undefined): ArrowInfo | null {
  if (name == null) return null;
  if (_NO_ARROW.has(name)) return { type: "none" };
  const info: ArrowInfo = { type: typeof name === "string" ? name : String(name) };
  if (typeof name === "string" && _ER_CARDINALITY[name]) info.cardinality = _ER_CARDINALITY[name];
  return info;
}

export interface EdgeEndpoint { nodeId: string | null; label?: string | null; point?: Point }

export interface DrawioEdge {
  id: string;
  source: EdgeEndpoint;
  target: EdgeEndpoint;
  direction: EdgeDirection;
  labels: string[];
  arrows: { start: ArrowInfo; end: ArrowInfo };
  cardinality?: { source?: string; target?: string };
  lineStyle?: "dashed";
  waypoints?: Point[];
}

function edgeToJson(rec: CellRecord, labels: CellRecord[], nodes: Map<string, CellRecord>): DrawioEdge {
  const style = rec.style;
  const startArrow = style.startArrow, endArrow = style.endArrow;
  const direction = edgeDirection(startArrow, endArrow);

  const endpoint = (nodeId: string | undefined, freePoint: Point | null): EdgeEndpoint => {
    if (nodeId && nodes.has(nodeId)) return { nodeId, label: nodes.get(nodeId)!.label };
    if (nodeId) return { nodeId, label: null };
    if (freePoint) return { nodeId: null, point: freePoint };
    return { nodeId: null };
  };

  const labelTexts = [rec.label, ...labels.map(l => l.label)].filter(Boolean);
  const startInfo = arrowInfo(startArrow);
  const endInfo = arrowInfo(endArrow) || { type: "classic(default)" };
  const out: DrawioEdge = {
    id: rec.id,
    source: endpoint(rec.source, rec.sourcePoint),
    target: endpoint(rec.target, rec.targetPoint),
    direction,
    labels: labelTexts,
    arrows: { start: startInfo || { type: "none" }, end: endInfo }
  };
  if (startInfo?.cardinality || endInfo.cardinality) {
    out.cardinality = { source: startInfo?.cardinality, target: endInfo.cardinality };
  }
  if (style.dashed === "1" || style.dashed === true) out.lineStyle = "dashed";
  if (rec.waypoints.length) out.waypoints = rec.waypoints;
  return out;
}

export interface HierarchyEntry { id: string; label: string; children?: HierarchyEntry[] }

export interface ParsedDrawio {
  source: string;
  format: string;
  counts: { nodes: number; edges: number };
  nodes: DrawioNode[];
  edges: DrawioEdge[];
  hierarchy: HierarchyEntry[];
}

// Parses a draw.io / mxGraph XML document (string) into a plain-data schema:
// nodes[] (boxes with absolute bounds + containment), edges[] (source/target,
// direction, labels), hierarchy (nested id/label tree). See README for the
// full schema description.
export function parseDrawio(xmlText: string, source = ""): ParsedDrawio {
  const { nodes, edges, edgeChildren } = parseDiagram(xmlText);

  const nodeChildren = new Map<string, string[]>();
  for (const [cid, rec] of nodes) if (rec.container) {
    if (!nodeChildren.has(rec.container)) nodeChildren.set(rec.container, []);
    nodeChildren.get(rec.container)!.push(cid);
  }

  const nodeList = [...nodes.entries()].sort((a, b) => {
    const ka = idSortKey(a[0]), kb = idSortKey(b[0]);
    return ka[0] - kb[0] || (ka[1] < kb[1] ? -1 : ka[1] > kb[1] ? 1 : 0);
  }).map(([cid, rec]) => nodeToJson(rec, nodeChildren.get(cid) || []));

  const edgeList = [...edges.entries()].sort((a, b) => {
    const ka = idSortKey(a[0]), kb = idSortKey(b[0]);
    return ka[0] - kb[0] || (ka[1] < kb[1] ? -1 : ka[1] > kb[1] ? 1 : 0);
  }).map(([cid, rec]) => edgeToJson(rec, edgeChildren.get(cid) || [], nodes));

  const roots = nodeList.filter(n => !n.container).map(n => n.id);
  const byId = new Map(nodeList.map(n => [n.id, n]));
  const tree = (cid: string): HierarchyEntry => {
    const rec = byId.get(cid)!;
    const entry: HierarchyEntry = { id: cid, label: rec.label };
    const kids = (nodeChildren.get(cid) || []).slice().sort();
    if (kids.length) entry.children = kids.map(tree);
    return entry;
  };

  return {
    source,
    format: "drawio/mxGraphModel",
    counts: { nodes: nodeList.length, edges: edgeList.length },
    nodes: nodeList,
    edges: edgeList,
    hierarchy: roots.map(tree)
  };
}
