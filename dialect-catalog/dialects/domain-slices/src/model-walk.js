// Shared traversal helpers over a parsed content document - see
// paired-partition-map/src/model-walk.js's identical role for that dialect.
// Much shorter here: no rows/cells/crosscuts, just a flat slice list.

export function collectFinalIds(doc) {
  const entries = [];
  const add = (id, kind, path) => { if (id != null) entries.push({ id, kind, path }); };
  (doc.domain?.slices ?? []).forEach((slice, i) => {
    add(slice.id, "slice", `/domain/slices/${i}/id`);
    if (slice.mode === "resources") {
      (slice.resources ?? []).forEach((r, j) => add(r.id, "resource", `/domain/slices/${i}/resources/${j}/id`));
    }
  });
  return entries;
}

export function collectResources(doc) {
  const out = [];
  (doc.domain?.slices ?? []).forEach((slice, i) => {
    if (slice.mode === "resources") {
      (slice.resources ?? []).forEach((r, j) => out.push({ resource: r, path: `/domain/slices/${i}/resources/${j}` }));
    }
  });
  if (doc.domain?.icon) out.push({ resource: doc.domain.icon, path: "/domain/icon" });
  return out;
}

// CONTRACT.md §2.7: an embedded slice's `ref` is resolved at RENDER time
// against the caller's own `embeds` map, not here - this just lists them so
// render-svg.js can check every one resolves before it starts emitting SVG.
export function collectEmbeddedRefs(doc) {
  const out = [];
  (doc.domain?.slices ?? []).forEach((slice, i) => {
    if (slice.mode === "embedded") out.push({ ref: slice.embedded.ref, path: `/domain/slices/${i}/embedded/ref`, sliceId: slice.id });
  });
  return out;
}
