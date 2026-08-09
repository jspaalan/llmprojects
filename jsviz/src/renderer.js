import { createLayout } from "./layout.js";
import { orthogonalPath } from "./router.js";
import { portPoint } from "./ports.js";
import { h, text } from "./vdom.js";

const style = (value, fallback) => value == null ? fallback : value;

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

export function renderDiagram(model) {
  const layout = createLayout(model);
  const { boxes } = layout.resolveBoxes(model.elements, model.elementMap);

  const layers = [...model.layers].sort((a, b) => (a.zIndex || 0) - (b.zIndex || 0)).map(layer =>
    h("g", { "data-layer": layer.id || "", opacity: layer.opacity }, layer.elements.map(element => drawElement(element, boxes, layout)))
  );

  const connections = h("g", { "data-layer": "connections" }, model.connections.map((connection, index) => {
    const start = layout.port(boxes.get(connection.from.element), connection.from.port);
    const end = layout.port(boxes.get(connection.to.element), connection.to.port);
    const waypoints = (connection.waypoints || []).map(layout.point);
    return drawConnection(connection, index, start, end, waypoints);
  }));

  return h("svg", { viewBox: `0 0 ${model.canvas.width} ${model.canvas.height}`, role: "img", "aria-label": model.title || "Architecture diagram" }, [
    MARKERS,
    drawGrid(model, layout),
    ...layers,
    connections
  ]);
}

// Renders a Kaavandinho v1 document resolved by areas.js. Overlay badge
// offsets and connection waypoints are canvas px in v1 (see SPEC §6).
export function renderResolvedDiagram(resolved) {
  const boxes = new Map(resolved.boxes);
  const areas = h("g", { "data-layer": "areas" }, resolved.frames.map(frame => {
    boxes.set(frame.id, frame.box);
    return drawElement(frame, boxes, null);
  }));

  const content = h("g", { "data-layer": "content" }, resolved.elements.map(element => drawElement(element, boxes, null)));

  const connections = h("g", { "data-layer": "connections" }, resolved.connections.map((connection, index) => {
    const start = portPoint(boxes.get(connection.from.element), connection.from, resolved.ports.get(connection.from.element));
    const end = portPoint(boxes.get(connection.to.element), connection.to, resolved.ports.get(connection.to.element));
    return drawConnection(connection, index, start, end, connection.waypoints || []);
  }));

  const overlays = resolved.overlays.map(overlay =>
    h("g", { "data-layer": overlay.id || "overlay", opacity: overlay.opacity }, (overlay.elements || []).map(badge => drawBadge(badge, boxes, null)))
  );

  return h("svg", { viewBox: `0 0 ${resolved.canvas.width} ${resolved.canvas.height}`, role: "img", "aria-label": resolved.title || "Architecture diagram" }, [
    MARKERS, areas, content, connections, ...overlays
  ]);
}

function drawConnection(connection, index, start, end, waypoints) {
  const s = connection.style || {};
  return h("path", {
    d: orthogonalPath(start, end, waypoints), class: "connection",
    fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round",
    stroke: style(s.stroke, "#7dd3fc"), "stroke-width": style(s.strokeWidth, 2.5),
    "stroke-dasharray": s.dash, opacity: s.opacity,
    "marker-end": s.arrow === "none" ? null : "url(#arrow-end)",
    "marker-start": s.arrow === "both" ? "url(#arrow-start)" : null,
    "data-connection": connection.id || index
  });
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
  const children = [];

  children.push(h("rect", {
    x: b.x, y: b.y, width: b.width, height: b.height,
    rx: style(s.radius, isNode ? 12 : 10),
    fill: style(s.fill, isNode ? "#172b46" : isShape ? "#10243a" : "#0f2034"),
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
    const titleAtTop = element.kind === "container" || isOutline || isShape;
    const labelY = isNode && element.icon ? b.y + b.height * .72 : titleAtTop ? b.y + style(s.labelOffsetY, 20) : b.y + b.height / 2;
    const labelX = titleAtTop && s.labelAlign === "left" ? b.x + style(s.labelOffsetX, 14) : b.x + b.width / 2;
    children.push(buildLabel(element.label, labelX, labelY, element.kind, s));
  }

  if (s.watermark) {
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

function buildLabel(label, x, y, kind, s) {
  const lines = Array.isArray(label) ? label : String(label).split("\n");
  const anchor = s.labelAlign === "left" ? "start" : "middle";
  const isNode = kind === "node";
  const tspans = lines.map((line, i) => h("tspan", { x, dy: i ? "1.2em" : 0 }, [text(line)]));
  return h("text", {
    x, y: y - ((lines.length - 1) * 8),
    class: isNode ? "element-label" : `${kind}-label`,
    "font-size": style(s.fontSize, isNode ? 14 : 13),
    fill: style(s.labelColor, isNode ? "#edf5ff" : "#a9bdd5"),
    "font-weight": isNode ? 650 : 700,
    "letter-spacing": isNode ? null : ".06em",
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
