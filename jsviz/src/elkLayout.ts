// Flat, no-hierarchy alternative layout+routing via elkjs, purely for
// side-by-side visual comparison against kaavando-dsl-architecture's own area-based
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
// larger still) produce a canvas far bigger than kaavando-dsl-architecture's own for the
// same content - found by measuring, not guessing: a real 133-node import
// came out ~4004x2059 from libavoid/kaavando-dsl-architecture vs ~7036x4707 from ELK's
// hierarchical mode (roughly 4x the area). Combined with the demo page's
// `.diagram svg { width: 100% }` (so a diagram fills the viewport rather
// than showing at 1 unit = 1px), a 4x-larger canvas renders at roughly half
// the linear scale - text and small boxes become illegible without zooming
// in, even though the underlying grouping is correct. Tightening spacing
// doesn't reach parity (ELK still auto-arranges more generously than
// kaavando-dsl-architecture's manually-authored geometry does), but narrows the gap
// enough to make the comparison usable at a glance.
import type { ELK, ElkNode, ElkExtendedEdge, ElkPoint, LayoutOptions } from "elkjs";

const COMPACT_SPACING: LayoutOptions = {
  "elk.spacing.nodeNode": "12",
  "elk.spacing.componentComponent": "16",
  "elk.spacing.edgeNode": "8",
  "elk.spacing.edgeEdge": "6",
  "elk.layered.spacing.nodeNodeBetweenLayers": "24",
  "elk.layered.spacing.edgeNodeBetweenLayers": "12",
  "elk.layered.spacing.edgeEdgeBetweenLayers": "8"
};

export interface Size { width: number; height: number }
export interface AbsoluteBox extends Size { x: number; y: number }
export interface SizedElement { id: string; box: Size }
export interface FlatConnection { key: string | number; from: string; to: string }
export type RouteMap = Map<string, ElkPoint[]>;
export interface Canvas { width: number; height: number }

interface WindowWithElk { ELK?: new () => ELK }

async function loadElk(): Promise<ELK> {
  const win = (globalThis as unknown as { window?: WindowWithElk }).window;
  if (win?.ELK) return new win.ELK();
  const mod = await import("elkjs");
  const modAsRecord = mod as unknown as { default?: new () => ELK };
  const ElkConstructor = modAsRecord.default ?? (mod as unknown as new () => ELK);
  return new ElkConstructor();
}

function collectRoutes(edges: ElkExtendedEdge[] | undefined, containerOffset: (edge: ElkExtendedEdge) => ElkPoint): RouteMap {
  const routes: RouteMap = new Map();
  for (const edge of edges || []) {
    const offset = containerOffset(edge);
    const points: ElkPoint[] = [];
    for (const section of edge.sections || []) {
      points.push(section.startPoint);
      points.push(...(section.bendPoints || []));
      points.push(section.endPoint);
    }
    routes.set(edge.id, points.map(p => ({ x: p.x + offset.x, y: p.y + offset.y })));
  }
  return routes;
}

export interface LayoutWithElkArgs { elements: SizedElement[]; connections: FlatConnection[] }
export interface LayoutWithElkResult { boxes: Map<string, AbsoluteBox>; routes: RouteMap; canvas: Canvas }

// elements: [{ id, box: {width, height} }] - only size matters, position is
//   entirely ELK's to decide.
// connections: [{ key, from, to }] - element ids only; ELK picks its own
//   attachment sides.
// Returns { boxes: Map(id -> {x,y,width,height}), routes: Map(key -> points),
// canvas: {width, height} }.
export async function layoutWithElk({ elements, connections }: LayoutWithElkArgs): Promise<LayoutWithElkResult> {
  const elk = await loadElk();
  const idSet = new Set(elements.map(el => el.id));

  const graph: ElkNode = {
    id: "root",
    layoutOptions: { ...COMPACT_SPACING, "elk.algorithm": "layered", "elk.edgeRouting": "ORTHOGONAL", "elk.direction": "DOWN" },
    children: elements.map(el => ({ id: el.id, width: el.box.width, height: el.box.height })),
    edges: connections
      .filter(c => idSet.has(c.from) && idSet.has(c.to))
      .map(c => ({ id: String(c.key), sources: [c.from], targets: [c.to] }))
  };

  const result = await elk.layout(graph);

  const boxes = new Map<string, AbsoluteBox>((result.children || []).map(c => [c.id, { x: c.x ?? 0, y: c.y ?? 0, width: c.width ?? 0, height: c.height ?? 0 }]));
  const routes = collectRoutes(result.edges, () => ({ x: 0, y: 0 }));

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
// (grown to fit their content), not fixed to kaavando-dsl-architecture's own geometry -
// this answers "if ELK modeled our areas as compound nodes, would its own
// hierarchy support arrange them sensibly", not "can ELK fit our exact
// boxes".
export interface AreaFrame { label?: string; dashed?: boolean }
export interface AreaTreeEntry { parent: string | null; frame: AreaFrame | null }
export type AreaTree = Map<string, AreaTreeEntry>;
export interface LayoutWithElkHierarchyArgs {
  areaTree: AreaTree;
  elementsByArea: Map<string | null, SizedElement[]>;
  connections: FlatConnection[];
}
export interface LayoutWithElkHierarchyResult {
  boxes: Map<string, AbsoluteBox>;
  areaIds: Set<string>;
  routes: RouteMap;
  canvas: Canvas;
}

// areaTree: { path -> { parent: path|null, frame: {label,dashed}|null } }
// elementsByArea: Map(path -> [{id, box:{width,height}}])
// connections: [{ key, from, to }]
// Returns { boxes: Map(id -> {x,y,width,height}), areaIds: Set(id) - the
// subset of `boxes` that are synthetic area containers, not real elements -
// routes, canvas }.
export async function layoutWithElkHierarchy({ areaTree, elementsByArea, connections }: LayoutWithElkHierarchyArgs): Promise<LayoutWithElkHierarchyResult> {
  const elk = await loadElk();
  const areaElkId = (path: string) => `__area__${path}`;
  const areaIds = new Set<string>();

  function buildNode(path: string | null): ElkNode {
    const childAreas = [...areaTree.keys()].filter(p => areaTree.get(p)!.parent === path);
    const ownElements = elementsByArea.get(path) || [];
    const children: ElkNode[] = [
      ...childAreas.map(buildNode),
      ...ownElements.map(el => ({ id: el.id, width: el.box.width, height: el.box.height }))
    ];
    if (path === null) return { id: "root", children };
    const id = areaElkId(path);
    areaIds.add(id);
    const frame = areaTree.get(path)!.frame;
    return {
      id, children,
      labels: frame?.label ? [{ text: frame.label }] : [],
      layoutOptions: { ...COMPACT_SPACING, "elk.padding": "[top=24,left=10,bottom=10,right=10]" }
    };
  }

  const rootNode = buildNode(null);
  const idSet = new Set([...areaIds, ...[...elementsByArea.values()].flat().map(el => el.id)]);

  const graph: ElkNode = {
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
  const boxes = new Map<string, AbsoluteBox>();
  const absoluteOrigin = new Map<string, ElkPoint>([["root", { x: 0, y: 0 }]]);
  (function walk(node: ElkNode, parentOrigin: ElkPoint) {
    for (const child of node.children || []) {
      const origin = { x: parentOrigin.x + (child.x ?? 0), y: parentOrigin.y + (child.y ?? 0) };
      absoluteOrigin.set(child.id, origin);
      boxes.set(child.id, { x: origin.x, y: origin.y, width: child.width ?? 0, height: child.height ?? 0 });
      walk(child, origin);
    }
  })(result, { x: 0, y: 0 });

  const routes: RouteMap = new Map();
  (function collectEdges(node: ElkNode) {
    for (const [id, points] of collectRoutes(node.edges, edge => absoluteOrigin.get(edge.container ?? "root") || { x: 0, y: 0 })) {
      routes.set(id, points);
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
// respect kaavando-dsl-architecture's exact node positions (which it can't - see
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
// Untagged elements are left at their kaavando-dsl-architecture-resolved position
// unchanged, since there is no partition to give ELK freedom within.
// Connections are NOT routed by ELK at all here - every connection, intra-
// or cross-partition, goes through the same avoidRouting.js/libavoid pass
// used by the main renderer, now that all node positions are fixed. This
// is a genuine hybrid, not a pure-ELK mode: ELK only ever answers "how
// should these nodes be arranged inside this one rectangle", the question
// it's actually good at without areas fighting its own algorithm.
export interface PartitionInfo { id: string; box: AbsoluteBox; label?: string }
export interface UnassignedElement { id: string; box: AbsoluteBox }
export interface LayoutWithElkPartitionsArgs {
  partitions: Map<string, PartitionInfo>;
  elementsByPartition: Map<string, SizedElement[]>;
  unassignedElements: UnassignedElement[];
}
export interface LayoutWithElkPartitionsResult { boxes: Map<string, AbsoluteBox> }

// partitions: Map(id -> {id, box: {x,y,width,height}, label?})
// elementsByPartition: Map(id -> [{id, box:{width,height}}])
// unassignedElements: [{id, box:{x,y,width,height}}] - kept at their given
//   (already-absolute) position unchanged
// Returns { boxes: Map(id -> {x,y,width,height}) } - absolute, canvas px.
export async function layoutWithElkPartitions({ partitions, elementsByPartition, unassignedElements }: LayoutWithElkPartitionsArgs): Promise<LayoutWithElkPartitionsResult> {
  const elk = await loadElk();
  const boxes = new Map<string, AbsoluteBox>();

  for (const el of unassignedElements) boxes.set(el.id, el.box);

  for (const { id: partitionId, box: partitionBox } of partitions.values()) {
    const elements = elementsByPartition.get(partitionId) || [];
    if (!elements.length) continue;

    const graph: ElkNode = {
      id: partitionId,
      layoutOptions: { ...COMPACT_SPACING, "elk.algorithm": "layered", "elk.direction": "DOWN" },
      children: elements.map(el => ({ id: el.id, width: el.box.width, height: el.box.height })),
      edges: []
    };
    const result = await elk.layout(graph);
    const children = result.children || [];

    const naturalWidth = Math.max(result.width || 0, ...children.map(c => (c.x ?? 0) + (c.width ?? 0)));
    const naturalHeight = Math.max(result.height || 0, ...children.map(c => (c.y ?? 0) + (c.height ?? 0)));
    // Fit, don't crop: ELK's natural layout for a handful of small nodes is
    // usually far smaller than the partition's authored box (built for
    // kaavando-dsl-architecture's own, more spacious grid arithmetic), so scaling UP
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

    for (const child of children) {
      boxes.set(child.id, {
        x: offsetX + (child.x ?? 0) * scale,
        y: offsetY + (child.y ?? 0) * scale,
        width: (child.width ?? 0) * scale,
        height: (child.height ?? 0) * scale
      });
    }
  }

  return { boxes };
}
