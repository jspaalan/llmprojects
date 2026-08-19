# Kaavando — architecture decisions

This document records deliberate architecture decisions for the system as a whole — the
umbrella (Kaavando), its dialects, and `kaavando-components/` — with the reasoning behind
each, not just the outcome. Write a new dated section here when a decision is made that a
future agent (or the designer) would otherwise have to re-derive from scattered code
comments. Keep entries concrete: cite real files/functions, not abstractions.

## 1. Kaavando, dialects, and kaavando-components (2026-08-19)

**Kaavando** is the umbrella brand for the whole system — the counterpart of Graphviz or
Mermaid, not one language they happen to ship. A **dialect** is one narrow, purpose-built
diagram DSL Kaavando supports (`kaavando-dsl-architecture`, `era-dataflow`,
`paired-partition-map`, `domain-slices`, ...) — per `dialect-catalog/doc/spec/
llm_generated_diagram_dsl_system_brief.md`'s own thesis, many narrow, LLM-selected dialects
beat one general-purpose language, because specificity is a strong visual prior an LLM
author can lean on. **`kaavando-components/`** is the dialect-agnostic building-block layer
(`text-area.ts`, `text-layout.ts`, `icon-label-block.ts`, `presentation.ts`, `legend.ts`,
`embed-font.ts`, `suggest.ts`, `diagnostics.ts`) any dialect composes from — a repo-root
sibling of every dialect's own package, not owned by any one of them.

## 2. The component boundary: schema authority, geometry, and rendering are three
   separate things (2026-08-19)

Prompted by a direct question: if a dialect's content schema had an explicit
`{ type: "textarea", version: "0.7.0", ... }` node, would instantiating it delegate
*rendering* to that component — the way a Swing or React component's own instantiation
delegates its own paint/render step? **No, not with this codebase's own design** — and the
"no" is deliberate, not an oversight. Three layers, each a different kind of delegation:

1. **Content/schema authority** — what a dialect's content JSON exposes to an author.
   Dialects deliberately HIDE which internal component handles a field. era-dataflow's
   `flow.messageType` is just a `string` to the author (`schemas/content.schema.json`); the
   fact that `layout.ts` internally measures it via `kaavando-components/text-area.ts` is an
   implementation detail the schema never surfaces. **This information-hiding is the correct
   default**, confirmed directly: a dialect's own schema is the one place an author-facing
   vocabulary lives, and that vocabulary should stay as narrow as the dialect's own visual
   grammar needs — not shaped by which shared component happens to implement it today.

   A *content-facing* component schema (the `{ type: "textarea", version, ... }` idea) is a
   real, useful pattern for a different, narrower situation: a component whose own
   configurable surface (not just raw text) needs authoring — e.g. the `shortText`/
   `hoverText` fields floated for a future TextArea extension, where a dialect might expose
   the full component API, default some of it, or facade/narrow it (the OpenAPI-style "full
   spec vs. a client's own restricted view" analogy). **Deferred deliberately** — design it
   for real once that extension is actually being built, not speculatively now.

2. **Geometry/measurement — genuinely delegated today.** `resolveTextArea(text, fontSize,
   box)` (`kaavando-components/text-area.ts`) returns `{ kind, lines, width, height }` —
   real computed geometry, not something the calling dialect re-derives. Same for
   `resolveIconLabelBlock()` (`icon-label-block.ts`) returning an `IconLabelBlockLayout` of
   x/y/width/height numbers. A dialect's own `layout.ts` calls these and trusts the numbers
   outright. This is real, working delegation — just not of rendering.

3. **Markup/rendering — NOT automatically delegated, by design, for most components.**
   `IconLabelBlockLayout`'s own doc comment says it outright: *"a caller draws it exactly as
   given."* `resolveTextArea()` never returns an SVG string. Turning geometry into actual
   `<tspan>`/`<text>` markup is each dialect's OWN `render-svg.ts`'s job — deliberately, so
   that dialect stays the sole, closed author of its own `SVG-CONTRACT.md` output subset
   (paired-partition-map's `svg-observer.ts` exists specifically to verify that closed
   subset; a component silently injecting markup a dialect's own SVG-CONTRACT never
   documented would defeat that). This is the real reason Kaavando's components are
   *unlike* a Swing/React widget tree, where instantiating a component always delegates its
   own paint step: here, "what can appear in the output" is a per-dialect contract the
   dialect itself must keep closed and auditable, not something a shared component should
   own on every dialect's behalf.

   **Not an absolute rule, though** — two components already cross this line, on purpose,
   because it was clearly justified for them specifically: `renderLegend()`
   (`kaavando-components/legend.ts`) returns `{ height, svg }`, real markup, not just
   geometry; `interFontFaceStyleTag()` (`embed-font.ts`) returns a complete `<style>` block.
   Both are "print exactly this, always" outputs with no dialect-specific styling decision
   left to make — that's what made self-rendering safe for them.

   **A real, already-proven case for extending this list**: both `era-dataflow/src/
   render-svg.ts` and `paired-partition-map/src/render-svg.ts` independently hand-roll a
   `tspans()`-shaped function — "take a wrapped-lines array plus an x/y/fontSize, emit one
   `<tspan>` per line." Found by direct comparison, 2026-08-19. This is the same "component
   reinvented per dialect" pattern that originally justified extracting `IconLabelBlock`
   (see §3) — a strong candidate for TextArea to grow a sibling markup-emitting function
   (mirroring `renderLegend()`'s own precedent), deferred only because it hasn't been
   deliberately designed yet, not because it's a bad idea.

## 3. Hard rule: extract to kaavando-components only on a proven second consumer
   (established during paired-partition-map's own build, restated 2026-08-19)

Every component in `kaavando-components/` was extracted *after* a real duplication or bug
was found across two dialects — never spun out speculatively "because it might be reused."
`icon-label-block.ts`'s own header comment states this directly: it replaced two
independent, inconsistent "icon plus label" implementations (an "inline" one and an older
"stacked" one whose icon and label shared one rect — the exact bug a resource's icon
never got its own visible box, diagnosed from a real screenshot). `text-layout.ts` and
`embed-font.ts` were born the same way, from real overflow/font-substitution bugs found by
rendering `paired-partition-map`'s own reference fixtures and looking (`dialect-catalog/
README.md`'s own "Post-v0.1 extensions" log has the full account). `presentation.ts`,
`suggest.ts`, and `diagnostics.ts` moved to `kaavando-components/` when `domain-slices`
needed the exact same style-resolution/diagnostic shape `paired-partition-map` already had —
proven duplication, not a guess.

**Consequence**: don't extract something into `kaavando-components/` on a hunch. Era-
dataflow's own `layout.ts` has a `computeLayers()` function (longest-path DAG layering with
an optional per-node "floor" term for cross-column alignment) that is *structurally*
dialect-agnostic — nothing in its own logic mentions eras, flows, or any era-dataflow
concept, only generic node-id/edge-list/floor-function parameters. It is a strong, named
candidate for a future `kaavando-components/algorithms/` tier (a macro-layout/graph-
arrangement counterpart to `Components`' own micro-geometry role) — **but it has exactly one
consumer today**, so per this same rule it stays inside `era-dataflow/src/layout.ts` until a
second dialect genuinely needs DAG layering. Flagged here (and in a comment at the function
itself) so the next agent who needs this doesn't have to rediscover the reasoning.

## 4. Kaavando/dialect naming (2026-08-19)

"Kaavandinho" (the original name for the nested-areas dialect) is retired. The dialect is
now `kaavando-dsl-architecture` — one peer dialect among the catalog, matching every other
dialect's own naming pattern (`kaavando-dsl-<name>`, shortened to `<name>` when the Kaavando
context is unambiguous — e.g. `era-dataflow`). Content documents identify their own dialect
via `"dialect"`/`"dialectVersion"` fields (not `"language"`/`"version"`, the old
`kaavando-dsl-architecture`-only convention) — one shape across every dialect. Each
dialect's own `manifest.json` `"version"`/`"status"` fields are the single source of truth
for its maturity; the jsviz demo browser's tree reads them directly at build time (see
`jsviz/tools/build-demo-data.js`'s `readManifest()`) rather than hand-copying a version
number that could drift.

The directory `jsviz/` is a working name only, pending an eventual split into its own repo;
the word "jsviz" itself should not appear in prose/documentation (the path segment is
unavoidable until that split happens).
