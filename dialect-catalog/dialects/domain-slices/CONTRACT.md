# `domain-slices@0.1` — Normative Visual Contract

**Status:** Milestone 1 deliverable, same process as `paired-partition-map@0.1`. This dialect
exists specifically to test the brief's own composability thesis (§1: "many DSLs... new use
cases may create a new dialect") by expressing Reference A's OUTER structure - the solid-bordered
"AWS Cloud" box - as its own dialect, embedding `paired-partition-map@0.1`'s existing "VPC"
sub-diagram unmodified rather than folding this shape into `paired-partition-map`'s own contract.
`paired-partition-map@0.1` is treated as immutable here (brief: "published versions remain
immutable"); nothing in this document changes it.

**Reference analyzed:** `../../doc/spec/diagram-analysis-sources/cloud-vpc-multi-az/
aws-cloud-vpc-example.png` ("Reference A" in `paired-partition-map`'s own CONTRACT.md), but only
its OUTER structure - the solid black "AWS Cloud" frame, the AWS logo + label, and the three
left-to-right regions it divides into. The inner "Production VPC" content is out of scope here;
it already has a contract (`paired-partition-map@0.1`'s own CONTRACT.md).

Keywords MUST, MUST NOT, SHOULD, MAY are used in the normative sense (RFC 2119-style), matching
`paired-partition-map@0.1`'s own CONTRACT.md.

---

## 1. Structural skeleton

```text
domain
├── icon?                            (A: the "aws" logo mark)
├── label?                           (A: "AWS Cloud")
└── slices                           (A: 3 - left resource list, center embedded diagram, right resource list)
    └── slice
        ├── id
        └── EITHER
             resources[]              (a plain vertical list - A's left slice: Peering, Route
             │                         tables; right slice: WAF, S3 Bucket, ES, IAM, IAM roles)
             OR
             embedded: { ref }        (a reference resolved to an already-rendered SVG at render
                                        time - A's center slice: the "Production VPC" diagram)
```

This dialect has exactly one structural level below `domain`: a left-to-right sequence of
`slice`s. There is no analog of `paired-partition-map`'s partitions, rows, cells, or crosscuts -
slices do not share coordinates with each other the way partition rows do, and are not compared
or paired. Each slice is sized independently by its own content alone.

## 2. Invariants (MUST, true in every `domain-slices@0.1` document)

1. A document MUST have exactly one `domain`.
2. A `domain` MUST contain a `slices` array with 1–5 entries (Reference A has exactly 3; the
   bound is provisional headroom, not independently derived - same reasoning as
   `paired-partition-map`'s row-count cap).
3. Each `slice` MUST be exactly one of `resources` (an array, 0–6 items - reusing
   `paired-partition-map`'s own `outsideLeft`/`outsideRight` cap and its OQ1 reasoning: Reference
   A's right slice has 5, plus one slot of headroom) or `embedded` (a single `ref`). A slice
   MUST NOT be both, and MUST NOT be neither.
4. Slices are laid out strictly left to right in authored order, each sized to its own content's
   intrinsic width, separated by a fixed gap. There is no wrapping to a second row and no
   independent vertical ordering.
5. Every slice's content MUST be top-aligned to the same y - the domain's own content top (after
   its label/icon row and padding). Reference A shows this exactly: the two resource-list slices'
   first items start at the same height as the embedded VPC diagram's own top edge. (Unlike
   `paired-partition-map`'s row model, this is NOT a shared-coordinate invariant across
   independently-authored content - it falls out directly from "everything starts after the same
   fixed header," nothing more.)
6. `domain`'s overall height MUST be tall enough to contain its tallest slice - the domain
   frame's own bottom edge sits below whichever slice extends furthest down.
7. An `embedded` slice's `ref` is content-layer information only; resolving it to an actual
   rendered SVG (width, height, markup) is a render-time concern supplied by the caller, not
   something `domain-slices`' own content schema or validator can check (analogous to how neither
   checks that an external file referenced elsewhere on disk actually exists). `src/render-svg.js`
   MUST fail loudly (throw, not silently omit) if a document's `ref` has no corresponding entry
   in the render call's `embeds` map.
8. `domain` MAY have a `label` and/or `icon`; both, when present, are drawn once, above and
   outside every slice's own content (Reference A: the "aws" mark + "AWS Cloud" text sit in the
   domain's own top-left corner, not associated with any one slice).

## 3. Bounded parameters (dialect hard limits — MUST be enforced, values are provisional)

| Parameter | Reference A | v0.1 bound |
|---|---|---|
| Slices | 3 | 1–5 |
| Resources per `resources`-mode slice | 2 (left), 5 (right) | 0–6 |
| Embedded slices per document | 1 | 0–5 (i.e. up to all of them - no evidence against multiple embedded diagrams side by side, so no dialect-specific cap narrower than the slice cap itself) |

## 4. Composition mechanism (MUST)

Composition happens at the **SVG level**, not the content level - a `domain-slices` document
never embeds another dialect's content JSON inline. `paired-partition-map@0.1` (or any other
dialect) compiles completely independently, through its own unmodified pipeline, to a standalone
SVG string plus its own `{width, height}`. That triple is supplied to `domain-slices`' own
`renderSVG(content, layoutProfile, presentation, { embeds })`, where `embeds` maps each authored
`ref` to `{ width, height, svg }`. The embedded SVG is inlined as a nested `<svg x=".." y=".."
width=".." height="..">` element (own `width`/`height`/`viewBox` untouched, no `transform`
attribute - staying inside the same "no transforms" rule `paired-partition-map`'s own
SVG-CONTRACT.md §3 already established) sized and positioned by `domain-slices`' own layout, using
only the embedded diagram's reported `width`/`height` as an opaque intrinsic size - `domain-slices`
never inspects or depends on what's inside it.

This deliberately keeps each dialect's content/layout/presentation/assets independently
versioned and testable (brief hard constraint #6): a `domain-slices` document is valid and
renderable on its own even before any specific embedded diagram exists to plug into a given
`ref`, exactly the same way a `paired-partition-map` document doesn't need to know or care what
(if anything) will eventually embed it.

## 5. Explicit non-goals for v0.1

- **No content-level embedding.** A slice never contains another dialect's raw content JSON -
  see §4.
- **No nested/nested-nested nesting depth limit declared.** Since `domain-slices` never inspects
  what it embeds, an embedded SVG could itself already be a `domain-slices` composition
  embedding a third diagram. Nothing here needs to know or care; not evidenced as needing an
  explicit cap yet.
- **No nested `scope`-like frame per slice.** A slice is not itself a `paired-partition-map`
  `scope` - it has no border/label of its own beyond the domain's single outer frame. A slice
  needing its own labeled sub-frame is exactly the "embed a whole sub-diagram" case, §4.
- **No 2D slice grid.** Slices are a single left-to-right sequence, never wrapped or stacked.
- **No per-slice vertical alignment options.** Every slice's content top-aligns to the same y
  (§2.5) - `paired-partition-map`'s `cellContentAlign`-style choice is not evidenced as needed
  here.

## 6. Canvas contract

Same decision as `paired-partition-map@0.1` §6, for the same reason: no maximum canvas size is
declared in v0.1. Deferred until a real need forces the question (hard constraint #15).

## 7. Traceability spot-check (brief Milestone 1 exit criterion)

| Reference element | Construct | Notes |
|---|---|---|
| A: "AWS Cloud" solid outer box | `domain` (presentation border) | Unlike `paired-partition-map`'s own domain (deliberately undrawn, SVG-CONTRACT.md §2), THIS dialect's entire purpose is that outer frame, so `domain` MUST be a presentation-selectable, drawable element from v0.1 - see SVG-CONTRACT.md. |
| A: "aws" logo mark | `domain.icon` | Icon-only placeholder (a box, until real assets exist - same convention as `paired-partition-map`'s resources) |
| A: "AWS Cloud" label | `domain.label` | |
| A: "Peering", "Route tables" (left) | `slice`, `mode: resources` | Previously modeled as `paired-partition-map`'s own `outsideLeft` on the SAME content - now expressed here instead when composed; `paired-partition-map@0.1`'s `outsideLeft`/`outsideRight` remain available, unremoved, for standalone diagrams (README's Post-v0.1 extensions §3 decision) |
| A: "Production VPC" + everything inside it | `slice`, `mode: embedded` | The existing `paired-partition-map@0.1` `reference-a` fixture, with its own `outsideLeft`/`outsideRight` removed from THIS composed reproduction (they're expressed as this dialect's own left/right slices instead - see `examples/`) |
| A: "AWS WAF", "S3 Bucket", "ES", "IAM", IAM roles (right) | `slice`, `mode: resources` | |

Every element in Reference A's OUTER structure classifies cleanly under this contract.

## 8. Open questions

**OQ1 — Dialect name.** `domain-slices` is provisional - it's neutral/structural (brief hard
constraint #4: no cloud terminology in the structural grammar) but not yet designer-confirmed.
Revisit if a better name surfaces once a second reference diagram exercises this dialect.

**OQ2 — Icon rendering for `domain.icon`.** Follows the same "black box" placeholder convention
already established for `paired-partition-map` resources (README's Post-v0.1 extensions §1) -
real AWS icon assets are a separate, not-yet-started piece of work for BOTH dialects, tracked
once, not per-dialect.

## Exit check

- [x] Every element in Reference A's outer structure is classified in §7.
- [x] Unsupported cases (§5) are stated plainly.
- [x] Open questions have a recommended default so work is not blocked.
