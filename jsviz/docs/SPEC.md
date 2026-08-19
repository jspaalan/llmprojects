# kaavando-dsl-architecture v1 — Nested Areas (DRAFT)

Naming (decided 2026-08-06, revised 2026-08-19): **Kaavando** is the umbrella brand for the
whole tool/publisher (the counterpart of Graphviz or Mermaid, not just one language they
happen to ship). **`kaavando-dsl-architecture`** is this particular language's own dialect
id — the nested-areas diagram-as-code language, one peer dialect among the growing catalog
Kaavando supports (the counterpart of DOT, or HCL for Terraform), no longer carrying its own
separate proper noun ("Kaavandinho") the way it originally did. The root of "Kaavando" itself
is Finnish *kaava* — both "diagram" and "zoning plan", the latter being exactly this
language's own mechanism: partitioning land into named areas and building inside them. When
context alone doesn't make which dialect is meant clear, the long form `kaavando-dsl-
architecture` disambiguates it from any other Kaavando dialect (e.g. `kaavando-dsl-era-
dataflow`, in `dialect-catalog/`).

The file naming convention is **`.kaavando.json`** (a Kaavando-branded content document,
`"dialect"`/`"dialectVersion"` inside identifying which one): `architecture.kaavando.json`,
`aws-reference.kaavando.json`, `landing-zone.kaavando.json`. Keeping `.json` as the real
extension means GitHub, editors, bundlers and servers treat the files correctly with zero
configuration. (A bare `.kava` extension was considered and dropped: it clashes on GitHub.)

Status: draft for discussion. Terminology decided 2026-08-06: the mechanism is
called **nested areas**; the JSON key is `areas`.

## 1. Why nested areas

Existing diagram languages (Graphviz, Mermaid, PlantUML) position elements
globally: an edit anywhere can move everything. Graphviz's `rank`/`rankdir`
are weak precursors of what we make first-class: a recursive partitioning of
the canvas into named **areas**, where each area's content is laid out
independently *inside* the area's box.

Critically, **areas themselves are never positioned by any heuristic or
layout algorithm**. Their places and sizes are defined exactly in the
diagram-as-code source (tracks + map) and stay stable. This is the second
fundamental difference to Graphviz-style constructs: `rank`, clusters and
every existing nested-container mechanism are all *subordinated to the layout
algorithm* — the algorithm decides where they end up. Here the author owns
the architecture of the picture; algorithms only work inside it.

The core insight is that high-quality box-and-arrow architecture diagrams
combine two properties, and both must be first-class:

1. **Visual stability** — the *architecture of the picture* is definable and
   stays put. That is nested areas. Editing the content of one area never
   moves anything outside that area; adding or resizing areas changes sibling
   geometry only in the way the author explicitly expresses through tracks.
2. **No pixel-precise authoring** — the language never asks the author for
   pixel positions of elements (something LLM agents are notably bad at).
   Algorithms place and draw content *inside* the stable frames and
   constraints that areas provide.

## 1b. Design principle: the language is designed for LLM agents only

The diagram-as-code language is designed **for LLM agents as its only
authoring audience**. At every language-design decision point where one
option is efficient and reliable for LLM agents but perhaps harder for
humans to grasp, **the LLM-agent option always wins**. The recurring core
question is:

> "Is the structure and naming of the language logical and easy for LLM
> agents, as instructable as possible via RAG-style context injection, and
> does it eliminate errors and risks well?"

The language will likely never be widespread enough to be part of LLM
training corpora, so it must always be taught in-context. Therefore a
dedicated Markdown authoring guide — *"how to write diagram specifications
in this language"* — is a first-class deliverable (`docs/AUTHORING.md`),
written to be RAG-embedded/injected into agent prompts. MCP servers and
other tooling complement this; they do not replace it.

(Humans get their ergonomics elsewhere: the browser editor, partitioning
templates and exports — not from hand-writing the language.)

## 2. Concepts

- **Canvas** — fixed `width`/`height`; the box of the root area. Exact for
  the area tree itself; `kaavando render`'s libavoid pipeline may still grow
  the *rendered* SVG a little larger to fit a widened connection corridor
  (docs/ROUTING.md's "Corridor widening") — declared `canvas.width`/`height`
  are a minimum in that case, not always the exact final size.
- **Area** — a rectangle. Exactly one of:
  - **Split area** — partitioned into named child areas by tracks and a map.
  - **Leaf area** — holds content (elements) placed by a local layout engine.
- Areas nest recursively; ≥3 levels must be supported (implementation is
  unbounded recursion).
- **Content layout engine** — per leaf area, selected by `content.layout`:
  - `"grid"` — the frozen v0 uniform-grid mechanism, local to the area.
    Kept as-is; not developed further for now.
  - `"auto"` — (future) delegate positioning to an engine such as Graphviz
    dot, one invocation per leaf area.

## 3. Split definition

A split area declares tracks and a map, CSS-grid style:

```jsonc
{
  "columns": ["2fr", "6fr", "3fr"],   // track list: "Nfr" | number (px)
  "rows": ["1fr"],
  "gap": 16,                          // optional, px, between tracks
  "padding": 24,                      // optional, px, inside the area box
  "map": [
    ["actors", "dm", "external"]      // rows × columns of area names
  ],
  "areas": { /* name -> child area definition */ }
}
```

- **Tracks**: a number is absolute px; a string `"Nfr"` is a fraction of the
  remaining space (as in CSS grid). `auto` sizing is out of scope for v1.
- **Map**: a 2D array, `rows.length × columns.length`. Each cell names the
  child area covering it. All cells with the same name MUST form a contiguous
  rectangle. `"."` marks an empty cell (no child area).
- Every name appearing in `map` MUST have a definition in `areas`, and vice
  versa.
- Area names are unique among siblings; the **area path** (e.g.
  `dm/modulith`) is unique in the document and is how content and tooling
  address an area.

### Stability contract

1. Content is addressed by area path; its coordinates are local to that area.
2. Changing a leaf area's content re-renders only inside that area's box.
3. Inserting a track (and widening/adding map names) changes sibling sizes
   only per the explicit track list — identities are names, not indices, so
   existing definitions keep meaning without renumbering.

## 4. Leaf content

```jsonc
{
  "content": {
    "layout": "grid",
    "grid": { "columns": 4, "rows": 6, "gap": 12, "padding": 12 },  // v0 uniform grid
    "elements": [
      { "id": "apis", "kind": "node", "label": "APIs",
        "position": { "c": 0, "r": 0, "w": 1, "h": 6 } }
    ]
  }
}
```

- `elements` use the v0 element model (`kind`: `container` | `outline` |
  `shape` | `node` | `text`; positions `{c, r, w, h}` in the leaf's local
  grid). `text` is a plain caption: no box, fill or stroke is ever drawn for
  it (no style override exists that draws one, unlike the other kinds) — use
  it for free-floating annotation paragraphs. It defaults to left-aligned,
  flush against its cell's top-left corner (`style.labelAlign: "center"`
  opts into the other kinds' centered default).
- Element `id`s are globally unique across the whole document (connections
  and badges reference them without paths).
- The v0 nested-grid feature (`parent` + per-element `grid`) remains valid
  *inside* a leaf but is frozen; new nesting should be modeled as areas.

## 5. Areas as visuals

An area is by default pure layout (invisible). It may optionally be drawn:

```jsonc
{ "frame": { "kind": "outline", "label": "DM", "style": { "dash": "8 6" } } }
```

`frame` reuses v0 container/outline styling. This covers the common pattern
where the partition boundary *is* a diagram box (VPC, subnet, system border).

Every area may declare its own `padding` (they routinely differ between
areas). When a frame has a label, its title bar reserves space: the area's
usable content box is the area box minus padding minus the title-bar height.

### Overflow behavior

When an area's content cannot fit its box (e.g. `fr` tracks collapse on a
small canvas), behavior is selected by an `overflow` option (per document,
overridable per area):

- `"error"` — fail loudly (default for CI/CLI use).
- `"warn"` — render anyway; elements may overlap or spill.
- `"collapse"` *(future)* — replace the area's entire content with a small
  "…"-style placeholder icon. If done well this doubles as a zoom/level-of-
  detail feature, not just a safeguard.

## 6. Layers, badges, connections

- **Overlay layers** stay top-level, painted after (on top of) the area tree,
  in document order. Each overlay element is either a **badge** (`kind:
  "badge"`, anchors to an element id/corner, as in v0) or a **free element**
  (any other KIND, positioned by an absolute `box: {x, y, width, height}` in
  canvas px, bypassing the grid entirely). Free elements exist for content
  that doesn't need — or, as produced by `kaavando import` (see
  `docs/IMPORT.md`), doesn't cleanly fit — the area tree's stability
  guarantees.
- **Connections** stay top-level and reference global element ids or frame
  ids (§6b). Mid-path `waypoints` remain `{x, y}` in canvas px for now (there
  is no root grid to reference anymore) — a stopgap until a future
  relative-waypoint mechanism. Badge offsets are likewise px.

### 6a. Anchors (automatic, not declared)

A connection just names two element/frame ids:

```jsonc
{ "from": { "element": "hub" }, "to": { "element": "s3" } }
```

There is no author-declarable port, side, or index any more — the language
carries no per-endpoint attachment metadata at all, deliberately mirroring
how ELK's own edge model works (`{ sources: [id], targets: [id] }` is all ELK
ever takes; it decides the rest itself). The renderer/router always picks
which side of each box a connection leaves from, automatically, from the two
boxes' geometry: whichever side most directly faces the other endpoint (see
`src/ports.js`).

This followed directly from dropping the old nested-area stability
contract's positional guarantees (§12): once a box is no longer guaranteed to
sit in the same place across renders, an author-declared "leaves from the
3rd slot on the left side" anchor is meaningless — only the router, deciding
at render time from the boxes' actual final positions, can pick a sensible
attachment point.

### 6b. Connecting to whole areas

An area's `frame` may declare its own `id` (defaults to `area:<path>`, e.g.
`area:dm/modulith`, if omitted). This lets a connection attach to an area's
outer boundary — e.g. an arrow crossing into a VPC or subnet border — rather
than to one specific element inside it:

```jsonc
{ "frame": { "id": "vpc", "kind": "outline", "label": "VPC" } }
```

Frame ids share the same global uniqueness space as element ids.

## 7. Top-level document shape (v1)

```jsonc
{
  "dialect": "kaavando-dsl-architecture",
  "version": 1,
  "title": "…",
  "canvas": { "width": 1600, "height": 900 },
  "area": { /* root area: split or leaf */ },
  "overlays": [ { "id": "refs", "elements": [ /* badges */ ] } ],
  "connections": [ /* v0 connection objects */ ]
}
```

v0 documents (top-level `grid` + `layers`) remain loadable during the
transition; a converter wraps them as a single root leaf area.

## 8. Worked example (VR/DM reference diagram, partitioning per Image 5)

```jsonc
{
  "version": 1,
  "canvas": { "width": 1600, "height": 830 },
  "area": {
    "columns": ["230", "8fr", "3fr"],
    "rows": ["1fr"],
    "gap": 10,
    "map": [["actors", "dm", "external"]],
    "areas": {
      "actors":   { "content": { "layout": "grid", "grid": { "columns": 2, "rows": 6 }, "elements": [ /* … */ ] } },
      "dm": {
        "frame": { "kind": "outline", "label": "DM" },
        "columns": ["1fr", "1fr"],
        "rows": ["1fr"],
        "map": [["modulith", "integrations"]],
        "areas": {
          "modulith":     { "frame": { "kind": "container", "label": "Disruptions modulith" },
                            "content": { "layout": "grid", "grid": { "columns": 4, "rows": 12 }, "elements": [ /* … */ ] } },
          "integrations": { "content": { "layout": "grid", "grid": { "columns": 6, "rows": 12 }, "elements": [ /* … */ ] } }
        }
      },
      "external": { "content": { "layout": "grid", "grid": { "columns": 2, "rows": 12 }, "elements": [ /* … */ ] } }
    }
  },
  "connections": [ /* … */ ]
}
```

Three levels: root → `dm` → `modulith`. Adding a new external system is an
edit inside `external` only; adding a whole new column of systems is one new
track + map name at the root, leaving `actors` and `dm` definitions untouched.

## 9. Rendering mapping (SVG and HTML Canvas)

The core must not render directly: it resolves the model into a **display
list** (a tree of absolute boxes, z-ordered shapes, text runs and paths).
Backends are thin painters over that list. This keeps SVG (DOM in browser,
string in Node) and Canvas backends equivalent, and gives the editor free
hit-testing from the same resolved box tree.

| Our concept | SVG | Canvas |
|---|---|---|
| Layer | Sibling `<g data-layer>` in paint order (SVG has **no** real layer element or z-index; document order *is* z-order) | One stacked `<canvas>` per layer, or ordered paint passes |
| Nested area | Nested `<svg x y width height viewBox>` — establishes a local coordinate system and clips by default | `ctx.save()` + `translate()` + `rect()/clip()` per area |
| Element | `<g data-element-id>` (free DOM hit-testing for the editor) | Painted shapes + own hit-testing against the resolved box tree |
| Connection (incl. cross-area) | Dedicated top-level `<g data-layer="connections">` in **root coordinates** — never inside a nested `<svg>`, whose clipping would cut any path crossing the area boundary | Dedicated layer/pass in root coordinates, painted after all area clips are restored |
| Badge overlay | Last top-level `<g>` | Topmost canvas/pass |
| Icons/templates | `<defs>`/`<symbol>` + `<use>` | Pre-rendered offscreen sprites |

Notes:
- **SVG layers**: editor "layers" (Inkscape etc.) are just `<g>` groups with
  vendor attributes; CSS `z-index` does not apply inside SVG. Reordering a
  layer = reordering siblings.
- **Nested `<svg>` is the 1:1 area container**: local coordinates mean leaf
  content renders in its own units regardless of where the area sits, which
  is exactly the stability contract; default `overflow: hidden` enforces the
  area boundary visually.
- **Canvas trade-offs**: no retained scene graph — grouping, z-order and
  hit-testing are ours to implement; needs `devicePixelRatio` handling; text
  via `measureText`; export is raster. Per-layer canvases let one layer (or
  one area's dirty rect) repaint without touching others.
- **Cross-area connections**: the layout core resolves every box (and thus
  every port) to absolute root coordinates in the display list; nested-`<svg>`
  local coordinates are a rendering convenience for *area content only*.
  Connections therefore route in one flat root coordinate space regardless of
  how deeply their endpoints nest. If some arrows must render *under* certain
  elements, use multiple connection layers at different paint positions.
- **Anchoring is a model concept, not an SVG concept**: static SVG has no
  live connector semantics at all — an arrow never follows a moved box in an
  SVG editor regardless of grouping or layering, so putting connections on
  their own layer costs nothing. Arrows stay attached to ports because the
  JSON model is the source of truth and the renderer recomputes paths from
  resolved port positions; the exported SVG is a build artifact. (Possible
  future export flavor: Inkscape's `inkscape:connection-start/-end`
  attributes or draw.io XML for editor-native connectors.)
- **Priority**: SVG is the primary backend (crisp vector export, Node string
  output, accessibility, DOM events for the editor). Canvas is a later,
  optional backend enabled by the display-list architecture.

## 10. Resolved questions (2026-08-06)

- **Per-area padding & frame titles**: yes — every area may declare its own
  `padding`, and a labeled frame's title bar reserves space. Folded into §5.
- **Map spans**: repetition-only for now; revisit exploratively once real
  diagram content exercises large maps.
- **Overflow**: `overflow: "error" | "warn"` option now, `"collapse"` (content
  replaced by a "…" placeholder — potential zoom/level-of-detail feature)
  later. Folded into §5.

## 11. Open questions

- How do connections that cross area boundaries interact with future per-area
  auto-layout? (Does the engine, e.g. ELK/Graphviz, receive inter-area edges
  as constraints/hints for port-side selection, or ignore them?)

## 12. Partitions (experimental — ELK-comparison only, not the main pipeline)

A **partition** is a flat, non-overlapping named rectangle, declared
top-level and entirely separate from the area tree (§2–§5):

```jsonc
{
  "partitions": [
    { "id": "left", "box": { "x": 0, "y": 0, "width": 400, "height": 600 }, "label": "Left group" },
    { "id": "right", "box": { "x": 420, "y": 0, "width": 400, "height": 600 } }
  ]
}
```

Any leaf element may optionally carry `"partition": "left"`, tagging it as
belonging to that rectangle. This exists for one purpose: `kaavando`'s ELK
comparison tooling (`renderElkPartitionedComparisonDiagram`, see
docs/ROADMAP.md's "Partitioned ELK experiment") uses it to test a
deliberately weaker constraint than the area tree's stability contract
(§3) — instead of *"this element's pixel position never moves"*, only
*"this element ends up somewhere inside its partition's rectangle, and
never inside another partition's rectangle"*. A document with no
partitions, or with elements that reference none, is unaffected — this is
additive metadata, not a replacement for `area`/`map`/`columns`/`rows`,
which remain the only way to actually *position* anything. `resolveDocument`
still computes every element's real, deterministic pixel position exactly
as before (§3's arithmetic is unconditional); a partitioned ELK render
discards and recomputes those positions for tagged elements only, exactly
like the (non-experimental) `elk-flat`/`elk-hierarchy` comparison tabs
already discard them entirely.

Rules, enforced by `resolveDocument`:
- Partition ids are unique; each `box` must lie within the canvas.
- **Partitions must never overlap** (touching edges are fine — that's how
  adjacent regions tile the canvas). The simplest possible case, one
  partition covering the whole canvas, is equivalent to no partitions at
  all (every element behaves as untagged/unconstrained).
- Partitions are **flat, never nested** — there is no partition tree, and
  no requirement that a document's partitions tile 100% of the canvas.
  An element's `partition` (if any) must reference a declared id.
