# dialect-catalog

A second, deliberately different approach to diagrams-as-code, developed alongside `jsviz/`
(the single-language Kaavandinho project) rather than as a replacement for it.

Where `jsviz/` is one general-purpose nested-area language with one renderer, this directory
prototypes the opposite bet described in `doc/spec/llm_generated_diagram_dsl_system_brief.md`:
a *catalog* of many narrow, LLM-authored diagram DSLs, each hard-scoped to one visual family
(fixed partition counts, bounded canvas, a small closed set of layout moves), selected and
written by an LLM agent rather than a human choosing one general language. See that brief for
the full reasoning, the two-stage (dialect production / diagram production) workflow, and the
test-driven methodology this prototype follows.

## Layout

```text
dialect-catalog/
├── package.json                     devDependencies (ajv) for schema validation + the validator
├── doc/spec/                        source material: the design brief + reference diagrams
└── dialects/
    └── paired-partition-map/        the first dialect (brief's "Immediate next actions" #1)
        ├── manifest.json            name, version, milestone status
        ├── CONTRACT.md              Milestone 1: the normative visual contract
        ├── TRACEABILITY.md          Milestone 2: surface construct -> effect table
        ├── schemas/                 Milestone 2: content/layout-profile/presentation-profile
        ├── assets/known-products.json   minimal product->asset registry (Milestone 3)
        ├── src/                     validate-content.js, validate-presentation.js (M3);
        │                            measure.js, layout.js (M4); presentation.js (M5)
        ├── examples/                hand-authored fixtures: both references' content,
        │                            an asymmetric-row fixture, two presentation profiles
        │                            (aws-light/aws-dark, sharing metrics), one layout profile
        └── test/                    schema smoke tests + validator + layout + presentation
                                       fingerprint/hash tests (npm test)
```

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

Next: Milestone 6 (the independent SVG output contract) — stable semantic IDs, the verified SVG
subset, and an SVG observer built independently of `layout.js`/`presentation.js` so a shared bug
in production geometry can't validate itself.
