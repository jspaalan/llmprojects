// Parser for draw.io / mxGraph XML exports (and LeanIX's free-draw export,
// which is the same format plus <object factSheetType=...> wrappers). Ported
// from the standalone Python tool at VR-Suunta/leanix-parser/leanix_parser.py
// - see that tool's README for the rationale behind each heuristic. Only
// uncompressed XML is supported (an <mxfile><diagram> whose body is a
// base64+deflate blob is not decoded).
import { parseXml, findAll, findChild, decodeEntities } from "./xml.js";

const _BLOCK_BREAK = /<\s*br\s*\/?\s*>|<\/\s*(?:div|p|li|tr)\s*>/gi;
const _TAGS = /<[^>]+>/g;
const _WS = /[ \t ]+/g;

export function htmlToText(value) {
  if (!value) return "";
  let text = value.replace(_BLOCK_BREAK, "\n");
  text = text.replace(_TAGS, "");
  text = decodeEntities(text);
  text = text.replace(_WS, " ");
  return text.split("\n").map(s => s.trim()).filter(Boolean).join("\n");
}

export function parseStyle(style) {
  const result = {};
  for (const token of String(style || "").split(";")) {
    const t = token.trim();
    if (!t) continue;
    const idx = t.indexOf("=");
    if (idx === -1) result[t] = true;
    else result[t.slice(0, idx)] = t.slice(idx + 1);
  }
  return result;
}

const _NO_ARROW = new Set(["none", ""]);
const _ER_CARDINALITY = {
  ERone: "1", ERmandOne: "1", ERzeroToOne: "0..1",
  ERmany: "N", ERoneToMany: "1..N", ERzeroToMany: "0..N"
};

export function edgeDirection(startArrow, endArrow) {
  const kind = (name, fallback) => {
    if (name == null) return fallback;
    if (_NO_ARROW.has(name)) return "none";
    if (_ER_CARDINALITY[name]) return "er";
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

function iterCells(root) {
  const wrapped = new Set();
  const out = [];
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

function num(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function geometryOf(cell) {
  const g = findChild(cell, "mxGeometry");
  if (!g) return { geometry: null, relative: false, waypoints: [], sourcePoint: null, targetPoint: null };
  const geometry = { x: num(g.attrs.x), y: num(g.attrs.y), width: num(g.attrs.width), height: num(g.attrs.height) };
  const relative = g.attrs.relative === "1";
  const waypoints = [];
  let sourcePoint = null, targetPoint = null;
  for (const child of g.children || []) {
    if (child.tag === "Array" && child.attrs.as === "points") {
      for (const pt of child.children || []) {
        if (pt.tag === "mxPoint") waypoints.push({ x: num(pt.attrs.x), y: num(pt.attrs.y) });
      }
    } else if (child.tag === "mxPoint") {
      const p = { x: num(child.attrs.x), y: num(child.attrs.y) };
      if (child.attrs.as === "sourcePoint") sourcePoint = p;
      else if (child.attrs.as === "targetPoint") targetPoint = p;
    }
  }
  return { geometry, relative, waypoints, sourcePoint, targetPoint };
}

function parseDiagram(xmlText) {
  const root = parseXml(xmlText);
  const model = root.tag === "mxGraphModel" ? root : findAll(root, "mxGraphModel")[0];
  if (!model) throw new Error("No mxGraphModel element found");

  const raw = new Map();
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

  function absoluteBounds(rec) {
    if (!rec.geometry || rec.relative) return null;
    let x = rec.geometry.x, y = rec.geometry.y;
    let pid = rec.parent;
    const seen = new Set();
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

  const nodes = new Map(), edges = new Map(), edgeChildren = new Map();
  for (const [cid, rec] of raw) {
    if (rec.isEdge) edges.set(cid, rec);
    else if (rec.isVertex) {
      const parent = rec.parent;
      if (raw.has(parent) && raw.get(parent).isEdge) {
        if (!edgeChildren.has(parent)) edgeChildren.set(parent, []);
        edgeChildren.get(parent).push(rec);
      } else nodes.set(cid, rec);
    }
  }

  function contains(outer, inner, margin = 1) {
    return outer.x - margin <= inner.x && outer.y - margin <= inner.y &&
      outer.x + outer.width + margin >= inner.x + inner.width &&
      outer.y + outer.height + margin >= inner.y + inner.height;
  }
  for (const [cid, rec] of nodes) {
    if (rec.parent && !ROOT_IDS.has(rec.parent) && nodes.has(rec.parent)) { rec.container = rec.parent; continue; }
    rec.container = null;
    const b = rec.bounds;
    if (!b) continue;
    let best = null, bestArea = null;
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

function classifyNode(rec) {
  const wrapper = rec.wrapper || {};
  if (wrapper.type === "factSheet") return "factSheet";
  if (rec.style.shape) return rec.style.shape;
  if (rec.style.text) return "text";
  return "box";
}

const idSortKey = cid => /^\d+$/.test(cid) ? [0, Number(cid)] : [1, cid];

function nodeToJson(rec, childrenIds) {
  const wrapper = rec.wrapper || {};
  const out = {
    id: rec.id,
    kind: classifyNode(rec),
    label: rec.label,
    bounds: rec.bounds,
    container: rec.container,
    children: [...childrenIds].sort((a, b) => a < b ? -1 : a > b ? 1 : 0),
    style: rec.style
  };
  if (wrapper.factSheetType) out.factSheet = { type: wrapper.factSheetType, id: wrapper.factSheetId, label: wrapper.label };
  if (wrapper.link) out.link = wrapper.link;
  const visual = {};
  for (const key of ["fillColor", "strokeColor", "fontColor", "dashed"]) if (rec.style[key] != null) visual[key] = rec.style[key];
  if (Object.keys(visual).length) out.visual = visual;
  return out;
}

function arrowInfo(name) {
  if (name == null) return null;
  if (_NO_ARROW.has(name)) return { type: "none" };
  const info = { type: name };
  if (_ER_CARDINALITY[name]) info.cardinality = _ER_CARDINALITY[name];
  return info;
}

function edgeToJson(rec, labels, nodes) {
  const style = rec.style;
  const startArrow = style.startArrow, endArrow = style.endArrow;
  const direction = edgeDirection(startArrow, endArrow);

  const endpoint = (nodeId, freePoint) => {
    if (nodeId && nodes.has(nodeId)) return { nodeId, label: nodes.get(nodeId).label };
    if (nodeId) return { nodeId, label: null };
    if (freePoint) return { nodeId: null, point: freePoint };
    return { nodeId: null };
  };

  const labelTexts = [rec.label, ...labels.map(l => l.label)].filter(Boolean);
  const startInfo = arrowInfo(startArrow);
  const endInfo = arrowInfo(endArrow) || { type: "classic(default)" };
  const out = {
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

// Parses a draw.io / mxGraph XML document (string) into a plain-data schema:
// nodes[] (boxes with absolute bounds + containment), edges[] (source/target,
// direction, labels), hierarchy (nested id/label tree). See README for the
// full schema description.
export function parseDrawio(xmlText, source = "") {
  const { nodes, edges, edgeChildren } = parseDiagram(xmlText);

  const nodeChildren = new Map();
  for (const [cid, rec] of nodes) if (rec.container) {
    if (!nodeChildren.has(rec.container)) nodeChildren.set(rec.container, []);
    nodeChildren.get(rec.container).push(cid);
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
  const tree = cid => {
    const rec = byId.get(cid);
    const entry = { id: cid, label: rec.label };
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
