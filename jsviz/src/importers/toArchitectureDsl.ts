// Converts the plain-data schema produced by parseDrawio() (src/importers/
// drawio.ts) into a kaavando-dsl-architecture v1 document (see docs/SPEC.md, docs/IMPORT.md
// for the mapping rationale).
//
// The core problem: draw.io boxes have free pixel coordinates, but
// kaavando-dsl-architecture areas require an explicit, non-overlapping grid (map + tracks)
// per SPEC's stability contract. This is solved level-by-level with
// coordinate compression: at each containment level, the direct children's
// edges are collected into column/row boundaries, and each child is snapped
// to the resulting grid cell span. A child whose bounds don't align to a
// clean rectangular span (overlap, or off-grid placement) is NOT forced into
// a lossy/broken area - it is demoted, together with all its own descendants,
// into a free-floating overlay layer positioned by absolute canvas
// coordinates (an extension of the badge-overlay mechanism to full elements).
// This guarantees every drawio node ends up somewhere in the output: either
// in the stable nested-area tree, or in the overlay layer, never dropped.
//
// This is explicitly NOT meant to reproduce the source diagram pixel-for-
// pixel - kaavando-dsl-architecture's grid-based expressiveness trades a little visual
// fidelity for structural stability. See docs/IMPORT.md for known
// limitations (ports are single-slot per side, no width growth yet, etc).
//
// Row heights (not column widths - see docs/IMPORT.md) are grown to fit
// wrapped label text where the original pixel geometry would be too short:
// draw.io/LeanIX boxes are sized around *their own* word-wrapped rendering,
// which the source XML never records as explicit line breaks, so a label
// that took 3 lines in the original can otherwise need far more height than
// the original box had. `convertNode` therefore measures bottom-up (using
// the same wrap estimate the renderer itself will use, from
// ../wrapParagraphs.ts, so the two never disagree) and returns each area's
// actual {width, height} alongside its definition; a parent grows the whole
// row a tall child sits in (never just that one cell, which would overlap
// the row below) and that growth cascades up through every ancestor, to the
// canvas itself if needed. Nothing here is a fixed, author-declared size to
// begin with (unlike a hand-authored diagram), so there is no stability
// contract being violated by growing it.
import { wrapLabel } from "../wrapParagraphs.ts";
import type { DrawioNode, ParsedDrawio, Point, StyleValue } from "./drawio.ts";
import type { ArchitectureDslDoc, AreaSpec, OverlayElement, DocConnection, FrameSpec } from "../areas.ts";

const MARGIN = 32;
const SNAP = 2; // px tolerance when merging near-equal edges / matching spans
const FONT_SIZE = 14; // matches renderer.js's default node label size
const LINE_HEIGHT = FONT_SIZE * 1.3;
const LABEL_H_PADDING = 16; // matches renderer.js's `b.width - 16` wrap width
const LABEL_V_PADDING = 16;

function round2(v: number): number { return Math.round(v * 100) / 100; }

interface BBox { x0: number; y0: number; x1: number; y1: number }
interface Size { width: number; height: number }

function bboxOf(nodes: DrawioNode[]): BBox | null {
  const withBounds = nodes.filter(n => n.bounds);
  if (!withBounds.length) return null;
  return {
    x0: Math.min(...withBounds.map(n => n.bounds!.x)),
    y0: Math.min(...withBounds.map(n => n.bounds!.y)),
    x1: Math.max(...withBounds.map(n => n.bounds!.x + n.bounds!.width)),
    y1: Math.max(...withBounds.map(n => n.bounds!.y + n.bounds!.height))
  };
}

interface VisualStyleOut { fill?: StyleValue; stroke?: StyleValue; labelColor?: StyleValue; dash?: string }

function visualStyle(node: DrawioNode): VisualStyleOut {
  const v = node.visual || {};
  const style: VisualStyleOut = {};
  if (v.fillColor && v.fillColor !== "none") style.fill = v.fillColor;
  if (v.strokeColor && v.strokeColor !== "none") style.stroke = v.strokeColor;
  if (v.fontColor && v.fontColor !== "none") style.labelColor = v.fontColor;
  if (v.dashed === "1" || v.dashed === true) style.dash = "6 4";
  return style;
}

function isDashed(node: DrawioNode): boolean {
  const d = node.style?.dashed;
  return d === "1" || d === true;
}

// draw.io's "text" cells (style contains `text` with no shape) are free
// annotation labels, drawn with no border or fill - classifyNode() in
// drawio.js already tells them apart from ordinary boxes/fact sheets.
// kaavando-dsl-architecture's native `text` kind (see SPEC.md §4) models exactly this: a
// caption with no box at all, left-aligned by default.
function isAnnotationText(node: DrawioNode): boolean {
  return node.kind === "text";
}

function elementStyleFor(node: DrawioNode): VisualStyleOut {
  return visualStyle(node);
}

function elementKindFor(node: DrawioNode): "text" | "node" {
  return isAnnotationText(node) ? "text" : "node";
}

// How tall a leaf box needs to be for its (possibly multi-line) label to
// fit at the width the renderer will actually wrap it to - see the
// module-level comment. Never shrinks below the original geometry.
function measureLeafHeight(node: DrawioNode): number {
  const bounds = node.bounds!;
  if (!node.label) return bounds.height;
  // Must match renderer.js's own maxWidth calc per kind, or the importer
  // could under- or over-estimate how many lines the render will wrap to.
  const hPadding = isAnnotationText(node) ? 4 : LABEL_H_PADDING;
  const availableWidth = Math.max(20, bounds.width - hPadding);
  const lines = wrapLabel(node.label, FONT_SIZE, availableWidth);
  const needed = Math.ceil(lines.length * LINE_HEIGHT + LABEL_V_PADDING);
  return Math.max(bounds.height, needed);
}

interface Span { r0: number; r1: number; c0: number; c1: number }
interface GridResult {
  columns: number[];
  rows: number[];
  map: string[][];
  placed: { node: DrawioNode; span: Span }[];
  demoted: DrawioNode[];
  setMapName(span: Span, name: string): void;
}

// Snaps a container's direct children onto a coordinate-compressed grid.
// Returns null when fewer than 2x2 distinct boundaries exist (nothing to
// grid at all). Children that don't align to a clean, non-overlapping
// rectangular span are returned in `demoted`, not placed in the map.
function buildGrid(origin: Point, children: DrawioNode[]): GridResult | null {
  const withBounds = children.filter(c => c.bounds);
  const demoted = children.filter(c => !c.bounds);
  if (withBounds.length < 1) return null;

  const local = (c: DrawioNode) => ({
    x0: round2(c.bounds!.x - origin.x), x1: round2(c.bounds!.x + c.bounds!.width - origin.x),
    y0: round2(c.bounds!.y - origin.y), y1: round2(c.bounds!.y + c.bounds!.height - origin.y)
  });

  const dedupeMerge = (values: number[]) => {
    const sorted = [...new Set(values)].sort((a, b) => a - b);
    const out: number[] = [];
    for (const v of sorted) if (!out.length || v - out[out.length - 1]! > SNAP) out.push(v);
    return out;
  };
  // Always include the container's own top-left corner (local 0) as a
  // boundary. Without this, a natural leading gap between a container's
  // edge and its first child - typically exactly the space a real diagram
  // reserves for the container's own title - collapses to zero, because
  // track layout always starts its cursor at the content origin.
  const xb = dedupeMerge([0, ...withBounds.flatMap(c => [local(c).x0, local(c).x1])]);
  const yb = dedupeMerge([0, ...withBounds.flatMap(c => [local(c).y0, local(c).y1])]);
  if (xb.length < 2 || yb.length < 2) return null;

  const findIdx = (arr: number[], v: number) => {
    let best = -1, bestDist = Infinity;
    arr.forEach((a, i) => { const d = Math.abs(a - v); if (d < bestDist) { bestDist = d; best = i; } });
    return bestDist <= SNAP ? best : -1;
  };

  const cols = xb.length - 1, rows = yb.length - 1;
  const occupied = Array.from({ length: rows }, () => new Array(cols).fill(false));
  const map: string[][] = Array.from({ length: rows }, () => new Array(cols).fill("."));
  const placed: { node: DrawioNode; span: Span }[] = [];

  for (const c of withBounds) {
    const l = local(c);
    const c0 = findIdx(xb, l.x0), c1i = findIdx(xb, l.x1);
    const r0 = findIdx(yb, l.y0), r1i = findIdx(yb, l.y1);
    if (c0 === -1 || c1i === -1 || r0 === -1 || r1i === -1 || c1i <= c0 || r1i <= r0) { demoted.push(c); continue; }
    const c1 = c1i - 1, r1 = r1i - 1;
    let conflict = false;
    for (let r = r0; r <= r1 && !conflict; r++) for (let cc = c0; cc <= c1; cc++) if (occupied[r]![cc]) { conflict = true; break; }
    if (conflict) { demoted.push(c); continue; }
    for (let r = r0; r <= r1; r++) for (let cc = c0; cc <= c1; cc++) occupied[r]![cc] = true;
    placed.push({ node: c, span: { r0, r1, c0, c1 } });
  }

  const columns: number[] = []; for (let i = 0; i < cols; i++) columns.push(Math.max(1, Math.round(xb[i + 1]! - xb[i]!)));
  const rowsPx: number[] = []; for (let i = 0; i < rows; i++) rowsPx.push(Math.max(1, Math.round(yb[i + 1]! - yb[i]!)));

  return {
    columns, rows: rowsPx, map, placed, demoted,
    setMapName(span: Span, name: string) { for (let r = span.r0; r <= span.r1; r++) for (let cc = span.c0; cc <= span.c1; cc++) map[r]![cc] = name; }
  };
}

export interface ConvertOptions { title?: string }
export interface ArchitectureDslDocument extends ArchitectureDslDoc { dialect: "kaavando-dsl-architecture"; dialectVersion: "1.0" }
export interface ConvertResult { document: ArchitectureDslDocument; warnings: string[] }

interface ConvertNodeResult { area: AreaSpec; size: Size }
type RootSentinel = { id: null };

export function convertToArchitectureDsl(parsed: ParsedDrawio, options: ConvertOptions = {}): ConvertResult {
  const title = options.title || "Imported diagram";
  const nodesById = new Map(parsed.nodes.map(n => [n.id, n]));
  const childrenOf = (id: string | null) => parsed.nodes.filter(n => n.container === id);

  const warnings: string[] = [];
  const usedIds = new Set<string>();
  const idFor = new Map<string, string>();
  const freeElements: OverlayElement[] = [];

  function kIdFor(rawId: string): string {
    const existing = idFor.get(rawId);
    if (existing != null) return existing;
    let candidate = String(rawId), i = 2;
    while (usedIds.has(candidate)) candidate = `${rawId}_${i++}`;
    usedIds.add(candidate);
    idFor.set(rawId, candidate);
    return candidate;
  }

  const roots = childrenOf(null);
  const rootBox = bboxOf(roots) || { x0: 0, y0: 0, x1: 800, y1: 600 };
  const toCanvas = (pt: Point): Point => ({ x: pt.x - rootBox.x0 + MARGIN, y: pt.y - rootBox.y0 + MARGIN });

  function overlayElementFor(node: DrawioNode): OverlayElement {
    const abs = toCanvas({ x: node.bounds!.x, y: node.bounds!.y });
    return {
      id: kIdFor(node.id), kind: elementKindFor(node), label: node.label || undefined,
      box: { x: abs.x, y: abs.y, width: node.bounds!.width, height: measureLeafHeight(node) },
      style: elementStyleFor(node)
    };
  }

  function demote(node: DrawioNode, reason: string): void {
    if (!node.bounds) { warnings.push(`Node "${node.label || node.id}" (${node.id}) has no geometry and was skipped entirely`); return; }
    warnings.push(`Node "${node.label || node.id}" (${node.id}) placed as a free-floating overlay element: ${reason}`);
    freeElements.push(overlayElementFor(node));
    for (const child of childrenOf(node.id)) demote(child, "its parent was demoted");
  }

  function leafArea(node: DrawioNode): AreaSpec {
    return {
      content: {
        layout: "grid", grid: { columns: 1, rows: 1, gap: 0, padding: 0 },
        elements: [{ id: kIdFor(node.id), kind: elementKindFor(node), label: node.label || undefined, position: { c: 0, r: 0, w: 1, h: 1 }, style: elementStyleFor(node) }]
      }
    };
  }

  function frameFor(node: DrawioNode): FrameSpec {
    return {
      id: kIdFor(node.id), kind: isDashed(node) ? "outline" : "container", label: node.label || undefined,
      style: { titleBarHeight: 0, ...visualStyle(node) }
    };
  }

  // Returns { area, size: {width, height} }. `size` is this node's actual
  // footprint after any row growth below it - what a parent must reserve
  // for it, which may exceed the original drawio geometry.
  // node = {id, bounds} (bounds required for non-root); isRoot skips the
  // frame (the root area itself has no addressable frame of its own).
  function convertNode(node: DrawioNode | RootSentinel, isRoot = false): ConvertNodeResult {
    const children = childrenOf(node.id);
    const emptyArea: AreaSpec = { content: { layout: "grid", grid: { columns: 1, rows: 1 } } };
    const rootSize: Size = { width: rootBox.x1 - rootBox.x0, height: rootBox.y1 - rootBox.y0 };

    if (!children.length) {
      if (isRoot) return { area: emptyArea, size: rootSize };
      const dnode = node as DrawioNode;
      const height = measureLeafHeight(dnode);
      return { area: leafArea(dnode), size: { width: dnode.bounds!.width, height } };
    }

    const dnode = node as DrawioNode;
    const origin: Point = isRoot ? { x: rootBox.x0, y: rootBox.y0 } : { x: dnode.bounds!.x, y: dnode.bounds!.y };
    const grid = buildGrid(origin, children);
    if (!grid) {
      for (const c of children) demote(c, "siblings do not form a rectangular grid");
      if (isRoot) return { area: emptyArea, size: rootSize };
      const height = measureLeafHeight(dnode);
      return { area: leafArea(dnode), size: { width: dnode.bounds!.width, height } };
    }

    const results = grid.placed.map(({ node: child, span }) => ({ child, span, converted: convertNode(child) }));
    for (const child of grid.demoted) demote(child, "overlaps a sibling or is off the compressed grid");

    const rowHeights = [...grid.rows];
    for (const { span, converted } of results) {
      if (span.r0 === span.r1) {
        rowHeights[span.r0] = Math.max(rowHeights[span.r0]!, converted.size.height);
      } else {
        const currentSum = rowHeights.slice(span.r0, span.r1 + 1).reduce((a, b) => a + b, 0);
        if (converted.size.height > currentSum) rowHeights[span.r1] = rowHeights[span.r1]! + (converted.size.height - currentSum);
      }
    }

    const areas: Record<string, AreaSpec> = {};
    for (const { child, span, converted } of results) {
      const name = kIdFor(child.id);
      areas[name] = converted.area;
      grid.setMapName(span, name);
    }

    return {
      area: {
        ...(isRoot ? {} : { frame: frameFor(dnode) }),
        padding: isRoot ? MARGIN : 0, gap: 0,
        columns: grid.columns, rows: rowHeights, map: grid.map, areas
      },
      size: {
        width: grid.columns.reduce((a, b) => a + b, 0),
        height: rowHeights.reduce((a, b) => a + b, 0)
      }
    };
  }

  interface ConnectionStyle { arrow?: "both" | "none"; dash?: string }

  function buildConnections(): DocConnection[] {
    const out: DocConnection[] = [];
    for (const edge of parsed.edges) {
      const fromId = edge.source.nodeId, toId = edge.target.nodeId;
      if (!fromId || !toId) { warnings.push(`Edge "${edge.id}" has a free-floating endpoint and was skipped`); continue; }
      if (!idFor.has(fromId) || !idFor.has(toId)) { warnings.push(`Edge "${edge.id}" references a node that was not converted and was skipped`); continue; }
      let from = nodesById.get(fromId)!, to = nodesById.get(toId)!;
      const style: ConnectionStyle = {};
      if (edge.direction === "backward") [from, to] = [to, from];
      if (edge.direction === "bidirectional") style.arrow = "both";
      if (edge.direction === "undirected" || edge.direction === "association") style.arrow = "none";
      if (edge.lineStyle === "dashed") style.dash = "6 4";
      const connection: DocConnection = {
        id: `${edge.id}_conn`,
        from: { element: idFor.get(from.id)! },
        to: { element: idFor.get(to.id)! }
      };
      if (Object.keys(style).length) connection.style = style;
      if (edge.labels.length) connection.label = edge.labels.join(" / ");
      out.push(connection);
    }
    return out;
  }

  const { area, size } = convertNode({ id: null }, true);
  const connections = buildConnections();

  const canvas = {
    width: Math.max(1, Math.ceil(rootBox.x1 - rootBox.x0), Math.ceil(size.width)) + MARGIN * 2,
    height: Math.max(1, Math.ceil(rootBox.y1 - rootBox.y0), Math.ceil(size.height)) + MARGIN * 2
  };

  const document: ArchitectureDslDocument = {
    dialect: "kaavando-dsl-architecture", dialectVersion: "1.0", title,
    canvas, overflow: "warn", area, connections,
    overlays: freeElements.length ? [{ id: "imported-overlay", elements: freeElements }] : []
  };

  return { document, warnings };
}
