import { createLayout } from "./layout.js";
import { orthogonalPath, round } from "./router.js";
import { portPoint } from "./ports.js";
import { h, text } from "./vdom.js";
import { wrapLines } from "./textMetrics.js";
import { routeConnections } from "./avoidRouting.js";
import { layoutWithElk, layoutWithElkHierarchy } from "./elkLayout.js";

const style = (value, fallback) => value == null ? fallback : value;

// Picks a readable label color against an arbitrary box fill (e.g. a custom
// color carried over from an imported diagram) when the author hasn't set
// style.labelColor explicitly. The built-in default colors are light,
// tuned for this app's dark card fills; a light custom fill needs a dark
// label instead, or the two blend together. Unparseable/keyword fills
// (`"none"`, a CSS name) fall back to the light default, matching prior
// behavior for every fill this renderer set itself before this existed.
function parseHexColor(value) {
  const m = typeof value === "string" && /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.exec(value.trim());
  if (!m) return null;
  const hex = m[1].length === 3 ? m[1].split("").map(c => c + c).join("") : m[1];
  const n = parseInt(hex, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function contrastingLabelColor(fill, lightDefault, darkOnLight) {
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

export async function renderDiagram(model) {
  const layout = createLayout(model);
  const { boxes } = layout.resolveBoxes(model.elements, model.elementMap);

  const layers = [...model.layers].sort((a, b) => (a.zIndex || 0) - (b.zIndex || 0)).map(layer =>
    h("g", { "data-layer": layer.id || "", opacity: layer.opacity }, layer.elements.map(element => drawElement(element, boxes, layout)))
  );

  const descriptors = model.connections.map((connection, index) => ({
    key: connection.id ?? index, connection,
    from: { element: connection.from.element, port: connection.from.port, point: layout.port(boxes.get(connection.from.element), connection.from.port) },
    to: { element: connection.to.element, port: connection.to.port, point: layout.port(boxes.get(connection.to.element), connection.to.port) },
    waypoints: (connection.waypoints || []).map(layout.point)
  }));
  const routes = await tryRouteConnections(descriptors, boxes, new Set(boxes.keys()), new Map());

  const connections = h("g", { "data-layer": "connections" }, descriptors.map(d =>
    drawConnection(d.connection, d.key, d.from.point, d.to.point, d.waypoints, routes?.get(d.key))
  ));

  return h("svg", { viewBox: `0 0 ${model.canvas.width} ${model.canvas.height}`, role: "img", "aria-label": model.title || "Architecture diagram" }, [
    MARKERS,
    drawGrid(model, layout),
    ...layers,
    connections
  ]);
}

// Renders a Kaavandinho v1 document resolved by areas.js. Overlay badge
// offsets and connection waypoints are canvas px in v1 (see SPEC §6).
export async function renderResolvedDiagram(resolved) {
  const boxes = new Map(resolved.boxes);
  const frameIds = new Set(resolved.frames.map(f => f.id));
  const areas = h("g", { "data-layer": "areas" }, resolved.frames.map(frame => {
    boxes.set(frame.id, frame.box);
    return drawElement(frame, boxes, null);
  }));

  const content = h("g", { "data-layer": "content" }, resolved.elements.map(element => drawElement(element, boxes, null)));

  const badgeIds = new Set(resolved.overlays.flatMap(o => o.elements || []).filter(el => el.kind === "badge").map(el => el.id));
  // Frames are visual boundaries, never routing obstacles (see
  // src/avoidRouting.js); badges are small reference tags that often sit
  // deliberately on top of their target, so they're excluded too.
  const obstacleIds = new Set([...boxes.keys()].filter(id => !frameIds.has(id) && !badgeIds.has(id)));

  const descriptors = resolved.connections.map((connection, index) => ({
    key: connection.id ?? index, connection,
    from: { element: connection.from.element, port: connection.from.port, index: connection.from.index, point: portPoint(boxes.get(connection.from.element), connection.from, resolved.ports.get(connection.from.element)) },
    to: { element: connection.to.element, port: connection.to.port, index: connection.to.index, point: portPoint(boxes.get(connection.to.element), connection.to, resolved.ports.get(connection.to.element)) },
    waypoints: connection.waypoints || []
  }));
  const routes = await tryRouteConnections(descriptors, boxes, obstacleIds, resolved.ports);

  const connections = h("g", { "data-layer": "connections" }, descriptors.map(d =>
    drawConnection(d.connection, d.key, d.from.point, d.to.point, d.waypoints, routes?.get(d.key))
  ));

  const overlays = resolved.overlays.map(overlay =>
    h("g", { "data-layer": overlay.id || "overlay", opacity: overlay.opacity }, (overlay.elements || []).map(el => drawElement(el, boxes, null)))
  );

  return h("svg", { viewBox: `0 0 ${resolved.canvas.width} ${resolved.canvas.height}`, role: "img", "aria-label": resolved.title || "Architecture diagram" }, [
    MARKERS, areas, content, connections, ...overlays
  ]);
}

// A full alternative rendering of a resolved Kaavandinho document using
// elkjs for BOTH node placement and edge routing (see src/elkLayout.js),
// ignoring the areas/frames entirely - a flat auto-layout comparison, not a
// "same layout, different router" one. Exists purely so the tradeoff
// documented in docs/ROUTING.md (why libavoid, not ELK) can be seen
// directly, side by side with renderResolvedDiagram's output, in the
// browser demo's comparison tab.
export async function renderElkComparisonDiagram(resolved) {
  const realElements = [
    ...resolved.elements,
    ...resolved.overlays.flatMap(o => o.elements || []).filter(el => el.kind !== "badge")
  ];
  const elementDefs = new Map(realElements.map(el => [el.id, el]));
  const elements = realElements.map(el => ({ id: el.id, box: resolved.boxes.get(el.id) }));
  const connectionDefs = resolved.connections.map((connection, index) => ({ key: connection.id ?? index, connection }));
  const connections = connectionDefs.map(d => ({ key: d.key, from: d.connection.from.element, to: d.connection.to.element }));

  const { boxes, routes, canvas } = await layoutWithElk({ elements, connections });

  const content = h("g", { "data-layer": "content" }, [...boxes.keys()].map(id => drawElement(elementDefs.get(id), boxes, null)));
  const connectionsGroup = h("g", { "data-layer": "connections" },
    connectionDefs
      .map(d => ({ d, points: routes.get(String(d.key)) || [] }))
      .filter(({ points }) => points.length >= 2)
      .map(({ d, points }) => drawConnection(d.connection, d.key, points[0], points.at(-1), [], points))
  );

  return h("svg", { viewBox: `0 0 ${canvas.width} ${canvas.height}`, role: "img", "aria-label": (resolved.title || "Diagram") + " — ELK comparison" }, [
    MARKERS, content, connectionsGroup
  ]);
}

// Reconstructs Kaavandinho's own area containment tree from a resolved
// document's flat maps, for feeding to ELK as nested compound nodes
// (layoutWithElkHierarchy). areaBoxes keys are "/"-joined paths ("/" itself
// for the root, "dm", "dm/modulith", ...) - exactly a parent/child tree
// already, no geometric guessing needed (contrast with the drawio importer,
// which has to infer containment from bounding boxes because it has no
// structural source of truth). Frames are matched to their area by box
// object identity: areas.js always registers a frame's box as the same
// object reference it stores in areaBoxes for that path.
function buildAreaHierarchy(resolved) {
  const parentPathOf = raw => { const idx = raw.lastIndexOf("/"); return idx === -1 ? null : raw.slice(0, idx); };

  const frameByPath = new Map();
  for (const frame of resolved.frames) {
    for (const [path, box] of resolved.areaBoxes) {
      if (path !== "/" && box === frame.box) frameByPath.set(path, { label: frame.label, dashed: frame.kind === "outline" });
    }
  }

  // A coordinate-compression importer (toKaavandinho.js) produces many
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
  const climbToFramedAncestor = path => {
    for (let p = path && parentPathOf(path); p !== null; p = parentPathOf(p)) {
      if (frameByPath.has(p)) return p;
    }
    return null;
  };

  const areaTree = new Map(); // framed path -> { parent: framed-path|null, frame }
  for (const path of frameByPath.keys()) {
    areaTree.set(path, { parent: climbToFramedAncestor(path), frame: frameByPath.get(path) });
  }

  const elementsByArea = new Map();
  for (const element of resolved.elements) {
    const area = element.area || null;
    const key = area !== null && frameByPath.has(area) ? area : climbToFramedAncestor(area);
    if (!elementsByArea.has(key)) elementsByArea.set(key, []);
    elementsByArea.get(key).push({ id: element.id, box: resolved.boxes.get(element.id) });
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
export async function renderElkHierarchyComparisonDiagram(resolved) {
  const { areaTree, elementsByArea } = buildAreaHierarchy(resolved);
  const realElements = [
    ...resolved.elements,
    ...resolved.overlays.flatMap(o => o.elements || []).filter(el => el.kind !== "badge")
  ];
  const elementDefs = new Map(realElements.map(el => [el.id, el]));
  const connectionDefs = resolved.connections.map((connection, index) => ({ key: connection.id ?? index, connection }));
  const connections = connectionDefs.map(d => ({ key: d.key, from: d.connection.from.element, to: d.connection.to.element }));

  const { boxes, areaIds, routes, canvas } = await layoutWithElkHierarchy({ areaTree, elementsByArea, connections });

  const areaFrameOf = new Map([...areaTree].map(([path, info]) => [`__area__${path}`, info.frame]));
  const content = h("g", { "data-layer": "content" }, [...boxes.keys()].map(id => {
    if (areaIds.has(id)) {
      const frame = areaFrameOf.get(id);
      return drawElement({ id, kind: frame?.dashed ? "outline" : "container", label: frame?.label, style: { titleBarHeight: 0 } }, boxes, null);
    }
    return drawElement(elementDefs.get(id), boxes, null);
  }));

  const connectionsGroup = h("g", { "data-layer": "connections" },
    connectionDefs
      .map(d => ({ d, points: routes.get(String(d.key)) || [] }))
      .filter(({ points }) => points.length >= 2)
      .map(({ d, points }) => drawConnection(d.connection, d.key, points[0], points.at(-1), [], points))
  );

  return h("svg", { viewBox: `0 0 ${canvas.width} ${canvas.height}`, role: "img", "aria-label": (resolved.title || "Diagram") + " — ELK hierarchy comparison" }, [
    MARKERS, content, connectionsGroup
  ]);
}

// Tries the obstacle-avoiding libavoid router (see avoidRouting.js) for
// every connection at once (one Router transaction, not one per
// connection). Returns null - never a partial Map - on any failure (e.g.
// WASM unavailable in this environment, or bundled without it - see
// docs/STANDALONE.md), so callers fall back to the plain per-connection
// stub-based router uniformly rather than mixing routing styles in one
// diagram.
async function tryRouteConnections(descriptors, boxes, obstacleIds, ports) {
  if (!descriptors.length) return new Map();
  try {
    return await routeConnections({
      connections: descriptors.map(d => ({ key: d.key, from: d.from, to: d.to })),
      boxes, obstacleIds, ports
    });
  } catch (cause) {
    console.warn(`avoidRouting unavailable, falling back to the stub-based router for all connections: ${cause.message}`);
    return null;
  }
}

function pathFromPoints(points) {
  return points.map((p, i) => `${i ? "L" : "M"} ${round(p.x)} ${round(p.y)}`).join(" ");
}

function drawConnection(connection, key, start, end, waypoints, routedPoints) {
  const s = connection.style || {};
  const d = routedPoints && routedPoints.length
    ? pathFromPoints(routedPoints)
    : orthogonalPath(start, end, waypoints, { fromSide: connection.from?.port, toSide: connection.to?.port });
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
  const mid = midSource ? midSource[Math.floor(midSource.length / 2)] : { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
  const width = Math.max(24, String(connection.label).length * 6.2 + 12), height = 18;
  return h("g", { "data-connection-label": key }, [
    path,
    h("rect", { x: mid.x - width / 2, y: mid.y - height / 2, width, height, rx: height / 2, fill: "#0b1626", stroke: "#385879", "stroke-width": 1 }),
    h("text", { x: mid.x, y: mid.y, fill: "#dce8f7", "font-size": 11, "font-weight": 600, "text-anchor": "middle", "dominant-baseline": "middle" }, [text(connection.label)])
  ]);
}

function drawGrid(model, layout) {
  const columns = [];
  for (let c = 0; c <= model.grid.columns; c++) {
    const x = c === model.grid.columns ? model.canvas.width - layout.padding : layout.point({ c, r: 0 }).x;
    columns.push(h("line", { x1: x, y1: layout.padding, x2: x, y2: model.canvas.height - layout.padding }));
  }
  const rows = [];
  for (let r = 0; r <= model.grid.rows; r++) {
    const y = r === model.grid.rows ? model.canvas.height - layout.padding : layout.point({ c: 0, r }).y;
    rows.push(h("line", { x1: layout.padding, y1: y, x2: model.canvas.width - layout.padding, y2: y }));
  }
  return h("g", { class: "grid-lines", stroke: "#5f7898", "stroke-width": 1, opacity: 0 }, [...columns, ...rows]);
}

function drawElement(element, boxes, layout) {
  if (element.kind === "badge") return drawBadge(element, boxes, layout);
  const b = boxes.get(element.id), s = element.style || {};
  const isNode = element.kind === "node";
  const isOutline = element.kind === "outline";
  const isShape = element.kind === "shape";
  const isText = element.kind === "text";
  const children = [];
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
    const size = Math.min(style(s.iconSize, 42), b.height * .34), cx = b.x + b.width / 2, cy = b.y + b.height * .34;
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
    const labelY = isNode && element.icon ? b.y + b.height * .72 : titleAtTop ? b.y + style(s.labelOffsetY, isText ? 2 : 20) : b.y + b.height / 2;
    const labelX = titleAtTop && leftAlign ? b.x + style(s.labelOffsetX, isText ? 0 : 14) : b.x + b.width / 2;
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

function buildLabel(label, x, y, kind, s, maxWidth, fillColor) {
  const isNode = kind === "node";
  const isText = kind === "text";
  const fontSize = style(s.fontSize, isNode ? 14 : 13);
  const lines = wrapLines(label, fontSize, maxWidth);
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

function drawBadge(element, boxes, layout) {
  const target = typeof element.target === "string" ? { id: element.target } : element.target;
  const b = boxes.get(target.id), corner = target.corner || element.corner || "top-right", offset = element.offset || target.offset || { c: 0, r: 0 };
  const anchors = { "top-left": [b.x, b.y], "top-right": [b.x + b.width, b.y], "bottom-left": [b.x, b.y + b.height], "bottom-right": [b.x + b.width, b.y + b.height] };
  const [ax, ay] = anchors[corner] || anchors["top-right"];
  const [dx, dy] = layout ? [layout.cellWidth + layout.gap, layout.cellHeight + layout.gap] : [1, 1];
  const x = ax + (offset.c || offset.x || 0) * dx;
  const y = ay + (offset.r || offset.y || 0) * dy;
  const width = element.width || Math.max(28, String(element.label || "").length * 7 + 16), height = element.height || 24;
  return h("g", { "data-element-id": element.id, "data-kind": "badge" }, [
    h("rect", { x: x - width / 2, y: y - height / 2, width, height, rx: height / 2, fill: style(element.style?.fill, "#e11d48"), stroke: style(element.style?.stroke, "#fecdd3"), "stroke-width": style(element.style?.strokeWidth, 1.5) }),
    h("text", { x, y, class: "badge-text", fill: "white", "font-size": 11, "font-weight": 800, "text-anchor": "middle", "dominant-baseline": "middle" }, [text(element.label || "")])
  ]);
}
