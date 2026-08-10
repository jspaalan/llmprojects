// Flat, no-hierarchy alternative layout+routing via elkjs, purely for
// side-by-side visual comparison against Kaavandinho's own area-based
// layout + libavoid routing (see docs/ROUTING.md). Unlike avoidRouting.js,
// this does NOT keep element positions fixed - ELK's layered algorithm
// decides them freely, exactly the behavior that ruled ELK out for our
// actual routing needs. This module exists so that tradeoff can be seen,
// not just read about: a genuine second full layout, not a routing-only
// substitute.
//
// Scope: flat graph only - area/frame nesting is not modeled (every real
// element becomes one top-level ELK node, connections reference elements
// only, not specific ports), so this is not a "same boxes, different
// router" comparison. It answers a different, related question: "what
// would a conventional auto-layout engine produce for this same node/edge
// data?"
//
// elkjs ships as CommonJS/UMD, not ESM, so it can't be loaded via the same
// dynamic `import("elkjs")` + browser import-map approach as libavoid-js
// (see docs/ROUTING.md). Instead, index.html/standalone.html load its
// browser bundle (`elkjs/lib/elk.bundled.js`) as a plain classic <script>,
// which sets a `window.ELK` global - classic scripts aren't subject to the
// file:// module-loading CORS restriction, so this works in the standalone
// build too, unlike libavoid.
// ELK's own defaults (node-node spacing ~20, disconnected-component spacing
// larger still) produce a canvas far bigger than Kaavandinho's own for the
// same content - found by measuring, not guessing: a real 133-node import
// came out ~4004x2059 from libavoid/Kaavandinho vs ~7036x4707 from ELK's
// hierarchical mode (roughly 4x the area). Combined with the demo page's
// `.diagram svg { width: 100% }` (so a diagram fills the viewport rather
// than showing at 1 unit = 1px), a 4x-larger canvas renders at roughly half
// the linear scale - text and small boxes become illegible without zooming
// in, even though the underlying grouping is correct. Tightening spacing
// doesn't reach parity (ELK still auto-arranges more generously than
// Kaavandinho's manually-authored geometry does), but narrows the gap
// enough to make the comparison usable at a glance.
const COMPACT_SPACING = {
  "elk.spacing.nodeNode": "12",
  "elk.spacing.componentComponent": "16",
  "elk.spacing.edgeNode": "8",
  "elk.spacing.edgeEdge": "6",
  "elk.layered.spacing.nodeNodeBetweenLayers": "24",
  "elk.layered.spacing.edgeNodeBetweenLayers": "12",
  "elk.layered.spacing.edgeEdgeBetweenLayers": "8"
};

async function loadElk() {
  if (typeof window !== "undefined" && window.ELK) return new window.ELK();
  const mod = await import("elkjs");
  const ELK = mod.default || mod;
  return new ELK();
}

// elements: [{ id, box: {width, height} }] - only size matters, position is
//   entirely ELK's to decide.
// connections: [{ key, from, to }] - element ids only; ELK picks its own
//   attachment sides.
// Returns { boxes: Map(id -> {x,y,width,height}), routes: Map(key -> points),
// canvas: {width, height} }.
export async function layoutWithElk({ elements, connections }) {
  const elk = await loadElk();
  const idSet = new Set(elements.map(el => el.id));

  const graph = {
    id: "root",
    layoutOptions: { ...COMPACT_SPACING, "elk.algorithm": "layered", "elk.edgeRouting": "ORTHOGONAL", "elk.direction": "DOWN" },
    children: elements.map(el => ({ id: el.id, width: el.box.width, height: el.box.height })),
    edges: connections
      .filter(c => idSet.has(c.from) && idSet.has(c.to))
      .map(c => ({ id: String(c.key), sources: [c.from], targets: [c.to] }))
  };

  const result = await elk.layout(graph);

  const boxes = new Map((result.children || []).map(c => [c.id, { x: c.x, y: c.y, width: c.width, height: c.height }]));
  const routes = new Map();
  for (const edge of result.edges || []) {
    const points = [];
    for (const section of edge.sections || []) {
      points.push(section.startPoint);
      points.push(...(section.bendPoints || []));
      points.push(section.endPoint);
    }
    routes.set(edge.id, points);
  }

  const margin = 40;
  const maxX = [...boxes.values()].reduce((m, b) => Math.max(m, b.x + b.width), result.width || 0);
  const maxY = [...boxes.values()].reduce((m, b) => Math.max(m, b.y + b.height), result.height || 0);
  return { boxes, routes, canvas: { width: maxX + margin, height: maxY + margin } };
}

// A second comparison mode: gives ELK the *real* area containment structure
// as nested compound nodes (see docs/ROADMAP.md's "ELK fork evaluation" -
// this is the native, no-fork mechanism that investigation identified:
// HierarchyHandling, here requested as elk.hierarchyHandling=INCLUDE_CHILDREN
// so cross-area edges get routed in the same pass rather than silently
// losing their sections - confirmed necessary by direct experiment, not
// assumed). Unlike layoutWithElk, area *sizes* are still ELK's to decide
// (grown to fit their content), not fixed to Kaavandinho's own geometry -
// this answers "if ELK modeled our areas as compound nodes, would its own
// hierarchy support arrange them sensibly", not "can ELK fit our exact
// boxes".
//
// areaTree: { path -> { parent: path|null, frame: {label,dashed}|null } }
// elementsByArea: Map(path -> [{id, box:{width,height}}])
// connections: [{ key, from, to }]
// Returns { boxes: Map(id -> {x,y,width,height}), areaIds: Set(id) - the
// subset of `boxes` that are synthetic area containers, not real elements -
// routes, canvas }.
export async function layoutWithElkHierarchy({ areaTree, elementsByArea, connections }) {
  const elk = await loadElk();
  const areaElkId = path => `__area__${path}`;
  const areaIds = new Set();

  function buildNode(path) {
    const childAreas = [...areaTree.keys()].filter(p => areaTree.get(p).parent === path);
    const ownElements = elementsByArea.get(path) || [];
    const children = [
      ...childAreas.map(buildNode),
      ...ownElements.map(el => ({ id: el.id, width: el.box.width, height: el.box.height }))
    ];
    if (path === null) return { id: "root", children };
    const id = areaElkId(path);
    areaIds.add(id);
    const frame = areaTree.get(path).frame;
    return {
      id, children,
      labels: frame?.label ? [{ text: frame.label }] : [],
      layoutOptions: { ...COMPACT_SPACING, "elk.padding": "[top=24,left=10,bottom=10,right=10]" }
    };
  }

  const rootNode = buildNode(null);
  const idSet = new Set([...areaIds, ...[...elementsByArea.values()].flat().map(el => el.id)]);

  const graph = {
    ...rootNode,
    layoutOptions: {
      ...COMPACT_SPACING,
      "elk.algorithm": "layered",
      "elk.hierarchyHandling": "INCLUDE_CHILDREN",
      "elk.edgeRouting": "ORTHOGONAL",
      "elk.direction": "DOWN"
    },
    edges: connections
      .filter(c => idSet.has(c.from) && idSet.has(c.to))
      .map(c => ({ id: String(c.key), sources: [c.from], targets: [c.to] }))
  };

  const result = await elk.layout(graph);

  // Every node's own x/y is relative to its immediate parent; accumulate
  // absolute (root-relative) positions top-down. Edge points, per direct
  // experiment against elkjs, are relative to whichever node the edge's
  // `container` field names (its lowest common ancestor) - not always the
  // root - so the same accumulated offsets are reused to place them.
  const boxes = new Map();
  const absoluteOrigin = new Map([["root", { x: 0, y: 0 }]]);
  (function walk(node, parentOrigin) {
    for (const child of node.children || []) {
      const origin = { x: parentOrigin.x + child.x, y: parentOrigin.y + child.y };
      absoluteOrigin.set(child.id, origin);
      boxes.set(child.id, { x: origin.x, y: origin.y, width: child.width, height: child.height });
      walk(child, origin);
    }
  })(result, { x: 0, y: 0 });

  const routes = new Map();
  (function collectEdges(node) {
    for (const edge of node.edges || []) {
      const containerOrigin = absoluteOrigin.get(edge.container) || { x: 0, y: 0 };
      const points = [];
      for (const section of edge.sections || []) {
        points.push(section.startPoint, ...(section.bendPoints || []), section.endPoint);
      }
      routes.set(edge.id, points.map(p => ({ x: p.x + containerOrigin.x, y: p.y + containerOrigin.y })));
    }
    for (const child of node.children || []) collectEdges(child);
  })(result);

  const margin = 40;
  const maxX = [...boxes.values()].reduce((m, b) => Math.max(m, b.x + b.width), 0);
  const maxY = [...boxes.values()].reduce((m, b) => Math.max(m, b.y + b.height), 0);
  return { boxes, areaIds, routes, canvas: { width: maxX + margin, height: maxY + margin } };
}
