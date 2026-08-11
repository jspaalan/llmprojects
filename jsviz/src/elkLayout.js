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

// A third comparison mode, testing a deliberately different relaxation of
// the stability contract (see docs/SPEC.md §12 "Partitions" and docs/
// ROADMAP.md's "Partitioned ELK experiment"): instead of asking ELK to
// respect Kaavandinho's exact node positions (which it can't - see
// layoutWithElk/layoutWithElkHierarchy), or asking it to respect area
// *nesting* and sibling *order* (which its hierarchy support doesn't carry
// a signal for either - see the "sibling order" finding in docs/
// ROADMAP.md), this gives up on node position stability AND area
// nesting/order entirely. What's left, and the only thing ELK is
// constrained by here: `doc.partitions` is a flat, non-overlapping set of
// rectangles (language-level, validated by src/areas.js - see
// resolvePartitions), and an element tagged with a given partition id must
// end up somewhere inside that partition's box - nowhere else. There is no
// parent/child relationship between partitions, unlike the area tree; the
// degenerate case of a single partition covering the whole canvas is
// exactly plain flat layoutWithElk.
//
// Mechanism: run one independent, ordinary (non-hierarchical) elk.layout()
// per partition, over only the elements tagged with it - identical in
// spirit to layoutWithElk, just scoped to one partition's node subset.
// ELK's natural result is then fitted (scaled, not cropped or distorted in
// aspect - see below) into the partition's actual fixed box, so "the node
// ends up inside its partition" is true by construction, not a constraint
// ELK itself has to solve - sidesteps the "hard 2D placement constraint"
// problem entirely (a real ELK fork, per docs/ROADMAP.md's fork
// evaluation, would be needed to make ELK enforce this itself).
// Untagged elements are left at their Kaavandinho-resolved position
// unchanged, since there is no partition to give ELK freedom within.
// Connections are NOT routed by ELK at all here - every connection, intra-
// or cross-partition, goes through the same avoidRouting.js/libavoid pass
// used by the main renderer, now that all node positions are fixed. This
// is a genuine hybrid, not a pure-ELK mode: ELK only ever answers "how
// should these nodes be arranged inside this one rectangle", the question
// it's actually good at without areas fighting its own algorithm.
//
// partitions: Map(id -> {id, box: {x,y,width,height}, label?})
// elementsByPartition: Map(id -> [{id, box:{width,height}}])
// unassignedElements: [{id, box:{x,y,width,height}}] - kept at their given
//   (already-absolute) position unchanged
// Returns { boxes: Map(id -> {x,y,width,height}) } - absolute, canvas px.
export async function layoutWithElkPartitions({ partitions, elementsByPartition, unassignedElements }) {
  const elk = await loadElk();
  const boxes = new Map();

  for (const el of unassignedElements) boxes.set(el.id, el.box);

  for (const { id: partitionId, box: partitionBox } of partitions.values()) {
    const elements = elementsByPartition.get(partitionId) || [];
    if (!elements.length) continue;

    const graph = {
      id: partitionId,
      layoutOptions: { ...COMPACT_SPACING, "elk.algorithm": "layered", "elk.direction": "DOWN" },
      children: elements.map(el => ({ id: el.id, width: el.box.width, height: el.box.height })),
      edges: []
    };
    const result = await elk.layout(graph);

    const naturalWidth = Math.max(result.width || 0, ...(result.children || []).map(c => c.x + c.width));
    const naturalHeight = Math.max(result.height || 0, ...(result.children || []).map(c => c.y + c.height));
    // Fit, don't crop: ELK's natural layout for a handful of small nodes is
    // usually far smaller than the partition's authored box (built for
    // Kaavandinho's own, more spacious grid arithmetic), so scaling UP
    // uniformly (never down, never distorting aspect ratio - stretching
    // would make node rectangles look wrong) centres the result inside the
    // available space instead of leaving it stranded in a corner. Genuine
    // overflow (ELK's result bigger than the partition) is left as-is,
    // offset only - matches the overflow philosophy layoutWithElkHierarchy's
    // own sibling code already documents, rather than silently distorting
    // node shapes to force a fit.
    const scale = naturalWidth > 0 && naturalHeight > 0
      ? Math.min(partitionBox.width / naturalWidth, partitionBox.height / naturalHeight, 1)
      : 1;
    const offsetX = partitionBox.x + (partitionBox.width - naturalWidth * scale) / 2;
    const offsetY = partitionBox.y + (partitionBox.height - naturalHeight * scale) / 2;

    for (const child of result.children || []) {
      boxes.set(child.id, {
        x: offsetX + child.x * scale,
        y: offsetY + child.y * scale,
        width: child.width * scale,
        height: child.height * scale
      });
    }
  }

  return { boxes };
}
