// Shared traversal helpers over a parsed content document (schemas/
// content.schema.json's shape). Kept separate from validate-content.js so
// later Milestone-4 layout code can reuse the same "what does this document
// actually contain" logic instead of re-deriving it - see TRACEABILITY.md's
// ID resolution rule for the mirroring-suffix behavior this implements.

// One entry per row: { row, path, cellAreas } where cellAreas is
// [{ area, path, mirrored, side }] - `side` is "left"/"right" for an
// independent cell, null for a mirrored one (it covers both).
export function collectRows(doc) {
  const rows = doc.domain?.partitions?.rows ?? [];
  return rows.map((row, i) => {
    const path = `/domain/partitions/rows/${i}`;
    const cells = row.cells ?? {};
    const cellAreas = [];
    if (cells.mode === "mirrored" && cells.area) {
      cellAreas.push({ area: cells.area, path: `${path}/cells/area`, mirrored: true, side: null });
    } else if (cells.mode === "independent") {
      if (cells.left) cellAreas.push({ area: cells.left, path: `${path}/cells/left`, mirrored: false, side: "left" });
      if (cells.right) cellAreas.push({ area: cells.right, path: `${path}/cells/right`, mirrored: false, side: "right" });
    }
    return { row, path, cellAreas };
  });
}

// The set of authored (not derived/suffixed) ids a crosscut on this row may
// reference: the area's own id plus every resource id inside it, from every
// cell in the row (mirrored or independent) - see content.schema.json's
// crosscut.members and TRACEABILITY.md's resolution rule.
//
// Deliberately does NOT include outward() resources below - that is the
// entire semantic point of `outward` (CONTRACT.md §2.12): it exists to hold
// resources a crosscut on the same row must NOT be able to claim as a
// member. A document that tries anyway is correctly rejected by
// validate-content.js's normal KVD-CONTENT-UNKNOWN-MEMBER check, with no
// special-casing needed here.
export function authoredIdsInRow(rowEntry) {
  const ids = new Set();
  for (const { area } of rowEntry.cellAreas) {
    if (area.id) ids.add(area.id);
    for (const resource of area.resources ?? []) ids.add(resource.id);
  }
  return ids;
}

// A row's `outward` resources (CONTRACT.md §2.12), normalized to one shape
// regardless of mode: [{ resource, path, side, mirrored }] - `side` is
// "left"/"right"; `mirrored` mirrors the same resource list to both sides
// (suffix @left/@right at final-id time, same convention as cells).
export function outwardEntries(row, path) {
  const outward = row.outward;
  if (!outward) return [];
  const entries = [];
  if (outward.mode === "mirrored") {
    outward.resources.forEach((resource, i) => {
      entries.push({ resource, path: `${path}/outward/resources/${i}`, side: "left", mirrored: true });
      entries.push({ resource, path: `${path}/outward/resources/${i}`, side: "right", mirrored: true });
    });
  } else {
    for (const side of ["left", "right"]) {
      (outward[side] ?? []).forEach((resource, i) => {
        entries.push({ resource, path: `${path}/outward/${side}/${i}`, side, mirrored: false });
      });
    }
  }
  return entries;
}

// Every FINAL (post-mirroring-suffix) id in the document, as
// { id, kind, path } - the actual namespace that must have no collisions
// (a mirrored area's authored id is legitimately reused for two distinct
// derived ids, "<id>@left"/"<id>@right" - that pair is not itself a
// collision).
export function collectFinalIds(doc) {
  const entries = [];
  const add = (id, kind, path) => { if (id != null) entries.push({ id, kind, path }); };

  for (const { row, path } of collectRows(doc)) {
    add(row.id, "row", `${path}/id`);
  }
  for (const { area, path, mirrored } of collectRows(doc).flatMap(r => r.cellAreas)) {
    const suffix = mirrored ? ["@left", "@right"] : [""];
    for (const s of suffix) {
      add(area.id ? area.id + s : null, "area", `${path}/id`);
      (area.resources ?? []).forEach((resource, i) => add(resource.id + s, "resource", `${path}/resources/${i}/id`));
      if (area.decoration) add(area.decoration.id + s, "resource", `${path}/decoration/id`);
    }
  }
  (doc.domain?.partitions?.center ?? []).forEach((resource, i) =>
    add(resource.id, "center-resource", `/domain/partitions/center/${i}/id`));
  for (const side of ["outsideLeft", "outsideRight"]) {
    (doc.domain?.[side] ?? []).forEach((resource, i) => add(resource.id, side, `/domain/${side}/${i}/id`));
  }
  collectRows(doc).forEach(({ row, path }) => {
    (row.crosscuts ?? []).forEach((crosscut, i) => {
      add(crosscut.id, "crosscut", `${path}/crosscuts/${i}/id`);
      if (crosscut.decoration) add(crosscut.decoration.id, "resource", `${path}/crosscuts/${i}/decoration/id`);
    });
    for (const { resource, path: p, side, mirrored } of outwardEntries(row, path)) {
      add(resource.id + (mirrored ? `@${side}` : ""), "resource", p);
    }
  });
  return entries;
}

// Every resource in the document that needs a product->asset mapping, as
// { resource, path }.
export function collectResources(doc) {
  const out = [];
  for (const { area, path } of collectRows(doc).flatMap(r => r.cellAreas)) {
    (area.resources ?? []).forEach((resource, i) => out.push({ resource, path: `${path}/resources/${i}` }));
    if (area.decoration) out.push({ resource: area.decoration, path: `${path}/decoration` });
  }
  (doc.domain?.partitions?.center ?? []).forEach((resource, i) =>
    out.push({ resource, path: `/domain/partitions/center/${i}` }));
  for (const side of ["outsideLeft", "outsideRight"]) {
    (doc.domain?.[side] ?? []).forEach((resource, i) => out.push({ resource, path: `/domain/${side}/${i}` }));
  }
  collectRows(doc).forEach(({ row, path }) => {
    (row.crosscuts ?? []).forEach((crosscut, i) => {
      if (crosscut.decoration) out.push({ resource: crosscut.decoration, path: `${path}/crosscuts/${i}/decoration` });
    });
    // Deduplicate mirrored outward entries here - a mirrored resource is
    // authored once and its product only needs checking once, unlike
    // collectFinalIds above where both derived @left/@right ids matter.
    const seenPaths = new Set();
    for (const { resource, path: p } of outwardEntries(row, path)) {
      if (seenPaths.has(p)) continue;
      seenPaths.add(p);
      out.push({ resource, path: p });
    }
  });
  return out;
}
