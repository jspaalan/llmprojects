# `era-dataflow@0.7` — Normative Visual Contract

**Status:** Milestone 1 deliverable (see `doc/spec/llm_generated_diagram_dsl_system_brief.md`,
"Milestone 1: freeze the minimum visual contract"). Not implementation prose — this document
is the thing implementation is checked against. Combines what would otherwise be a separate
`TRACEABILITY.md` (§4 below) — a deliberate v0.1 scope reduction, see §0.

**References analyzed:**
- **Reference A** — a 4-era system-migration diagram (provided directly by the designer,
  2026-08-17, not checked into `doc/spec/`): "Current state" → "Introduce Data Hub Mylly" →
  "Introduce Suunta" → "Final target state", each a small vertical chain/tree of boxes
  connected by plain arrows, with a small horizontal arrow between each pair of era headers.
- **Reference B** — a Party/System/HumanRole/MessageType/DataFlow meta-model diagram (provided
  directly by the designer, 2026-08-17): `System` and `HumanRole` are both concrete subtypes of
  an abstract `Party`; a `MessageType` is a distinct box connected to `DataFlow` by a `carries`
  relation in Reference B's OWN diagram (an entity-relationship style), but this dialect
  deliberately draws MessageType differently — see invariant 8.
- **Reference C** — a design sketch from a second LLM agent (provided by the designer,
  2026-08-17), proposing a `track`/`instances[]` content model for the same visual family as
  Reference A, plus `sublabel`, `status` (new/coexisting/retired), and `basis` (observed/
  inferred) fields, and a rendered mockup screenshot showing two-line node labels, a dashed
  "retired" box, and italic era subtitles. This dialect's designer reviewed it and directed
  which parts to adopt (§0.1) rather than adopting it wholesale.
- **Reference D** — `CONSUMER-FEEDBACK.md`: real usage feedback from an external consumer (the
  VR-Suunta project, a separate repo) that hand-authored DF003 (a 4-era system-landscape
  diagram closely matching Reference A's own shape) as `era-dataflow` content and rendered it
  through `dist/embed.bundle.js`. Six items; four adopted for v0.3 (§0.3), two not (§6).
- **Reference E** — direct designer direction (2026-08-17, this session): color should be a
  genuine STATUS channel (grey = unchanged, green = new, red = changed-or-removed), driving a
  node's own FILL rather than a border accent, after the designer found `new`'s v0.2-v0.3 cyan
  border nearly invisible against an already-blue box in a real rendered diagram. Refined once,
  live: an initial "draw a cross/X over a removed item" ask was replaced with "keep the existing
  dashed treatment, extend it to flows too" once the designer was reminded `retired` already
  existed. See §0.4.
- **Reference F** — direct designer direction (2026-08-17, same session as Reference E's own
  follow-up): once §0.4 made `kind` colorless, the designer tried approximating a UML-style
  `<<system>>`/`<<human role>>` stereotype by prefixing the node id string itself
  (`"<<system>> Viriato"`) and found the wrap algorithm fills lines by available width, not by
  the stereotype boundary — short ids stayed on one line, a long one wrapped mid-phrase instead
  of at the `>>`. Asked for this directly in the schema instead. See §0.5.
- **Reference G** — direct designer direction (2026-08-18, VR-Suunta again, a real diagram this
  time: DF011, fleet master data): asked to explain why none of `eKalre`/`FCAPI`/`Mylly` were
  drawn red in a diagram where the whole `eKalre → FCAPI → Mylly → Suunta` route was new, the
  requester's own answer distinguished a genuinely NEW route (no current-state counterpart at
  all) from a CHANGED existing one (an integration whose behavior changes) — a distinction v0.4
  had deliberately collapsed into one red "changed" signal for flows (§0.4), while keeping it for
  nodes. Confirmed by the designer directly: flows should get the same new/changed split nodes
  already have. See §0.6.

## 0. Scope decisions

### 0.1 v0.2: what Reference C contributed, and what didn't make the cut

Reference C's `instances[]` model declares one entry **per track per era**, even when nothing
about that track changed — exactly the kind of redundant, easy-to-desync repetition v0.1's
edge-first design (invariant 3) exists to avoid (hard constraint #2/#3). This dialect instead
keeps the edge-first model and adds `track` as OPT-IN per-node metadata (invariant 6) — a node
still only "exists" where a flow references it; `track` just links same-track appearances across
eras for row alignment, without requiring a redundant declaration for eras where nothing changed.

Adopted: `track` (invariant 6, layout §3.2-3.3), `sublabel` (invariant 11), `status`
(invariant 12, §5). Declined: `basis` (observed/inferred) — a provenance/confidence concept,
not a layout one, and Reference C's own mockup does not actually render it as anything visually
distinct (hard constraint #3: no field without a defined effect). Revisit if a concrete visual
encoding is ever proposed for it.

### 0.3 v0.3: what Reference D (real external usage) contributed

Four of `CONSUMER-FEEDBACK.md`'s six items adopted:

- **#4 (bug, not a feature request)**: a flow's label wrap width was a fixed 140px constant,
  independent of the actual node width in use - a long single-token `messageType` (no space to
  wrap at, e.g. `"ViriatoTimetableImporter"`) truncated identically whether the surrounding
  nodes were 200px or 240px wide, even though real unused width sat right beside it. Root-caused
  by the reporter, not just described - fixed by §0.3's next item, which frees exactly that
  unused width.
- **#1**: a 1:1 flow (its `from` node's only outgoing edge, its `to` node's only incoming edge,
  both within the same era) now anchors its arrow to the LEFT edge of both boxes instead of the
  center, freeing the rest of the node's own width for its label (invariant 13, §3.10) - this
  is what actually fixes #4's truncation, not a width-budget tweak alone. A fan-out/fan-in flow
  (more than one edge touching the shared node) is explicitly NOT eligible - left-aligning every
  arm of a branch would collide at the shared node - and keeps v0.1's centered/lean-based
  behavior unchanged.
- **#3**: `flow.trigger` - a second, smaller/muted text line beneath `messageType` (invariant
  14), e.g. `"scheduled (nightly)"` - never merged into one string with messageType.
- **#2**: `note` (invariant 15) - a short numbered-reference badge, on a node OR a flow, meant
  to key into a companion table below the diagram. Built directly into era-dataflow's own
  schema for now, NOT as a shared cross-dialect "layers" primitive - `jsviz/docs/ROADMAP.md`
  already envisions a shared badge/layers concept, but nothing in this repo has built or
  consumed one yet; speculatively designing a shared primitive from a single dialect's need
  would be exactly the premature abstraction hard constraint #15 warns against. Revisit if a
  second dialect independently needs the same thing.

Not adopted: #5 (an optional size hint to `renderSvg`) and #6 (palette overridability) - both
already resolved as non-issues or already-known constraints by the reporter's own writeup; see
`CONSUMER-FEEDBACK.md` directly.

### 0.4 v0.4: color as a status channel (Reference E)

Replaces v0.2/v0.3's `kind`-driven fill + border-only status accent with a STATUS-driven fill:

- **Unchanged** (no status, or `coexisting`) is now a neutral slate grey — "the same thing this
  era as last era" is itself a signal worth drawing, not just the absence of one.
- **`new`** (node only) is green.
- **`changed`** (node AND flow — new invariant 17/18) is red — "this needed work this era, or is
  brand new" is ONE signal for a flow (unlike a node, a flow has no separate green "new" case;
  the designer treats a new flow and a modified flow as the same signal).
- **`retired`** keeps its own separate light-grey/dashed treatment (nodes) and gains a dashed
  line (flows, new) — explicitly NOT a cross/X mark. The designer's first draft of this request
  asked for exactly that (a cross drawn over a removed item), then withdrew it once reminded
  `retired`'s dashed treatment already covered the same "going away" meaning: "Katkoviiva on
  hyvä, älä tee rukseja" ("dashed is good, don't make crosses").

**Real trade-off, stated plainly rather than silently accepted**: `kind` (`system`/`humanRole`)
no longer has ANY visual color of its own — both kinds render identically once status is
applied. This measurably weakens Reference B's own original visual distinction (the entire
reason `system`/`humanRole` had two different sampled colors in v0.1). The designer's own
instructions were unambiguous about wanting status to own the fill/border channel entirely, and
no request was made to preserve a kind-specific accent elsewhere (e.g. a border hue) - implemented
as directed, this trade-off flagged for the designer to revisit if it turns out to matter in
practice, rather than inventing an unrequested compromise.

### 0.5 v0.5: `stereotype` (Reference F)

Adds `nodes[id].stereotype` (invariant 19) — an author-supplied UML-style `<<...>>` line rendered
as a THIRD stacked text block, ABOVE the main label (the reverse position from `sublabel`, which
stacks below it, invariant 11). Same mechanism as `sublabel` — its own `TextArea`, same font size
and gap constant (`SUBLABEL_FONT_SIZE`/`SUBLABEL_GAP`, hard constraint #15: no second
near-duplicate constant pair for a block that behaves identically, just stacked on the other
side) — not a new visual primitive.

Deliberately NOT derived from `kind` automatically. Two reasons: (1) the guillemets/angle-brackets
are the author's own text, not a renderer-added decoration — an author who wants `<<external
system>>` or no brackets at all is free to write that; (2) `kind` and `stereotype` are allowed to
diverge in principle (nothing in this dialect enforces they agree), matching how `sublabel`
already isn't derived from anything either. This directly answers §0.4's own stated trade-off —
`kind` lost its color once `status` took over the fill channel — with a text-based alternative,
without reopening §0.4's color decision itself.

### 0.6 v0.6: `flow.status` gains `new` (Reference G)

Revises part of §0.4's own decision. §0.4 gave `flow.status` only two values (`changed`/
`retired`) and treated a genuinely new flow (no current-state counterpart at all) and a changed
existing flow (an integration whose behavior changes) as ONE red signal — explicitly reasoned at
the time as a deliberate simplification relative to a node's own four-value vocabulary. Real usage
on a real diagram (DF011: the entire `eKalre → FCAPI → Mylly → Suunta` route is new, with no
current-state counterpart) showed a reader cannot tell "this route never existed" from "this route
existed and changed" when both render identically red — exactly the distinction a node's own
`new`/`changed` split already makes, and the SAME distinction the RFP-facing prose for a flow
like this needs to state anyway (see `results/examples/era-dataflow/DF011.content.json`, a
VR-Suunta consumer's own fixture).

`new` (invariant 17, revised) reuses the exact same green as a `new` node's own fill
(`presentation.ts`'s `NEW_FLOW_STROKE === NEW_NODE.fill`) — one signal, one color, whichever
element carries it, matching how `changed`'s red already works identically for nodes and flows.
`retired` (invariant 18) is unaffected.

### 0.7 v0.7: `legend` (Reference H)

Adds a top-level `legend` boolean (invariant 20). When `true`, a legend band renders below the
diagram explaining the status color palette — the designer's own direct request, this session,
prototyped first as a standalone mockup and reviewed before being wired into the DSL for real
(the designer confirmed both the placement/layout and the "always show all 4+4 statuses,
unconditionally" content decision before implementation).

Two decisions, both direct designer answers to clarifying questions:
- **Content is unconditional**, not content-driven: the legend always lists all 4 node statuses
  and all 4 flow statuses, even if a given document only actually uses one or two of them. This
  keeps the legend visually IDENTICAL across every diagram that turns it on, rather than varying
  with content — the designer's own explicit preference over the alternative (list only statuses
  actually present).
- **Layout**: a full-diagram-width grey band (`#F3F4F6`, distinct from either era band color, §5)
  directly beneath the last era band, two stacked groups ("Nodes", "Flows"), each a wrapped row of
  swatch+label pairs.

**Built as a reusable, dialect-agnostic component** (`kaavando-components/legend.ts`), not hand-rolled inside
this dialect's own `render-svg.ts` — per the designer's own direction: "mieti missä määrin siinä
on uudelleenkäytettävien komponenttien mahdollisuutta, koska tämä ihan saman tyyppisen Legendin
tarve toistuu käytännössä kaikissa muissakin kuvissa" (think about how reusable this could be made,
since practically every other diagram will need this same kind of legend). `kaavando-components/legend.ts`
takes a generic `LegendGroup[]` (each entry either a filled-`box` swatch or a stroked-`line`
swatch, matching the only two things any dialect's palette ever colors — a node/area vs. a flow/
edge) and a target width, and returns both the rendered SVG fragment and the total height it
consumed, so any caller can extend its own viewBox by that amount. This dialect's own
`render-svg.ts` is the first caller, building its `LegendGroup[]` entries FROM
`presentation.ts`'s own `resolveNodeStyle()`/`resolveFlowStyle()` (never a second, hand-copied
color table) — the legend can never drift out of sync with §5's own palette.

### 0.2 v0.1's original scope reduction (still in effect)

Per the designer's own direction (2026-08-17): design **and** a minimal working
implementation now, not the full 8-milestone treatment `paired-partition-map`/`domain-slices`
went through. Deferred, with no evidenced need yet (hard constraint #15):
- An independent SVG observer + assertion-kernel/predicates (Milestone 7).
- Property-based/mutation/golden-pixel testing (Milestone 8) — schema-mutant, layout-geometry,
  and rendered-SVG-structure tests only.
- An authorable presentation profile (Milestone 5) — `system`/`humanRole` colors, and the
  `status` treatments (§5), are a fixed, hard-coded palette, not a selectable/tokenized profile.
  Revisit if a second palette is ever actually needed.

## 1. Structural skeleton

```text
document
├── title?
└── eras (1-8)
    └── era
        ├── era                     the column's display label
        ├── flows (1-20)            the ONLY place a node's existence comes from - invariant 3
        │   └── flow: {from, to, messageType, trigger?, note?, status?}
        └── nodes?                  per-node METADATA only, keyed by node id (invariant 3)
            └── {kind?, track?, stereotype?, sublabel?, status?, note?}
```

Neither reference is itself a valid `era-dataflow` document — this dialect is a deliberate
**synthesis**: Reference A's era/timeline structure and per-node chain-with-branching shape,
Reference B's `System`/`HumanRole` visual identity and the idea of drawing a `MessageType` as an
adjacent-labeled arrow rather than its own box (invariant 8), and Reference C's track/sublabel/
status concepts adapted to stay edge-first (§0.1).

## 2. Invariants (MUST, true in every `era-dataflow@0.7` document)

1. A document MUST have 1-8 `eras`, rendered left to right in authored array order (the only
   order — there is no separate ordering key, matching hard constraint #3: no descriptive-only
   surface concept when array position already carries the meaning).
2. Each `era` MUST have 1-20 `flows`. An era with zero flows would have zero nodes (invariant 3)
   and is therefore meaningless, not merely an empty edge case — the validator MUST reject it.
3. A node is never separately declared. It is IMPLIED by appearing as some `flow.from` or
   `flow.to` within its own era. The full node set for an era is the deduplicated union of every
   `from`/`to` string across that era's `flows`. `era.nodes` (v0.2) is METADATA ONLY for ids that
   need non-default treatment — never a second place a node's existence is declared, and every
   key MUST also appear as some `from`/`to` in that same era (an orphaned entry is a content
   error, not silently ignored).
4. A node id IS its own display label — no separate `id`/`label` pair (hard constraint #3
   again: a second field carrying the same information the id already carries would be
   descriptive-only). `nodes[id].sublabel` (invariant 11) is a DIFFERENT, second line, not an
   alternate label.
5. A node's kind MUST be exactly one of the closed 2-entry vocabulary `system` (default) or
   `humanRole`, set via `nodes[id].kind`.
6. A node id is scoped to its OWN era only — the same string appearing in two different eras
   names two unrelated nodes by default (Reference A's "Vallu v1" in "Current state" and
   "Vallu v2" in "Introduce Data Hub Mylly" are visually similar but independently-flowed).
   **v0.2**: a node MAY opt into cross-era identity via `nodes[id].track` — every node across
   every era sharing the same `track` value is pinned to the same row (§3.2-3.3). This is
   PURELY a layout hint: it does not imply a cross-era flow, does not merge the two nodes into
   one, and does not require every era containing that track to declare `track` on every visit
   of it (only where alignment actually matters to the author).
7. The `flows` within one era MUST form a **DAG** (no cycles, no self-loops where `from === to`)
   — the layered layout (§3) has no defined behavior for either, and the validator MUST reject
   both with a diagnostic rather than let layout degrade silently (hard constraint #14).
8. A `MessageType` MUST be drawn as a plain directed arrow (`flow.from` → `flow.to`) with its
   `messageType` string rendered as a **TextArea** positioned beside the arrow (§3.7) — MUST
   NOT be drawn as its own box, unlike Reference B's own (entity-relationship-style) rendering
   of MessageType. This is an explicit, deliberate style choice by the designer, not an
   oversight relative to Reference B.
9. Consecutive eras MUST be visually connected by a small transition arrow spanning the shared
   boundary between their two background bands (§3.8) — fully auto-derived from era order,
   never authored (reinforcing invariant 1: no separate "is this the next era" field).
10. Each era's background band MUST alternate with its immediate neighbors (even index vs odd
    index, canvas-order) so era boundaries are visually unambiguous without needing Reference
    A's own legend — the designer's own explicit ask for this dialect, not present in either
    reference as drawn.
11. **v0.2**: `nodes[id].sublabel`, when present, MUST render as a second, smaller text line
    beneath the node's own main label (both blocks vertically centered together within the
    node box) — never replacing the main label, never its own separate box.
12. **v0.2, revised v0.4**: `nodes[id].status`, when present, MUST be exactly one of `new`,
    `changed`, `coexisting`, or `retired` (§5), and MUST visibly change that node's own FILL
    (v0.4 — not just its border; see §0.4). Omitted = normal/unchanged (grey) rendering. A
    `retired` node still MUST satisfy invariant 3 (it still needs a flow referencing it to exist
    at all) — v0.4 still has no mechanism for a fully disconnected "ghost" node with zero flows;
    see §6, Non-goals.
13. **v0.3**: a flow is eligible for LEFT-alignment (§3.10) if and only if its `from` node has
    exactly one outgoing flow AND its `to` node has exactly one incoming flow, both within the
    same era. Every other flow (any node with more than one edge touching it in that era, e.g.
    a fan-out/fan-in) MUST keep the centered/lean-based arrow and label placement invariant 8
    already defines — left-aligning every arm of a branch would collide at the shared node.
14. **v0.3**: `flows[].trigger`, when present, MUST render as a second, smaller/muted text line
    beneath `messageType` (§3.11) — never merged into messageType's own string, never its own
    separate arrow or box.
15. **v0.3**: `nodes[id].note` / `flows[].note`, when present, MUST render as a small,
    high-contrast circular badge (§5) — anchored to the node's own top-right corner for a node
    note, or beside the flow's own label (on the OPPOSITE side from the label, so the two never
    collide) for a flow note. A badge carries only the short `note` string itself; it has no
    defined meaning beyond being a reference key an author-supplied companion table (outside
    this diagram, outside this dialect's own scope) is expected to expand on.
16. Every node's own note badge, and every flow's own note badge, MUST stay fully inside its
    era's own band (same containment guarantee invariant 3.6's label/header sizing already
    provides for labels — badges participate in the same content-width expansion).
17. **v0.4, revised v0.6**: `flows[].status`, when present, MUST be exactly one of `new`,
    `changed`, or `retired` (§5) and MUST visibly change that flow's own line treatment. v0.6
    (§0.6) split `new` (no current-state counterpart at all) from `changed` (an existing
    integration whose behavior changes this era) - the same distinction a node's own status
    already makes, reusing the SAME green as a `new` node's own fill. Omitted = normal/unchanged
    rendering.
18. **v0.4**: a `retired` flow (invariant 17) MUST dash its own line — explicitly MUST NOT draw
    a cross/X mark or any other overlay shape. This mirrors a node's own `retired` treatment
    (invariant 12) precisely, which already uses a dashed border for the same "going away, but
    still here" meaning.
19. **v0.5**: `nodes[id].stereotype`, when present, MUST render as a third, smaller text line
    ABOVE the node's own main label (all present blocks — stereotype, main label, sublabel —
    vertically centered together within the node box, §3) — never replacing the main label,
    never merged into it, never derived from `kind`.
20. **v0.7**: the top-level `legend` boolean (§0.7), when `true`, MUST render a legend band
    beneath the diagram, full diagram width, listing all 4 node statuses and all 4 flow statuses
    UNCONDITIONALLY (never filtered down to only what the document actually uses). Omitted/false
    (the default) MUST render no legend band at all — a document's own visual height MUST be
    unaffected by this field unless it is explicitly `true`.

## 3. Layout (deterministic, direct measurement — no constraint solver, hard constraint #15)

1. **Node set and edges** per era: as in invariant 3 — the deduplicated `from`/`to` values and
   the `flows` array itself.
2. **Natural layer**: `layer(node) = 0` if no incoming same-era flow, else
   `1 + max(layer(predecessor))` — longest-path layering via topological traversal (invariant 7
   guarantees termination). Computed once per era, independently — this is v0.1's only pass,
   and is also what a track's canonical row (next) is derived from.
3. **v0.2 — canonical row and real layer**: for every `track` value used anywhere in the
   document, its canonical row = the MAXIMUM natural layer any of its appearances needed across
   every era. Each node's REAL layer is then the same longest-path recursion as step 2, but
   floored: `layer(node) = max(naturalRecursion(node), canonicalRow(track(node)) ?? 0)`. A floor
   can only ever push a row DOWN, and the recursion still bottoms out on predecessors' own REAL
   layers, so a floored node's descendants correctly inherit the extra gap — still one
   well-founded recursion, not an iterative solver (hard constraint #15). Untracked nodes are
   unaffected (floor term is always 0).
4. **Ordering within a layer**: first-appearance order scanning `flows` in authored array order
   (each flow contributes `from` then `to`, first occurrence wins) — deterministic, no
   barycenter crossing-reduction (not needed at this dialect's bounded fan-out).
5. **Node width**: 200px preferred, up to 240px grown (TextArea tier 3) before wrapping harder;
   **node height**: main-label TextArea height, plus (if `stereotype` present, v0.5) a gap and
   the stereotype's own smaller-font TextArea height ABOVE the main label (invariant 19), plus
   (if `sublabel` present) a gap and the sublabel's own smaller-font TextArea height BELOW it
   (invariant 11), plus fixed vertical padding, minimum 50px.
6. **v0.2 — GLOBAL row height**: unlike v0.1 (where each era's own rows were sized
   independently), row height at a given layer index is the MAX node height at that layer
   **across every era**, and every era uses the identical row-y sequence. This is what actually
   makes track alignment visible — pinning two nodes to the same layer INDEX would still let
   them drift apart in y if row heights stayed per-era. **Node x** stays per-era: each layer's
   node group is horizontally centered within that era's own content width (the widest layer
   THAT era uses).
7. **Era band**: content width + fixed left/right padding; bands tile **edge to edge, no gap**
   between eras (invariant 10 — the color change IS the boundary). Band height is uniform
   across every era in the document (header height + the global row stack's total height,
   step 6) — so the alternating strip reads as one clean rectangle, not a jagged one, even
   though individual eras may leave a visible gap row where a floored track (step 3) pushed
   its content down.
8. **Flow arrows**: a straight line from the `from` node's bottom-center to the `to` node's
   top-center (or nearest point when their x differs, e.g. a branch) — no obstacle routing; the
   layered layout's bounded fan-out/fan-in never produces a case this needs. The `messageType`
   TextArea (invariant 8) sits beside the arrow's midpoint, offset toward whichever side points
   AWAY from the shared ("hub") node, so two labels on flows sharing that hub never land on top
   of each other. This is NOT simply "whichever way the line itself leans": for a fan-OUT (one
   shared source, several targets), away-from-hub means leaning toward this arm's OWN target
   (compare target x to source x); for a fan-IN (several sources, one shared target) it means
   leaning toward this arm's OWN source instead (compare source x to target x — the opposite
   comparison order). Using the fan-out comparison for a fan-in pushes both labels TOWARD the
   shared target and into each other instead of apart — a real bug, found by actually rendering
   a fan-in and looking (not by the geometry tests, which only checked fan-out at the time),
   fixed alongside a regression test asserting the two labels land on opposite sides.
9. **Era transition arrows** (invariant 9): one per adjacent era pair, a short fixed-length
   horizontal arrow straddling the two bands' shared x boundary, vertically centered on the
   header row.
10. **v0.3 — 1:1 left-alignment** (invariant 13): a flow's own in/out degree is computed once
    per era (a plain count over that era's `flows`, not the layered-layout graph). An eligible
    flow's arrow runs from `ARROW_LEFT_INSET` (24px) past its `from` box's own left edge to the
    same offset past its `to` box's own left edge (a straight vertical line only when both
    boxes happen to share the same x - e.g. inside a layer with a different node count above/
    below it, the two boxes' left edges can differ, producing a short diagonal; this is
    expected, not corrected for). Its label anchors immediately right of that line
    (`LABEL_GAP_AFTER_ARROW`, 10px), with up to the node's own width tier (200-240px, minus the
    inset/gap) available to it - this is what actually closes CONSUMER-FEEDBACK.md #4's gap. An
    ineligible (fan-out/fan-in) flow keeps step 8's centered arrow and lean-based label offset
    unchanged, at the original, more conservative 140px label budget (branching needs to share
    horizontal space with its siblings, so it does not get the same width increase).
11. **v0.3 — trigger** (invariant 14): measured as its own `TextArea` (own smaller font size),
    stacked beneath the `messageType` block and vertically centered together with it around the
    label's own y - same "stack two blocks, center the pair" approach step 6 already uses for a
    node's own sublabel. A branching flow that carries a `trigger` gets EXTRA horizontal
    clearance from its own diagonal line (`FLOW_LABEL_OFFSET_WITH_TRIGGER`, found necessary by
    actually rendering one and looking: a taller two-line block anchored at a fixed x visibly
    drifted into a diagonal arrow by its second line, at the plain offset).
12. **v0.3 — note badges** (invariant 15): a node's own badge sits at `(node.x + node.width,
    node.y)` - its own top-right corner, half overlapping it. A flow's own badge sits at the
    arrow's own midpoint, offset `FLOW_BADGE_GAP` (16px) to whichever side its OWN label is NOT
    anchored on. Both participate in the same per-era content-width expansion labels already
    use (invariant 16) - a badge poking past its own node/label's own extent still widens the
    era's band rather than escaping it.
13. **v0.5 — stereotype block** (invariant 19): measured as its own single-line `TextArea`
    (`SUBLABEL_FONT_SIZE`, reusing `SUBLABEL_GAP` below it — hard constraint #15, no second
    near-duplicate constant pair), stacked ABOVE the main-label block and vertically centered
    together with it (and `sublabel`, if also present) around the node box's own center — the
    mirror image of step 5's sublabel stacking, applied above instead of below.
14. **v0.4 — status color resolution** (invariants 12/17): a node's status resolves through
    `presentation.ts`'s `resolveNodeStyle(status)` to a `{fill, border, label, strokeWidth,
    dashed}` tuple (§5) - `kind` is no longer an input to this function at all (§0.4). A flow's
    status resolves through the sibling `resolveFlowStyle(status)` to a smaller `{stroke,
    dashed}` tuple, applied to the flow's own `<line>` (stroke color, `stroke-dasharray`) - a
    `changed` flow's stroke reuses the exact same red as a `changed` node's fill, so the two
    read as one signal across both element kinds.
15. **v0.7 — legend band** (invariant 20): entirely a `render-svg.ts`-time concern, not part of
    `layout.ts`'s own `Layout` — the diagram's own geometry (era bands, nodes, flows) is computed
    completely independently of whether a legend is requested. When `doc.legend` is `true`,
    `render-svg.ts` calls `kaavando-components/legend.ts`'s `renderLegend()` once, passing `x: 0`,
    `y: layout.height` (immediately below the last era band), `width: layout.width` (spans the
    full diagram) — and adds the returned height to the diagram's own height when computing the
    final `viewBox`. `kaavando-components/legend.ts` itself packs each group's entries left to right, wrapping
    to a new row only if the requested width is too narrow to fit them on one — not expected in
    practice at exactly 4+4 fixed-vocabulary entries and this dialect's own minimum diagram width,
    but not assumed either (§0.7's own reusability goal means a narrower caller is possible).

## 4. Construct → visual effect (traceability)

| Content construct | Visual effect | Implementation |
| --- | --- | --- |
| `eras[]` array order | Left-to-right column order | `layout.ts` era x-offset accumulation |
| `era.era` | Column header text | `render-svg.ts` header `<text>` |
| `flows[].from`/`.to` | Implied node existence + a directed arrow | `layout.ts` node-set derivation + edge list |
| `flows[].messageType` | TextArea label beside the flow's arrow | `kaavando-components/text-area.ts` via `layout.ts`/`render-svg.ts` |
| `nodes[id].kind` | Carried as `data-node-kind`; no color of its own (§0.4) | `layout.ts`/`render-svg.ts` |
| `nodes[id].track` | Same row (index AND y) across every era containing that track | `layout.ts`'s canonical-row/real-layer passes |
| `nodes[id].sublabel` | A second, smaller text line under the main label | `layout.ts` measurement + `render-svg.ts` extra `<tspan>`s |
| `nodes[id].stereotype` | A third, smaller text line ABOVE the main label | `layout.ts` measurement + `render-svg.ts` extra `<tspan>`s |
| `nodes[id].status` | Fill/border override (§5) | `presentation.ts`'s `resolveNodeStyle()` |
| `flows[].status` | Stroke/dash override on the flow's own line (§5) | `presentation.ts`'s `resolveFlowStyle()` |
| era index parity | Alternating band background | `render-svg.ts` band fill |
| adjacent era pair | Auto-derived header transition arrow | `layout.ts`/`render-svg.ts`, no content field |
| a flow's own in/out degree (1:1 vs branching) | Left-aligned vs centered arrow + label width tier | `layout.ts`'s `computeDegrees()`/`is1to1` |
| `flows[].trigger` | A second, smaller/muted text line beneath messageType | `layout.ts` measurement + `render-svg.ts` extra `<tspan>`s |
| `nodes[id].note` / `flows[].note` | A small circular reference badge | `layout.ts` badge placement + `render-svg.ts`'s `renderBadge()` |
| top-level `legend` | A grey legend band beneath the diagram, listing all node/flow statuses | `render-svg.ts` via `kaavando-components/legend.ts`'s `renderLegend()` |

## 5. Presentation (v0.4: fixed, not authorable — see §0.2)

**v0.4 (§0.4): status now drives a node's own fill directly** — `kind` (`system`/`humanRole`)
carries no color of its own anymore, only the `data-node-kind` attribute (§0.4's stated
trade-off). A node's `status` resolves to exactly one of:

| Status | Fill | Border | Label | Dashed |
| --- | --- | --- | --- | --- |
| (none) / `coexisting` | `#64748B` (slate) | `#475569` | `#FFFFFF` | no |
| `new` | `#16A34A` (green) | `#15803D` | `#FFFFFF` | no |
| `changed` | `#DC2626` (red) | `#B91C1C` | `#FFFFFF` | no |
| `retired` | `#E5E7EB` (light grey) | `#9CA3AF` | `#6B7280` | yes (`6 4`) |

A flow's own `status` (invariant 17) resolves to a smaller `{stroke, dashed}` pair - v0.6 (§0.6)
gave it the same new/changed split a node's own status already has:

| Status | Stroke | Dashed |
| --- | --- | --- |
| (none) | `#475569` (darker than the unchanged node's own grey fill, per direct designer
  instruction: "normaaliksi nuolen väriksi hieman tummempi harmaa") | no |
| `new` | `#16A34A` — the SAME green as a new node's fill, so the two read as one signal | no |
| `changed` | `#DC2626` — the SAME red as a changed node's fill, so the two read as one signal | no |
| `retired` | `#475569` (same as unchanged) | yes (`6 4`) — explicitly not a cross/X mark, see
  invariant 18 |

Era transition arrows (invariant 9) always use the plain unchanged flow stroke (`#475569`) —
they have no content-authored status of their own. MessageType label text: `#33475B`. Era bands
alternate `#FFFFFF` / `#EEF2F7` by index parity (not derived from either reference — the
designer's own new idea, chosen to stay neutral against the status palette above). Sublabel text
reuses the node's own label color at reduced opacity (`0.8`) rather than a separate color.
Trigger text uses its own muted color (`#5B6B80`) at `0.85` opacity, distinguished from
sublabel's own treatment mainly by belonging to a flow's label, not a node's.

**v0.3 note badges** (invariant 15): one fixed treatment, white fill (`#FFFFFF`), black border
(`#111827`) and text - not an author choice between colors (CONSUMER-FEEDBACK.md #2 floated
black-on-white or red-on-white). Adding a color-selection field would be presentation-authoring
creep beyond this section's own "fixed palette, nothing to select between yet" decision (hard
constraint #15); revisit if a real need for a second badge variant shows up.

**v0.7 legend band** (invariant 20, §0.7): background `#F3F4F6` — distinct from both era band
colors (`#FFFFFF`/`#EEF2F7`) so the band reads as a footer, not another era. Swatch fill/stroke/
dash for each of the 4 node and 4 flow entries come directly from this section's own tables above
(via `resolveNodeStyle()`/`resolveFlowStyle()`, §0.7) - the legend has no third, separate color
table of its own. Heading/label text: `#1F2937`, matching `ERA_HEADER_COLOR` - a legend entry's
label is not itself a status-colored element, so it uses the same neutral ink as any other
diagram chrome.

## 6. Non-goals for v0.7

- A fully disconnected "ghost" node (a `retired` box with zero flows touching it, as Reference
  C's mockup shows for the era where a system is fully gone) — v0.2's edge-first model has no
  way to declare a node with no flow at all (invariant 12). `retired` here means "still
  connected, but flagged as going away" (see `examples/retirement-demo.content.json`), not
  "already gone". Revisit if a real need for the fully-gone case shows up.
- No automatic/always-on legend, and no era-boundary legend at all (Reference A's own
  "unchanged/new release" legend semantics were never adopted — `status` covers a related but
  distinct need, see invariant 12/§5). v0.7's own `legend` (§0.7, invariant 20) is a different,
  OPT-IN thing: it explains the status palette itself, defaults to off, and has nothing to do
  with era boundaries (invariant 10 already makes those unambiguous via alternating band color).
- No per-diagram legend filtering (§0.7) — the legend always lists all 4+4 statuses, even ones
  the document doesn't use, by the designer's own explicit choice. Revisit if a real need for a
  "only show what's used" mode shows up.
- No legend position/layout choice — one fixed placement (full-width band directly beneath the
  diagram), matching every other presentation decision in this dialect (§0.2/§5).
- No icons (System/HumanRole render as a plain filled rounded rect + label(s), matching
  Reference B's own boxes, which also carry no icon).
- No authorable presentation profile (§0.2/§5).
- No `basis` (observed/inferred) field — declined, see §0.1.
- No cross-era flows (only cross-era row alignment via `track`, invariant 6).
- No shared cross-dialect "layers"/badge primitive — `note` (§0.3) is built directly into
  era-dataflow's own schema for now, not extracted into `kaavando-components/`, since this would be that
  primitive's first real consumer, not its second (hard constraint #15).
- No badge color choice (§5) — one fixed white/black treatment.
- No companion-table rendering — a `note` badge is a reference key only; the table itself
  (prose explaining what "1", "2", ... mean) is entirely the consuming page's own responsibility,
  outside this dialect.
- No kind-specific color (§0.4's explicitly-stated trade-off) — `system`/`humanRole` are
  visually identical now that status owns the fill/border channel. Revisit (e.g. a border-hue
  accent for kind, layered on top of status's own fill) if losing that distinction turns out to
  matter in practice.
- No cross/X mark anywhere (invariant 18) — `retired` is dashed, on both nodes and flows,
  deliberately not a cross; considered and explicitly declined by the designer.
- No auto-derivation of `stereotype` from `kind` (§0.5) — an author who wants the two to agree
  must write both; nothing enforces or checks agreement between them.
- No stereotype color/formatting choice — one fixed treatment, matching `sublabel`'s own
  (§0.2/§5: no authorable presentation profile).
- No "new" color choice for a flow beyond reusing a node's own green (§0.6) — one fixed treatment,
  same reasoning as every other color decision in §5.
