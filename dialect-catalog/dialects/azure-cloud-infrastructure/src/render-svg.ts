// Milestone 6 (SVG-CONTRACT.md): emits the closed SVG subset defined there.
//
// Imports `kaavando-components/embed-font.ts`'s `interFontFaceStyleTag()`
// DIRECTLY (a node:fs call at render time) rather than era-dataflow's own
// precomputed-constant pattern (tools/build-font-style.mjs ->
// font-style.generated.ts) - that precompute step exists purely to keep a
// browser-bundlable render path free of node:fs (era-dataflow ships
// browser/embed.ts). This dialect has no such entry point this round
// (CONTRACT.md §0.2 - Node/CLI only), so replicating that generation
// machinery here would be exactly the premature abstraction hard
// constraint #15 warns against; import it directly, straightforwardly.
import { computeLayout, CONTAINER_LABEL_FONT_SIZE, RESOURCE_LABEL_FONT_SIZE, ACTOR_LABEL_FONT_SIZE } from "./layout.ts";
import { resolveContainerStyle, containerKindAttr, resolveActorStyle, ACCESS_PATH_STROKE, ACCESS_PATH_LABEL_COLOR, RESOURCE_LABEL_COLOR } from "./presentation.ts";
import { ICON_DEFS } from "./icons.generated.ts";
import { interFontFaceStyleTag } from "../../../../kaavando-components/embed-font.ts";
import { LINE_HEIGHT_EM } from "../../../../kaavando-components/text-layout.ts";
import type { ContentDoc } from "./content-model.ts";
import type { RenderedContainer, RenderedResource, RenderedActor, RenderedAccessPath } from "./layout.ts";

const ARROWHEAD_ID = "azure-cloud-infrastructure-arrowhead";

function esc(value: unknown): string {
  return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function n(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function tspans(lines: string[], x: number, topY: number, fontSize: number): string {
  const lineHeight = fontSize * LINE_HEIGHT_EM;
  return lines.map((line, i) => `<tspan x="${n(x)}" y="${n(topY + lineHeight * (i + 0.75))}">${esc(line)}</tspan>`).join("");
}

function renderContainer(container: RenderedContainer): string {
  const style = resolveContainerStyle(container.depth);
  const rect = `<rect x="${n(container.x)}" y="${n(container.y)}" width="${n(container.width)}" height="${n(container.height)}" rx="6" fill="${style.fill}" stroke="${style.border}" stroke-width="1.5"/>`;
  const title = `<text x="${n(container.x + 10)}" y="${n(container.y + 18)}" font-family="Inter, sans-serif" font-size="${CONTAINER_LABEL_FONT_SIZE}" font-weight="700" fill="${style.label}">${esc(container.titleLine)}</text>`;
  return `<g data-kind="container" data-container-id="${esc(container.id)}" data-container-kind="${esc(containerKindAttr(container.kind))}" data-depth="${container.depth}">${rect}${title}</g>`;
}

function renderResource(resource: RenderedResource): string {
  const icon = `<use href="#azico-${esc(resource.iconSlug)}" x="${n(resource.iconX)}" y="${n(resource.iconY)}" width="${n(resource.iconSize)}" height="${n(resource.iconSize)}"/>`;
  const label = `<text text-anchor="middle" font-family="Inter, sans-serif" font-size="${RESOURCE_LABEL_FONT_SIZE}" font-weight="500" fill="${RESOURCE_LABEL_COLOR}">${tspans(resource.labelLines, resource.labelX, resource.labelY, RESOURCE_LABEL_FONT_SIZE)}</text>`;
  return `<g data-kind="resource" data-resource-id="${esc(resource.id)}" data-product="${esc(resource.product)}">${icon}${label}</g>`;
}

function renderActor(actor: RenderedActor): string {
  const style = resolveActorStyle(actor.kind);
  const dash = actor.kind === "service" ? ' stroke-dasharray="5 3"' : "";
  const rect = `<rect x="${n(actor.x)}" y="${n(actor.y)}" width="${n(actor.width)}" height="${n(actor.height)}" rx="8" fill="${style.fill}" stroke="${style.border}" stroke-width="1.5"${dash}/>`;
  const labelHeight = actor.labelLines.length * ACTOR_LABEL_FONT_SIZE * LINE_HEIGHT_EM;
  const labelTopY = actor.y + (actor.height - labelHeight) / 2;
  const label = `<text text-anchor="middle" font-family="Inter, sans-serif" font-size="${ACTOR_LABEL_FONT_SIZE}" font-weight="600" fill="${style.label}">${tspans(actor.labelLines, actor.x + actor.width / 2, labelTopY, ACTOR_LABEL_FONT_SIZE)}</text>`;
  return `<g data-kind="actor" data-actor-id="${esc(actor.id)}" data-actor-kind="${esc(actor.kind)}">${rect}${label}</g>`;
}

function renderAccessPath(path_: RenderedAccessPath): string {
  const dash = path_.style === "dashed" ? ' stroke-dasharray="6 4"' : "";
  const line = `<line data-kind="access-path" data-actor-id="${esc(path_.actorId)}" data-target="${esc(path_.target)}" x1="${n(path_.x1)}" y1="${n(path_.y1)}" x2="${n(path_.x2)}" y2="${n(path_.y2)}" stroke="${ACCESS_PATH_STROKE}" stroke-width="1.5"${dash} marker-end="url(#${ARROWHEAD_ID})"/>`;
  const label = `<text x="${n(path_.labelX)}" y="${n(path_.labelY)}" text-anchor="middle" font-family="Inter, sans-serif" font-size="11" fill="${ACCESS_PATH_LABEL_COLOR}">${esc(path_.label)}</text>`;
  return line + label;
}

export function renderSvg(doc: ContentDoc): string {
  const layout = computeLayout(doc);

  const defs = `<defs><marker id="${ARROWHEAD_ID}" markerWidth="8" markerHeight="8" refX="8" refY="4" orient="auto" markerUnits="strokeWidth"><path d="M0,0 L8,4 L0,8 z" fill="context-stroke"/></marker></defs>`;
  // Containers must draw in document order (pre-order: a container before
  // its own children) so a nested child's fill paints ON TOP of its
  // parent's, not the other way around - layout.ts's own placeNode() walk
  // already produces containers in exactly that order.
  const containers = layout.containers.map(renderContainer).join("");
  const resources = layout.resources.map(renderResource).join("");
  const accessPaths = layout.accessPaths.map(renderAccessPath).join("");
  const actors = layout.actors.map(renderActor).join("");
  const ariaLabel = doc.title ? ` aria-label="${esc(doc.title)}"` : "";

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n(layout.width)} ${n(layout.height)}" role="img"${ariaLabel}>` +
    interFontFaceStyleTag() +
    ICON_DEFS +
    defs + containers + resources + accessPaths + actors +
    `</svg>`;
}
