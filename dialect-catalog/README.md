# dialect-catalog

A second, deliberately different approach to diagrams-as-code, developed alongside `jsviz/`
(the single-language kaavando-dsl-architecture project) rather than as a replacement for it.

Where `jsviz/` is one general-purpose nested-area language with one renderer, this directory
prototypes the opposite bet described in `doc/spec/llm_generated_diagram_dsl_system_brief.md`:
a *catalog* of many narrow, LLM-authored diagram DSLs, each hard-scoped to one visual family
(fixed partition counts, bounded canvas, a small closed set of layout moves), selected and
written by an LLM agent rather than a human choosing one general language. See that brief for
the full reasoning, the two-stage (dialect production / diagram production) workflow, and the
test-driven methodology this prototype follows.

## Layout

```text
../kaavando-components/              dialect-agnostic reusable components (brief §1/§3's vision),
│                                     a repo-root sibling of dialect-catalog/ (not nested inside it -
│                                     Kaavando's own flagship dialect, kaavando-dsl-architecture,
│                                     consumes it too, not just this catalog's own dialects):
│   ├── text-layout.js               measurement + word-wrap/truncation, pure/bundlable (no Node built-ins)
│   ├── embed-font.js                base64 @font-face embedding (Node fs - runs at render time)
│   ├── fonts/inter/                 the one curated, license-cleared embedded font (SOURCE.md)
│   ├── suggest.js, diagnostics.js   edit-distance suggestions, structured diagnostic shape
│   ├── presentation.js              style resolution + metric/paint fingerprints + geometry hash
│   └── test/                        dialect-agnostic unit tests for all of the above
dialect-catalog/
├── package.json                     devDependencies (ajv) for schema validation + the validator
├── doc/spec/                        source material: the design brief + reference diagrams
└── dialects/
    ├── paired-partition-map/        the first dialect (brief's "Immediate next actions" #1)
    │   ├── manifest.json            name, version, milestone status
    │   ├── CONTRACT.md              Milestone 1: the normative visual contract
    │   ├── TRACEABILITY.md          Milestone 2: surface construct -> effect table
    │   ├── SVG-CONTRACT.md          Milestone 6: the verified SVG output subset
    │   ├── schemas/                 Milestone 2: content/layout-profile/presentation-profile
    │   ├── assets/known-products.json   minimal product->asset registry (Milestone 3)
    │   ├── src/                     validate-content.js, validate-presentation.js (M3);
    │   │                            measure.js, layout.js (M4); render-svg.js, svg-observer.js (M6);
    │   │                            assertion-kernel.js, predicates.js (M7)
    │   ├── testlib/generators.js    Milestone 8: seeded generator + shrinker (test support -
    │   │                            deliberately NOT under test/, see its own header)
    │   ├── scripts/                 generate-golden.mjs, compare-references.mjs (manual only)
    │   ├── examples/                hand-authored fixtures: both references' content (plus a
    │   │                            VPC-only variant for domain-slices' composed reproduction),
    │   │                            an asymmetric-row fixture, two presentation profiles
    │   │                            (aws-light/aws-dark, sharing metrics), one layout profile
    │   └── test/                    schema smoke + validator + layout + presentation + SVG
    │                                  observer + assertion-kernel/predicate + property/metamorphic
    │                                  + golden/*.svg tests (npm test)
    └── domain-slices/               the second dialect - proves the catalog's own composability
        ├── manifest.json            thesis by embedding paired-partition-map@0.1 UNMODIFIED
        ├── CONTRACT.md              Milestone 1: left-to-right slices, each a resource list or
        ├── TRACEABILITY.md          an embedded diagram (SVG-level composition, CONTRACT.md §4)
        ├── SVG-CONTRACT.md          nested <svg> as one opaque nested element, own id-space
        ├── schemas/, assets/, src/  same layered structure as paired-partition-map, much smaller
        ├── testlib/compose-reference-a.js   renders the VPC diagram, then embeds it - shared by
        │                                    scripts/generate-golden.mjs and test/*.test.js
        └── examples/, test/         reference-a.content.json (left: Peering/Route tables; center:
                                       embedded VPC; right: 5 resources) + its own test suite
```

## Concept vocabulary: icon/label boxes

Every dialect in this catalog ends up drawing the same handful of "a small icon, optionally
next to or above a text label" shapes, in a few different roles (a resource's own icon, an
area's header, a scope's header, a gateway straddling a border...). The terms below name those
shapes and roles so we can talk about them precisely across dialects and across sessions,
independent of how completely any one dialect's code currently models them. A dialect's DSL
(the JSON authors actually write) is free to stay at a higher abstraction level than this table -
e.g. `content.schema.json` just says `"icon": "aws.vpc"`, not `arrangement: "inline"` - but the
LAYOUT/RENDER code implementing that DSL should be built from these named primitives rather than
reinventing an ad hoc shape per call site, which is what happened before this table existed (see
the gap noted in the last row).

| Term | Definition | Canonical implementation |
| --- | --- | --- |
| **Resource** | A leaf content node: a `product` (icon reference) plus an optional `label`. The atomic "thing with an icon" that everything else in this table is built from. | `content.schema.json`'s `resource` def. |
| **Icon** | The visual glyph standing for a resource's `product`. | **Not actually rasterized anywhere yet.** Every icon in every dialect is one solid-filled placeholder `<rect>` sized `iconSize × iconSize` (`assets/known-products.json` maps product -> display name only, no glyph). Real per-product pictograms are still out of scope for v0.1. |
| **TextArea** | The full decision ladder for "a string in a box": fits one line -> fits wrapped in the preferred box -> fits wrapped once the box grows to some allowed max -> doesn't fit even then, truncated with "…" and the full text kept for a hover popup (renderer-specific: SVG `<title>`, HTML `title=`, N/A for static raster). | `kaavando-components/text-area.ts`'s `resolveTextArea()` (types: `TextAreaBox`, `TextAreaResult`), composing `kaavando-components/text-layout.ts`'s `wrapText()` for the actual wrap/truncate mechanics. Wired into both dialects' `measure.js` (`measureText`/`measureWrappedText`) as of the TypeScript migration (2026-08-17) - live in the render pipeline, not a standalone demo. |
| **IconLabelBlock** | ONE icon plus an optional **TextArea**, in one of three arrangements (`"beside"`, `"icon-above-label"`, `"label-above-icon"`), inside an optional bordered/padded frame. | `kaavando-components/icon-label-block.ts`'s `resolveIconLabelBlock()` (types: `IconLabelArrangement`, `IconLabelBorder`, `IconLabelBlockBox`, `IconLabelBlockLayout`). **Wired into `layout.js`** (2026-08-17) via `placeIconLabelBox()` - the one shared adapter from its relative geometry to this dialect's absolute coordinates, used by every resource-family element AND both container headers. |
| **Beside arrangement** (was "inline") | Icon and label side by side, icon flush at the leading edge, vertically centered against whichever of the two is taller. | `IconLabelBlock` with `arrangement: "beside"` - `iconLabelLayout.{area,scope,resource,outsideResource}: "beside"` (`layout-profile.schema.json`). This dialect's own default profile uses it for `area`/`scope`/`outsideResource`. |
| **Icon-above-label / label-above-icon arrangements** (was "stacked") | Icon and label stacked vertically, both horizontally centered against whichever is wider. | `IconLabelBlock` with `arrangement: "icon-above-label"` / `"label-above-icon"` - `iconLabelLayout.resource`'s new default (2026-08-17), replacing the real bug the old "stacked" value had: the icon "region" and the label used to share ONE rect stretched to `max(iconSize, labelWidth)`, so a wide label made the drawn "icon" balloon to match it, with no actual icon-sized shape ever drawn (diagnosed from a screenshot: "EC2 instances (Web)" rendered as one solid box, no separable icon). Fixed for every resource-family element at once (`resource`/`center-resource`/`outward-resource`/`area-decoration`/`crosscut-decoration`/`outside-resource`), not just that one case. |
| **Icon-only** | An `IconLabelBlock` with no `label`. | `resolveIconLabelBlock({ ..., label: undefined })` -> `result.label === null`. |
| **Header** | An `IconLabelBlock` corner-pinned flush (0px, no padding) at a container's own top-left corner - `headerX = boxX; headerY = boxY` exactly, not `boxX + cellPadding` (a bug fixed 2026-08-16: the container's OWN content padding must never leak into where its own header sits). | `measureAreaHeader`/`measureScopeHeader` (both call `resolveIconLabelBlock` as of 2026-08-17) + `placeArea`'s `headerX`/`headerY` in `layout.js`. Applies to `area` and `scope` only - `iconLabelLayout.{area,scope}` in `layout-profile.schema.json`. |
| **Edge attachment** | A resource whose icon is centered exactly ON a container's own border line (half inside, half outside), with its label always pointing outward, away from the container's content. | `domain.scope.edgeAttachments` + `placeScopeEdgeAttachments` in `layout.js` - currently only for `scope`'s left/right border. **Deliberately NOT** an `IconLabelBlock` call - the label's reading order flips per edge (before the icon on the left edge, after it on the right), which no generic arrangement covers; stays its own small bespoke measuring function (`measureInlineResource`). |
| **Outside stack item** | A resource floating in its own column beside the partition grid, with no border relationship to anything - just a vertically stacked group, always an `IconLabelBlock` (2026-08-17: `iconLabelLayout.outsideResource` no longer has a non-`IconLabelBlock` fallback). | `domain.outsideLeft`/`outsideRight` + `iconLabelLayout.outsideResource`. |
| **Decoration** | A small corner badge attached to a container, positioned OUTSIDE that container's own content flow (doesn't affect its measured content size). | `area.decoration`/a crosscut's own `.decoration` (e.g. the "Network ACL" badge) - an `IconLabelBlock` like every other resource-family element, per `iconLabelLayout.resource`. |

**Migration status (2026-08-17):** `kaavando-components/text-area.ts` and `kaavando-components/icon-label-block.ts` are the
canonical, typed, fully-tested implementations of **TextArea** and **IconLabelBlock** (see
`kaavando-components/test/text-area.test.ts`, `kaavando-components/test/icon-label-block.test.ts` - one test per ladder tier/
arrangement), and both are now fully wired into `dialects/paired-partition-map/src/layout.js` -
not a standalone demo. `measureResource()` (every resource-family element) and
`measureAreaHeader()`/`measureScopeHeader()` (both container headers) all build on
`resolveIconLabelBlock()`; `measure.js`'s `measureText`/`measureWrappedText` build on
`resolveTextArea()`. `render-svg.js` correspondingly collapsed its old per-role rendering
functions (`renderResource`, `renderOutsideResource`) into one `renderIconLabelBox()`, since every
resource-family box now has the identical `{headerIcon, labelBox}` shape a container's header
already used. Container headers kept byte-identical geometry through the switch (verified via the
golden-file diff being empty for header-only changes) since `"beside"`'s own math already matched
what the hand-rolled version computed; resource-family geometry DID change (the bug fix above),
verified by regenerating every golden file, rasterizing with Inkscape, and visually confirming
against both reference images before committing (this repo's own CLAUDE.md methodology).
`domain-slices` had the identical bug in its own, smaller `measureResource`/`renderResource`
(`dialects/domain-slices/src/{layout,render-svg}.js`) - fixed the same way immediately after
(2026-08-17, same session), arrangement fixed to `"icon-above-label"` (no per-profile
`iconLabelLayout` setting added there - this dialect stays deliberately smaller, and there's no
evidenced need for a configurable arrangement yet, hard constraint #15). Both dialects' own goldens
regenerated/rasterized/visually confirmed together.

## TypeScript migration (started 2026-08-17)

Both `dialect-catalog` and Kaavando's `jsviz/` package now have a `tsconfig.json` + `npm run typecheck` (`tsc
--noEmit`). Node 25's own unflagged type-stripping means `.ts` files run directly - `node --test`
already discovers `.test.ts` files with no config change, and neither package needed a build step
added just to keep testing/running working. `allowJs`+`checkJs:false` is the incremental bridge:
every `.js` file still gets parsed (so a `.ts` file importing one gets real inferred types, not
`any`), but nothing is required to convert or pass strict checks yet - migration proceeds file by
file, per the designer's own choice of approach. `allowImportingTsExtensions` matches what Node's
resolver actually requires at runtime (verified empirically: a relative import needs a literal
`.ts` specifier to reach a `.ts` file - there is no `.js`-request-resolves-to-`.ts` remapping the
way bundler-oriented tooling sometimes provides), so `tsc`'s idea of what's importable never drifts
from what actually executes. `erasableSyntaxOnly` keeps the accepted TS syntax scoped to exactly
what Node's stripper can erase (no `enum`, no parameter properties, ...).

Converted so far: `kaavando-components/text-layout.ts` (in place, its existing tests moved to `.test.ts`
unchanged in behavior), plus the two new modules above. `jsviz/` has tooling parity but zero
converted files yet - its own extra wrinkle is `tools/build-bundle.js`, a hand-rolled regex bundler
for the file://-loadable standalone demo, which will need an actual compile-to-JS step (or a
replacement, e.g. esbuild) once any `src/**/*.ts` file exists there, since browsers can't strip
types the way Node does. Not yet decided; not blocking today's work.

## Status

- **Milestone 1** (normative visual contract) — done. `dialects/paired-partition-map/
  CONTRACT.md`. Three open questions raised and resolved with the designer (2026-08-12):
  `outside*` capped at 6; canvas size deliberately left unbounded until a real need forces the
  question, rather than adopting the brief's own illustrative 1920×1080; Reference A's per-cell
  "Network ACL" icons are out of scope for v0.1.
- **Milestone 2** (three typed schemas + traceability table) — done. `schemas/*.schema.json`
  + `TRACEABILITY.md`. Both references now have hand-authored content fixtures
  (`examples/reference-a.content.json`, `-b.content.json`), covering both crosscut variants
  (member-hull and row-span).
- **Milestone 3** (validator before renderer) — done. `src/validate-content.js` and
  `src/validate-presentation.js`: ajv structural validation plus semantic checks ajv can't
  express alone (duplicate ids - including post cell-each-mirroring collisions, crosscut member
  resolution against what a row actually contains, product→asset mapping, duplicate
  presentation selectors, token resolution, and content-aware selector-variant checking
  reproducing the brief §9 worked example exactly). Every diagnostic carries a stable code, a
  JSON Pointer location, the invalid value, and - where meaningful - allowed alternatives and an
  edit-distance-based correction suggestion (`src/suggest.js`). 30 tests, one negative case per
  Milestone 3 checklist category (two categories - invalid partition references, canvas
  infeasibility - don't apply to this dialect/this milestone's decisions, and are recorded as
  such rather than silently skipped).
- **Milestone 4** (deterministic paired-partition layout) — done. `src/measure.js` (text-width
  approximation + presentation-metric resolution, both explicitly documented as a stand-in for
  a future real font-metrics backend) and `src/layout.js` (the full measurement -> row-height ->
  equal-partition-width -> center-width -> grid-placement -> scope-frame -> crosscut-geometry ->
  outside-stacks pipeline from the brief's own Milestone 4 sequence; step 10, canvas-limit
  validation, is N/A per CONTRACT.md §6's resolved no-bound decision). A new
  `examples/asymmetric-row.content.json` fixture (a missing right-cell resource) plus a default
  layout profile. 16 new tests (46 total) checking actual CONTRACT.md invariants against computed
  geometry — equal partition widths, shared row y/height even with an absent cell, member-hull
  vs row-span crosscut bounds, scope excluding outside stacks, determinism, and that a paint-only
  presentation change leaves geometry untouched while a metric-affecting one (icon size) doesn't.
- **Milestone 5** (the closed presentation subset) — done. `src/presentation.js`: style
  resolution (`computedPropertiesFor`, no-cascade element/element.variant lookup, token
  resolution), a `metricFingerprint`/`paintFingerprint` split over a presentation profile alone
  (cheap, pre-layout), and a `geometryHash` over computed geometry (authoritative, post-layout).
  A new `examples/aws-dark.presentation.json` shares `aws-light`'s exact metrics (font size,
  icon size, border width) while differing only in color/style, to exercise the exit criterion
  directly: identical metrics -> identical geometry hash, changing icon size -> different hash.
  Writing that test caught a real bug on the first run - `canonicalize()`'s use of
  `JSON.stringify(value, Object.keys(value).sort())` looked like a deep key-sort but is actually
  a top-level-only property allowlist, so it silently stripped every nested field and made all
  fingerprints collide. Fixed with a real recursive `sortKeysDeep`. 9 new tests (55 total).
- **Milestone 6** (the independent SVG output contract) — done. `SVG-CONTRACT.md` defines the
  closed SVG subset (`<svg>`/`<rect>`/`<text>` only, no transforms in v0.1, stable ids, a
  `data-kind`/`data-variant` convention so kind isn't inferred from id shape). `src/render-svg.js`
  emits it; `src/svg-observer.js` independently re-parses it with its own regex-based tag/attribute
  scanner - verified by a test asserting it imports nothing from `layout.js`/`presentation.js`/
  `render-svg.js`/`measure.js` (hard constraint #9). This dialect has no edges (CONTRACT.md §5),
  so the brief's marker/arrowhead observer machinery (§§11-13) has no applicable target here and
  was skipped, noted explicitly in SVG-CONTRACT.md §0 rather than silently built anyway.
  Rasterizing Reference A's rendering (this repo's own CLAUDE.md lesson: render and actually look,
  don't trust tests alone) immediately surfaced a real bug of exactly the kind that lesson warns
  about - `fill="transparent"` (written by the brief's own §8 example and by `aws-light`) rendered
  as solid black in Inkscape's SVG backend, which doesn't recognize the bare `transparent` keyword
  and falls back to the default paint. Fixed by normalizing `transparent` -> `none` at the SVG
  serialization boundary, with a regression test. 16 new tests (71 total), including the
  milestone's own exit criterion exercised directly: corrupting rendered SVG text (a width
  attribute, a missing id, an injected `<script>` tag, a `transform=` attribute, a duplicate id)
  without touching `content`/`layoutProfile`/`presentation` is caught by the observer every time.

- **Milestone 7** (the universal visual assertion kernel) — done. `src/assertion-kernel.js`: a
  dialect-agnostic box-relation algebra (`inside`/`contains`/`intersects`/`disjoint`/`touches`/
  `clearance`/`leftOf`/`rightOf`/`above`/`below`/`alignedX`/`alignedY`) operating on
  `svg-observer.js`'s *observed* scene, not `layout.js`'s production object - real verification,
  not the compiler grading its own homework. `src/predicates.js`: five CONTRACT.md-derived
  predicates (`equalPartitionWidth`, `rowCellsAligned`, `noOverlap`, `crosscutContainsMembers`,
  `scopeExcludesOutside`) built ONLY by composing kernel primitives, replacing the bespoke
  overlap/alignment math earlier milestones' tests wrote by hand. Added `data-row` to
  SVG-CONTRACT.md so row-alignment checks don't have to infer row membership from id shape.
  The brief's own "standard diagram predicates" list (valid-target-contact, arrowhead-fits,
  distinct-target-routes, etc.) is entirely edge/marker-specific and, like Milestone 6's observer
  scope, has no target in an edge-free dialect (CONTRACT.md §5) - noted, not built. 22 new tests
  (93 total): kernel primitives get dialect-agnostic unit tests; every predicate gets both a
  valid-fixture pass AND a deliberately corrupted-SVG mutant it must catch (hard constraint #12).

- **Milestone 8** (mutation, property-based, and visual testing) — done, and the last milestone
  in the brief's Part II. Three pieces:
  - `testlib/generators.js`: a from-scratch seeded generator (mulberry32 PRNG - no `fast-check`
    available in this environment) producing documents that stay within CONTRACT.md §3's bounded
    parameters by construction, plus a real `shrink()` loop (row/outside-stack/resource-removal
    candidates, tried until the property stops failing). `test/property.test.js` runs 60 seeds
    through every Milestone 7 predicate plus determinism, and proves the shrinker itself works
    by shrinking a deliberately false property to a 1-row, no-outside-stack minimal repro (hard
    constraint #12's "test the tests" methodology, same as Milestones 3/6/7).
  - `test/metamorphic.test.js` (brief §16): JSON key-order independence, removing a row's other
    side preserves the remaining side's geometry, shrinking a non-width-determining label leaves
    every other row byte-identical, and a hand-rolled `swapPartitions()` transform proves
    independent-mode content and outside stacks move sides correctly under a partition swap.
    ("A paint-only theme change preserves the geometry hash" was already covered by Milestone 5.)
  - `test/golden.test.js` + `test/golden/*.svg`: pinned golden files, scoped honestly to
    SVG-text-level (deterministic, CI-safe, no external binaries) rather than true SVG-to-PNG
    pixel diffing - the brief's own open questions leave the normalizer/rasterizer choice
    unresolved, and this project doesn't otherwise depend on one. The three goldens WERE
    rasterized and visually reviewed with Inkscape before being committed (this repo's own
    "render and actually look" lesson), which is exactly how Milestone 8's own regeneration
    script caught a second real bug: `scripts/generate-golden.mjs` originally lived under
    `test/`, and node's test runner treats every file in a directory literally named `test` as a
    test file - so it was silently re-executing (and rewriting the goldens) on every `npm test`
    run, which would have let a real regression quietly "fix" its own golden. Moved out to
    `scripts/` + `testlib/` (test/generators.js had the identical problem).
  16 new tests (107 total, two fewer than the raw file count would suggest since
  `generate-golden.mjs`/`generators.js` no longer masquerade as tests).

All eight milestones from the brief's Part II are now done. What's NOT yet true, per the brief's
own "Definition of done for the first research prototype": no `selection-card` (the brief §3
catalog-browsing artifact), no immutable version-publishing workflow, no second dialect to prove
the catalog pattern generalizes, and golden testing stops at SVG text rather than rasterized
pixels. `paired-partition-map@0.1` is a complete, tested, honestly-scoped first slice of the
pipeline the brief describes - not yet a published catalog entry.

**Fidelity to the two real reference images.** `test/reference-images.test.js` checks
`examples/reference-a.content.json`/`-b.content.json` against CONTRACT.md §7's own traceability
table row by row (every label, product, and crosscut-bounds type it names), plus a rendered/
observed-scene cross-check that the Network ACL omission (Open Question 3) really holds all the
way through the pipeline, not just in the source JSON. `scripts/compare-references.mjs`
(`npm run compare:references`) renders and rasterizes both fixtures and places each next to the
ORIGINAL AWS reference image (`doc/spec/diagram-analysis-sources/cloud-vpc-multi-az/`) via
ImageMagick's `montage`, for on-demand visual review - output goes to the gitignored
`visual-review/` directory, not committed. Fixed-icon/asset rendering (the actual AWS pictograms)
is out of scope for v0.1 (assets are a registry of product->name mappings, not rasterized icons -
see `assets/known-products.json`), so the side-by-side will never match pixel-for-pixel; it
verifies structural/layout fidelity, not iconography.

## Post-v0.1 extensions (in progress, 2026-08-13)

Comparing rendered output to the two source images side by side (above) surfaced real gaps.
Three items, in the order the designer chose:

1. **`outward` resources (CONTRACT.md §2.12) — done.** Reference A's "NAT gateway" icons sit at
   each partition's own OUTER edge, per row, outside both the cell content and any crosscut on
   that row - the concrete meaning the brief's own `inward`/`outward` terminology (§5) never got
   in v0.1 until now. A row's `outward` (`mode: mirrored`/`independent`, 0-3 resources per side)
   widens both partitions equally (still equal-width, CONTRACT.md §2.3) and is *structurally*
   excluded from that row's crosscut - `authoredIdsInRow` never includes outward ids, so a
   document that tries to claim one as a `crosscut.members` entry is rejected by the normal
   KVD-CONTENT-UNKNOWN-MEMBER check, no special-casing required. Visible icon placeholders (a
   solid box, `resource { fill: ... }` in both presentation profiles) also landed alongside this,
   so every resource - not just `resource.storage` - now renders as *something* rather than
   invisible (`fill: none`) until real icon assets exist.
2. **Text overflow, wrapping, and font embedding — done.** A colleague's screenshot showed
   several labels overflowing their boxes both horizontally and vertically once `outward`/visible
   placeholders (1) made resource boxes visible enough to notice. Root-caused to two independent
   problems, both fixed:
   - No wrapping/truncation policy existed at all - `kaavando-components/text-layout.js` (new, deliberately
     dialect-agnostic per the designer's own framing: the WRAPPING ALGORITHM is universal, but how
     much width/height budget a given element type gets is each dialect's own layout-profile
     concern) adds greedy whitespace word-wrap, character-level force-break for a single
     over-width word, a hard `maxLines` cap (default 4), and `…` truncation - exactly the
     `enlarge-y` policy the designer specified. `layout-profile.schema.json`'s new
     `textBounds.resource.{maxWidth,maxLines}` opts a dialect's resource labels into it (area/
     crosscut labels stay unwrapped for now - no evidenced need yet). Rendered as one-or-more
     `<tspan>` lines per `<text>` (SVG-CONTRACT.md §6).
   - The text-width *estimate* itself was unreliable in two compounding ways: (a) presentation
     profiles named `"Amazon Ember"`, a font not installed anywhere reachable, so viewers silently
     substituted something else with different real metrics; (b) even after switching to an
     installed font, a single flat average-glyph-width multiplier badly underestimated
     uppercase/wide-letter-heavy short strings ("AWS WAF" measured comfortably under budget by the
     average while its real "W"/"F" glyphs still overflowed). Fixed by (a) `kaavando-components/embed-font.js`
     embedding a real, license-cleared font (Inter, SIL OFL - `kaavando-components/fonts/inter/SOURCE.md`)
     directly into every rendered SVG as a base64 `@font-face` `<style>` block (SVG-CONTRACT.md
     §8), so rendering never depends on what's installed on the viewing machine at all, and (b)
     replacing the flat multiplier with a per-character-class width table (narrow/default/
     uppercase/very-wide) in `kaavando-components/text-layout.js`. A separate, smaller bug in the same area -
     `dominant-baseline="hanging"` is the Devanagari-style hanging baseline, not "top of the text
     box" as the name suggests, and caused real bottom-edge overflow once labels started being
     measured precisely - fixed by switching to the correctly-named `text-before-edge`.
   - `svg-observer.js`'s `validateSvgSubset()` was rewritten from an enumerated tag blocklist to a
     genuine allow-list scan while adding `<tspan>`/`<style>` support, and now strictly validates
     `<style>` content against the one exact `@font-face` shape `embed-font.js` produces - font
     embedding is a narrow, verified addition, not a general "CSS is now allowed" door.
   - `npm run compare:references` (added alongside this work) renders and rasterizes both
     reference fixtures side by side with the ORIGINAL AWS images, on demand, for exactly this
     kind of visual review.
3. **A second, composable dialect for the outer "AWS Cloud" domain — done.** `dialects/
   domain-slices/` (own CONTRACT.md/TRACEABILITY.md/SVG-CONTRACT.md/schemas/validator/layout/
   renderer, same milestone process as `paired-partition-map`). Reference A's outer
   black-bordered box + 3 left-to-right slices (a plain resource list, or an embedded
   sub-diagram) is a distinct dialect, not a `paired-partition-map@0.1` change -
   `paired-partition-map@0.1` stays completely unmodified, its own `outsideLeft`/`outsideRight`
   unreplaced (not every diagram needs to be embedded in an outer one). Composition happens at
   the SVG level exactly as planned: `paired-partition-map` compiles a "VPC-only" variant of
   Reference A (`examples/reference-a-vpc-only.content.json` - the same content, outsideLeft/
   outsideRight removed since domain-slices now supplies that as its own left/right slices) to a
   completely standalone SVG through its unmodified pipeline; `domain-slices` receives that
   SVG's own `{width, height, svg}` via an explicit `embeds` map at render time
   (`computeLayout`/`renderSVG`'s 4th parameter, never part of content/layout/presentation) and
   inlines it as `<svg id=".." data-kind="slice-embedded" x=".." y="..">` - own width/height/
   content untouched, no `transform` (SVG-CONTRACT.md §2-3). `testlib/compose-reference-a.js`
   wires this end to end; `npm run golden:update:domain-slices` regenerates the composed golden.
   Three genuinely reusable pieces (not dialect-specific after all) moved to `kaavando-components/` while
   building this: `suggest.js`/`diagnostics.js` (Levenshtein suggestions, the diagnostic shape)
   and `presentation.js` (style resolution, metric/paint fingerprints, geometry hash) - all three
   turned out to depend on nothing but each dialect's own already-identical selector/rule shape,
   so duplicating them into `domain-slices/src/` would have been exactly the copy-paste the
   `kaavando-components/` approach exists to avoid. The very first full rasterized composition (Inkscape,
   `npm run compare:references`-style side-by-side against the real image) worked structurally
   on the first try - left/embedded-VPC/right slices, header icon + label, all correctly
   positioned - proving the brief's own composability thesis (§1) end to end, not just on paper.
4. **Network ACL (CONTRACT.md's Open Question 3) — done.** Waiting for (1)-(3) to land first paid
   off: it needed neither `outward` (not anchored at a partition's own outer edge - it's per-cell)
   nor `domain-slices`-style embedding (far too small/single-purpose for whole-diagram
   composition). OQ3's own original option 2 - a narrowly-scoped `area.decoration` badge, no
   label-wrapping complexity beyond an icon-only resource - turned out to be exactly right once
   actually attempted (CONTRACT.md §2.13, 2026-08-14 Addendum). One real bug found by rasterizing
   and looking, twice: the first placement (fully inside the area's top-right corner, at the same
   height as the area's own label) clipped the label text of whichever area's label happens to be
   the widest content in the whole document - that specific area has zero horizontal slack on its
   label line by construction, so anything sharing that line collides with it. A visual "looks
   fine" check on the WRONG row initially missed this; a targeted geometry regression test
   (`row.left.decoration` vs `row.left.labelBox`, asserting no vertical overlap) caught it for
   real, and rasterizing the actually-affected row confirmed the clipped text directly. Fixed by
   straddling the area's own top border (not sitting fully inside it) with a smaller,
   independently-configurable default icon size (`DEFAULT_DECORATION_ICON_SIZE = 24`, vs. 48 for
   primary resources) sized so the badge's vertical span provably never reaches where the label
   begins. All eight original brief-derived milestones' worth of scope for `paired-partition-map`,
   plus all three of this round's post-v0.1 items, are now done.
