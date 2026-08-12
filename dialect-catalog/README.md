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
        ├── src/                     Milestone 3: validate-content.js, validate-presentation.js
        ├── examples/                hand-authored fixtures: both references' content,
        │                            one presentation profile
        └── test/                    schema smoke tests + validator tests (npm test)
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

Next: Milestone 4 (deterministic paired-partition layout) — the first milestone that produces
actual geometry, per the brief's own suggested measurement → row-height → partition-width →
center-width → grid-placement → crosscut-geometry sequence.
