import { KINDS } from "./model.ts";
import { createGridSpace } from "./layout.ts";
import { resolveTracks } from "./tracks.ts";
import type { Kind, Grid, Position } from "./model.ts";
import type { Rect, GridSpace } from "./layout.ts";

// The "authored area document" shape (docs/SPEC.md's area-tree format) -
// deliberately a SEPARATE document shape from model.ts's Model/Element:
// this is the higher-level, human-authored input areas.ts itself compiles
// DOWN INTO a Model-shaped { frames, elements, boxes, ... } result (see
// ResolvedDocument below) that renderer.js and elkLayout.js actually
// consume. `Raw*` types are the untrusted input, permissive with index
// signatures for the same reason model.ts's own Raw* types are.
export interface Canvas { width: number; height: number }
export interface FrameSpec { kind: string; id?: string; label?: string; style?: Record<string, unknown>; [key: string]: unknown }
export interface RawLeafElement { id?: string; kind?: string; parent?: string; position?: Position; grid?: Partial<Grid>; partition?: string; [key: string]: unknown }
export interface AreaLeafContent { layout: string; grid?: Partial<Grid>; elements?: RawLeafElement[] }
export interface AreaSpec {
  padding?: number;
  frame?: FrameSpec;
  map?: string[][];
  areas?: Record<string, AreaSpec>;
  gap?: number;
  columns?: unknown;
  rows?: unknown;
  content?: AreaLeafContent;
}
export interface OverlayElement { id?: string; kind?: string; target?: string | { id: string }; box?: Rect; [key: string]: unknown }
export interface Overlay { id?: string; elements?: OverlayElement[] }
export interface ConnectionEnd { element: string; [key: string]: unknown }
export interface Waypoint { x: number; y: number }
export interface DocConnection { id?: string | number; from?: ConnectionEnd; to?: ConnectionEnd; waypoints?: Waypoint[]; [key: string]: unknown }
export interface PartitionSpec { id?: string; box?: Rect; label?: string }
export interface ArchitectureDslDoc {
  canvas: Canvas; area: AreaSpec; title?: string; overflow?: "warn" | "error";
  overlays?: Overlay[]; connections?: DocConnection[]; partitions?: PartitionSpec[];
}

export interface Frame extends FrameSpec { id: string; box: Rect }
export interface ResolvedElement extends RawLeafElement { area: string }
export interface Partition { id: string; box: Rect; label?: string }
export interface ResolvedDocument {
  canvas: Canvas; title?: string;
  frames: Frame[]; elements: ResolvedElement[];
  boxes: Map<string, Rect>; areaBoxes: Map<string, Rect>;
  overlays: Overlay[]; connections: DocConnection[];
  partitions: Map<string, Partition>; warnings: string[];
}

type Report = (message: string) => void;
interface WalkCtx { frames: Frame[]; elements: ResolvedElement[]; boxes: Map<string, Rect>; areaBoxes: Map<string, Rect>; report: Report }

const DEFAULT_TITLE_BAR = 28;

export function resolveDocument(doc: ArchitectureDslDoc): ResolvedDocument {
  if (!doc || typeof doc !== "object") throw new Error("Document must be an object");
  const canvas = doc.canvas as unknown as Record<string, unknown>;
  for (const key of ["width", "height"]) if (!((canvas?.[key] as number) > 0)) throw new Error(`canvas.${key} must be a positive number`);
  if (!doc.area || typeof doc.area !== "object") throw new Error("Document needs a root area");

  const warnings: string[] = [];
  const overflowMode = doc.overflow ?? "error";
  const report: Report = message => {
    if (overflowMode === "warn") warnings.push(message); else throw new Error(message);
  };

  const frames: Frame[] = [];
  const elements: ResolvedElement[] = [];
  const boxes = new Map<string, Rect>();
  const areaBoxes = new Map<string, Rect>();

  walkArea(doc.area, { x: 0, y: 0, width: doc.canvas.width, height: doc.canvas.height }, "", { frames, elements, boxes, areaBoxes, report });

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
        if (!target || !boxes.has(target)) throw new Error(`Badge "${el.id}" references missing target "${target}"`);
        continue;
      }
      if (!KINDS.has(el.kind as Kind) || el.kind === "badge") throw new Error(`Overlay element "${el.id}" has unsupported kind "${el.kind}"`);
      if (!el.id || boxes.has(el.id)) throw new Error(`Overlay element ids must be present and unique (found "${el.id || ""}")`);
      const box = el.box as unknown as Record<string, unknown>;
      for (const key of ["x", "y", "width", "height"]) {
        if (typeof box?.[key] !== "number") throw new Error(`Overlay element "${el.id}".box.${key} must be a number (absolute canvas px)`);
      }
      boxes.set(el.id, el.box!);
    }
  }

  // A connection just names two element/frame ids - there is no declared
  // port/side/index to validate any more (see docs/SPEC.md's note on
  // anchors): the renderer always picks the attachment point itself,
  // automatically, from the two boxes' geometry (src/ports.js).
  const connections = doc.connections || [];
  connections.forEach((connection, index) => {
    for (const end of ["from", "to"] as const) {
      const ref = connection[end];
      if (!ref || !boxes.has(ref.element)) throw new Error(`Connection ${index + 1} references missing element "${ref?.element}"`);
      for (const waypoint of connection.waypoints || []) {
        if (typeof waypoint.x !== "number" || typeof waypoint.y !== "number") {
          throw new Error(`Connection ${index + 1} waypoints must be {x, y} in canvas px`);
        }
      }
    }
  });

  const partitions = resolvePartitions(doc, elements);

  return { canvas: doc.canvas, title: doc.title, frames, elements, boxes, areaBoxes, overlays, connections, partitions, warnings };
}

function walkArea(area: AreaSpec, box: Rect, path: string, ctx: WalkCtx): void {
  const label = path || "root area";
  ctx.areaBoxes.set(path || "/", box);

  let content = inset(box, Number(area.padding || 0));
  if (area.frame) {
    if (!["container", "outline", "shape"].includes(area.frame.kind)) throw new Error(`${label} frame kind must be container, outline or shape`);
    const frameId = area.frame.id || `area:${path || "/"}`;
    if (ctx.boxes.has(frameId)) throw new Error(`Frame id "${frameId}" is not unique`);
    ctx.boxes.set(frameId, box);
    ctx.frames.push({ ...area.frame, id: frameId, box });
    if (area.frame.label) {
      const titleBar = Number((area.frame.style?.titleBarHeight as number | undefined) ?? DEFAULT_TITLE_BAR);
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

interface Span { minC: number; maxC: number; minR: number; maxR: number; cells: number }

function walkSplit(area: AreaSpec, content: Rect, path: string, ctx: WalkCtx, label: string): void {
  if (!area.map || !area.areas) throw new Error(`${label} split needs both map and areas`);
  const gap = Number(area.gap || 0);
  const columns = resolveTracks(area.columns, content.width, gap, `${label}.columns`, ctx.report);
  const rows = resolveTracks(area.rows, content.height, gap, `${label}.rows`, ctx.report);

  if (!Array.isArray(area.map) || area.map.length !== rows.length) throw new Error(`${label}.map must have ${rows.length} rows`);
  area.map.forEach((row, r) => {
    if (!Array.isArray(row) || row.length !== columns.length) throw new Error(`${label}.map[${r}] must have ${columns.length} cells`);
  });

  const spans = new Map<string, Span>();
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
    const x = content.x + columns[span.minC]!.start;
    const y = content.y + rows[span.minR]!.start;
    const childBox: Rect = {
      x, y,
      width: columns[span.maxC]!.start + columns[span.maxC]!.size - columns[span.minC]!.start,
      height: rows[span.maxR]!.start + rows[span.maxR]!.size - rows[span.minR]!.start
    };
    walkArea(area.areas[name]!, childBox, path ? `${path}/${name}` : name, ctx);
  }
}

function walkLeaf(content: AreaLeafContent, box: Rect, path: string, ctx: WalkCtx, label: string): void {
  if (content.layout !== "grid") throw new Error(`${label} content.layout must be "grid" (v1)`);
  const grid = { gap: 0, padding: 0, ...content.grid } as Grid;
  let space: GridSpace;
  try {
    space = createGridSpace(box, grid);
  } catch (cause) {
    ctx.report(`${label}: ${(cause as Error).message}`);
    // warn mode: keep rendering with a minimum frame large enough for 1px cells
    const minWidth = (grid.padding ?? 0) * 2 + (grid.gap ?? 0) * (grid.columns - 1) + grid.columns;
    const minHeight = (grid.padding ?? 0) * 2 + (grid.gap ?? 0) * (grid.rows - 1) + grid.rows;
    space = createGridSpace({ ...box, width: Math.max(box.width, minWidth), height: Math.max(box.height, minHeight) }, grid);
  }
  const list = content.elements || [];
  const spaces = new Map<string | null, GridSpace>([[null, space]]);
  const unresolved = [...list];

  while (unresolved.length) {
    let progress = false;
    for (let i = unresolved.length - 1; i >= 0; i--) {
      const element = unresolved[i]!;
      validateLeafElement(element, ctx, label);
      const parentSpace = spaces.get(element.parent || null);
      if (!parentSpace) continue;
      const rect = parentSpace.box(element.position!);
      ctx.boxes.set(element.id!, rect);
      ctx.elements.push({ ...element, area: path });
      if (element.grid) spaces.set(element.id!, createGridSpace(rect, { gap: 0, padding: 0, ...element.grid } as Grid));
      unresolved.splice(i, 1);
      progress = true;
    }
    if (!progress) throw new Error(`${label}: could not resolve elements ${unresolved.map(e => e.id).join(", ")} (missing/cyclic parent?)`);
  }
}

function validateLeafElement(element: RawLeafElement, ctx: WalkCtx, label: string): void {
  if (!element.id) throw new Error(`${label} has an element without id`);
  if (ctx.boxes.has(element.id)) throw new Error(`Element id "${element.id}" is not unique`);
  if (!KINDS.has(element.kind as Kind) || element.kind === "badge") throw new Error(`Element "${element.id}" has unsupported kind "${element.kind}" for leaf content`);
  const pos = element.position as unknown as Record<string, unknown>;
  for (const key of ["c", "r", "w", "h"]) {
    if (typeof pos?.[key] !== "number") throw new Error(`position.${key} for "${element.id}" must be a number`);
  }
}

// Partitions (v1, experimental - see docs/SPEC.md §12 and docs/ROADMAP.md's
// "Partitioned ELK experiment"): a FLAT, non-overlapping set of named
// rectangles, entirely separate from the area tree above. Unlike an area,
// a partition carries no layout arithmetic of its own and positions
// nothing - it is pure metadata an element may opt into via its own
// `partition` field (already passed through unchanged by `{...element}` in
// walkLeaf, since it's just another key on the author's element object).
// The only consumer today is layoutWithElkPartitions (src/elkLayout.js):
// every element tagged with a given partition id must end up somewhere
// inside that partition's box, nowhere else - deliberately weaker than the
// area tree's stability contract (§3), on purpose, as a separate
// experiment in what ELK can be trusted to decide on its own.
function resolvePartitions(doc: ArchitectureDslDoc, elements: ResolvedElement[]): Map<string, Partition> {
  const list = doc.partitions || [];
  const partitions = new Map<string, Partition>();
  for (const p of list) {
    if (!p.id || partitions.has(p.id)) throw new Error(`Partition ids must be present and unique (found "${p.id || ""}")`);
    const box = p.box as unknown as Record<string, unknown>;
    for (const key of ["x", "y", "width", "height"]) {
      if (typeof box?.[key] !== "number") throw new Error(`Partition "${p.id}".box.${key} must be a number (absolute canvas px)`);
    }
    if (p.box!.x < 0 || p.box!.y < 0 || p.box!.x + p.box!.width > doc.canvas.width || p.box!.y + p.box!.height > doc.canvas.height) {
      throw new Error(`Partition "${p.id}" box must lie within the canvas`);
    }
    partitions.set(p.id, { id: p.id, box: p.box!, label: p.label });
  }
  const ids = [...partitions.values()];
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      if (boxesOverlap(ids[i]!.box, ids[j]!.box)) throw new Error(`Partitions "${ids[i]!.id}" and "${ids[j]!.id}" overlap - partitions must never overlap`);
    }
  }
  for (const element of elements) {
    if (element.partition != null && !partitions.has(element.partition)) {
      throw new Error(`Element "${element.id}" references undeclared partition "${element.partition}"`);
    }
  }
  return partitions;
}

function boxesOverlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

function inset(box: Rect, padding: number): Rect {
  return { x: box.x + padding, y: box.y + padding, width: box.width - padding * 2, height: box.height - padding * 2 };
}
