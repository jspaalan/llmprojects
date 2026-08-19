// Milestone 4 (CONTRACT.md §3): deterministic era-dataflow layout - direct
// measurement and layered-graph placement, no general graph-layout solver
// (hard constraint #15). Assumes `doc` already passed validate-content.ts
// (each era's flows form a DAG, `nodes` metadata resolves) - this module
// does not re-check those, same convention as paired-partition-map/src/
// layout.ts.
//
// v0.2 (CONTRACT.md §3.2-3.3): adds optional cross-era TRACK alignment.
// This is a two-pass computation, not a solver: pass 1 computes each
// node's "natural" layer per era independently (plain longest-path, v0.1's
// only pass); pass 2 derives each track's canonical row (the max natural
// layer any of its appearances needed) and re-runs the SAME longest-path
// recursion per era with that as an added floor term. The floor can only
// ever push a node's row DOWN, and the recursion still bottoms out on
// predecessors' REAL (floor-augmented) rows, so a floored node's
// descendants correctly inherit the extra gap - still a single well-founded
// recursion, just with one more term in the max().
//
// v0.3 (CONTRACT.md §3.8-3.9, from CONSUMER-FEEDBACK.md #1/#3/#4): a 1:1
// flow (its `from` node's only outgoing flow, its `to` node's only
// incoming flow, both in this era) draws its arrow flush against the
// LEFT edge of both boxes instead of centered, freeing the rest of the
// node's own width for the label - the wrap-width bug CONSUMER-FEEDBACK.md
// #4 reported turned out to be exactly this: a fixed 140px budget that
// never grew even when far more width was sitting unused beside it.
// Branching/converging flows (a node with >1 outgoing or >1 incoming edge
// in the same era) keep v0.1's centered/lean-based behavior unchanged -
// left-aligning every arm of a fan-out would collide at the shared node.
//
// v0.5 (CONTRACT.md §0.5/§3.11): `stereotype` is a third stacked text
// block, same "measure it, stack it, let it push the box's own height
// out" treatment as v0.2's `sublabel` (§3.3) - just above the main label
// rather than below it. Reuses the exact same font size/gap constants as
// sublabel (SUBLABEL_FONT_SIZE/SUBLABEL_GAP) rather than inventing a
// second pair - a stereotype and a sublabel are the same visual weight,
// just on opposite sides of the main label, and hard constraint #15 rules
// out a second nearly-identical constant pair with no evidenced need.
import { resolveTextArea } from "../../../../kaavando-components/text-area.ts";
import { measureTextWidth } from "../../../../kaavando-components/text-layout.ts";
import { eraNodeIds } from "./node-ids.ts";
import type { ContentDoc, Era, Flow, NodeMeta } from "./content-model.ts";
import type { NodeKind } from "./content-model.ts";
import type { NodeStyle, FlowStyle } from "./presentation.ts";
import { resolveNodeStyle, resolveFlowStyle } from "./presentation.ts";

export const NODE_WIDTH_PREFERRED = 200;
export const NODE_WIDTH_MAX = 240;
export const NODE_FONT_SIZE = 14;
export const SUBLABEL_FONT_SIZE = 11;
export const SUBLABEL_GAP = 4;
export const NODE_H_PADDING = 16;
export const NODE_V_PADDING = 12;
export const NODE_MIN_HEIGHT = 50;
export const NODE_MAX_LINES = 3;
export const NODE_H_GAP = 24;
export const LAYER_GAP = 56;
export const ERA_PADDING = 32;
export const HEADER_HEIGHT = 64;
export const HEADER_FONT_SIZE = 18;
// Bold text measures wider than text-layout.ts's regular-weight glyph
// table accounts for - a flat fudge factor rather than a second glyph
// table (hard constraint #15: no machinery beyond what's actually needed).
export const HEADER_BOLD_WIDTH_FACTOR = 1.08;
export const BOTTOM_PADDING = 32;
export const FLOW_LABEL_FONT_SIZE = 12;
export const TRIGGER_FONT_SIZE = 11;
export const TRIGGER_GAP = 3;
// Branching/converging flows (not eligible for left-alignment, see header
// comment) keep v0.1's modest, collision-safe budget.
export const FLOW_LABEL_MAX_WIDTH = 140;
// A 1:1 flow's arrow sits ARROW_LEFT_INSET from its boxes' own left edge;
// its label starts LABEL_GAP_AFTER_ARROW further right, with the rest of
// the node's own width available to it (CONSUMER-FEEDBACK.md #1/#4) -
// still capped at each node width tier, not unbounded.
export const ARROW_LEFT_INSET = 24;
export const LABEL_GAP_AFTER_ARROW = 10;
export const FLOW_LABEL_1TO1_PREFERRED_WIDTH = NODE_WIDTH_PREFERRED - ARROW_LEFT_INSET - LABEL_GAP_AFTER_ARROW;
export const FLOW_LABEL_1TO1_MAX_WIDTH = NODE_WIDTH_MAX - ARROW_LEFT_INSET - LABEL_GAP_AFTER_ARROW;
export const FLOW_LABEL_OFFSET = 10;
// A branching/converging flow's arrow is diagonal, not vertical - a label
// block anchored at a fixed x drifts closer to a diagonal line as it goes
// down (trigger's second line sits lower than messageType's), so a label
// with a trigger needs more clearance than one without (found by actually
// rendering a trigger on a diagonal flow and looking - the two visibly
// overlapped at the default offset).
export const FLOW_LABEL_OFFSET_WITH_TRIGGER = FLOW_LABEL_OFFSET + 10;
export const TRANSITION_ARROW_HALF_LENGTH = 20;
// Minimum clearance between a band's own header text and the transition
// arrow straddling its boundary - the bug this constant exists to prevent
// (found by actually rendering and looking, not by the test suite: a long
// era label rendered with NO width influence on band sizing at all,
// visibly overlapping the arrow before it).
export const HEADER_ARROW_CLEARANCE = TRANSITION_ARROW_HALF_LENGTH + 12;
// v0.3 (CONSUMER-FEEDBACK.md #2): small numbered-reference badges, anchored
// to a node's own top-right corner, or beside a flow (opposite side from
// its label, so the two never collide).
export const NODE_BADGE_RADIUS = 11;
export const FLOW_BADGE_RADIUS = 9;
export const BADGE_FONT_SIZE = 11;
export const FLOW_BADGE_GAP = 16;

export interface Badge { text: string; x: number; y: number }

export interface NodeBox {
  id: string;
  era: string;
  kind: NodeKind;
  track?: string;
  status?: string;
  style: NodeStyle;
  x: number; y: number; width: number; height: number;
  stereotypeLines: string[];
  lines: string[];
  sublabelLines: string[];
  stereotypeFontSize: number;
  fontSize: number;
  sublabelFontSize: number;
  note?: Badge;
}

export interface FlowLabel {
  messageLines: string[];
  triggerLines: string[];
  x: number; y: number;
  fontSize: number;
  triggerFontSize: number;
  anchor: "start" | "end";
}

export interface FlowLine {
  from: string; to: string; era: string;
  x1: number; y1: number; x2: number; y2: number;
  label: FlowLabel;
  note?: Badge;
  status?: string;
  style: FlowStyle;
}

export interface EraBand {
  era: string;
  x: number; y: number; width: number; height: number;
  colorIndex: number;
  headerX: number; headerY: number;
}

export interface EraTransition { x: number; y: number; halfLength: number }

export interface Layout {
  width: number; height: number;
  bands: EraBand[];
  nodes: NodeBox[];
  flows: FlowLine[];
  transitions: EraTransition[];
}

function metaOf(era: Era, id: string): NodeMeta | undefined {
  return era.nodes?.[id];
}

// CONTRACT.md §3.2: longest-path layering, optionally floored per node
// (v0.2's track alignment - `floorFor` is the zero function for the v0.1
// "natural" pass). Memoized recursion, not an explicit worklist - safe
// because validate-content.ts's acyclicity check guarantees no path
// revisits a node, so recursion depth is bounded by the era's own node
// count (<=20 flows worth of distinct ids).
//
// This function is otherwise fully dialect-agnostic (nodeIds/flows/floorFor
// are already generic params - nothing here mentions eras or MessageTypes)
// and is a named candidate for a future kaavando-components/algorithms/
// tier, per ARCHITECTURE.md §3's "extract only on a proven second
// consumer" rule - not moved there yet because era-dataflow is still its
// only consumer. Move it once a second dialect genuinely needs DAG
// layering, not before.
function computeLayers(nodeIds: string[], flows: Flow[], floorFor: (id: string) => number): Map<string, number> {
  const predecessors = new Map<string, string[]>();
  for (const id of nodeIds) predecessors.set(id, []);
  for (const flow of flows) predecessors.get(flow.to)?.push(flow.from);

  const layer = new Map<string, number>();
  function resolve(id: string): number {
    const cached = layer.get(id);
    if (cached !== undefined) return cached;
    const preds = predecessors.get(id) ?? [];
    const predTerm = preds.length === 0 ? 0 : 1 + Math.max(...preds.map(resolve));
    const value = Math.max(predTerm, floorFor(id));
    layer.set(id, value);
    return value;
  }
  for (const id of nodeIds) resolve(id);
  return layer;
}

// CONSUMER-FEEDBACK.md #1: a flow is eligible for left-alignment when its
// `from` node has exactly one outgoing flow AND its `to` node has exactly
// one incoming flow, both within this era - a true 1:1 link, not one arm
// of a fan-out/fan-in.
function computeDegrees(flows: Flow[]): { outDegree: Map<string, number>; inDegree: Map<string, number> } {
  const outDegree = new Map<string, number>();
  const inDegree = new Map<string, number>();
  for (const flow of flows) {
    outDegree.set(flow.from, (outDegree.get(flow.from) ?? 0) + 1);
    inDegree.set(flow.to, (inDegree.get(flow.to) ?? 0) + 1);
  }
  return { outDegree, inDegree };
}

interface MeasuredNode { id: string; width: number; height: number; stereotypeLines: string[]; lines: string[]; sublabelLines: string[] }

function measureNode(id: string, meta: NodeMeta | undefined): MeasuredNode {
  const main = resolveTextArea(id, NODE_FONT_SIZE, {
    preferredWidth: NODE_WIDTH_PREFERRED - 2 * NODE_H_PADDING,
    maxWidth: NODE_WIDTH_MAX - 2 * NODE_H_PADDING,
    maxLines: NODE_MAX_LINES
  });
  const width = main.kind === "grown" || main.kind === "truncated" ? NODE_WIDTH_MAX : NODE_WIDTH_PREFERRED;

  // v0.5: measured BEFORE sublabel, same width budget, same one-line cap as
  // trigger (§0.5) - a stereotype is a short tag ("<<system>>"), not prose.
  let stereotypeLines: string[] = [];
  let stereotypeBlockHeight = 0;
  if (meta?.stereotype) {
    const st = resolveTextArea(meta.stereotype, SUBLABEL_FONT_SIZE, {
      preferredWidth: width - 2 * NODE_H_PADDING, maxWidth: width - 2 * NODE_H_PADDING, maxLines: 1
    });
    stereotypeLines = st.lines;
    stereotypeBlockHeight = st.height + SUBLABEL_GAP;
  }

  let sublabelLines: string[] = [];
  let sublabelBlockHeight = 0;
  if (meta?.sublabel) {
    const sub = resolveTextArea(meta.sublabel, SUBLABEL_FONT_SIZE, {
      preferredWidth: width - 2 * NODE_H_PADDING, maxWidth: width - 2 * NODE_H_PADDING, maxLines: 2
    });
    sublabelLines = sub.lines;
    sublabelBlockHeight = sub.height + SUBLABEL_GAP;
  }

  const height = Math.max(NODE_MIN_HEIGHT, stereotypeBlockHeight + main.height + sublabelBlockHeight + 2 * NODE_V_PADDING);
  return { id, width, height, stereotypeLines, lines: main.lines, sublabelLines };
}

interface MeasuredFlowLabel { messageLines: string[]; triggerLines: string[]; width: number }

// CONSUMER-FEEDBACK.md #3: trigger is a second, smaller/muted line beneath
// messageType, never merged into one string - each measured against its
// own font size, sharing the same width budget.
function measureFlowLabel(messageType: string, trigger: string | undefined, preferredWidth: number, maxWidth: number): MeasuredFlowLabel {
  const message = resolveTextArea(messageType, FLOW_LABEL_FONT_SIZE, { preferredWidth, maxWidth, maxLines: 2 });
  let triggerLines: string[] = [];
  let triggerWidth = 0;
  if (trigger) {
    const t = resolveTextArea(trigger, TRIGGER_FONT_SIZE, { preferredWidth, maxWidth, maxLines: 1 });
    triggerLines = t.lines;
    triggerWidth = t.width;
  }
  return { messageLines: message.lines, triggerLines, width: Math.max(message.width, triggerWidth) };
}

interface LocalNode { id: string; localX: number; localY: number; width: number; height: number }
interface LocalFlow { from: string; to: string; x1: number; y1: number; x2: number; y2: number; label: FlowLabel; note?: Badge; status?: string; style: FlowStyle }

interface LocalEraLayout {
  contentWidth: number;
  nodes: LocalNode[];
  flows: LocalFlow[];
}

// Horizontal placement only - vertical (row) placement is GLOBAL (see
// computeLayout's rowY, shared across every era so a track's boxes line
// up at the exact same y in every column, not just the same row index).
function layoutEraHorizontal(era: Era, ids: string[], realLayer: Map<string, number>, measured: Map<string, MeasuredNode>, rowY: number[]): LocalEraLayout {
  const byLayer = new Map<number, string[]>();
  for (const id of ids) {
    const l = realLayer.get(id)!;
    if (!byLayer.has(l)) byLayer.set(l, []);
    byLayer.get(l)!.push(id);
  }

  const layerWidths = new Map<number, number>();
  for (const [layer, layerIds] of byLayer) {
    const w = layerIds.reduce((sum, id) => sum + measured.get(id)!.width, 0) + (layerIds.length - 1) * NODE_H_GAP;
    layerWidths.set(layer, w);
  }
  const nodeContentWidth = Math.max(NODE_WIDTH_PREFERRED, ...layerWidths.values());

  const nodePositions = new Map<string, { localX: number; localY: number; width: number; height: number }>();
  for (const [layer, layerIds] of byLayer) {
    const rowWidth = layerWidths.get(layer)!;
    let x = (nodeContentWidth - rowWidth) / 2;
    for (const id of layerIds) {
      const m = measured.get(id)!;
      nodePositions.set(id, { localX: x, localY: rowY[layer]!, width: m.width, height: m.height });
      x += m.width + NODE_H_GAP;
    }
  }

  const { outDegree, inDegree } = computeDegrees(era.flows);

  // Flow lines + labels + badges, in these still-uncorrected local
  // coordinates. A 1:1 flow (see header comment) anchors its arrow to the
  // LEFT edge of both boxes and gives its label the rest of the node's own
  // width; any other flow keeps the centered arrow, with its label pushed
  // to whichever side points AWAY from the shared ("hub") node - found by
  // actually rendering a fan-IN (two sources converging on one target,
  // e.g. two nodes each with their own single outgoing flow into the same
  // third node) and looking: the original rule ("lean toward my own
  // target") only diverges labels correctly for a fan-OUT (one shared
  // source, several targets) - for a fan-in it does the opposite, pushing
  // both labels toward the shared target and straight into each other.
  // The fix: for a fan-out, "away from the hub" means lean toward MY OWN
  // target (x2 relative to the hub, x1); for a fan-in, it means lean
  // toward MY OWN source (x1 relative to the hub, x2) - the two cases
  // need opposite comparison order, not the same one.
  const localFlows: (LocalFlow & { leftExtent: number; rightExtent: number })[] = [];
  for (const flow of era.flows) {
    const from = nodePositions.get(flow.from)!;
    const to = nodePositions.get(flow.to)!;
    const is1to1 = outDegree.get(flow.from) === 1 && inDegree.get(flow.to) === 1;
    const isFanIn = !is1to1 && (inDegree.get(flow.to) ?? 0) > 1;

    const x1 = is1to1 ? from.localX + ARROW_LEFT_INSET : from.localX + from.width / 2;
    const y1 = from.localY + from.height;
    const x2 = is1to1 ? to.localX + ARROW_LEFT_INSET : to.localX + to.width / 2;
    const y2 = to.localY;
    const midX = (x1 + x2) / 2, midY = (y1 + y2) / 2;

    const preferredWidth = is1to1 ? FLOW_LABEL_1TO1_PREFERRED_WIDTH : FLOW_LABEL_MAX_WIDTH;
    const maxWidth = is1to1 ? FLOW_LABEL_1TO1_MAX_WIDTH : FLOW_LABEL_MAX_WIDTH;
    const measuredLabel = measureFlowLabel(flow.messageType, flow.trigger, preferredWidth, maxWidth);

    const lean = isFanIn ? x1 - x2 : x2 - x1;
    const anchor: "start" | "end" = is1to1 ? "start" : (lean < -1 ? "end" : "start");
    const branchOffset = flow.trigger ? FLOW_LABEL_OFFSET_WITH_TRIGGER : FLOW_LABEL_OFFSET;
    const labelX = is1to1
      ? x1 + LABEL_GAP_AFTER_ARROW
      : (anchor === "end" ? midX - branchOffset : midX + branchOffset);
    const label: FlowLabel = {
      messageLines: measuredLabel.messageLines, triggerLines: measuredLabel.triggerLines,
      x: labelX, y: midY, fontSize: FLOW_LABEL_FONT_SIZE, triggerFontSize: TRIGGER_FONT_SIZE, anchor
    };

    // A flow's own note badge sits on the OPPOSITE side from its label, so
    // the two never collide (CONSUMER-FEEDBACK.md #2).
    let note: Badge | undefined;
    if (flow.note) {
      const badgeX = anchor === "start" ? midX - FLOW_BADGE_GAP : midX + FLOW_BADGE_GAP;
      note = { text: flow.note, x: badgeX, y: midY };
    }

    const labelLeftEdge = anchor === "end" ? labelX - measuredLabel.width : labelX;
    const labelRightEdge = anchor === "end" ? labelX : labelX + measuredLabel.width;
    const noteLeftEdge = note ? note.x - FLOW_BADGE_RADIUS : Infinity;
    const noteRightEdge = note ? note.x + FLOW_BADGE_RADIUS : -Infinity;

    localFlows.push({
      from: flow.from, to: flow.to, x1, y1, x2, y2, label, note,
      status: flow.status, style: resolveFlowStyle(flow.status),
      leftExtent: Math.min(labelLeftEdge, noteLeftEdge),
      rightExtent: Math.max(labelRightEdge, noteRightEdge)
    });
  }

  // A node's own note badge overlaps its top-right corner (CONSUMER-
  // FEEDBACK.md #2), poking NODE_BADGE_RADIUS past the node's own right
  // edge - must count toward the same overflow/containment calculation as
  // flow labels/badges, or a badge on the rightmost node in a layer can
  // poke past its era's own band edge.
  const nodeBadgeRightExtents = ids
    .filter(id => metaOf(era, id)?.note)
    .map(id => { const p = nodePositions.get(id)!; return p.localX + p.width + NODE_BADGE_RADIUS; });

  // Expand contentWidth to actually contain every label/badge (CONTRACT.md
  // §3.6 requires nodes stay fully inside their own era's band - labels
  // are part of that same band's content), then shift everything so the
  // combined nodes+labels span starts at local x=0. The era's own header
  // must also fit, with clearance for the transition arrows straddling
  // its edges (HEADER_ARROW_CLEARANCE).
  const leftOverflow = Math.max(0, ...localFlows.map(f => -f.leftExtent));
  const rightOverflow = Math.max(0, ...localFlows.map(f => f.rightExtent - nodeContentWidth), ...nodeBadgeRightExtents.map(x => x - nodeContentWidth));
  const spanWidth = nodeContentWidth + leftOverflow + rightOverflow;
  const headerWidth = measureTextWidth(era.era, HEADER_FONT_SIZE) * HEADER_BOLD_WIDTH_FACTOR + 2 * HEADER_ARROW_CLEARANCE;
  const contentWidth = Math.max(spanWidth, headerWidth);
  const shift = leftOverflow + (contentWidth - spanWidth) / 2;

  const nodes: LocalNode[] = ids.map(id => {
    const p = nodePositions.get(id)!;
    return { id, localX: p.localX + shift, localY: p.localY, width: p.width, height: p.height };
  });
  const flows: LocalFlow[] = localFlows.map(f => ({
    from: f.from, to: f.to,
    x1: f.x1 + shift, y1: f.y1, x2: f.x2 + shift, y2: f.y2,
    label: { ...f.label, x: f.label.x + shift },
    note: f.note ? { ...f.note, x: f.note.x + shift } : undefined,
    status: f.status, style: f.style
  }));

  return { contentWidth, nodes, flows };
}

export function computeLayout(doc: ContentDoc): Layout {
  const eraIds = doc.eras.map(eraNodeIds);

  // Pass 1: natural (unfloored) layer per era - also what a track's
  // canonical row is derived from.
  const naturalLayersPerEra = doc.eras.map((era, i) => computeLayers(eraIds[i]!, era.flows, () => 0));

  // Pass 2: canonical row per track = the max natural layer any of its
  // appearances needed.
  const canonicalRow = new Map<string, number>();
  doc.eras.forEach((era, i) => {
    for (const id of eraIds[i]!) {
      const track = metaOf(era, id)?.track;
      if (!track) continue;
      canonicalRow.set(track, Math.max(canonicalRow.get(track) ?? 0, naturalLayersPerEra[i]!.get(id)!));
    }
  });

  // Pass 3: real (floor-augmented) layer per era.
  const realLayersPerEra = doc.eras.map((era, i) => computeLayers(eraIds[i]!, era.flows, id => {
    const track = metaOf(era, id)?.track;
    return track ? (canonicalRow.get(track) ?? 0) : 0;
  }));

  // Measure every node once (kind/status/track/sublabel come from its
  // own era's `nodes` metadata, defaulting to system/no-status/no-track).
  const measuredPerEra = doc.eras.map((era, i) => {
    const map = new Map<string, MeasuredNode>();
    for (const id of eraIds[i]!) map.set(id, measureNode(id, metaOf(era, id)));
    return map;
  });

  // GLOBAL row heights: the whole point of track alignment (CONTRACT.md
  // §3.6) - the same row index must have the same height/y in every era,
  // not just the same index number, or two aligned tracks would still
  // visibly drift apart vertically.
  const rowCount = 1 + Math.max(0, ...realLayersPerEra.flatMap(m => [...m.values()]));
  const rowHeight = new Array(rowCount).fill(0);
  doc.eras.forEach((_era, i) => {
    for (const id of eraIds[i]!) {
      const layer = realLayersPerEra[i]!.get(id)!;
      rowHeight[layer] = Math.max(rowHeight[layer], measuredPerEra[i]!.get(id)!.height);
    }
  });
  const rowY: number[] = [];
  let cursor = 0;
  for (let r = 0; r < rowCount; r++) {
    rowY.push(cursor);
    cursor += rowHeight[r] + LAYER_GAP;
  }
  const contentHeight = cursor - LAYER_GAP;
  const bandHeight = HEADER_HEIGHT + contentHeight + BOTTOM_PADDING;

  const locals = doc.eras.map((era, i) => layoutEraHorizontal(era, eraIds[i]!, realLayersPerEra[i]!, measuredPerEra[i]!, rowY));

  const bands: EraBand[] = [];
  const nodes: NodeBox[] = [];
  const flows: FlowLine[] = [];
  let xCursor = 0;

  doc.eras.forEach((era, ei) => {
    const local = locals[ei]!;
    const bandWidth = local.contentWidth + 2 * ERA_PADDING;
    const bandX = xCursor;

    bands.push({
      era: era.era, x: bandX, y: 0, width: bandWidth, height: bandHeight,
      colorIndex: ei % 2,
      headerX: bandX + bandWidth / 2, headerY: HEADER_HEIGHT / 2
    });

    const contentX = bandX + ERA_PADDING;
    for (const n of local.nodes) {
      const meta = metaOf(era, n.id);
      const kind: NodeKind = meta?.kind ?? "system";
      const measured = measuredPerEra[ei]!.get(n.id)!;
      const x = contentX + n.localX, y = HEADER_HEIGHT + n.localY;
      nodes.push({
        id: n.id, era: era.era, kind, track: meta?.track, status: meta?.status,
        style: resolveNodeStyle(meta?.status),
        x, y, width: n.width, height: n.height,
        stereotypeLines: measured.stereotypeLines, lines: measured.lines, sublabelLines: measured.sublabelLines,
        stereotypeFontSize: SUBLABEL_FONT_SIZE, fontSize: NODE_FONT_SIZE, sublabelFontSize: SUBLABEL_FONT_SIZE,
        note: meta?.note ? { text: meta.note, x: x + n.width, y } : undefined
      });
    }
    for (const f of local.flows) {
      flows.push({
        from: f.from, to: f.to, era: era.era,
        x1: contentX + f.x1, y1: HEADER_HEIGHT + f.y1, x2: contentX + f.x2, y2: HEADER_HEIGHT + f.y2,
        label: { ...f.label, x: contentX + f.label.x, y: HEADER_HEIGHT + f.label.y },
        note: f.note ? { ...f.note, x: contentX + f.note.x, y: HEADER_HEIGHT + f.note.y } : undefined,
        status: f.status, style: f.style
      });
    }

    xCursor += bandWidth;
  });

  const transitions: EraTransition[] = [];
  for (let i = 1; i < bands.length; i++) {
    transitions.push({ x: bands[i]!.x, y: HEADER_HEIGHT / 2, halfLength: TRANSITION_ARROW_HALF_LENGTH });
  }

  return { width: xCursor, height: bandHeight, bands, nodes, flows, transitions };
}
