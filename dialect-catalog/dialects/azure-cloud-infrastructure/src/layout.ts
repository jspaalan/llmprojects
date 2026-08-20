// CONTRACT.md §3: deterministic, direct-measurement containment layout - no
// constraint solver (hard constraint #15). Two-pass, bottom-up-measure /
// top-down-place, the same shape paired-partition-map's own measure.ts/
// layout.ts already use for its own fixed 3-level tree - generalized here
// to ARBITRARY recursion depth, since Container nests into itself
// (ARCHITECTURE.md decision 6). The recursion's own SHAPE (a node either
// splits into children it recurses into, or is a leaf) mirrors jsviz's own
// src/areas.ts walkArea/walkSplit/walkLeaf - studied directly this session
// as the closest existing precedent for "how to shape recursive
// containment code" - but every size here comes from BOTTOM-UP measurement
// (kaavando-components' TextArea/IconLabelBlock), never an author-supplied
// pixel/fraction track the way jsviz's own areas.ts requires.
//
// This dialect's own recursive measure/place pair is a candidate for a
// future kaavando-components/algorithms/ tier once a SECOND dialect needs
// arbitrary-depth containment (ARCHITECTURE.md §3's "extract only on a
// proven second consumer" rule) - not extracted yet, since this is still
// its only consumer.
import { resolveIconLabelBlock } from "../../../../kaavando-components/icon-label-block.ts";
import { resolveTextArea } from "../../../../kaavando-components/text-area.ts";
import { isResource } from "./content-model.ts";
import knownProductsRaw from "../assets/known-azure-products.json" with { type: "json" };
import type { Container, Resource, Actor, ContentDoc, ContainerKind, ChildLayout, ActorKind, AccessPathStyle } from "./content-model.ts";

const knownProducts = knownProductsRaw as { products: Record<string, { icon: string; category: string; displayName: string }> };

export const CONTAINER_PADDING = 16;
export const CONTAINER_TITLE_HEIGHT = 28;
export const CONTAINER_LABEL_FONT_SIZE = 14;
export const CONTAINER_GAP = 20;

export const RESOURCE_ICON_SIZE = 32;
export const RESOURCE_LABEL_FONT_SIZE = 11;
export const RESOURCE_BOX_WIDTH = 96;
export const RESOURCE_BORDER_PADDING = 8;

export const ACTOR_ICON_SIZE = 32;
export const ACTOR_LABEL_FONT_SIZE = 12;
export const ACTOR_BOX_WIDTH = 130;
export const ACTOR_BORDER_PADDING = 10;
export const ACTOR_ROW_GAP = 32;
export const ACTOR_TOP_MARGIN = 48;

export const TOP_MARGIN = 16;
export const TOP_CONTAINER_GAP = 24;
export const CANVAS_MARGIN = 16;

export interface Rect { x: number; y: number; width: number; height: number }

export interface RenderedContainer {
  id: string;
  kind: ContainerKind;
  label: string;
  titleLine: string;
  depth: number;
  x: number; y: number; width: number; height: number;
}

export interface RenderedResource {
  id: string;
  product: string;
  iconSlug: string;
  label: string;
  x: number; y: number; width: number; height: number;
  iconX: number; iconY: number; iconSize: number;
  labelLines: string[]; labelX: number; labelY: number;
}

export interface RenderedActor {
  id: string;
  kind: ActorKind;
  label: string;
  labelLines: string[];
  x: number; y: number; width: number; height: number;
}

export interface RenderedAccessPath {
  actorId: string;
  target: string;
  label: string;
  style: AccessPathStyle;
  x1: number; y1: number; x2: number; y2: number;
  labelX: number; labelY: number;
}

export interface Layout {
  width: number; height: number;
  containers: RenderedContainer[];
  resources: RenderedResource[];
  actors: RenderedActor[];
  accessPaths: RenderedAccessPath[];
}

// --- Pass 1: measure (bottom-up, pure function of the node's own subtree) -

interface MeasuredResource {
  kind: "resource";
  id: string; product: string; label: string;
  width: number; height: number;
  block: ReturnType<typeof resolveIconLabelBlock>;
}

interface MeasuredContainer {
  kind: "container";
  id: string; containerKind: ContainerKind; label: string; childLayout: ChildLayout;
  width: number; height: number;
  titleLine: string;
  children: MeasuredNode[];
}

type MeasuredNode = MeasuredResource | MeasuredContainer;

function measureResource(resource: Resource): MeasuredResource {
  const block = resolveIconLabelBlock({
    arrangement: "icon-above-label",
    iconSize: RESOURCE_ICON_SIZE,
    label: resource.label,
    fontSize: RESOURCE_LABEL_FONT_SIZE,
    box: { preferredWidth: RESOURCE_BOX_WIDTH - 2 * RESOURCE_BORDER_PADDING, maxLines: 2 },
    border: { padding: RESOURCE_BORDER_PADDING }
  });
  return { kind: "resource", id: resource.id, product: resource.product, label: resource.label, width: Math.max(block.totalWidth, RESOURCE_BOX_WIDTH), height: block.totalHeight, block };
}

// CONTRACT.md §3.4: children flow along `childLayout`'s own axis (default
// "row"), each measured independently, summed with CONTAINER_GAP between
// them; the container's own content box is that flowed size, widened if
// needed so the container is never narrower than its own single-line
// title (§3.5 - titles never wrap, matching era-dataflow's own unwrapped
// era-header convention).
function measureContainer(container: Container): MeasuredContainer {
  const children = container.children.map(child => isResource(child) ? measureResource(child) : measureContainer(child));
  const childLayout = container.childLayout ?? "row";

  let contentWidth: number, contentHeight: number;
  if (childLayout === "row") {
    contentWidth = children.reduce((sum, c) => sum + c.width, 0) + CONTAINER_GAP * (children.length - 1);
    contentHeight = Math.max(...children.map(c => c.height));
  } else {
    contentWidth = Math.max(...children.map(c => c.width));
    contentHeight = children.reduce((sum, c) => sum + c.height, 0) + CONTAINER_GAP * (children.length - 1);
  }

  const titleResult = resolveTextArea(container.label, CONTAINER_LABEL_FONT_SIZE, { preferredWidth: 100000, maxLines: 1 });
  contentWidth = Math.max(contentWidth, titleResult.width);

  return {
    kind: "container", id: container.id, containerKind: container.kind, label: container.label, childLayout,
    width: contentWidth + 2 * CONTAINER_PADDING,
    height: CONTAINER_TITLE_HEIGHT + contentHeight + 2 * CONTAINER_PADDING,
    titleLine: titleResult.lines[0] ?? container.label,
    children
  };
}

// --- Pass 2: place (top-down, absolute coordinates) ------------------------

interface PlaceCtx {
  boxes: Map<string, Rect>;
  containers: RenderedContainer[];
  resources: RenderedResource[];
}

function placeNode(node: MeasuredNode, x: number, y: number, depth: number, ctx: PlaceCtx): void {
  ctx.boxes.set(node.id, { x, y, width: node.width, height: node.height });

  if (node.kind === "resource") {
    const { block } = node;
    ctx.resources.push({
      id: node.id, product: node.product, iconSlug: knownProducts.products[node.product]!.icon, label: node.label,
      x, y, width: node.width, height: node.height,
      iconX: x + block.icon.x, iconY: y + block.icon.y, iconSize: block.icon.size,
      labelLines: block.label?.lines ?? [], labelX: x + (block.label?.x ?? 0), labelY: y + (block.label?.y ?? 0)
    });
    return;
  }

  ctx.containers.push({ id: node.id, kind: node.containerKind, label: node.label, titleLine: node.titleLine, depth, x, y, width: node.width, height: node.height });

  const contentX = x + CONTAINER_PADDING;
  const contentY = y + CONTAINER_TITLE_HEIGHT + CONTAINER_PADDING;
  let cursor = 0;
  for (const child of node.children) {
    if (node.childLayout === "row") {
      // Cross-axis: center each child vertically within the row's own
      // (tallest-child-defined) content height, so a short resource next
      // to a taller nested container doesn't look flush-top by accident.
      const rowHeight = node.height - CONTAINER_TITLE_HEIGHT - 2 * CONTAINER_PADDING;
      placeNode(child, contentX + cursor, contentY + (rowHeight - child.height) / 2, depth + 1, ctx);
      cursor += child.width + CONTAINER_GAP;
    } else {
      const colWidth = node.width - 2 * CONTAINER_PADDING;
      placeNode(child, contentX + (colWidth - child.width) / 2, contentY + cursor, depth + 1, ctx);
      cursor += child.height + CONTAINER_GAP;
    }
  }
}

// --- Actors and access paths ------------------------------------------------

function measureAndPlaceActor(actor: Actor, x: number, y: number): { rendered: RenderedActor; box: Rect } {
  const result = resolveTextArea(actor.label, ACTOR_LABEL_FONT_SIZE, { preferredWidth: ACTOR_BOX_WIDTH - 2 * ACTOR_BORDER_PADDING, maxLines: 2 });
  const width = ACTOR_BOX_WIDTH;
  const height = Math.max(ACTOR_ICON_SIZE + result.height + ACTOR_BORDER_PADDING, result.height + 2 * ACTOR_BORDER_PADDING);
  const rendered: RenderedActor = { id: actor.id, kind: actor.kind, label: actor.label, labelLines: result.lines, x, y, width, height };
  return { rendered, box: { x, y, width, height } };
}

// CONTRACT.md §3.9: a straight line from the actor's own top edge to the
// target's own bottom edge (both horizontally centered) - no obstacle
// routing, matching era-dataflow's own flow-arrow simplicity (hard
// constraint #15). Actors sit in a strip below the whole container block,
// so "actor top edge up to target bottom edge" is the natural direction
// for the overwhelming majority of access paths; a target that happens to
// sit far to the side still gets a straight (diagonal) line, not a routed
// one - an explicit non-goal (CONTRACT.md §6).
//
// Label placement: found by actually rendering a real multi-actor example
// and looking (this repo's own "render and look" lesson) - two different
// access paths' lines can cross close together (e.g. two actors both
// reaching toward the same corner of the diagram), and a plain midpoint
// label placement put both labels exactly on top of each other at the
// crossing. `labelT` cycles the label's own position along ITS line
// (0.4/0.55/0.7 by a global running index, not per-actor) rather than
// always the exact 0.5 midpoint - cheap (no real collision detection,
// hard constraint #15) but enough to separate the common two-lines-cross
// case, since two different lines essentially never share the same
// point at two different t values.
const LABEL_T_CYCLE = [0.4, 0.55, 0.7];

function placeAccessPath(actorId: string, actorBox: Rect, target: string, label: string, style: AccessPathStyle, boxes: Map<string, Rect>, index: number): RenderedAccessPath {
  const targetBox = boxes.get(target)!;
  const x1 = actorBox.x + actorBox.width / 2, y1 = actorBox.y;
  const x2 = targetBox.x + targetBox.width / 2, y2 = targetBox.y + targetBox.height;
  const t = LABEL_T_CYCLE[index % LABEL_T_CYCLE.length]!;
  return { actorId, target, label, style, x1, y1, x2, y2, labelX: x1 + (x2 - x1) * t, labelY: y1 + (y2 - y1) * t };
}

export function computeLayout(doc: ContentDoc): Layout {
  const measuredTop = doc.containers.map(measureContainer);
  const boxes = new Map<string, Rect>();
  const containers: RenderedContainer[] = [];
  const resources: RenderedResource[] = [];

  let xCursor = CANVAS_MARGIN;
  const topRowHeight = Math.max(...measuredTop.map(c => c.height));
  for (const top of measuredTop) {
    placeNode(top, xCursor, TOP_MARGIN + (topRowHeight - top.height) / 2, 0, { boxes, containers, resources });
    xCursor += top.width + TOP_CONTAINER_GAP;
  }
  const containerBlockWidth = xCursor - TOP_CONTAINER_GAP + CANVAS_MARGIN;
  const containerBlockBottom = TOP_MARGIN + topRowHeight;

  const actors = doc.actors ?? [];
  const measuredActors = actors.map(actor => resolveTextArea(actor.label, ACTOR_LABEL_FONT_SIZE, { preferredWidth: ACTOR_BOX_WIDTH - 2 * ACTOR_BORDER_PADDING, maxLines: 2 }));
  const actorHeights = measuredActors.map(r => Math.max(ACTOR_ICON_SIZE + r.height + ACTOR_BORDER_PADDING, r.height + 2 * ACTOR_BORDER_PADDING));
  const actorRowHeight = actors.length ? Math.max(...actorHeights) : 0;
  const actorsTotalWidth = actors.length ? actors.length * ACTOR_BOX_WIDTH + (actors.length - 1) * TOP_CONTAINER_GAP : 0;

  const renderedActors: RenderedActor[] = [];
  const accessPaths: RenderedAccessPath[] = [];
  let actorX = CANVAS_MARGIN + Math.max(0, (containerBlockWidth - 2 * CANVAS_MARGIN - actorsTotalWidth) / 2);
  const actorY = containerBlockBottom + ACTOR_TOP_MARGIN;
  let accessPathIndex = 0;
  actors.forEach(actor => {
    const { rendered, box } = measureAndPlaceActor(actor, actorX, actorY);
    boxes.set(actor.id, box);
    renderedActors.push(rendered);
    for (const path_ of actor.accessPaths) {
      accessPaths.push(placeAccessPath(actor.id, box, path_.target, path_.label, path_.style ?? "solid", boxes, accessPathIndex));
      accessPathIndex++;
    }
    actorX += ACTOR_BOX_WIDTH + TOP_CONTAINER_GAP;
  });

  const width = Math.max(containerBlockWidth, actorX - TOP_CONTAINER_GAP + CANVAS_MARGIN);
  const height = actors.length ? actorY + actorRowHeight + CANVAS_MARGIN : containerBlockBottom + CANVAS_MARGIN;

  return { width, height, containers, resources, actors: renderedActors, accessPaths };
}
