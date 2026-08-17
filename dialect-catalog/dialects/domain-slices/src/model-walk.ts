// Shared traversal helpers over a parsed content document - see
// paired-partition-map/src/model-walk.ts's identical role for that dialect.
// Much shorter here: no rows/cells/crosscuts, just a flat slice list.
import type { ContentDoc, Resource, DomainIcon } from "./content-model.ts";

export interface FinalIdEntry { id: string; kind: string; path: string }

export function collectFinalIds(doc: ContentDoc): FinalIdEntry[] {
  const entries: FinalIdEntry[] = [];
  const add = (id: string | null | undefined, kind: string, path: string): void => { if (id != null) entries.push({ id, kind, path }); };
  (doc.domain?.slices ?? []).forEach((slice, i) => {
    add(slice.id, "slice", `/domain/slices/${i}/id`);
    if (slice.mode === "resources") {
      (slice.resources ?? []).forEach((r, j) => add(r.id, "resource", `/domain/slices/${i}/resources/${j}/id`));
    }
  });
  return entries;
}

export interface ResourceEntry { resource: Resource | DomainIcon; path: string }

export function collectResources(doc: ContentDoc): ResourceEntry[] {
  const out: ResourceEntry[] = [];
  (doc.domain?.slices ?? []).forEach((slice, i) => {
    if (slice.mode === "resources") {
      (slice.resources ?? []).forEach((r, j) => out.push({ resource: r, path: `/domain/slices/${i}/resources/${j}` }));
    }
  });
  if (doc.domain?.icon) out.push({ resource: doc.domain.icon, path: "/domain/icon" });
  return out;
}

export interface EmbeddedRefEntry { ref: string; path: string; sliceId: string }

// CONTRACT.md §2.7: an embedded slice's `ref` is resolved at RENDER time
// against the caller's own `embeds` map, not here - this just lists them so
// render-svg.js can check every one resolves before it starts emitting SVG.
export function collectEmbeddedRefs(doc: ContentDoc): EmbeddedRefEntry[] {
  const out: EmbeddedRefEntry[] = [];
  (doc.domain?.slices ?? []).forEach((slice, i) => {
    if (slice.mode === "embedded") out.push({ ref: slice.embedded.ref, path: `/domain/slices/${i}/embedded/ref`, sliceId: slice.id });
  });
  return out;
}
