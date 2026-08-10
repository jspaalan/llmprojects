import { KINDS } from "./model.js";
import { createGridSpace } from "./layout.js";
import { resolveTracks } from "./tracks.js";
import { validatePortsDeclaration, validatePortRef } from "./ports.js";

const DEFAULT_TITLE_BAR = 28;

export function resolveDocument(doc) {
  if (!doc || typeof doc !== "object") throw new Error("Document must be an object");
  for (const key of ["width", "height"]) if (!(doc.canvas?.[key] > 0)) throw new Error(`canvas.${key} must be a positive number`);
  if (!doc.area || typeof doc.area !== "object") throw new Error("Document needs a root area");

  const warnings = [];
  const overflowMode = doc.overflow ?? "error";
  const report = message => {
    if (overflowMode === "warn") warnings.push(message); else throw new Error(message);
  };

  const frames = [];
  const elements = [];
  const boxes = new Map();
  const areaBoxes = new Map();
  const ports = new Map();

  walkArea(doc.area, { x: 0, y: 0, width: doc.canvas.width, height: doc.canvas.height }, "", { frames, elements, boxes, areaBoxes, ports, report });

  // Overlays are z-ordered free-form layers, painted after the area tree, for
  // content that doesn't need (or doesn't fit) the grid's stability
  // guarantees: badges (small target-relative tags) and free elements
  // (any KIND positioned by an absolute canvas-px box, bypassing the grid
  // entirely - e.g. content demoted by an importer because it didn't align
  // to a clean grid cell).
  const overlays = doc.overlays || [];
  for (const overlay of overlays) {
    for (const el of overlay.elements || []) {
      if (el.kind === "badge") {
        const target = typeof el.target === "string" ? el.target : el.target?.id;
        if (!boxes.has(target)) throw new Error(`Badge "${el.id}" references missing target "${target}"`);
        continue;
      }
      if (!KINDS.has(el.kind) || el.kind === "badge") throw new Error(`Overlay element "${el.id}" has unsupported kind "${el.kind}"`);
      if (!el.id || boxes.has(el.id)) throw new Error(`Overlay element ids must be present and unique (found "${el.id || ""}")`);
      for (const key of ["x", "y", "width", "height"]) {
        if (typeof el.box?.[key] !== "number") throw new Error(`Overlay element "${el.id}".box.${key} must be a number (absolute canvas px)`);
      }
      boxes.set(el.id, el.box);
    }
  }

  const connections = doc.connections || [];
  connections.forEach((connection, index) => {
    for (const end of ["from", "to"]) {
      const ref = connection[end];
      if (!ref || !boxes.has(ref.element)) throw new Error(`Connection ${index + 1} references missing element "${ref?.element}"`);
      validatePortRef(ref, ports.get(ref.element), `Connection ${index + 1} (${end})`);
      for (const waypoint of connection.waypoints || []) {
        if (typeof waypoint.x !== "number" || typeof waypoint.y !== "number") {
          throw new Error(`Connection ${index + 1} waypoints must be {x, y} in canvas px`);
        }
      }
    }
  });

  return { canvas: doc.canvas, title: doc.title, frames, elements, boxes, areaBoxes, ports, overlays, connections, warnings };
}

function walkArea(area, box, path, ctx) {
  const label = path || "root area";
  ctx.areaBoxes.set(path || "/", box);

  let content = inset(box, Number(area.padding || 0));
  if (area.frame) {
    if (!["container", "outline", "shape"].includes(area.frame.kind)) throw new Error(`${label} frame kind must be container, outline or shape`);
    const frameId = area.frame.id || `area:${path || "/"}`;
    if (ctx.boxes.has(frameId)) throw new Error(`Frame id "${frameId}" is not unique`);
    validatePortsDeclaration(area.frame.ports, `Frame "${frameId}"`);
    ctx.boxes.set(frameId, box);
    ctx.ports.set(frameId, area.frame.ports || {});
    ctx.frames.push({ ...area.frame, id: frameId, box });
    if (area.frame.label) {
      const titleBar = Number(area.frame.style?.titleBarHeight ?? DEFAULT_TITLE_BAR);
      content = { ...content, y: content.y + titleBar, height: content.height - titleBar };
    }
  }
  if (content.width <= 0 || content.height <= 0) ctx.report(`${label} has no room left inside padding/title`);

  const isSplit = area.map != null || area.areas != null;
  if (isSplit && area.content) throw new Error(`${label} cannot be both a split (map/areas) and a leaf (content)`);
  if (isSplit) return walkSplit(area, content, path, ctx, label);
  if (area.content) return walkLeaf(area.content, content, path, ctx, label);
  throw new Error(`${label} must define either map+areas or content`);
}

function walkSplit(area, content, path, ctx, label) {
  if (!area.map || !area.areas) throw new Error(`${label} split needs both map and areas`);
  const gap = Number(area.gap || 0);
  const columns = resolveTracks(area.columns, content.width, gap, `${label}.columns`, ctx.report);
  const rows = resolveTracks(area.rows, content.height, gap, `${label}.rows`, ctx.report);

  if (!Array.isArray(area.map) || area.map.length !== rows.length) throw new Error(`${label}.map must have ${rows.length} rows`);
  area.map.forEach((row, r) => {
    if (!Array.isArray(row) || row.length !== columns.length) throw new Error(`${label}.map[${r}] must have ${columns.length} cells`);
  });

  const spans = new Map();
  area.map.forEach((row, r) => row.forEach((name, c) => {
    if (name === ".") return;
    const span = spans.get(name) || { minC: c, maxC: c, minR: r, maxR: r, cells: 0 };
    span.minC = Math.min(span.minC, c); span.maxC = Math.max(span.maxC, c);
    span.minR = Math.min(span.minR, r); span.maxR = Math.max(span.maxR, r);
    span.cells++;
    spans.set(name, span);
  }));

  const defined = new Set(Object.keys(area.areas));
  for (const [name, span] of spans) {
    if (!defined.has(name)) throw new Error(`${label}.map names undefined area "${name}"`);
    if (span.cells !== (span.maxC - span.minC + 1) * (span.maxR - span.minR + 1)) {
      throw new Error(`${label}.map cells for "${name}" must form a contiguous rectangle`);
    }
  }
  for (const name of defined) if (!spans.has(name)) throw new Error(`${label}.areas["${name}"] does not appear in the map`);

  for (const [name, span] of spans) {
    const x = content.x + columns[span.minC].start;
    const y = content.y + rows[span.minR].start;
    const childBox = {
      x, y,
      width: columns[span.maxC].start + columns[span.maxC].size - columns[span.minC].start,
      height: rows[span.maxR].start + rows[span.maxR].size - rows[span.minR].start
    };
    walkArea(area.areas[name], childBox, path ? `${path}/${name}` : name, ctx);
  }
}

function walkLeaf(content, box, path, ctx, label) {
  if (content.layout !== "grid") throw new Error(`${label} content.layout must be "grid" (v1)`);
  const grid = { gap: 0, padding: 0, ...content.grid };
  let space;
  try {
    space = createGridSpace(box, grid);
  } catch (cause) {
    ctx.report(`${label}: ${cause.message}`);
    // warn mode: keep rendering with a minimum frame large enough for 1px cells
    const minWidth = grid.padding * 2 + grid.gap * (grid.columns - 1) + grid.columns;
    const minHeight = grid.padding * 2 + grid.gap * (grid.rows - 1) + grid.rows;
    space = createGridSpace({ ...box, width: Math.max(box.width, minWidth), height: Math.max(box.height, minHeight) }, grid);
  }
  const list = content.elements || [];
  const spaces = new Map([[null, space]]);
  const unresolved = [...list];

  while (unresolved.length) {
    let progress = false;
    for (let i = unresolved.length - 1; i >= 0; i--) {
      const element = unresolved[i];
      validateLeafElement(element, ctx, label);
      const parentSpace = spaces.get(element.parent || null);
      if (!parentSpace) continue;
      const rect = parentSpace.box(element.position);
      ctx.boxes.set(element.id, rect);
      ctx.ports.set(element.id, element.ports || {});
      ctx.elements.push({ ...element, area: path });
      if (element.grid) spaces.set(element.id, createGridSpace(rect, { gap: 0, padding: 0, ...element.grid }));
      unresolved.splice(i, 1);
      progress = true;
    }
    if (!progress) throw new Error(`${label}: could not resolve elements ${unresolved.map(e => e.id).join(", ")} (missing/cyclic parent?)`);
  }
}

function validateLeafElement(element, ctx, label) {
  if (!element.id) throw new Error(`${label} has an element without id`);
  if (ctx.boxes.has(element.id)) throw new Error(`Element id "${element.id}" is not unique`);
  if (!KINDS.has(element.kind) || element.kind === "badge") throw new Error(`Element "${element.id}" has unsupported kind "${element.kind}" for leaf content`);
  for (const key of ["c", "r", "w", "h"]) {
    if (typeof element.position?.[key] !== "number") throw new Error(`position.${key} for "${element.id}" must be a number`);
  }
  validatePortsDeclaration(element.ports, `Element "${element.id}"`);
}

function inset(box, padding) {
  return { x: box.x + padding, y: box.y + padding, width: box.width - padding * 2, height: box.height - padding * 2 };
}
