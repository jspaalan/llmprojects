# Kaavando (jsviz) — Vision & Roadmap

**Kaavando** is the tool/library suite as a whole (counterpart of Graphviz
or Mermaid); **Kaavandinho** is the diagram-as-code language itself
(counterpart of DOT, or HCL for Terraform). See `docs/SPEC.md`. `jsviz`
remains the repo working name.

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

## Phases

### Phase 0 — Docs & tests (foundation)
- README + `docs/SPEC.md` documenting the current JSON language (v0).
- `docs/AUTHORING.md` — the RAG-injectable guide teaching LLM agents to write
  diagrams in our language (kept in lockstep with SPEC from day one).
- `node --test` suite for model validation and layout math (pure logic, no DOM).

### Phase 1 — Language v1: areas & non-uniform tracks
- Track lists (`fr`/px) for any grid.
- First-class named areas (grid-template-areas-like); elements address
  `area + local grid position`.
- ≥3 nesting levels (recursive resolution already exists — keep it).
- Acid test: reproduce the VR/DM reference diagram, then produce its "edited"
  variant and verify untouched areas render pixel-identically.

### Phase 2 — Isomorphic core + CLI
- Split pure core from the browser shell; SVG as string generation.
- CLI: `kaavando render aws.kaavandinho.json`, `kaavando validate …`,
  `kaavando export …` (file convention `.kaavandinho.json`, see SPEC).

### Phase 3 — Ports & relative routing
- **Done**: per-side, explicitly-declared port counts (never inferred from
  usage — stability applies to ports as it does to areas), 1-based indexed
  addressing, even distribution, 4 fixed corner anchors, area frames
  addressable as connection endpoints (`frame.id`, `frame.ports`). See SPEC
  §6a/§6b, `src/ports.js`.
- **Deferred**: mid-path waypoints are still absolute canvas px (SPEC §6);
  making them relative to elements/areas remains open, lower priority now
  that ports solve the concrete "many arrows on one side" case.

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

### Later
- Own positioning algorithms (replacing/augmenting Graphviz).
- Automatic obstacle-avoiding edge routing.
- Real icon libraries (AWS Architecture Icons, Azure).
