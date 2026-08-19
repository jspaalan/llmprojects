// The kaavando-dsl-architecture document shape (docs/SPEC.md) - this file both validates
// an untrusted, JSON.parse()'d document AND is the source of truth for its
// types. `Raw*` types describe the AUTHORED (untrusted) input, permissive
// with index signatures since a document may carry extra fields (label,
// style, ...) this validator doesn't care about; the non-`Raw` `Element`/
// `Model` types describe what validateModel() guarantees on its way OUT -
// every downstream module (layout.ts, renderer.js, ports.js, ...) builds
// on those, not the raw shape.
export type Kind = "container" | "outline" | "shape" | "node" | "badge" | "text";
export const KINDS: Set<Kind> = new Set(["container", "outline", "shape", "node", "badge", "text"]);

export interface Grid { columns: number; rows: number; gap?: number; padding?: number }
export interface Position { c: number; r: number; w: number; h: number }

export interface RawElement {
  id?: string;
  kind?: string;
  parent?: string;
  grid?: Grid;
  position?: Position;
  target?: string | { id: string };
  [key: string]: unknown;
}
export interface Element extends RawElement { id: string; kind: Kind }

export interface ConnectionEnd { element: string; [key: string]: unknown }
export interface Connection { from: ConnectionEnd; to: ConnectionEnd; [key: string]: unknown }
export interface Canvas { width: number; height: number }
export interface RawLayer { elements?: RawElement[] }
export interface RawModel {
  canvas?: Canvas;
  grid?: Grid;
  layers?: RawLayer[];
  connections?: Connection[];
  [key: string]: unknown;
}

export interface Model extends RawModel {
  canvas: Canvas;
  grid: Grid;
  connections: Connection[];
  elements: Element[];
  elementMap: Map<string, Element>;
}

function object(value: unknown, name: string): void {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${name} must be an object`);
}

function validateGrid(grid: unknown, name: string): asserts grid is Grid {
  object(grid, name);
  const g = grid as Record<string, unknown>;
  for (const key of ["columns", "rows"]) {
    if (!Number.isInteger(g[key]) || (g[key] as number) < 1) throw new Error(`${name}.${key} must be a positive integer`);
  }
  for (const key of ["gap", "padding"]) {
    if (g[key] != null && (!((g[key] as number) >= 0) || typeof g[key] !== "number")) throw new Error(`${name}.${key} must be a non-negative number`);
  }
}

export function validateModel(model: RawModel): Model {
  object(model, "Diagram"); object(model.canvas, "canvas"); validateGrid(model.grid, "grid");
  const canvas = model.canvas as unknown as Record<string, unknown>;
  for (const key of ["width", "height"]) if (!((canvas[key] as number) > 0)) throw new Error(`canvas.${key} must be a positive number`);
  if (!Array.isArray(model.layers)) throw new Error("layers must be an array");

  const elements: RawElement[] = model.layers.flatMap((layer, li) => {
    object(layer, `layers[${li}]`);
    if (!Array.isArray(layer.elements)) throw new Error(`layers[${li}].elements must be an array`);
    return layer.elements;
  });
  const ids = new Set<string>();
  elements.forEach((element, index) => {
    object(element, `element ${index}`);
    if (!element.id || ids.has(element.id)) throw new Error(`Element IDs must be present and unique (found "${element.id || ""}")`);
    ids.add(element.id);
    if (!KINDS.has(element.kind as Kind)) throw new Error(`Element "${element.id}" has unsupported kind "${element.kind}"`);
    if (element.kind === "badge") {
      if (!element.target) throw new Error(`Badge "${element.id}" needs a target`);
    } else {
      object(element.position, `position for "${element.id}"`);
      const pos = element.position as unknown as Record<string, unknown>;
      for (const key of ["c", "r", "w", "h"]) if (typeof pos[key] !== "number") throw new Error(`position.${key} for "${element.id}" must be a number`);
      if (element.grid) validateGrid(element.grid, `grid for "${element.id}"`);
    }
  });
  const typedElements = elements as Element[];

  const elementMap = new Map<string, Element>(typedElements.map(e => [e.id, e]));
  typedElements.forEach(element => {
    if (element.parent) {
      const parent = elementMap.get(element.parent);
      if (!parent) throw new Error(`Element "${element.id}" references missing parent "${element.parent}"`);
      if (!parent.grid) throw new Error(`Parent "${element.parent}" needs a grid for child "${element.id}"`);
      let cursor: Element | undefined = parent;
      while (cursor?.parent) {
        if (cursor.parent === element.id) throw new Error(`Parent cycle detected at "${element.id}"`);
        cursor = elementMap.get(cursor.parent);
      }
    }
  });

  typedElements.filter(e => e.kind === "badge").forEach(e => {
    const target = typeof e.target === "string" ? e.target : e.target!.id;
    if (!ids.has(target)) throw new Error(`Badge "${e.id}" references missing target "${target}"`);
  });

  // A connection just names two element ids - there is no declared
  // port/side to validate any more (see docs/SPEC.md's note on anchors):
  // the renderer always picks the attachment point itself, automatically,
  // from the two elements' geometry (src/ports.js).
  const connections = model.connections || [];
  if (!Array.isArray(connections)) throw new Error("connections must be an array");
  connections.forEach((connection, index) => {
    for (const end of ["from", "to"] as const) {
      object(connection[end], `connections[${index}].${end}`);
      if (!ids.has(connection[end].element)) throw new Error(`Connection ${index + 1} references missing element "${connection[end].element}"`);
    }
  });
  return { ...model, canvas: model.canvas as Canvas, grid: model.grid as Grid, connections, elements: typedElements, elementMap };
}
