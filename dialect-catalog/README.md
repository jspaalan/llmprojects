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
├── package.json                     devDependencies (ajv) for schema validation tests
├── doc/spec/                        source material: the design brief + reference diagrams
└── dialects/
    └── paired-partition-map/        the first dialect (brief's "Immediate next actions" #1)
        ├── manifest.json            name, version, milestone status
        ├── CONTRACT.md              Milestone 1: the normative visual contract
        ├── TRACEABILITY.md          Milestone 2: surface construct -> effect table
        ├── schemas/                 Milestone 2: content/layout-profile/presentation-profile
        ├── examples/                hand-authored content fixtures (Reference B so far)
        └── test/                    schema smoke tests (npm test)
```

## Status

- **Milestone 1** (normative visual contract) — done. `dialects/paired-partition-map/
  CONTRACT.md`. Three open questions raised and resolved with the designer (2026-08-12):
  `outside*` capped at 6; canvas size deliberately left unbounded until a real need forces the
  question, rather than adopting the brief's own illustrative 1920×1080; Reference A's per-cell
  "Network ACL" icons are out of scope for v0.1.
- **Milestone 2** (three typed schemas + traceability table) — done. `schemas/*.schema.json`
  + `TRACEABILITY.md`. Sanity-checked with `npm test`: Reference B's content hand-encoded and
  validated against `content.schema.json`, plus one negative test per CONTRACT.md invariant
  (max rows, empty-row rejection, crosscut bounds enum, `outside*` cap, ...) to confirm the
  schema actually enforces what the contract requires, not just that it parses.

Next: Milestone 3 (build the validator before the renderer) — parsing, reference resolution
(crosscut `members` → per-partition instances, see `TRACEABILITY.md`'s ID resolution rule),
hard-limit checks, and structured diagnostics with stable codes.
