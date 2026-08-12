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
├── doc/spec/                        source material: the design brief + reference diagrams
└── dialects/
    └── paired-partition-map/        the first dialect (brief's "Immediate next actions" #1)
        └── CONTRACT.md              Milestone 1: the normative visual contract
```

## Status

Milestone 1 (`paired-partition-map@0.1`'s normative visual contract) is done — see
`dialects/paired-partition-map/CONTRACT.md`, including three open questions with recommended
defaults that unblock Milestone 2 but should be confirmed before they become load-bearing in
the content/layout/presentation schemas.

Next: Milestone 2 (typed content/layout/presentation schemas + traceability table), per the
brief's own sequencing (validator before renderer, schemas before either).
