# Kaavando — Vision & Roadmap

**Kaavando** is the tool/publisher as a whole (counterpart of Graphviz
or Mermaid); **`kaavando-dsl-architecture`** is this package's own diagram-as-code
language, one dialect among the growing catalog Kaavando supports (counterpart of
DOT, or HCL for Terraform). See `docs/SPEC.md`. This directory's own path on disk
is still a working name, pending an eventual split into its own repo.

## Vision

A diagrams-as-code system for architecture diagrams that no existing tool
(Graphviz, Mermaid, PlantUML, D3) supports well:

1. **Nested areas** (the project's core new concept — see `docs/SPEC.md`): a
   rectangular canvas is recursively partitioned into named *areas*
   (non-uniform tracks, CSS-grid style). Elements are placed *inside* leaf
   areas by a local layout engine. At least 3 nesting levels supported.
   Graphviz's `rank`/`rankdir` are only weak precursors of this; we make it
   first-class. The original v0 uniform grid is **frozen** — it remains the
   leaf-area content mechanism but is not developed further for now.
2. **Edit stability**: adding/removing/editing elements inside one area must
   not disturb the layout of other areas. This mirrors how a human edits a
   diagram: allocate an area, keep everything else visually where it was.
3. **Layers**: e.g. numbered reference badges drawn on a layer above the
   diagram, anchored to element corners.
4. **Two first-class users, from the start:**
   - **LLM agent** — builds diagrams via an MCP/function-call toolset that
     exposes the schema, validation and rendering.
   - **Human** — browser editor: pick an area-partitioning *template* or draw
     areas with the mouse; export as our schema language; later grab areas
     of an existing diagram and add/resize/delete them, with contents
     re-laid-out automatically.
5. **Milestone strategy for element positioning inside areas**: first
   delegate intra-area node positioning to existing engines (Graphviz dot
   via WASM), one engine invocation per leaf area. Decide afterwards whether
   to implement our own optimized positioning algorithms.

## Key design decisions

- **Areas are never algorithmically positioned**: area places/sizes are exact
  in the diagram-as-code source and stay stable; layout algorithms operate
  only *inside* areas. (Unlike Graphviz rank/clusters, which the algorithm
  moves.) Combined with: the language never asks for pixel positions of
  elements — algorithms place content within the stable frames.
- **LLM-first language design**: the diagram-as-code language is designed for
  LLM agents as its only authoring audience — when LLM-ergonomics and
  human-ergonomics conflict, LLM wins. The language must be teachable via
  RAG-injected context (it will never be in training corpora), so a dedicated
  authoring guide `docs/AUTHORING.md` is a first-class deliverable,
  complementing (not replaced by) MCP tooling. Humans author via the editor,
  not by hand-writing the language.

- **Track sizing**: CSS-grid-style track lists (e.g. `"columns": ["2fr", "6fr", "3fr"]`,
  px and fr; `auto` later). Chosen because: interactive area resizing =
  adjusting track sizes; partitioning templates = predefined track/area sets;
  named areas give edit stability.
- **Stability mechanism**: elements belong to *named areas*; coordinates are
  local to the area's inner grid. Area definitions and area contents are
  independently editable.
- **Ports**: each element side carries an arbitrary, declarable number of
  numbered ports, distributed evenly along the side length; corners are also
  anchors. Connections and waypoints reference elements/ports, never absolute
  root-grid coordinates (current waypoints are brittle and will be replaced).
- **Isomorphic core**: model/layout/routing/SVG generation must run in both
  Node (CLI, MCP server) and the browser (viewer/editor) from one codebase.
- **Icons**: placeholders for now; real icon sets (AWS/Azure) designed later.

## Positioning & routing strategy (decided 2026-08-06)

**Outsource first, build later.** Element positioning inside leaf areas and
(eventually) edge routing are deep, well-researched fields (Sugiyama layered
layout, topology-shape-metrics orthogonal layout, constraint-based layout,
obstacle-avoiding connector routing). We deliberately stay out of implementing
these as long as possible and integrate existing engines per leaf area. Our
novel contribution — nested areas — is orthogonal to them and composes with
any of them. We revisit build-vs-reuse only after the engine-in-an-area
milestone shows where existing engines fall short.

Candidate engines to evaluate (in priority order):

1. **elkjs** (Eclipse Layout Kernel for JS) — primary candidate. Actively
   maintained (1M+ weekly npm downloads, "high-impact package" 2026), runs in
   browser + Node. ELK Layered is Sugiyama-based and natively supports the
   three things our spec needs: **ports** (explicit attachment points with
   constraints), **hierarchical/compound nodes**, and **orthogonal or spline
   edge routing**; 140+ layout options. Caveat: GWT-transpiled from Java
   (bundle size, debuggability).
2. **Graphviz dot via WASM** (@hpcc-js/wasm) — mature, excellent splines;
   weaker port/compound semantics (clusters, portPos only).
3. **dagre** — what Mermaid historically uses; simple but semi-unmaintained,
   no real port support. Reference point, not a target.
4. **WebCola / Adaptagrams (libavoid, HOLA)** — constraint-based layout and
   the state of the art in interactive obstacle-avoiding orthogonal routing;
   relevant later for the editor and for our own routing phase.

### ELK fork evaluation (2026-08-10): not pursued

Evaluated forking ELK's Java source to add "nested area" as a hard
constraint on node placement (areas processed deepest-first, bottom-up,
each an independent ELK layout run — see docs/ROUTING.md for the routing
half of this question). Findings from reading ELK's actual source
(`org.eclipse.elk.core.RecursiveGraphLayoutEngine`), not just its docs:

- The leaf-first, bottom-up recursive traversal this idea needs **already
  exists** (`HierarchyHandling.SEPARATE_CHILDREN` = an independent layout
  run per compound node, exactly "per nested-area, use ELK to position
  nodes inside area"). No forking needed for that part.
- Default hierarchy sizing runs the wrong direction for us though: content
  determines container size, not (as kaavando-dsl-architecture needs) the reverse. ELK
  does have a "Topdown Layout" mode built for exactly that reverse
  direction, but it's implemented for exactly one minor algorithm
  (`org.eclipse.elk.alg.topdownpacking`), **not** `layered` — the one we'd
  actually want (ports, hierarchy, orthogonal routing).
- The smallest real fork, if we wanted ELK itself to enforce a fixed area
  size on `layered`, would be implementing its existing
  `ITopdownLayoutProvider` interface for that algorithm — filling a seam
  that already exists, not inventing new plumbing as first imagined.
- Not pursued regardless: `elkjs` isn't hand-written JS, it's GWT-compiled
  from the Java source (confirmed via elkjs's own build docs — a Gradle+GWT
  toolchain, a co-located checkout of `eclipse/elk`, and the library's own
  README citing real transpilation-related bug reports). Forking would mean
  permanently maintaining two repos in lockstep against upstream, not a
  patch.
- **Recommended alternative, needing no fork at all**: call `elk.layout()`
  per leaf-area's node subgraph as a plain, independent request (bottom-up
  ordering falls out of normal recursion when areas nest, no ELK-internal
  change needed), place its result inside the area's already-fixed box, and
  handle any size mismatch with the overflow warn/error mechanism SPEC.md
  already has for tracks — no scaling or distortion required.
- A flat (no-areas) elkjs-driven layout+routing comparison, for exactly this
  kind of "what would ELK do here" question, now exists as a tab in the
  browser demo (`src/elkLayout.js`; see docs/ROUTING.md).

**Sibling order gap, tested (2026-08-10)**: `layoutWithElkHierarchy` gives
ELK real containment (via `HierarchyHandling.INCLUDE_CHILDREN`) but no
signal for a compound node's children's relative *order* — no edge connects
sibling areas, so ELK has nothing to place them by. Hypothesis tested: does
expressing a layout as nothing but a chain of 2-child splits (so every
sibling pair is a strict "first, second", not an unordered N-way set) let
kaavando-dsl-architecture's own `map`/`columns`/`rows` order come through unmodified?
See `examples/comparison-suite/02-quadrant-deep-nesting.kaavando.json`
and its tests in `test/comparison-suite.test.js`. Result, confirmed by
automated SVG-position parsing, not eyeballing:
- Left/right order **is** preserved at every level purely from the 2-child
  nesting (side left of quadWrap, leftCol left of rightCol, area 2 right of
  area 1, area 4 right of area 3) — the hypothesis helps here.
- Top/bottom order is **not** preserved even for the simplest possible
  single 2-child vertical split. Root cause: two children with no edge
  between them are, to ELK, two disconnected components; ELK arranges
  disconnected components with its own component-packing heuristic, which
  does not read `elk.direction` or nesting depth as "stack these
  vertically" the way a connected chain would.
- Conclusion: deeper nesting narrows the gap (recovers left/right ordering)
  but does not close it (does not recover top/bottom ordering) — not a
  reliable substitute for actually forwarding `map` order into ELK's graph,
  which remains unimplemented and, per the recommended alternative above,
  probably not worth implementing given ELK isn't used for real routing.

### Partitioned ELK experiment (2026-08-10)

A deliberately different relaxation from the sibling-order work above,
proposed to test what changes if node position *stability* (§3's contract)
is given up entirely rather than partially. Constraints, as specified:
the whole canvas is always a rectangle; it is always divided into
partitions (the trivial case being one partition = the whole canvas,
identical to plain unconstrained ELK); partitions never overlap; an
element may belong to one partition or none; and there is no nesting
concept for partitions at all (unlike areas, a flat set only). See
docs/SPEC.md §12 for the language addition this needed (`partitions` +
per-element `partition`) and `layoutWithElkPartitions`
(src/elkLayout.js) / `renderElkPartitionedComparisonDiagram`
(src/renderer.js) for the implementation, and
`examples/elk-partitions-demo.kaavando.json` / `test/elk-
partitions.test.js` for the fixture and automated verification (SVG-
parsed, not eyeballed, per this project's standing rule).

**Mechanism, and why it needed no ELK fork**: giving ELK a genuine "keep
this node inside this rectangle, and only this rectangle" constraint is a
real 2D placement problem ELK has no built-in support for (`elk.
partitioning` is a 1D *ordering* constraint - columns/layers - not
arbitrary rectangles). Solved without touching ELK's internals by turning
the constraint into a boundary instead of a rule ELK has to satisfy: run
one independent, ordinary `elk.layout()` call per partition, over only the
elements tagged with it, then fit (scale down only if needed, never
distort aspect) that self-contained result into the partition's actual
box. "Never ends up in another partition" is then true by construction -
each partition's layout literally cannot see any other partition's
elements to begin with.

**Why libavoid, not ELK, for the actual edge routing** — a fair question
since ELK does have its own orthogonal edge router (already used by
`layoutWithElk`/`layoutWithElkHierarchy`), so a *pure* ELK mode (both
layout and routing) is possible and would be simpler. Not used here,
deliberately: ELK's routing quality was the original, specific reason
libavoid was adopted at all (see "Why libavoid-js and not ELK" in docs/
ROUTING.md) - reintroducing it here would confound the one thing this
experiment is actually testing (does relaxing position stability improve
ELK's node *arrangement*) with a second, already-answered question (is
ELK's own routing good enough). Once each partition's ELK layout fixes
every node's final position, routing becomes exactly the problem
avoidRouting.js already solves well (see the two real bugs found and
fixed this session) - reusing it isolates the variable under test instead
of re-litigating a settled one. A pure-ELK-routing variant would be cheap
to add later if the comparison itself becomes interesting.

**Result on `examples/elk-partitions-demo.kaavando.json`** (a two-
partition split of the same canonical-chain topology used for the routing
bug-fixes above, plus one deliberately untagged element): every tagged
element stayed inside its own partition and never entered the other's,
libavoid produced zero obstacle-crossing connections including the one
edge crossing between partitions, and the untagged element kept its
normal kaavando-dsl-architecture position unchanged, all confirmed by automated SVG
parsing. Not yet tested against real complex import data (this session's
own lesson about trivial fixtures hiding bugs applies here too) or
against a case with many more elements per partition, where ELK's within-
partition arrangement choices (and how much it deviates visually from the
author's intent) matter more.

**Follow-on: ports/anchors removed from the whole language (2026-08-10)**.
Once position stability stopped being guaranteed under this experiment, an
author-declared anchor (which side/slot of a box a connection leaves from)
became meaningless — the router only knows the box's real position at
render time, so it, not the document, has to pick the attachment point.
Applied across the *entire* language, not just this experimental track,
since the same argument holds for the stable nested-area+libavoid pipeline
too (a box's position is stable across renders of the *same* document, but
ports/index addressing was never actually needed to make that work — it was
authoring machinery for spacing multiple connections on one side, now
replaced by automatic side-picking; see SPEC.md §6a). `src/ports.js`
replaced its `validatePortsDeclaration`/`portPoint`/index-slot machinery
with `pickSide`/`sidePoint`/`autoAnchor` (nearest-facing-side heuristic from
box-center vectors); `connections` now only ever carry `{element}`, no
`port`/`index`; `ports`/`index` fields were stripped from all example
fixtures.
- README + `docs/SPEC.md` documenting the current JSON language (v0).
- `docs/AUTHORING.md` — the RAG-injectable guide teaching LLM agents to write
  diagrams in our language (kept in lockstep with SPEC from day one).
- `node --test` suite for model validation and layout math (pure logic, no DOM).

### Routing quality, round 2 (2026-08-11)

Prompted by visually inspecting `examples/aws-reference.kaavando.json`
again after the port-removal work above, once real (non-toy) data made the
remaining rough edges obvious:

- **Sliding anchors** (done): `autoAnchor` (`src/ports.js`) no longer always
  attaches at a side's exact midpoint - it slides toward whichever point on
  that side is closest to the other endpoint (clamped away from the
  corners), removing pointless doglegs down to a fixed midpoint. See
  docs/ROUTING.md.
- **`shapeBufferDistance` clearance** (done): a small (2px) libavoid routing
  parameter so routes visibly clear obstacles instead of running flush along
  their boundary. Kept deliberately small - testing found a larger, more
  "generous-looking" value (6-8px) makes tightly-packed real corridors
  geometrically infeasible, and libavoid fails *silently* in that case,
  falling back to a straight line through every obstacle in between (worse
  than the hugging it was meant to fix). See docs/ROUTING.md.
- **Crossing bridges** (done): a small hop where two unrelated connections'
  routes cross, so a crossing is never mistaken for a junction. See
  docs/ROUTING.md's "Crossing bridges".
- **Corridor widening** (done): even with the above, connections that all
  happen to pass through the same gap between areas were still competing
  for space independently of each other - libavoid found each one a locally
  valid route, but the *set* of routes through a shared gap wasn't jointly
  planned, so they could still bunch up messily. Fixed by leaning entirely
  on an already-true structural fact instead of inventing new machinery:
  because kaavando-dsl-architecture's areas are always non-overlapping, the gap between
  sibling areas is *already* a guaranteed node-free corridor -
  `src/corridors.js` just widens it, on demand, when several connections
  need to share it, as a post-processing pass over already-resolved
  geometry (an "insert a column/row" transform - no existing area's own
  declared size is ever changed, only its position, or - for an ancestor
  area containing the widened gap - its size grown to keep containing its
  now-more-spread-out children). `canvas.width`/`height` become a *minimum*
  size, not an exact one, once widening actually happens - agreed
  explicitly with the user (2026-08-11) as an acceptable semantic change.
  **v1 scope: direct sibling-area boundaries only** (e.g. two areas
  side-by-side in the same split, like the AWS example's AZ1|AZ2); deeper/
  multi-hop corridors are deferred until real data needs them, and a
  layer-aware "global" corridor (the union of every layer's own corridors -
  layers deliberately allow visual overlap between themselves while keeping
  non-overlap *within* each one, which complicates this) is deferred too.
  See docs/ROUTING.md's "Corridor widening" for the implementation.
- **Track assignment within a corridor** (done): widening makes room for
  several connections to share a corridor cleanly, but doesn't by itself
  order them within it. `assignCorridorTracks` (`src/corridors.js`) sorts
  a corridor's connections by their endpoints' actual position (not
  declaration order - a regression test specifically declares two
  connections in a "crossing" order and checks the assigned tracks still
  come out uncrossed) and spreads them evenly across the corridor's length,
  then hands each one its track as a `Checkpoint` to libavoid via
  `ConnRef.setRoutingCheckpoints(...)` (already-available, previously
  unused API) - libavoid still owns the actual fine-grained obstacle
  avoidance and nudging around the assigned track. No bespoke MIP/CP-SAT
  solver was needed for this, per the original plan - libavoid's own A* +
  nudging carried the rest once the topological choice (which corridor,
  which track within it) was decided for it. See docs/ROUTING.md's
  "Track assignment" for the implementation.

### Phase 1 — Language v1: areas & non-uniform tracks
- Track lists (`fr`/px) for any grid.
- First-class named areas (grid-template-areas-like); elements address
  `area + local grid position`.
- ≥3 nesting levels (recursive resolution already exists — keep it).
- Acid test: reproduce the VR/DM reference diagram, then produce its "edited"
  variant and verify untouched areas render pixel-identically.

### Phase 2 — Isomorphic core + CLI
- Split pure core from the browser shell; SVG as string generation.
- CLI: `kaavando render aws.kaavando.json`, `kaavando validate …`,
  `kaavando export …` (file convention `.kaavando.json`, see SPEC).

### Phase 3 — Ports & relative routing
- **Superseded (2026-08-10)**: originally shipped per-side, explicitly-
  declared port counts, 1-based indexed addressing, even distribution, and 4
  fixed corner anchors. Removed language-wide once the "Partitioned ELK
  experiment" below made position stability no longer guaranteed in general
  — see that section's "Follow-on" note. Anchor sides are now always
  auto-picked (`src/ports.js`'s `pickSide`/`autoAnchor`); area frames remain
  addressable as connection endpoints via `frame.id` (SPEC §6b), just without
  `frame.ports`.
- **Deferred**: mid-path waypoints are still absolute canvas px (SPEC §6);
  making them relative to elements/areas remains open.

### Phase 3.5 — Import from draw.io / LeanIX (done, 2026-08-09)
- `src/importers/xml.js` — dependency-free isomorphic XML parser.
- `src/importers/drawio.js` — port of the standalone `VR-Suunta/leanix-parser`
  tool: parses uncompressed mxGraph/draw.io XML (LeanIX exports are the same
  format plus `<object factSheetType=...>` wrappers) into nodes (absolute
  bounds, containment) + edges (direction, labels, cardinality).
- `src/importers/toArchitectureDsl.js` — recursive coordinate-compression
  converter: each containment level's children are snapped onto a grid via
  their own edges, becoming nested split areas; a child whose bounds don't
  align to a clean, non-overlapping cell (overlap, off-grid placement) is
  demoted — together with its own descendants — to a free-floating overlay
  element rather than dropped or forced into a broken layout. See
  `docs/IMPORT.md` for the full mapping and its known fidelity trade-offs.
- Language extension: `overlays[].elements` now accepts any element KIND with
  an absolute `box` (canvas px), not just badges — the general mechanism this
  importer relies on for demoted content, also usable directly by authors.
- `kaavando import file.xml [-o out.kaavando.json]` CLI subcommand; browser
  upload UI in `index.html`/`app.js`.
- Validated against both a hand-built fixture (`fixtures/sample.drawio.xml`,
  exercising real containment, an overlap-conflict pair, dashed/undirected/
  labelled edges) and a real production LeanIX export (133 nodes, 72 edges) —
  per the AGENTS.md testing lesson, complex real data surfaced things the
  small fixture didn't (e.g. long labels overflowing their box, which is a
  pre-existing renderer limitation, not specific to import).
- Known limitations (see docs/IMPORT.md): kind mapping is coarse beyond
  `node`/`container`/`outline`/`text`, ports are single-slot per side (no
  fan-out spacing yet), compressed connections are approximate for shapes at
  odd angles - not pixel-fidelity by design (explicit user direction: small
  visual differences are acceptable, structural completeness is not).
- Follow-up (done, 2026-08-09), prompted by comparing a real LeanIX export's
  own SVG rendering against Kaavando's output — useful for spotting content
  gaps, not for pixel diffing (the two layout models are fundamentally
  different by design):
  - **`text` kind** (SPEC.md §4): a first-class plain caption with no box,
    fill or stroke ever drawn (no style override needed/possible), left-
    aligned by default. Previously this could only be faked via `shape` +
    `fill:none`/`stroke:none`; draw.io's borderless annotation cells now map
    to it directly.
  - **Row-height auto-growth**: `toArchitectureDsl.js` measures each leaf's
    required height bottom-up (sharing the renderer's own wrap estimate via
    `src/textMetrics.js`, so the two never disagree) and grows the *row* a
    tall child sits in — never just one cell, which would overlap the row
    below — cascading up through every ancestor to the canvas itself if
    needed. Column widths are not grown (deliberately scoped smaller; would
    need renegotiating widths across column-spanning children).
  - **Label-color contrast**: a custom `fill` (carried over from an imported
    diagram) can be light, but the built-in default label colors are tuned
    for this app's own dark card fills. `renderer.js` now picks a readable
    default (dark-on-light vs. light-on-dark) from the fill's luminance
    whenever `style.labelColor` isn't set explicitly.
  - **Port-direction routing stubs** (`src/router.js`, see `docs/ROUTING.md`):
    a connection leaving a declared port side no longer jogs sideways along
    its own box's edge before turning — it exits perpendicular first, like
    any competent diagramming tool. Evaluated and declined using Eclipse
    ELK for this — full auto-layout would let it also decide port
    *placement*, which conflicts with the stability contract ports exist to
    provide, and direct experiment confirmed its "interactive" position
    hints don't actually hold positions fixed. Superseded by real obstacle
    avoidance below; kept as the fallback when that's unavailable.
  - **Obstacle-avoiding routing via libavoid-js** (done, 2026-08-10; see
    `docs/ROUTING.md`): one global `Router` per render, every real element
    a fixed obstacle, area frames excluded (confirmed by experiment to need
    no bespoke boundary-crossing-point algorithm — a cross-area connection's
    crossing point just falls out of the same global search). Chosen over
    ELK because ELK is a layout engine (decides positions), while libavoid's
    purpose is routing between *fixed* shapes — validated empirically both
    ways before committing. LGPL-2.1; core algorithm is published, openly
    available research (Wybrow/Marriott/Stuckey, Graph Drawing 2009), so the
    dependency risk is bounded engineering time, not an unreproducible
    research result, if it ever needs replacing.

- **Standalone (file://) build** (done, 2026-08-09): `standalone.html` +
  generated `dist/app.bundle.js` (via `tools/build-bundle.js`, `npm run
  build:bundle`) let the demo — including the import feature above — run
  from a plain double-clicked file, no server. See `docs/STANDALONE.md`.

### Phase 4 — MCP server for LLM agents
- Tools: `get_schema`, `validate_diagram`, `render_diagram` (+ iterate loop).

### Phase 5 — Layout-engine-in-an-area milestone
- Per-area `"layout": "auto"`: run an external engine to position that
  area's elements inside its box; map results back to our coordinates.
- Evaluate **elkjs first** (ports + hierarchy + orthogonal routing match our
  spec), Graphviz dot (WASM) as comparison — see "Positioning & routing
  strategy" above. Then decide whether to build our own algorithms.

### Phase 6 — Interactive editor
- Area partitioning templates; mouse-drawn areas; select/resize/delete
  areas with automatic re-layout of contents; export to schema JSON.
- Candidate for interactive constraint solving during drag/resize (moving
  things as little as possible while keeping non-overlap etc., explicitly
  user-initiated - not automatic reflow, so it doesn't conflict with the
  stability contract): Adaptagrams' **libvpsc** (separation-constraint
  quadratic solver) and **libcola** (force-directed + separation
  constraints; **libtopology** extends it to preserve existing edge
  crossings/topology while adjusting positions). Not evaluated yet - noted
  here (2026-08-09) so the idea isn't lost before this phase starts.

### Later
- Own positioning algorithms (replacing/augmenting Graphviz).
- Real icon libraries (AWS Architecture Icons, Azure).
