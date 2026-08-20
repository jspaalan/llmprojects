# `azure-cloud-infrastructure@0.1` — Normative Visual Contract

**Status:** Milestone 1 deliverable (see `doc/spec/llm_generated_diagram_dsl_system_brief.md`,
"Milestone 1: freeze the minimum visual contract"). Not implementation prose — this document
is the thing implementation is checked against.

**References analyzed:**
- **Reference A** — a detailed single-environment Azure architecture diagram (hand-drawn by
  the designer in a previous year, not checked into `doc/spec/`): a resource group containing
  a VNet with subnets (Container App, Database, Bastion), resources both inside subnets and
  directly in the resource group (Key Vault, Container Registry, OpenAI, Log Analytics,
  Managed Identity), plus an internet-facing load balancer in an Azure-generated sibling
  resource group.
- **Reference B** — the same shape plus an Entra ID box (App Registration + Enterprise
  Application, Users, Groups, custom roles) and external actors with labeled access paths:
  GitHub Actions (OIDC authorization into App Registration), an infrastructure-admin actor
  (management access into Entra ID; separately, an SSH tunnel via Bastion into PostgreSQL;
  Key Vault and log access), and browser users into the load balancer.
- **Reference C** — a comparison of two PROD/TEST environment-separation strategies
  (subscription-per-environment vs. shared-subscription-with-resource-group-per-environment).
  Explicitly **not** implemented by this dialect — reproduced instead with the existing
  `paired-partition-map` dialect (see its own `examples/`), per the designer's own direction:
  that dialect's whole purpose is comparing two structurally mirrored things side by side,
  which is exactly what this comparison needs, with zero new schema.
- **Reference D** — direct designer direction (2026-08-20): Microsoft's own Azure Public
  Service Icons (V24) are licensed for use "in architectural diagrams, training materials, or
  documentation" — confirmed directly, quoting the pack's own terms. A curated subset lives in
  `assets/icons/` (see that directory's own `LICENSE-NOTICE.md`).

## 0. Scope decisions

### 0.1 Why one recursive `Container`, not a shape per nesting level

Azure's own containment hierarchy (subscription → resource group → virtual network → subnet →
resource, with resources also appearing directly at any shallower level) repeats the same
"holds children, each either another container or a leaf resource" shape at every level. Unlike
`paired-partition-map`'s own fixed-depth `domain → partitions → rows → cells → resources` tree
(built for a different, genuinely fixed-shape visual family), Azure's nesting has no natural
depth limit and every level looks structurally identical. One recursive `Container` type,
parameterized by a closed `kind` enum, avoids both a hand-coded shape per level (which would
need a new schema/layout branch every time a customer's architecture nests one level deeper
than the last one did) and hard-coding Azure vocabulary into the *structural* grammar — hard
constraint #4 ("do not hard-code cloud terminology into the structural grammar") is satisfied
because `subscription`/`resourceGroup`/`virtualNetwork`/`subnet`/`identityProvider`/`group` are
closed enum *values* on one generic shape, the same pattern era-dataflow's own
`kind: "system" | "humanRole"` already established (invariant 3).

### 0.2 v0.1 scope reduction (Node/CLI only, no browser bundle)

Per the designer's own direction: the near-term consumer is another LLM agent running in a
Node/CLI context (a sibling repo's own Azure-migration documentation task), not a browser page.
No `browser/embed.ts`, no `dist/embed.bundle.js` this round — `render.mjs` (a plain CLI script)
covers the actual need. `render-svg.ts` therefore imports `kaavando-components/embed-font.ts`'s
`interFontFaceStyleTag()` directly (a `node:fs` call at render time) rather than era-dataflow's
own precomputed-constant pattern, which exists purely to keep a browser-bundlable render path
free of `node:fs` — replicating that generation step here, with no bundler to serve, would be
exactly the premature machinery hard constraint #15 warns against. Revisit if a browser
consumer is ever actually needed.

Also deferred, with no evidenced need yet (hard constraint #15): an independent SVG
observer/assertion-kernel (Milestone 7); property/mutation/golden-pixel testing (Milestone 8);
an authorable presentation profile (Milestone 5) — depth-shade colors are a fixed, hard-coded
palette, not a selectable one.

### 0.3 Real icons, curated (not the whole pack)

Every existing dialect (era-dataflow, paired-partition-map, domain-slices) still draws
placeholder rects for every resource — real icon rasterization was explicitly out of scope for
each of them (`dialect-catalog/README.md`'s own "Concept vocabulary" table). This dialect is
the first to embed real icons, since the designer directly confirmed Microsoft's own licensing
permits it. `assets/icons/` holds a **curated subset** (28 icons at v0.1 — every resource
Reference A/B use, plus a handful of common extras), not the full ~700-icon pack — the same
"deliberately not a general catalog, extend as needed" precedent `paired-partition-map/assets/
known-products.json`'s own header comment already set. Extending the set means copying one more
licensed SVG into `assets/icons/`, adding a `known-azure-products.json` entry, and rerunning
`npm run build:azure-icons` (§3.2).

### 0.4 No third-party brand logos

Actors (an infrastructure-admin person, browser users, a CI/CD pipeline) render as plain
labeled boxes — no GitHub/Evolver/organization logos, a separate licensing question from
Microsoft's own Azure icon terms that the designer has not cleared. Consistent with
era-dataflow's own `humanRole` nodes, which already have no icon either (invariant 8).

## 1. Structural skeleton

```text
document
├── title?
├── containers (1-4)              top-level, laid out left to right
│   └── container
│       ├── id, kind, label
│       ├── childLayout?          "row" (default) | "column"
│       └── children (1-12)       Container | Resource, mixed, any nesting depth
│           └── resource: { id, label, product }
└── actors? (0-6)                 external, outside every container
    └── actor: { id, kind, label, accessPaths (1-4) }
        └── accessPath: { target, label, style? }
```

## 2. Invariants (MUST, true in every `azure-cloud-infrastructure@0.1` document)

1. A document MUST have 1-4 top-level `containers`, rendered left to right in authored array
   order. Most documents need exactly one (the cloud subscription/resource-group tree); a
   second is for a sibling top-level box (e.g. an `identityProvider`) drawn beside it.
2. Every `id` (container, resource, or actor) MUST be unique across the **entire** document —
   one shared id space, not scoped per container the way era-dataflow's node ids are scoped per
   era. `validate-content.ts`'s `checkUniqueIds` enforces this; the schema alone cannot express
   a cross-document uniqueness constraint.
3. A `Container.kind` MUST be exactly one of the closed 6-entry vocabulary `subscription` |
   `resourceGroup` | `virtualNetwork` | `subnet` | `identityProvider` | `group` — the ONLY place
   Azure-specific structural meaning lives (§0.1). `group` is a deliberately generic fallback
   for a labeled box that doesn't fit the other five (e.g. an Azure-generated sibling resource
   group for a load balancer, Reference A).
4. A `Resource` is always a leaf — it MUST NOT itself contain children (that is what
   `Container` is for). It carries exactly one Azure product identity via `product` (a
   namespaced string, `azure.<slug>`), which MUST resolve against
   `assets/known-azure-products.json` — `validate-content.ts`'s `checkProductMappings`
   enforces this (mirrors `paired-partition-map`'s own `checkProductMappings` precedent
   exactly), not expressible in JSON Schema alone.
5. `Container.childLayout` (optional, defaults to `"row"`) determines whether that container's
   own `children` flow left-to-right (`"row"`) or top-to-bottom (`"column"`) — a subnet's own
   resources are typically `"column"`; a VNet's own subnets are typically `"row"` (its own
   default).
6. `Container.children` (1-12) is a mix of `Container`s and/or `Resource`s in authored order —
   a `Resource` MAY sit at ANY nesting depth, not only inside the deepest level (e.g. Key Vault
   directly inside a `resourceGroup`, beside its own `virtualNetwork`, per Reference A).
7. Every container/resource, once laid out, occupies exactly one absolute rectangle, tracked in
   a flat id → box map (§3.6) — the mechanism that lets an `AccessPath.target` reach any node at
   any depth without the layout needing to know actor/access-path concepts while it places the
   container tree itself.
8. An `Actor.kind` MUST be exactly one of the closed 2-entry vocabulary `person` | `service` —
   `person` for a human (an admin, a browser user), `service` for an automated actor (a CI/CD
   pipeline). Both render as a plain labeled box (§0.4) — `service` additionally dashes its own
   border, the only visual distinction between the two kinds.
9. Every `AccessPath.target` MUST resolve to a container or resource id anywhere in the
   document (an access path always points INTO the cloud; an actor cannot target another
   actor) — `validate-content.ts`'s `checkAccessPathTargets` enforces this, with a `closest()`
   typo-suggestion (era-dataflow's own `nodes[id]` reference-check precedent).
10. `AccessPath.style` (optional, defaults to `"solid"`) MAY be `"dashed"` for a secondary or
    less-common path — mirrors era-dataflow's own `retired`-flow dashing convention, though the
    meaning here is "secondary," not "going away."

## 3. Layout (deterministic, direct measurement — no constraint solver, hard constraint #15)

1. **Two-pass, bottom-up measure / top-down place** — the same shape `paired-partition-map`'s
   own `measure.ts`/`layout.ts` already use for its own fixed 3-level tree, generalized here to
   arbitrary recursion depth since `Container` nests into itself. The recursion's own shape (a
   node either splits into children it recurses into, or is a leaf) mirrors `jsviz/src/
   areas.ts`'s own `walkArea`/`walkSplit`/`walkLeaf` — studied directly as the closest existing
   precedent for shaping recursive containment code — but every size here comes from
   measurement (`kaavando-components`' `TextArea`/`IconLabelBlock`), never an author-supplied
   pixel/fraction track the way `jsviz`'s own `areas.ts` requires (that dialect's own authored-
   grid-track model is a different, deliberately NOT-reused convention here).
2. **Resource measurement**: `IconLabelBlock`'s own `icon-above-label` arrangement (icon
   centered above a 1-2-line wrapped label), a fixed icon size and a fixed preferred box width
   — see `layout.ts`'s own `RESOURCE_ICON_SIZE`/`RESOURCE_BOX_WIDTH` constants.
3. **Container measurement**: children are measured first (recursively), then flowed along the
   container's own `childLayout` axis with a fixed gap between them (`CONTAINER_GAP`) — `row`
   sums child widths (height = the tallest child); `column` sums child heights (width = the
   widest child). The container's own title (a single, unwrapped line — titles never wrap,
   matching era-dataflow's own unwrapped era-header convention) can widen the container if the
   flowed children would otherwise be narrower than the title text itself. Final size = flowed
   content + a fixed padding on every side + a fixed title-bar height above the content.
4. **Placement**: each container's own top-left corner is known before its children are placed
   (top-down); children are positioned along the flow axis in order, each CENTERED on the
   cross-axis against the row's/column's own overall extent (so a short resource beside a
   taller nested container doesn't look flush against one edge by accident).
5. **Top-level containers**: laid out in a row using the same flow logic, at the canvas's own
   top margin.
6. **The id → box map** (invariant 7): every container and resource registers its own absolute
   rectangle into one flat map as it's placed — this is what lets an access path reach a target
   at any depth without threading container-specific knowledge through the actor-placement
   code, the same "flat id-keyed box map" convention `jsviz/src/areas.ts`'s own `boxes: Map<
   string, Rect>` already establishes for its own, differently-built nested-area tree.
7. **Actors**: placed in a horizontal strip below the entire top-level container block, each a
   fixed-width box sized to its own (possibly two-line) wrapped label.
8. **Access paths** (invariant 9-10): a straight line from the actor's own top edge to the
   target's own bottom edge (both horizontally centered) — no obstacle routing, matching
   era-dataflow's own flow-arrow simplicity (§6 non-goals). The label's own position along that
   line cycles through three fixed fractions (0.4/0.55/0.7, by a running index across every
   access path in the whole document, not per-actor) rather than always the exact midpoint —
   found necessary by actually rendering a real multi-actor example and looking: two different
   access paths' lines can cross close together, and a plain-midpoint label placement put both
   labels exactly on top of each other at the crossing. This is a cheap heuristic, not real
   collision detection (hard constraint #15) — it resolves the common two-lines-cross case, not
   every possible arrangement.

## 4. Presentation

Container fill is driven by **nesting depth**, not `kind` — four shades, lightest at the
shallowest level, each level of nesting one shade darker, capping at the fourth (a fifth+ level
reuses the darkest shade rather than growing the table further). `kind` carries no color of its
own (mirrors era-dataflow's own v0.4 trade-off for its own `kind` field) — real icons on every
resource leaf already carry the "what is this" signal, so color here only needs to carry "how
deep is this box nested," not "what Azure concept is this." `kind` is still emitted as
`data-container-kind` in the SVG for anyone scripting against the output.

| Depth | Fill | Border |
| --- | --- | --- |
| 0 (a top-level container) | `#F8FAFC` | `#CBD5E1` |
| 1 | `#EEF2F7` | `#B7C3D1` |
| 2 | `#E2E8F0` | `#94A3B8` |
| 3+ | `#CBD5E1` | `#64748B` |

Actors: `person` — white fill, solid border. `service` — light-grey fill, dashed border (the
one visual distinction between the two actor kinds). Access-path lines: one fixed slate stroke
(`#334155`), solid or dashed per `AccessPath.style`.

## 5. Non-goals

- **No obstacle routing, no crossing minimization** for access-path lines — straight lines
  only (§3.8), matching era-dataflow's own explicit stance. A target sitting far to the side of
  its actor still gets a straight (diagonal) line, not a routed one.
- **No third-party brand icons** (§0.4) — GitHub/organization logos are a separate licensing
  question the designer has not cleared; actors stay plain labeled boxes.
- **No authorable presentation profile** (§0.2) — depth-shade colors are fixed.
- **No browser-bundlable embed** (§0.2) this round — Node/CLI only, via `render.mjs`.
- **No exhaustive Azure icon catalog** (§0.3) — 28 curated icons at v0.1, extended on demand,
  never the full ~700-icon pack.
- **The environment-separation comparison (Reference C) is explicitly out of scope for this
  dialect** — reproduced with `paired-partition-map` instead (§0's own References section).
