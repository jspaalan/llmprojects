// Milestone 7, second half: "standard diagram predicates," built ONLY by
// composing assertion-kernel.js primitives (brief: "Add standard diagram
// predicates only after expressing them through the kernel"). These are
// paired-partition-map-specific - each one checks one CONTRACT.md MUST
// invariant against an observed scene (svg-observer.js's observeSVG()
// output), replacing the bespoke rectsOverlap()/manual box-math that
// layout.test.js and svg.test.js wrote ad hoc for the same checks in
// Milestones 4/6.
//
// Every predicate returns { pass, findings }. `findings` is the "specific
// error code and highlighted debug geometry" the brief's Milestone 7 exit
// criterion asks for: a stable code, a message, the implicated element ids,
// AND their boxes (so a debug renderer/crop tool has enough to highlight
// the actual offending geometry without re-querying the scene).
//
// Brief's "standard diagram predicates" list (valid-target-contact,
// perpendicular-entry, sufficient-terminal-run, arrowhead-fits,
// no-obstacle-collision, distinct-target-routes, no-path-self-intersection,
// within-bend-budget) is entirely about edges/markers/paths. As with
// assertion-kernel.js and SVG-CONTRACT.md §0, none of it applies:
// CONTRACT.md §5 excludes edges from this dialect entirely, so there is
// nothing for those predicates to check. Not built, not silently skipped.
import { selectById, selectByKind, inside, disjoint, alignedY } from "./assertion-kernel.ts";
import type { Scene, SceneElement } from "./svg-observer.ts";

export interface Finding { code: string; message: string; elementIds: string[]; boxes: { id: string; x: number; y: number; width: number; height: number }[] }
export interface PredicateResult { pass: boolean; findings: Finding[] }

function finding(code: string, message: string, elements: SceneElement[]): Finding {
  return { code, message, elementIds: elements.map(e => e.id), boxes: elements.map(e => ({ id: e.id, x: e.x, y: e.y, width: e.width, height: e.height })) };
}

// CONTRACT.md §2.3: "partition left and partition right MUST be
// equal-width vertical containers."
export function equalPartitionWidth(scene: Scene): PredicateResult {
  const left = selectById(scene, "partition-left");
  const right = selectById(scene, "partition-right");
  if (left.width !== right.width) {
    return { pass: false, findings: [finding("KVD-GEOM-UNEQUAL-PARTITIONS", `partition-left width (${left.width}) != partition-right width (${right.width})`, [left, right])] };
  }
  return { pass: true, findings: [] };
}

// CONTRACT.md §2.5: "cell left and cell right of the same row MUST be
// vertically aligned (same top y, same height)." Groups by `data-row`
// (SVG-CONTRACT.md's Milestone 7 addition) rather than by row id supplied
// externally, so this predicate is self-contained given only a scene - see
// SVG-CONTRACT.md's note on why a row with only one present side can't be
// checked this way (there is no second box to compare against).
export function rowCellsAligned(scene: Scene): PredicateResult {
  const areas = selectByKind(scene, "area");
  const byRow = new Map<string, SceneElement[]>();
  for (const area of areas) {
    if (!area.row) continue;
    if (!byRow.has(area.row)) byRow.set(area.row, []);
    byRow.get(area.row)!.push(area);
  }
  const findings: Finding[] = [];
  for (const [rowId, [a, b] = []] of byRow) {
    if (!a || !b) continue; // only one side present - CONTRACT.md §2.7, nothing to compare
    if (!alignedY(a, b) || a.height !== b.height) {
      findings.push(finding("KVD-GEOM-ROW-MISALIGNED", `row "${rowId}": cells are not vertically aligned (y: ${a.y} vs ${b.y}, height: ${a.height} vs ${b.height})`, [a, b]));
    }
  }
  return { pass: findings.length === 0, findings };
}

// General-purpose: no two elements of the given kind(s) may overlap. Used
// for CONTRACT.md's implicit "distinct areas/resources are disjoint"
// invariant (the same check layout.test.js/svg.test.js each re-implemented
// by hand before this predicate existed).
export function noOverlap(scene: Scene, kinds: string[]): PredicateResult {
  const boxes = scene.elements.filter(e => kinds.includes(e.kind));
  const findings: Finding[] = [];
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i]!, b = boxes[j]!;
      if (!disjoint(a, b)) {
        findings.push(finding("KVD-GEOM-ILLEGAL-OVERLAP", `"${a.id}" and "${b.id}" overlap`, [a, b]));
      }
    }
  }
  return { pass: findings.length === 0, findings };
}

// CONTRACT.md §4 member-hull: "draws a tight boundary around its named
// members." `memberElementIds` (the resolved, rendered ids - e.g.
// "web@left"/"web@right" for a mirrored area, per TRACEABILITY.md) must be
// supplied by the caller: crosscut membership is authored-content
// information, not something the SVG output encodes (SVG-CONTRACT.md has
// no attribute for it) - consistent with the kernel's own "select by
// stable ID" primitive rather than this predicate trying to infer
// membership from geometry.
export function crosscutContainsMembers(scene: Scene, crosscutId: string, memberElementIds: string[]): PredicateResult {
  const hull = selectById(scene, crosscutId);
  const members = memberElementIds.map(id => selectById(scene, id));
  const findings: Finding[] = [];
  for (const member of members) {
    if (!inside(member, hull)) {
      findings.push(finding("KVD-GEOM-CROSSCUT-MISSING-MEMBER", `crosscut "${crosscutId}" does not fully contain member "${member.id}"`, [hull, member]));
    }
  }
  return { pass: findings.length === 0, findings };
}

// CONTRACT.md §2.11: scope "MUST NOT enclose outside left/outside right
// content."
export function scopeExcludesOutside(scene: Scene): PredicateResult {
  const scope = scene.elements.find(e => e.kind === "scope");
  if (!scope) return { pass: true, findings: [] }; // CONTRACT.md §2.11: scope MAY be absent
  const outsideItems = selectByKind(scene, "outside-resource");
  const findings: Finding[] = [];
  for (const item of outsideItems) {
    if (!disjoint(scope, item)) {
      findings.push(finding("KVD-GEOM-SCOPE-LEAKS-OUTSIDE", `scope encloses outside item "${item.id}", which CONTRACT.md §2.11 forbids`, [scope, item]));
    }
  }
  return { pass: findings.length === 0, findings };
}
