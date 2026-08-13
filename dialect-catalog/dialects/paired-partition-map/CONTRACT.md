# `paired-partition-map@0.1` — Normative Visual Contract

**Status:** Milestone 1 deliverable (see `doc/spec/llm_generated_diagram_dsl_system_brief.md`,
"Milestone 1: freeze the minimum visual contract"). Not implementation prose — this document
is the thing implementation is checked against.

**References analyzed:**
- `doc/spec/diagram-analysis-sources/cloud-vpc-multi-az/aws-cloud-vpc-example.png` — referred to
  below as **Reference A**.
- `doc/spec/diagram-analysis-sources/cloud-vpc-multi-az/vpc-example-web-database.png` — referred
  to below as **Reference B**.

Keywords MUST, MUST NOT, SHOULD, MAY are used in the normative sense (RFC 2119-style): a
compiler that violates a MUST is non-conformant; a SHOULD is a strong default a dialect
implementation may deviate from only with a documented reason; a MAY is genuinely optional.

---

## 1. Structural skeleton (both references agree)

```text
domain
├── scope?                          (Reference A: "Production VPC"; Reference B: "VPC")
├── partitions
│   ├── partition left              (A: "Availability Zone 1"; B: "Availability Zone")
│   ├── center                      (A: Application Load Balancer; B: two stacked icons)
│   ├── partition right             (A: "Availability Zone 2"; B: "Availability Zone")
│   └── rows                        (A: 3 rows; B: 2 rows)
│       └── row
│           ├── cell left?          (an `area` containing resources)
│           ├── cell right?
│           ├── crosscut*           (A: member-hull "Auto Scaling Group";
│           │                        B: row-span "Security group")
│           └── outward?            (A: "NAT gateway" - added post-freeze, §2.12)
├── outside left?                   (A: Peering, Route tables; B: S3, S3 gateway)
└── outside right?                  (A: WAF, S3 Bucket, ES, IAM, IAM-checklist; B: none)
```

This matches `doc/spec/llm_generated_diagram_dsl_system_brief.md` §4's tree exactly. Both
references instantiate it; no element in either reference falls outside this skeleton.

## 2. Invariants (MUST, true in every `paired-partition-map@0.1` document)

1. A document MUST have exactly one `domain`.
2. A `domain` MUST contain exactly one `partitions` block, containing exactly two partitions
   (conventionally "left" and "right") and exactly one `center` region between them.
3. `partition left` and `partition right` MUST be equal-width vertical containers. Their
   content MAY differ (Reference A: distinct AZ labels, some rows have identical content on
   both sides; Reference B: identical AZ label on both sides).
4. `partitions` MUST contain one `rows` block. `rows` MUST contain at least 1 and MUST NOT
   contain more than 4 `row` elements (Reference A has 3, Reference B has 2 — both within
   bound; this cap is a dialect hard limit per the brief's "low maximum counts" principle, not
   independently derived from either reference, so it MAY need revisiting once a third reference
   is available).
5. Each `row` MUST define shared vertical coordinates across both partitions — i.e. `cell left`
   and `cell right` of the same row MUST be vertically aligned (same top y, same height) even
   when their content differs or one side is absent. This is the load-bearing invariant that
   makes crosscuts possible (brief §4).
6. A `row` MUST have at least one non-empty cell (`cell left`, `cell right`, or `cell each`
   instantiating both). A row with both cells empty MUST be rejected by the validator (a
   content-authoring error, not a valid "empty row" — brief §2 milestone 2, "Delete any
   construct whose entire row would be empty").
7. An absent cell (one side present, other absent) MUST NOT collapse the row: the row's height
   is still determined by the present side's content, and the empty side remains a reserved,
   blank layout slot at the same vertical span. (Not directly exercised by Reference A or B —
   both references have symmetric rows throughout — but explicitly required by the brief §Q&A
   and listed as a required Milestone-4 fixture ("a missing right-cell resource"). Flagged here
   as **contractually required but visually unverified against a reference image**.)
8. `center` MUST be an intrinsic-width region (sized by its own widest occupant plus a fixed
   minimum gap, brief §6), not a fixed or author-specified width.
9. A `crosscut` MUST belong to exactly one `row` and MUST use exactly one of the two bounds
   policies defined in §4 below (`member-hull`, `row-span`). No other bounds policy is defined
   in v0.1.
10. `outside left` and `outside right`, when present, MUST be vertically-stacked lists of
    resources positioned outside the partition structure but still inside the `domain` (visible
    in both outer bound of Reference A; Reference B uses only `outside left`).
11. `scope` MAY be absent. When present, it MUST be a single frame enclosing the `partitions`
    block and the `center`'s `before-rows` content, and MUST NOT enclose `outside left`/
    `outside right` content (confirmed by both references: VPC border excludes the outside
    stacks in both).
12. **(Added post-freeze, 2026-08-13 — see Addendum below.)** A `row` MAY declare `outward`
    resources: 0–3 resources anchored at the partitions' own OUTER edges for that row - the LEFT
    partition's own left edge, and the RIGHT partition's own right edge (Reference A's "NAT
    gateway" icon, one per AZ, sitting outside both the subnet band and the Auto Scaling Group
    crosscut). `outward` resources MUST NOT be eligible as `crosscut.members` on the same row
    (that is their defining purpose: expressing "outside this crosscut's boundary" as a first-class
    position, not just an omission) and MUST NOT be enclosed by that row's crosscut, regardless of
    bounds policy. `mode: mirrored` instantiates one authored list at both edges (`@left`/`@right`
    suffix, same convention as `cell each`); `mode: independent` allows each side its own list.
13. **(Added post-freeze, 2026-08-14 — OQ3, resolved. See Addendum below.)** An `area` MAY
    declare a single `decoration`: one small icon badge at the area's own top-right corner
    (Reference A's per-cell "Network ACL" icon, one per cell, every row). Unlike
    `crosscut.decoration`, an area's own `decoration` MUST NOT affect that area's intrinsic
    width or height (it is a paint-layer overlay positioned relative to the area's already-computed
    box, not flow content the area sizes itself around) and MUST NOT be eligible as a
    `crosscut.members` entry on that row, for the same reason `outward` resources aren't (§2.12) -
    it plays no role in whatever a crosscut on this row is grouping.

## 3. Bounded parameters (dialect hard limits — MUST be enforced, values are provisional)

| Parameter | Reference A | Reference B | v0.1 bound |
|---|---|---|---|
| Row count | 3 | 2 | 1–4 (per brief §Milestone 1) |
| Partitions | 2 | 2 | exactly 2 (hard, not a parameter) |
| Crosscuts per row | 0 or 1 | 0 or 1 | 0–1 (no evidence yet of >1 crosscut on one row) |
| `outside left` items | 2 | 2 | 0–6 (resolved OQ1, 2026-08-12) |
| `outside right` items | 5 | 0 | 0–6 (resolved OQ1, 2026-08-12) |
| Cells per row | 2 (both present, both refs, every row) | 2 | 0–2 (both absent forbidden, §2.6) |
| `outward` resources per side, per row | 1 (NAT gateway) | 0 | 0–3 (added post-freeze, §2.12 - 1 observed, headroom to 3) |
| `decoration` per area | 1 (Network ACL, every cell) | 0 | 0–1 (hard cap, not a range - §2.13: exactly one badge or none, no evidence of more) |
| Canvas | ~1650×1330 (A, approx., unscaled source) | ~610×420 (B) | unbounded in v0.1 — see §6 |

## 4. Crosscut variants (MUST support exactly these two in v0.1)

### `member-hull`
Observed in Reference A: the "Auto Scaling Group" boxes. A `member-hull` crosscut draws a
tight boundary around its named `members` (one instance per partition where present) **plus**
a decoration placed in the gap between them (the small orange icon centered in Reference A's
ASG boxes). It MUST NOT extend to the row's own left/right cell boundaries — its bounds are the
members' own bounding boxes plus the connecting center strip, nothing wider.

### `row-span`
Observed in Reference B: the "Security group" red boundary. A `row-span` crosscut MUST span the
full width of the row: left cell, center region, and right cell, regardless of where its
`members` sit within that row. Its own label MAY be placed outside the spanned box (Reference B
draws the label to the box's left, outside the line itself).

No third bounds policy (e.g. `cell-hull`, mentioned as a *possible* policy in the brief §6) is
justified by either reference. **`cell-hull` is explicitly out of scope for v0.1** until a
reference diagram demonstrates it.

## 5. Explicit non-goals for v0.1 (MUST be rejected by the validator, not silently ignored)

- **Edges/connections between resources.** Neither reference draws a routed connector; all
  correspondence is expressed structurally (shared rows) or via crosscut membership. Per the
  brief's Milestone 1 checklist item "whether edges are excluded from the first dialect... or
  supported only in a very small form" — **v0.1 excludes edges entirely.** A document
  requesting an edge MUST fail validation with a clear "not supported in v0.1" diagnostic, not
  be silently dropped.
- **More than two partitions.** Not evidenced by either reference; the brief's own dialect
  identity (`paired-partition-map`) is specifically for the two-partition case. A diagram
  needing three or more comparable partitions belongs in a different, future dialect.
- **Nested partitions or nested crosscuts.** Not evidenced.
- **`cell-hull` crosscut bounds.** See §4.
- **Nested `scope` regions** (a scope inside a scope). Not evidenced; both references have at
  most one scope frame.

## 6. Canvas contract

**Decision (2026-08-12): v0.1 does NOT declare a maximum canvas size.** The brief's own
`domain` guidance ("a maximum canvas size, for example 1920×1080") is a permitted hard-coding,
not a requirement, and neither reference gives evidence for any particular number — 1920×1080
was the brief's own illustrative example, not a measurement. Per hard constraint #15 ("do not
introduce machinery without a demonstrated need"), a cap is deferred until a real need is hit
(e.g. a target embedding surface with an actual pixel budget, or a layout-feasibility bug that
a cap would have caught earlier). Superseded Open Question 2 below.

The layout engine MUST still report infeasibility rather than silently clip or overflow (brief
hard constraint #14) for whatever DOES make a layout infeasible in v0.1 — today that means
intrinsic content that cannot satisfy the structural invariants in §2 (e.g. a crosscut whose
members cannot be reconciled into one hull), not a canvas ceiling.

## 7. Traceability spot-check (brief Milestone 1 exit criterion)

> A human can classify every intended element in both reference diagrams using the contract,
> and unsupported cases are stated plainly.

| Reference element | Construct | Notes |
|---|---|---|
| A: "AWS Cloud" outer box | `domain` | |
| A: "Production VPC" green frame | `scope` | |
| A: "Application Load Balancer" icon | `center` resource, `slot: before-rows` | |
| A: "Availability Zone 1/2" | `partition left`/`right` | |
| A: "Public subnet" / "Private subnet (Application/DB)" bands | `area` inside `cell each` | |
| A: "EC2 instances (Web)" | `resource` inside `area` | |
| A: dashed "Auto Scaling Group" boxes (rows 1–2) | `crosscut`, `bounds: member-hull` | |
| A: "Amazon Aurora" (row 3) | `resource`, no crosscut on this row | confirms crosscuts are optional per row |
| A: "Network ACL" icons (one per partition, per row) | `area.decoration` | resolved 2026-08-14, §2.13 - see Addendum |
| A: "NAT gateway" icons (one per AZ, "Public subnet" row only) | `outward`, `mode: mirrored` | added post-freeze, §2.12 |
| A: "Peering", "Route tables" | `outside left` resources | |
| A: "AWS WAF", "S3 Bucket", "ES", "IAM", IAM-checklist | `outside right` resources | 5 items — see Open Question 1 |
| B: "Region" label | `domain` | no drawn outer border in this reference — border MAY be a presentation choice, not a structural requirement (see §2.11 note) |
| B: "VPC" dashed frame | `scope` | |
| B: two stacked center icons | `center`, two resources, both `slot: before-rows` | |
| B: "Availability Zone" ×2 (identical label) | `partition left`/`right` | confirms partition labels MAY be identical |
| B: "Public subnet" / "Private subnet" | `area` inside `cell each` | |
| B: "Web servers" / "Database servers" | `resource` inside `area` | |
| B: red "Security group" lines | `crosscut`, `bounds: row-span` | one per row, both rows |
| B: "S3 gateway" + bucket icon | `outside left` resources | |

Every element in both references classifies cleanly **except** the per-partition "Network ACL"
icons in Reference A (Open Question 3 below) — stated plainly, per the exit criterion's own
wording, rather than silently folded into an existing construct.

## 8. Open questions — resolved 2026-08-12

**OQ1 — `outside right` upper bound. RESOLVED: accepted as proposed.** Hard limit set to 6
(Reference A's count of 5 plus one slot of headroom) for both `outside left` and
`outside right`. See §3.

**OQ2 — Canvas size. RESOLVED: no bound in v0.1**, not the recommended 1920×1080 placeholder —
the designer's explicit call was not to add this constraint speculatively at all, only once a
real need forces the question. See the rewritten §6.

**OQ3 — Per-cell decoration icons (Reference A's "Network ACL"). RESOLVED 2026-08-14 (superseding
the 2026-08-12 "option 1, out of scope" call below): option 2, a new per-area `decoration`
slot.** See §2.13 and the 2026-08-14 Addendum entry below for why the original "out of scope"
call didn't hold up once revisited, and why option 2 (not option 3, the `center`/`slot`
generalization) was the one actually built.

<details>
<summary>Original open-question text (kept for context)</summary>

**OQ3 — Per-cell decoration icons (Reference A's "Network ACL").** This is the one element
neither the brief's own worked DSL example (§5) nor the crosscut model (§6) accounts for.
Reference A attaches one such icon to *every* cell in *every* row, positioned at the cell's own
top edge. Reference B has no equivalent at the cell level — its closest analog (the two center
icons) is at the `center`, `before-rows` level instead, not per-cell. Three ways to resolve
this, in increasing order of scope:

  1. **Out of scope for v0.1.** Treat Reference A's Network ACL icons as accidental drawing
     detail (per the brief's own §2 step 2, "separate invariants... from accidental drawing
     artifacts") rather than a structural requirement, since Reference B has no equivalent and
     neither of the brief's own "Immediate next actions" fixtures (missing-cell, unequal
     labels, member-hull crosscut, row-span crosscut) requires it. **This is the recommended
     default for v0.1**, consistent with hard constraint #15 ("do not introduce... machinery
     without a demonstrated need") and the brief's instruction to decide "only what is required
     for the two reference patterns."
  2. **A new per-cell decoration slot**, e.g. `cell { decoration: aws.network-acl }`, narrowly
     scoped to at most one small icon per cell with no label-wrapping or sizing complexity
     beyond what an icon-only resource already needs.
  3. **Generalize into the existing `center`/`slot` mechanism** by allowing a per-*partition*
     (not per-cell) decoration anchored to a row boundary — closer to what's visually drawn
     (the icon sits nearer the row's top border than "inside" the subnet band) but not what
     brief §5's example syntax shows.

  **This document takes option 1** for v0.1 (Reference A's Network ACL icons are out of scope,
  and a v0.1 fixture reproducing Reference A MAY omit them without being considered a failed
  reproduction). Revisit if a future reference reference diagram needs them.

</details>

---

## Exit check

- [x] Every element in both references is classified in §7, or explicitly flagged as an open
      question (§8) rather than silently generalized.
- [x] Unsupported cases (§5) are stated plainly, not left implicit.
- [x] All three open questions have a recommended default so work is not blocked, but are
      flagged for designer confirmation before they become load-bearing in Milestone 2's schemas.

---

## Addendum (2026-08-13): closing gaps found by visually comparing rendered output to the references

Milestones 1–8 froze this contract and built a full, tested pipeline against it, but never
actually placed the finished rendering next to the two source images (`npm run
compare:references`, added alongside this addendum). Doing so surfaced real content this
contract had missed:

**§2.12 `outward` resources (Reference A's "NAT gateway").** Not evidenced or discussed at
Milestone 1 - a genuinely new structural need, not a presentation gap. The designer specified the
mechanics precisely: resources anchored at each partition's own OUTER edge, per row, outside both
the cell content and any crosscut on that row - so that `outward` resources are visually and
semantically EXCLUDED from whatever a crosscut on the same row is claiming membership over. This
is the concrete meaning the brief's own `inward`/`outward` terminology (§5) never got in v0.1
until now. See §2.12 and the updated §3 bound (0–3 per side per row).

**Open Question 3 ("Network ACL") is NOT being resolved yet, on purpose.** The designer's explicit
instruction: implement §2.12 (`outward`) and the planned second, composable "domain-slices"
dialect (see `README.md`'s roadmap) FIRST, then return to Network ACL last - it may turn out to
need `outward` itself, a per-cell-top decoration slot (OQ3's original option 2), or something
informed by whichever of those two lands first. Deciding now would risk designing it against
stale assumptions.

## Addendum (2026-08-14): Network ACL, resolved last as planned

With §2.12 (`outward`) and `domain-slices@0.1` both done, Network ACL turned out to need neither:
it isn't anchored at a partition's own outer edge like `outward` (it sits at each individual
cell's own top-right corner, not the partition's), and it's far too small/single-purpose to
justify `domain-slices`-style embedding (that mechanism composes whole diagrams, not one badge
icon). **OQ3's own original option 2** - a narrowly-scoped per-cell decoration slot, no
label-wrapping/sizing complexity beyond an icon-only resource - turned out to be exactly right
once actually attempted, which is precisely why it was worth waiting for `outward`/`domain-slices`
to land first rather than guessing: their absence would have made option 2 look more attractive
than it needed to be (a designer might have reached for it to cover a need `outward` was actually
the better fit for, had `outward` not already existed to compare against).

**§2.13 `area.decoration`.** One optional resource per `area`, positioned at that area's own
top-right corner, inset by `cellPadding` on both edges - a paint-layer overlay that never affects
the area's own measured width/height (unlike `crosscut.decoration`, which sits in a dedicated
column the layout already reserves space for). Reference A's fixture now declares this on all
three of its areas (`public-subnet`, `private-subnet-app`, `private-subnet-db`), matching "one per
cell in every row" from the original open-question text precisely.
