// Milestone 7: the universal visual assertion kernel (brief "Milestone 7:
// create the universal visual assertion kernel" - "Add standard diagram
// predicates only after expressing them through the kernel").
//
// The kernel operates on a SCENE - the exact shape svg-observer.js's
// observeSVG() returns ({ canvas, elements: [{id, kind, x, y, width,
// height, ...}] }) - not on src/layout.js's nested layout object. Asserting
// against the independently-observed scene, not the production geometry
// object, is what makes this a real verification boundary rather than the
// compiler grading its own homework (hard constraint #8).
//
// Kernel primitives are dialect-agnostic box relations - nothing below
// mentions "partition" or "crosscut". Dialect-specific predicates live in
// predicates.js, built ONLY by composing these.
//
// Not implemented here: `direction equality`, `connects`,
// `collinear-overlap-length`, `bend count`, `path length`, `inside
// corridor` (brief §11's kernel list) - every one of these is about paths/
// edges/markers. CONTRACT.md §5 excludes edges entirely from
// paired-partition-map@0.1 (see SVG-CONTRACT.md §0's identical note for
// Milestone 6), so there is nothing for them to operate on yet. A future
// edge-supporting dialect would extend this kernel with them.

export function selectById(scene, id) {
  const el = scene.elements.find(e => e.id === id);
  if (!el) throw new Error(`no element with id "${id}" in scene`);
  return el;
}

export function selectByKind(scene, kind) {
  return scene.elements.filter(e => e.kind === kind);
}

function edges(box) {
  return { left: box.x, right: box.x + box.width, top: box.y, bottom: box.y + box.height };
}

export function inside(a, b) {
  const ea = edges(a), eb = edges(b);
  return ea.left >= eb.left && ea.right <= eb.right && ea.top >= eb.top && ea.bottom <= eb.bottom;
}

export function contains(a, b) {
  return inside(b, a);
}

export function intersects(a, b) {
  const ea = edges(a), eb = edges(b);
  return ea.left < eb.right && eb.left < ea.right && ea.top < eb.bottom && eb.top < ea.bottom;
}

// Touching (sharing a boundary, zero-area overlap) counts as disjoint, not
// intersecting - two adjacent, non-overlapping boxes are the normal,
// permitted case for this dialect (e.g. a resource's icon rect flush
// against its own label rect); `intersects` is reserved for genuine area
// overlap.
export function disjoint(a, b) {
  return !intersects(a, b);
}

// True when two boxes share part of a boundary (their closed rectangles
// meet) without their open interiors overlapping - clearance() below is 0
// in this case, distinguishing it from `intersects` (clearance would be
// negative, i.e. undefined/overlapping) and from a genuine gap (clearance > 0).
export function touches(a, b) {
  if (intersects(a, b)) return false;
  return clearance(a, b) === 0;
}

// Shortest gap between two boxes' boundaries: 0 if they touch or overlap,
// positive otherwise. (Reports 0 rather than a negative "overlap depth" for
// overlapping boxes - overlap severity is `intersects`'s job, not this
// one's; callers that need overlap depth should use intersects + their own
// box-intersection math.)
export function clearance(a, b) {
  const ea = edges(a), eb = edges(b);
  const dx = Math.max(eb.left - ea.right, ea.left - eb.right, 0);
  const dy = Math.max(eb.top - ea.bottom, ea.top - eb.bottom, 0);
  return Math.hypot(dx, dy);
}

export function leftOf(a, b) { return edges(a).right <= edges(b).left; }
export function rightOf(a, b) { return edges(a).left >= edges(b).right; }
export function above(a, b) { return edges(a).bottom <= edges(b).top; }
export function below(a, b) { return edges(a).top >= edges(b).bottom; }

// Left-edge / top-edge alignment (not center alignment - CONTRACT.md's own
// row invariant is stated in terms of "same top y", so that's the form the
// dialect predicates in predicates.js actually need). `tolerance` defaults
// to 0 (exact) since production geometry is deterministic floating-point
// arithmetic, not measurement with error bars - a caller comparing rounded
// (e.g. SVG-serialized, 3-decimal) values against unrounded ones should
// pass an explicit tolerance rather than relying on a default fudge factor.
export function alignedX(a, b, tolerance = 0) { return Math.abs(a.x - b.x) <= tolerance; }
export function alignedY(a, b, tolerance = 0) { return Math.abs(a.y - b.y) <= tolerance; }
