// A tiny, dependency-free recursive tree walker - pulled out of
// validate-content.ts into its own module so layout.ts's RENDER path never
// has to import ajv (or node:fs, via validate-content.ts's schema load) at
// all (era-dataflow's own node-ids.ts precedent - see that file's header
// for the full reasoning, unchanged here).
import { isResource } from "./content-model.ts";
import type { Container, Resource, ContentDoc } from "./content-model.ts";

export interface IdEntry { id: string; node: Container | Resource }

// Walks every container/resource in the whole document (containers[], then
// actors[] separately - see collectActorIds), in document order, id-first
// - the flat shape both validate-content.ts (uniqueness/reference checks)
// and layout.ts (its own id -> absolute box map, invariant 7) need.
export function collectContainerTree(doc: ContentDoc): IdEntry[] {
  const entries: IdEntry[] = [];
  function walk(node: Container | Resource): void {
    entries.push({ id: node.id, node });
    if (!isResource(node)) for (const child of node.children) walk(child);
  }
  for (const container of doc.containers) walk(container);
  return entries;
}

export function collectActorIds(doc: ContentDoc): string[] {
  return (doc.actors ?? []).map(actor => actor.id);
}
