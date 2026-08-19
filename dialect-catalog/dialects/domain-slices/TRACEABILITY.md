# `domain-slices@0.1` — Traceability table

**Status:** Milestone 2 deliverable, same exit criterion as `paired-partition-map@0.1`'s own
TRACEABILITY.md: *"Every accepted source property has a demonstrated compiler or validator use."*

## Content schema

| Surface construct | Validation effect | Layout effect | Rendering effect |
|---|---|---|---|
| `domain.label` | none beyond type-check | contributes to header width (CONTRACT.md §2.8) | drawn as the domain's own label text |
| `domain.icon` | `product` MUST resolve to a mapped asset | contributes to header width/height | drawn as an icon placeholder beside the label |
| `slices[]` | 1-5 entries (§2.2) | placed left to right, `sliceGap` apart | (indirect) |
| `slice.mode: resources` | `resources` MUST be present, ≤ 6 items | stacked vertically, sized by the widest/tallest resource | drawn as a vertical icon+label stack |
| `slice.mode: embedded` | `embedded.ref` MUST be present (schema); resolving it against the render call's own `embeds` map is a render-time concern, not checked here (§2.7) | sized exactly by the embed's own reported `{width, height}` - never remeasured | inlined as a positioned nested `<svg>`, content untouched |
| `resource.id`/`product`/`label` | same shape and checks as `paired-partition-map`'s own `resource` def | intrinsic size (icon + wrapped label) | icon placeholder + label |

## Layout profile schema

| Surface construct | Validation effect | Layout effect | Rendering effect |
|---|---|---|---|
| `spacing.domainPadding` | MUST be ≥ 0 | inset between the domain's own boundary and everything it contains | (indirect) |
| `spacing.sliceGap` | MUST be ≥ 0 | horizontal gap between adjacent slices | (indirect) |
| `spacing.headerGap` | MUST be ≥ 0 | vertical gap between the header row and the slices' shared content top | (indirect) |
| `spacing.resourceGap` | MUST be ≥ 0 | vertical gap between stacked resources within one slice | (indirect) |
| `spacing.labelGap` | MUST be ≥ 0 | vertical gap between an icon and its own label | (indirect) |
| `textBounds.resource` | same mechanism as `paired-partition-map`'s own `textBounds.resource` (`kaavando-components/text-layout.js`) | wraps/truncates resource labels once they'd exceed `maxWidth` | selects how many `<tspan>` lines a resource's label gets |

## Presentation profile schema

Same closed-world mechanism as `paired-partition-map@0.1`'s own presentation profile
(`kaavando-components/presentation.js` - genuinely shared, not reimplemented). This dialect's own
closed selector vocabulary is just `domain | resource` (no partition/center/scope/area/crosscut -
none exist in this dialect's structural skeleton, CONTRACT.md §1).

## Composition (CONTRACT.md §4) - not a schema property, but load-bearing

| Construct | Validation effect | Layout effect | Rendering effect |
|---|---|---|---|
| `computeLayout(..., { embeds })` | N/A (not part of content/layout/presentation validation) | a slice whose `ref` has no matching `embeds` entry throws (CONTRACT.md §2.7) rather than silently omitting content | the embed's own `svg` string is inlined as a nested, positioned `<svg>` (SVG-CONTRACT.md §2) |
