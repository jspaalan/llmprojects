import { createLayout } from "./layout.ts";
import { orthogonalPath, round } from "./router.ts";
import { autoAnchor } from "./ports.ts";
import { h, text } from "./vdom.ts";
import { wrapLabel } from "./wrapParagraphs.ts";
import { routeConnections } from "./avoidRouting.ts";
import { layoutWithElk, layoutWithElkHierarchy, layoutWithElkPartitions } from "./elkLayout.ts";
import { computeBridges, pathWithBridges } from "./crossings.ts";
import { widenCorridors, assignCorridorTracks } from "./corridors.ts";
import type { Model, Connection } from "./model.ts";
import type { Layout, Rect } from "./layout.ts";
import type { Point, Side } from "./router.ts";
import type { VNode } from "./vdom.ts";
import type { ConnectionEnd as RouteConnectionEnd } from "./avoidRouting.ts";
import type { ResolvedDocument, DocConnection, Frame, ResolvedElement, OverlayElement, Partition } from "./areas.ts";
import type { AreaTree, SizedElement } from "./elkLayout.ts";

const BRIDGE_RADIUS = 6;

type Style = Record<string, unknown>;

const style = (value: unknown, fallback: unknown): unknown => value == null ? fallback : value;

// Picks a readable label color against an arbitrary box fill (e.g. a custom
// color carried over from an imported diagram) when the author hasn't set
// style.labelColor explicitly. The built-in default colors are light,
// tuned for this app's dark card fills; a light custom fill needs a dark
// label instead, or the two blend together. Unparseable/keyword fills
// (`"none"`, a CSS name) fall back to the light default, matching prior
// behavior for every fill this renderer set itself before this existed.
interface Rgb { r: number; g: number; b: number }

function parseHexColor(value: unknown): Rgb | null {
  const m = typeof value === "string" && /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.exec(value.trim());
  if (!m) return null;
  const hex = m[1]!.length === 3 ? m[1]!.split("").map(c => c + c).join("") : m[1]!;
  const n = parseInt(hex, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function contrastingLabelColor(fill: unknown, lightDefault: string, darkOnLight: string): string {
  const rgb = parseHexColor(fill);
  if (!rgb) return lightDefault;
  const luminance = (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255;
  return luminance > 0.6 ? darkOnLight : lightDefault;
}

// refX/refY MUST equal the triangle's own tip coordinates (not "close to
// the tip"). orient="auto" rotates the marker around (refX, refY), so
// pinning that point to the tip guarantees the visible tip lands exactly on
// the path's anchor coordinate regardless of stroke-width or rotation —
// arrow-end's tip is (9, 4.5); arrow-start's tip is (0, 4.5). An earlier
// version used refX=8/refX=1 (1 unit off), which — combined with
// markerUnits="strokeWidth" — visibly sank the tip by 1×stroke-width past
// the anchor, growing with any per-connection strokeWidth override.
const MARKERS = h("defs", {}, [
  h("marker", { id: "arrow-end", markerWidth: 9, markerHeight: 9, refX: 9, refY: 4.5, orient: "auto", markerUnits: "strokeWidth" }, [
    h("path", { d: "M0,0 L9,4.5 L0,9 z", fill: "context-stroke" })
  ]),
  h("marker", { id: "arrow-start", markerWidth: 9, markerHeight: 9, refX: 0, refY: 4.5, orient: "auto-start-reverse", markerUnits: "strokeWidth" }, [
    h("path", { d: "M9,0 L0,4.5 L9,9 z", fill: "context-stroke" })
  ])
]);

// Any of model.ts's Connection or areas.ts's DocConnection - both are
// "author-declared, permissive-index-signature" document shapes, and this
// module only ever reads `.from`/`.to`/`.style`/`.label`/`.waypoints` off
// either, never anything kind-specific.
interface RenderConnection { from?: { element: string }; to?: { element: string }; style?: Style; label?: unknown; waypoints?: unknown; [key: string]: unknown }

// model.ts's RawLayer only declares `elements` (permissive fields like id/
// opacity/zIndex aren't part of its validated shape, but this renderer
// still reads them from the author-provided document).
interface LayerMeta { id?: string; opacity?: unknown; zIndex?: number }

interface ConnectionDescriptor {
  key: string | number;
  connection: RenderConnection;
  checkpoints?: Point[];
  from: RouteConnectionEnd;
  to: RouteConnectionEnd;
  waypoints: Point[];
}

export async function renderDiagram(model: Model): Promise<VNode> {
  const layout = createLayout(model);
  const { boxes } = layout.resolveBoxes(model.elements, model.elementMap);

  const layers = [...model.layers!].sort((a, b) => ((a as LayerMeta).zIndex || 0) - ((b as LayerMeta).zIndex || 0)).map(layer =>
    h("g", { "data-layer": (layer as LayerMeta).id || "", opacity: (layer as LayerMeta).opacity }, (layer.elements || []).map(element => drawElement(element as unknown as DrawableElement, boxes, layout)))
  );

  const descriptors: ConnectionDescriptor[] = model.connections.map((connection, index) => {
    const fromBox = boxes.get(connection.from.element)!, toBox = boxes.get(connection.to.element)!;
    const from = autoAnchor(fromBox, toBox), to = autoAnchor(toBox, fromBox);
    const cellWaypoints = ((connection as RenderConnection).waypoints as unknown as { c: number; r: number }[] | undefined) || [];
    return {
      key: (connection as RenderConnection).id as string | number ?? index, connection: connection as RenderConnection,
      from: { element: connection.from.element, port: from.side, point: from.point, t: from.t },
      to: { element: connection.to.element, port: to.side, point: to.point, t: to.t },
      waypoints: cellWaypoints.map(layout.point)
    };
  });
  const routes = await tryRouteConnections(descriptors, boxes, new Set(boxes.keys()));

  const connections = h("g", { "data-layer": "connections" }, drawRoutedConnections(descriptors.map(d => ({
    connection: d.connection, key: d.key, start: d.from.point!, end: d.to.point!, waypoints: d.waypoints,
    routedPoints: routes?.get(String(d.key)), fromSide: d.from.port, toSide: d.to.port
  }))));

  return h("svg", { viewBox: `0 0 ${model.canvas.width} ${model.canvas.height}`, role: "img", "aria-label": model.title || "Architecture diagram" }, [
    MARKERS,
    drawGrid(model, layout),
    ...layers,
    connections
  ]);
}

// Renders a kaavando-dsl-architecture v1 document resolved by areas.js. Overlay badge
// offsets and connection waypoints are canvas px in v1 (see SPEC §6).
export async function renderResolvedDiagram(rawResolved: ResolvedDocument): Promise<VNode> {
  // Widens the gap between two sibling areas when several connections need
  // to share it as a corridor - see src/corridors.ts and docs/ROUTING.md's
  // "Corridor widening". A no-op (same object back) for the common case of
  // no crowded corridors, so most diagrams are entirely unaffected; canvas
  // size only ever grows, and only when it actually needs to.
  const resolved = widenCorridors(rawResolved);
  const boxes = new Map(resolved.boxes);
  const frameIds = new Set(resolved.frames.map(f => f.id));
  const areas = h("g", { "data-layer": "areas" }, resolved.frames.map(frame => {
    boxes.set(frame.id, frame.box);
    return drawElement(frame as unknown as DrawableElement, boxes, null);
  }));

  const content = h("g", { "data-layer": "content" }, resolved.elements.map(element => drawElement(element as unknown as DrawableElement, boxes, null)));

  const badgeIds = new Set(resolved.overlays.flatMap(o => o.elements || []).filter(el => el.kind === "badge").map(el => el.id!));
  // Frames are visual boundaries, never routing obstacles (see
  // src/avoidRouting.ts); badges are small reference tags that often sit
  // deliberately on top of their target, so they're excluded too.
  const obstacleIds = new Set([...boxes.keys()].filter(id => !frameIds.has(id) && !badgeIds.has(id)));

  // Spreads connections that share one (already widened) corridor across
  // distinct tracks within it - see src/corridors.ts's assignCorridorTracks.
  const trackCheckpoints = assignCorridorTracks(resolved);
  const descriptors: ConnectionDescriptor[] = resolved.connections.map((connection, index) => {
    const fromBox = boxes.get(connection.from!.element)!, toBox = boxes.get(connection.to!.element)!;
    const from = autoAnchor(fromBox, toBox), to = autoAnchor(toBox, fromBox);
    const key = connection.id ?? index;
    const checkpoint = trackCheckpoints.get(key);
    return {
      key, connection, checkpoints: checkpoint ? [checkpoint] : undefined,
      from: { element: connection.from!.element, port: from.side, point: from.point, t: from.t },
      to: { element: connection.to!.element, port: to.side, point: to.point, t: to.t },
      waypoints: connection.waypoints || []
    };
  });
  const routes = await tryRouteConnections(descriptors, boxes, obstacleIds);

  const connections = h("g", { "data-layer": "connections" }, drawRoutedConnections(descriptors.map(d => ({
    connection: d.connection, key: d.key, start: d.from.point!, end: d.to.point!, waypoints: d.waypoints,
    routedPoints: routes?.get(String(d.key)), fromSide: d.from.port, toSide: d.to.port
  }))));

  const overlays = resolved.overlays.map(overlay =>
    h("g", { "data-layer": overlay.id || "overlay", opacity: (overlay as { opacity?: unknown }).opacity }, (overlay.elements || []).map(el => drawElement(el as unknown as DrawableElement, boxes, null)))
  );

  return h("svg", { viewBox: `0 0 ${resolved.canvas.width} ${resolved.canvas.height}`, role: "img", "aria-label": resolved.title || "Architecture diagram" }, [
    MARKERS, areas, content, connections, ...overlays
  ]);
}

// A full alternative rendering of a resolved kaavando-dsl-architecture document using
// elkjs for BOTH node placement and edge routing (see src/elkLayout.js),
// ignoring the areas/frames entirely - a flat auto-layout comparison, not a
// "same layout, different router" one. Exists purely so the tradeoff
// documented in docs/ROUTING.md (why libavoid, not ELK) can be seen
// directly, side by side with renderResolvedDiagram's output, in the
// browser demo's comparison tab.
export async function renderElkComparisonDiagram(resolved: ResolvedDocument): Promise<VNode> {
  const realElements: (ResolvedElement | OverlayElement)[] = [
    ...resolved.elements,
    ...resolved.overlays.flatMap(o => o.elements || []).filter(el => el.kind !== "badge")
  ];
  const elementDefs = new Map(realElements.map(el => [el.id!, el]));
  const elements: SizedElement[] = realElements.map(el => ({ id: el.id!, box: resolved.boxes.get(el.id!)! }));
  const connectionDefs = resolved.connections.map((connection, index) => ({ key: connection.id ?? index, connection }));
  const connections = connectionDefs.map(d => ({ key: d.key, from: d.connection.from!.element, to: d.connection.to!.element }));

  const { boxes, routes, canvas } = await layoutWithElk({ elements, connections });

  const content = h("g", { "data-layer": "content" }, [...boxes.keys()].map(id => drawElement(elementDefs.get(id) as unknown as DrawableElement, boxes, null)));
  const connectionsGroup = h("g", { "data-layer": "connections" }, drawRoutedConnections(
    connectionDefs
      .map(d => ({ d, points: routes.get(String(d.key)) || [] }))
      .filter(({ points }) => points.length >= 2)
      .map(({ d, points }) => ({ connection: d.connection as RenderConnection, key: d.key, start: points[0]!, end: points.at(-1)!, routedPoints: points }))
  ));

  return h("svg", { viewBox: `0 0 ${canvas.width} ${canvas.height}`, role: "img", "aria-label": (resolved.title || "Diagram") + " — ELK comparison" }, [
    MARKERS, content, connectionsGroup
  ]);
}

interface AreaFrameInfo { label?: string; dashed?: boolean }

// Reconstructs kaavando-dsl-architecture's own area containment tree from a resolved
// document's flat maps, for feeding to ELK as nested compound nodes
// (layoutWithElkHierarchy). areaBoxes keys are "/"-joined paths ("/" itself
// for the root, "dm", "dm/modulith", ...) - exactly a parent/child tree
// already, no geometric guessing needed (contrast with the drawio importer,
// which has to infer containment from bounding boxes because it has no
// structural source of truth). Frames are matched to their area by box
// object identity: areas.js always registers a frame's box as the same
// object reference it stores in areaBoxes for that path.
function buildAreaHierarchy(resolved: ResolvedDocument): { areaTree: AreaTree; elementsByArea: Map<string | null, SizedElement[]> } {
  const parentPathOf = (raw: string): string | null => { const idx = raw.lastIndexOf("/"); return idx === -1 ? null : raw.slice(0, idx); };

  const frameByPath = new Map<string, AreaFrameInfo>();
  for (const frame of resolved.frames) {
    for (const [path, box] of resolved.areaBoxes) {
      if (path !== "/" && box === frame.box) frameByPath.set(path, { label: frame.label, dashed: frame.kind === "outline" });
    }
  }

  // A coordinate-compression importer (toArchitectureDsl.js) produces many
  // purely structural, single-child "pass-through" areas with no frame of
  // their own - real drawio containers rarely nest to exactly one grid cell
  // per level, but our compression does. Modeling every one of those as its
  // own ELK compound node produced a deep stack of near-empty padded boxes
  // instead of a few meaningful groups (found by testing against real,
  // complex import data - the hand-authored demo's shallow, fully-framed
  // area tree hid this entirely). Only areas with a real frame - exactly
  // the ones libavoid's own rendering draws a border around - become ELK
  // compound nodes; everything else is flattened onto its nearest framed
  // ancestor (or the root).
  const climbToFramedAncestor = (path: string | null): string | null => {
    for (let p = path && parentPathOf(path); p !== null; p = parentPathOf(p)) {
      if (frameByPath.has(p)) return p;
    }
    return null;
  };

  const areaTree: AreaTree = new Map(); // framed path -> { parent: framed-path|null, frame }
  for (const path of frameByPath.keys()) {
    areaTree.set(path, { parent: climbToFramedAncestor(path), frame: frameByPath.get(path)! });
  }

  const elementsByArea = new Map<string | null, SizedElement[]>();
  for (const element of resolved.elements) {
    const area = element.area || null;
    const key = area !== null && frameByPath.has(area) ? area : climbToFramedAncestor(area);
    if (!elementsByArea.has(key)) elementsByArea.set(key, []);
    elementsByArea.get(key)!.push({ id: element.id!, box: resolved.boxes.get(element.id!)! });
  }
  return { areaTree, elementsByArea };
}

// Like renderElkComparisonDiagram, but gives ELK the real area containment
// tree as nested compound nodes (elk.hierarchyHandling=INCLUDE_CHILDREN),
// instead of flattening everything - see docs/ROADMAP.md's "ELK fork
// evaluation" for why this native mechanism, not a fork, was the answer to
// "can ELK be made area-aware". Area *sizes* are still ELK's own to decide
// here (grown to fit content); this answers "does ELK's hierarchy support
// arrange our areas sensibly", not "can it fit our exact geometry".
export async function renderElkHierarchyComparisonDiagram(resolved: ResolvedDocument): Promise<VNode> {
  const { areaTree, elementsByArea } = buildAreaHierarchy(resolved);
  const realElements: (ResolvedElement | OverlayElement)[] = [
    ...resolved.elements,
    ...resolved.overlays.flatMap(o => o.elements || []).filter(el => el.kind !== "badge")
  ];
  const elementDefs = new Map(realElements.map(el => [el.id!, el]));
  const connectionDefs = resolved.connections.map((connection, index) => ({ key: connection.id ?? index, connection }));
  const connections = connectionDefs.map(d => ({ key: d.key, from: d.connection.from!.element, to: d.connection.to!.element }));

  const { boxes, areaIds, routes, canvas } = await layoutWithElkHierarchy({ areaTree, elementsByArea, connections });

  const areaFrameOf = new Map([...areaTree].map(([path, info]) => [`__area__${path}`, info.frame]));
  const content = h("g", { "data-layer": "content" }, [...boxes.keys()].map(id => {
    if (areaIds.has(id)) {
      const frame = areaFrameOf.get(id);
      return drawElement({ id, kind: frame?.dashed ? "outline" : "container", label: frame?.label, style: { titleBarHeight: 0 } }, boxes, null);
    }
    return drawElement(elementDefs.get(id) as unknown as DrawableElement, boxes, null);
  }));

  const connectionsGroup = h("g", { "data-layer": "connections" }, drawRoutedConnections(
    connectionDefs
      .map(d => ({ d, points: routes.get(String(d.key)) || [] }))
      .filter(({ points }) => points.length >= 2)
      .map(({ d, points }) => ({ connection: d.connection as RenderConnection, key: d.key, start: points[0]!, end: points.at(-1)!, routedPoints: points }))
  ));

  return h("svg", { viewBox: `0 0 ${canvas.width} ${canvas.height}`, role: "img", "aria-label": (resolved.title || "Diagram") + " — ELK hierarchy comparison" }, [
    MARKERS, content, connectionsGroup
  ]);
}

// A third comparison mode, testing the relaxation in docs/SPEC.md §12
// ("Partitions") and docs/ROADMAP.md's "Partitioned ELK experiment": ELK
// freely arranges the elements tagged with each flat, non-overlapping
// `doc.partitions` rectangle (see layoutWithElkPartitions for the
// mechanism), untagged elements keep their normal kaavando-dsl-architecture position,
// and libavoid - not ELK - routes every connection over the result. Falls
// back to plain layoutWithElk-style behavior when the document declares no
// partitions at all (every element is "unassigned", so this just re-draws
// kaavando-dsl-architecture's own resolved positions with libavoid routing - the
// degenerate case is intentionally identical to renderResolvedDiagram
// minus the area frames, not an error).
export async function renderElkPartitionedComparisonDiagram(rawResolved: ResolvedDocument): Promise<VNode> {
  // Same corridor-widening as renderResolvedDiagram (src/corridors.ts) -
  // untagged elements keep their normal kaavando-dsl-architecture position in this mode,
  // so the same cross-area-corridor crowding applies to them identically;
  // partition-tagged elements get overwritten by ELK below regardless, so
  // widening never fights with that separate, incompatible non-overlapping-
  // region mechanism.
  const resolved = widenCorridors(rawResolved);
  const realElements: (ResolvedElement | OverlayElement)[] = [
    ...resolved.elements,
    ...resolved.overlays.flatMap(o => o.elements || []).filter(el => el.kind !== "badge")
  ];
  const elementDefs = new Map(realElements.map(el => [el.id!, el]));

  const elementsByPartition = new Map<string, SizedElement[]>();
  const unassignedElements: { id: string; box: Rect }[] = [];
  for (const el of realElements) {
    const box = resolved.boxes.get(el.id!)!;
    const partition = (el as { partition?: string }).partition;
    if (partition != null) {
      if (!elementsByPartition.has(partition)) elementsByPartition.set(partition, []);
      elementsByPartition.get(partition)!.push({ id: el.id!, box });
    } else {
      unassignedElements.push({ id: el.id!, box });
    }
  }

  const { boxes: elkBoxes } = await layoutWithElkPartitions({ partitions: resolved.partitions as unknown as Map<string, { id: string; box: Rect; label?: string }>, elementsByPartition, unassignedElements });
  // Baseline includes area frame boxes too (unaffected by this experiment,
  // but still needed so a connection referencing a frame id per SPEC.md
  // §6b can resolve its point), then ELK's decided positions overwrite the
  // real elements on top.
  const boxes = new Map(resolved.boxes);
  for (const [id, box] of elkBoxes) boxes.set(id, box);

  const partitionFrames = h("g", { "data-layer": "partitions" }, [...resolved.partitions.values()].map((p: Partition) =>
    drawElement({ id: `__partition__${p.id}`, kind: "outline", label: p.label, style: { titleBarHeight: 0, dash: "6 5" } }, new Map([[`__partition__${p.id}`, p.box]]), null)
  ));
  const content = h("g", { "data-layer": "content" }, realElements.map(el => drawElement(el as unknown as DrawableElement, boxes, null)));

  // Only the real (tagged or unassigned) elements are routing obstacles -
  // area frames (still present in `boxes` for §6b connections) and
  // partition outlines are visual only, exactly like renderResolvedDiagram.
  const obstacleIds = new Set(realElements.map(el => el.id!));
  const trackCheckpoints = assignCorridorTracks(resolved);
  const descriptors: ConnectionDescriptor[] = resolved.connections.map((connection, index) => {
    const fromBox = boxes.get(connection.from!.element)!, toBox = boxes.get(connection.to!.element)!;
    const from = autoAnchor(fromBox, toBox), to = autoAnchor(toBox, fromBox);
    const key = connection.id ?? index;
    const checkpoint = trackCheckpoints.get(key);
    return {
      key, connection, checkpoints: checkpoint ? [checkpoint] : undefined,
      from: { element: connection.from!.element, port: from.side, point: from.point, t: from.t },
      to: { element: connection.to!.element, port: to.side, point: to.point, t: to.t },
      waypoints: []
    };
  });
  const routes = await tryRouteConnections(descriptors, boxes, obstacleIds);
  const connectionsGroup = h("g", { "data-layer": "connections" }, drawRoutedConnections(descriptors.map(d => ({
    connection: d.connection, key: d.key, start: d.from.point!, end: d.to.point!,
    routedPoints: routes?.get(String(d.key)), fromSide: d.from.port, toSide: d.to.port
  }))));

  return h("svg", { viewBox: `0 0 ${resolved.canvas.width} ${resolved.canvas.height}`, role: "img", "aria-label": (resolved.title || "Diagram") + " — ELK partitioned comparison" }, [
    MARKERS, partitionFrames, content, connectionsGroup
  ]);
}

// Tries the obstacle-avoiding libavoid router (see avoidRouting.ts) for
// every connection at once (one Router transaction, not one per
// connection). Returns null - never a partial Map - on any failure (e.g.
// WASM unavailable in this environment, or bundled without it - see
// docs/STANDALONE.md), so callers fall back to the plain per-connection
// stub-based router uniformly rather than mixing routing styles in one
// diagram.
async function tryRouteConnections(descriptors: ConnectionDescriptor[], boxes: Map<string, Rect>, obstacleIds: Iterable<string>): Promise<Map<string, Point[]> | null> {
  if (!descriptors.length) return new Map();
  try {
    return await routeConnections({
      connections: descriptors.map(d => ({ key: String(d.key), from: d.from, to: d.to, checkpoints: d.checkpoints })),
      boxes, obstacleIds
    });
  } catch (cause) {
    console.warn(`avoidRouting unavailable, falling back to the stub-based router for all connections: ${(cause as Error).message}`);
    return null;
  }
}

function pathFromPoints(points: Point[]): string {
  return points.map((p, i) => `${i ? "L" : "M"} ${round(p.x)} ${round(p.y)}`).join(" ");
}

interface RoutedConnectionItem {
  connection: RenderConnection;
  key: string | number;
  start: Point;
  end: Point;
  waypoints?: Point[];
  routedPoints?: Point[] | null;
  fromSide?: Side;
  toSide?: Side;
}

// Shared by every render*Diagram function: computes crossing bridges once
// across the whole set of routed connections (document/z-order - later
// entries are drawn on top and bridge over earlier ones, see
// src/crossings.ts), then draws every connection. `items[].routedPoints`
// may be absent/empty (falls back to orthogonalPath, no bridges - the stub
// router's paths aren't real polylines to cross-check against).
function drawRoutedConnections(items: RoutedConnectionItem[]): VNode[] {
  const polylines = items.filter((it): it is RoutedConnectionItem & { routedPoints: Point[] } => Boolean(it.routedPoints && it.routedPoints.length >= 2)).map(it => ({ key: String(it.key), points: it.routedPoints }));
  const bridges = computeBridges(polylines);
  return items.map(it => drawConnection(it.connection, it.key, it.start, it.end, it.waypoints || [], it.routedPoints ?? undefined, it.fromSide, it.toSide, bridges.get(String(it.key))));
}

function drawConnection(connection: RenderConnection, key: string | number, start: Point, end: Point, waypoints: Point[], routedPoints: Point[] | undefined, fromSide: Side | undefined, toSide: Side | undefined, bridgePoints: { segmentIndex: number; point: Point }[] | undefined): VNode {
  const s: Style = connection.style || {};
  const d = routedPoints && routedPoints.length
    ? (bridgePoints && bridgePoints.length ? pathWithBridges(routedPoints, bridgePoints, BRIDGE_RADIUS, round) : pathFromPoints(routedPoints))
    : orthogonalPath(start, end, waypoints, { fromSide, toSide });
  const path = h("path", {
    d, class: "connection",
    fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round",
    stroke: style(s.stroke, "#7dd3fc"), "stroke-width": style(s.strokeWidth, 2.5),
    "stroke-dasharray": s.dash, opacity: s.opacity,
    "marker-end": s.arrow === "none" ? null : "url(#arrow-end)",
    "marker-start": s.arrow === "both" ? "url(#arrow-start)" : null,
    "data-connection": key
  });
  if (!connection.label) return path;
  const midSource = routedPoints && routedPoints.length ? routedPoints : (waypoints.length ? waypoints : null);
  const mid = midSource ? midSource[Math.floor(midSource.length / 2)]! : { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
  const width = Math.max(24, String(connection.label).length * 6.2 + 12), height = 18;
  return h("g", { "data-connection-label": key }, [
    path,
    h("rect", { x: mid.x - width / 2, y: mid.y - height / 2, width, height, rx: height / 2, fill: "#0b1626", stroke: "#385879", "stroke-width": 1 }),
    h("text", { x: mid.x, y: mid.y, fill: "#dce8f7", "font-size": 11, "font-weight": 600, "text-anchor": "middle", "dominant-baseline": "middle" }, [text(connection.label)])
  ]);
}

function drawGrid(model: Model, layout: Layout): VNode {
  const columns: VNode[] = [];
  for (let c = 0; c <= model.grid.columns; c++) {
    const x = c === model.grid.columns ? model.canvas.width - layout.padding : layout.point({ c, r: 0 }).x;
    columns.push(h("line", { x1: x, y1: layout.padding, x2: x, y2: model.canvas.height - layout.padding }));
  }
  const rows: VNode[] = [];
  for (let r = 0; r <= model.grid.rows; r++) {
    const y = r === model.grid.rows ? model.canvas.height - layout.padding : layout.point({ c: 0, r }).y;
    rows.push(h("line", { x1: layout.padding, y1: y, x2: model.canvas.width - layout.padding, y2: y }));
  }
  return h("g", { class: "grid-lines", stroke: "#5f7898", "stroke-width": 1, opacity: 0 }, [...columns, ...rows]);
}

interface BadgeOffset { c?: number; r?: number; x?: number; y?: number }
interface DrawableElement {
  id: string;
  kind: string;
  label?: string;
  icon?: unknown;
  style?: Style;
  target?: string | ({ id: string } & { corner?: string; offset?: BadgeOffset });
  corner?: string;
  offset?: BadgeOffset;
  width?: number;
  height?: number;
  [key: string]: unknown;
}

function drawElement(element: DrawableElement, boxes: Map<string, Rect>, layout: Layout | null): VNode {
  if (element.kind === "badge") return drawBadge(element, boxes, layout);
  const b = boxes.get(element.id)!, s: Style = element.style || {};
  const isNode = element.kind === "node";
  const isOutline = element.kind === "outline";
  const isShape = element.kind === "shape";
  const isText = element.kind === "text";
  const children: VNode[] = [];
  const fillColor = style(s.fill, isNode ? "#172b46" : isShape ? "#10243a" : "#0f2034");

  // `text` is a plain caption: no box, no fill, no stroke, ever - unlike the
  // other kinds, there is no style override that draws one, because the
  // point of this kind is not needing to know fill:none/stroke:none exists.
  if (!isText) {
    children.push(h("rect", {
      x: b.x, y: b.y, width: b.width, height: b.height,
      rx: style(s.radius, isNode ? 12 : 10),
      fill: fillColor,
      stroke: style(s.stroke, isNode ? "#4f89bd" : "#385879"),
      "stroke-width": style(s.strokeWidth, 2),
      "stroke-dasharray": style(s.dash, isOutline ? "8 6" : null)
    }));

    if (s.titleBar) {
      const titleHeight = style(s.titleBarHeight, 28);
      children.push(h("rect", {
        x: b.x, y: b.y, width: b.width, height: titleHeight,
        rx: style(s.radius, 10), fill: style(s.titleBarFill, s.stroke || "#385879"), opacity: style(s.titleBarOpacity, .22)
      }));
    }
  }

  if (isNode && element.icon) {
    const size = Math.min(style(s.iconSize, 42) as number, b.height * .34), cx = b.x + b.width / 2, cy = b.y + b.height * .34;
    const accent = style(s.accent, "#67e8f9");
    children.push(h("rect", {
      x: cx - size / 2, y: cy - size / 2, width: size, height: size, rx: style(s.iconRadius, 9), class: "icon-placeholder",
      fill: "#0c1828", stroke: accent, "stroke-width": 1.5, color: accent
    }));
    children.push(h("text", {
      x: cx, y: cy + 1, class: "icon-text", "font-size": Math.max(8, size * .26),
      fill: accent, "font-weight": 800, "text-anchor": "middle", "dominant-baseline": "middle"
    }, [text(String(element.icon).slice(0, 6).toUpperCase())]));
  }

  if (element.label) {
    const titleAtTop = element.kind === "container" || isOutline || isShape || isText;
    // `text` defaults to left-aligned, flush against the box's top-left
    // corner (a caption, not a card title) - the other title-at-top kinds
    // keep their existing centered default unless labelAlign opts in.
    const leftAlign = isText ? s.labelAlign !== "center" : s.labelAlign === "left";
    const labelY = isNode && element.icon ? b.y + b.height * .72 : titleAtTop ? b.y + (style(s.labelOffsetY, isText ? 2 : 20) as number) : b.y + b.height / 2;
    const labelX = titleAtTop && leftAlign ? b.x + (style(s.labelOffsetX, isText ? 0 : 14) as number) : b.x + b.width / 2;
    const maxWidth = Math.max(20, b.width - (isText ? 4 : 16));
    children.push(buildLabel(element.label, labelX, labelY, element.kind, s, maxWidth, isText ? null : fillColor));
  }

  if (s.watermark && !isText) {
    children.push(h("text", {
      x: b.x + b.width / 2, y: b.y + b.height / 2,
      fill: style(s.watermarkColor, s.stroke || "#7aa2c8"),
      opacity: style(s.watermarkOpacity, .12),
      "font-size": style(s.watermarkSize, Math.min(46, b.width / 6)),
      "font-weight": 800, "text-anchor": "middle", "dominant-baseline": "middle"
    }, [text(s.watermark)]));
  }

  return h("g", { "data-element-id": element.id, "data-kind": element.kind, opacity: s.opacity }, children);
}

function buildLabel(label: string, x: number, y: number, kind: string, s: Style, maxWidth: number, fillColor: unknown): VNode {
  const isNode = kind === "node";
  const isText = kind === "text";
  const fontSize = style(s.fontSize, isNode ? 14 : 13) as number;
  const lines = wrapLabel(label, fontSize, maxWidth);
  const anchor = isText ? (s.labelAlign === "center" ? "middle" : "start") : (s.labelAlign === "left" ? "start" : "middle");
  const tspans = lines.map((line, i) => h("tspan", { x, dy: i ? "1.2em" : 0 }, [text(line)]));
  const defaultColor = isNode
    ? contrastingLabelColor(fillColor, "#edf5ff", "#0f2034")
    : isText ? "#c7d5e6" : contrastingLabelColor(fillColor, "#a9bdd5", "#243040");
  return h("text", {
    x, y: y - (isText ? 0 : (lines.length - 1) * 8),
    class: isNode ? "element-label" : `${kind}-label`,
    "font-size": fontSize,
    fill: style(s.labelColor, defaultColor),
    "font-weight": isNode ? 650 : isText ? 500 : 700,
    "letter-spacing": isNode || isText ? null : ".06em",
    "dominant-baseline": isNode ? "middle" : null,
    "text-anchor": anchor
  }, tspans);
}

function drawBadge(element: DrawableElement, boxes: Map<string, Rect>, layout: Layout | null): VNode {
  const target = typeof element.target === "string" ? { id: element.target } : element.target!;
  const b = boxes.get(target.id)!, corner = target.corner || element.corner || "top-right", offset = element.offset || target.offset || { c: 0, r: 0 };
  const anchors: Record<string, [number, number]> = { "top-left": [b.x, b.y], "top-right": [b.x + b.width, b.y], "bottom-left": [b.x, b.y + b.height], "bottom-right": [b.x + b.width, b.y + b.height] };
  const [ax, ay] = anchors[corner] || anchors["top-right"]!;
  const [dx, dy] = layout ? [layout.cellWidth + layout.gap, layout.cellHeight + layout.gap] : [1, 1];
  const x = ax + (offset.c || offset.x || 0) * dx;
  const y = ay + (offset.r || offset.y || 0) * dy;
  const width = element.width || Math.max(28, String(element.label || "").length * 7 + 16), height = element.height || 24;
  const s = element.style as Style | undefined;
  return h("g", { "data-element-id": element.id, "data-kind": "badge" }, [
    h("rect", { x: x - width / 2, y: y - height / 2, width, height, rx: height / 2, fill: style(s?.fill, "#e11d48"), stroke: style(s?.stroke, "#fecdd3"), "stroke-width": style(s?.strokeWidth, 1.5) }),
    h("text", { x, y, class: "badge-text", fill: "white", "font-size": 11, "font-weight": 800, "text-anchor": "middle", "dominant-baseline": "middle" }, [text(element.label || "")])
  ]);
}
