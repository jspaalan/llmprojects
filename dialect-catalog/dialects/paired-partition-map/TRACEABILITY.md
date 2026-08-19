# `paired-partition-map@0.1` — Traceability table

**Status:** Milestone 2 deliverable (see `doc/spec/llm_generated_diagram_dsl_system_brief.md`,
"Milestone 2: define three schemas, not one ad hoc AST"). Companion to `schemas/*.schema.json`
and `CONTRACT.md`.

Exit criterion (brief): *"Every accepted source property has a demonstrated compiler or
validator use."* Every row below traces one surface construct to at least one concrete effect;
a construct with no effect anywhere is a defect in the schema, not a valid row.

## Content schema

| Surface construct | Validation effect | Layout effect | Rendering effect |
|---|---|---|---|
| `domain.label` | none beyond type-check | none | drawn as the domain's own label text |
| `domain.scope` | none beyond type-check | reserves a frame around partitions+center's before-rows content | drawn as an enclosing frame + label |
| `partition.label` | none beyond type-check | none (labels don't affect the equal-width computation) | drawn per-partition |
| `partitions.center[]` (`centerResource`) | `slot` MUST be `before-rows` | sets center's minimum width to its widest occupant | drawn above the row stack, in the center column |
| `row.id` | MUST be unique within the document | addresses the row for crosscut/test targeting | used as the row's stable SVG group id |
| `row.label` | none beyond type-check | none | drawn as a row label if the layout profile reserves space for one |
| `row.cells` (`mirrored`) | the one `area` is validated once | instantiates two aligned cells, one per partition, at the row's shared vertical span | both draw identically except mirrored horizontally |
| `row.cells` (`independent`) | at least one of `left`/`right` MUST be present (§2.6) | the present side(s) set the row's height; an absent side reserves a blank slot at the same span | absent side renders nothing, not even a placeholder frame |
| `area.id` | MUST be unique per cell-each mirror pair, or globally for independent areas | its resources' measured sizes set the area's (and hence the cell's) intrinsic size | drawn as the colored subnet-style band (Reference A/B) |
| `area.label` | none beyond type-check | may affect intrinsic height if the layout profile reserves label space | drawn as the area's own label |
| `area.resources[]` | each resource's `product` MUST resolve to a mapped asset (else `KVD-CONTENT-*` diagnostic) | resource intrinsic sizes (from presentation metrics) sum/pack into the area's intrinsic size | each resource draws its mapped icon + label |
| `resource.id` | MUST be unique within its area; used as the base for cell-each's `@left`/`@right` derived ids | addressable by crosscut `members` | used as the resource's stable SVG group id |
| `resource.product` | MUST match `^[a-z][a-z0-9_-]*\.[a-z][a-z0-9._-]*$` and resolve to a presentation `resource.<variant>` rule providing an icon | supplies the icon's intrinsic box | selects the drawn icon asset |
| `resource.label` | none beyond type-check | contributes to intrinsic size if presentation reserves label space below/beside the icon | drawn as the resource's caption |
| `crosscut.id` | MUST be unique within its row | none directly | used as the crosscut's stable SVG group id |
| `crosscut.bounds` | MUST be `member-hull` or `row-span` | selects the geometry-derivation rule (member hull vs. full row span) — see Milestone 4 step 8 | selects which drawn boundary shape/inset applies |
| `crosscut.members[]` | each id MUST resolve to an authored resource/area actually present in this crosscut's row (else `KVD-CONTENT-*`) | determines which rendered instances (post cell-each mirroring) the hull/span is computed from | (indirect — determines what the drawn boundary encloses) |
| `crosscut.label` | none beyond type-check | may reserve space if the layout profile places the label outside the boundary (Reference B) | drawn as the crosscut's label |
| `crosscut.decoration` | same as `resource.*` above | contributes an intrinsic box placed in the crosscut's own center strip (member-hull only) | drawn as an icon inside the hull's center strip |
| `domain.outsideLeft[]` / `outsideRight[]` | length MUST be ≤ 6 (§8 OQ1) | stacked vertically outside the partition block, sized by their own resource intrinsic sizes | drawn as a vertical icon+label stack |
| `row.outward` (added CONTRACT.md §2.12, 2026-08-13) | each side's list length MUST be ≤ 3; `mode: independent` requires ≥1 side present | reserves a global (all-rows) zone at each partition's own OUTER edge, widening `partitionWidth`; row height also grows to fit it if taller than the cell content | drawn as `data-kind="outward-resource"` icon+label, vertically centered on the row |
| `row.outward` members vs. `crosscut.members` | a `crosscut.members` entry MUST NOT resolve to an `outward` resource - `authoredIdsInRow` deliberately excludes them (`src/model-walk.js`) | `outward` resources never contribute to a crosscut's member-hull bounding box | an `outward` resource is never enclosed by that row's crosscut, regardless of bounds policy |
| `area.decoration` (added CONTRACT.md §2.13, 2026-08-14) | same product/duplicate-id checks as any `resource` (`collectResources`/`collectFinalIds` in `model-walk.js`); `id`+mirroring-suffix rules identical to the area's own resources | positioned at the area's own top-right corner, inset by `cellPadding` - explicitly does NOT affect the area's own measured `contentWidth`/`contentHeight` (a paint-layer overlay, not flow content) | drawn as `data-kind="area-decoration"` icon+label at that fixed corner |
| `area.decoration` vs. `crosscut.members` | same exclusion as `row.outward` above, for the same reason (`authoredIdsInRow` never includes it) | never contributes to a crosscut's member-hull bounding box | an area's decoration is never enclosed by that row's crosscut |

## Layout profile schema

| Surface construct | Validation effect | Layout effect | Rendering effect |
|---|---|---|---|
| `spacing.rowGap` | MUST be > 0 | added between each pair of stacked rows | (indirect — changes row y-coordinates) |
| `spacing.partitionInnerPadding` | MUST be ≥ 0 | insets a partition's rows from its own boundary | (indirect) |
| `spacing.cellPadding` | MUST be ≥ 0 | insets an area's resources from its own boundary | (indirect) |
| `spacing.centerMinWidth` | MUST be > 0 | floors the center column's computed width | (indirect — changes partition x-coordinates) |
| `spacing.scopeInset` | MUST be ≥ 0 | insets the scope frame from the partitions+center block | (indirect) |
| `spacing.crosscutInset` | MUST be ≥ 0 | insets a crosscut's boundary from its bounded content | (indirect) |
| `spacing.outsideStackGap` | MUST be ≥ 0 | vertical gap within one outside stack | (indirect) |
| `spacing.outsideStackOffset` | MUST be > 0 | horizontal gap between an outside stack and the main block | (indirect) |
| `alignment.cellContentAlign` | MUST be `start` or `center` | resolves resource placement when an area is larger than its resources' intrinsic size | (indirect) |
| `spacing.outwardGap` (added 2026-08-13) | MUST be ≥ 0 | gap between a row's `outward` resource(s) and the cell content on that same side | (indirect) |
| `textBounds.resource.maxWidth` (added 2026-08-13) | MUST be > 0 | a resource label wraps in Y once it would exceed this width in X, instead of continuing to widen its own box - `kaavando-components/text-layout.js`'s `wrapText()` | selects how many `<tspan>` lines that label's `<text>` gets (SVG-CONTRACT.md §6) |
| `textBounds.resource.maxLines` (added 2026-08-13) | MUST be 1-4 | caps how many lines a resource label may wrap to before the remainder is truncated with `…` | same - the last emitted `<tspan>` ends in `…` when truncated |

## Presentation profile schema

| Surface construct | Validation effect | Layout effect | Rendering effect |
|---|---|---|---|
| `tokens.*` | referenced tokens MUST exist (else `KVD-PRES-*`, brief §9's worked example) | none directly | resolved wherever a rule references `{"token": "..."}` |
| `typography.family` | MUST be a known family (font availability is an asset-layer concern) | **metric-affecting**: changes measured label widths | sets default font family |
| `typography.size` | MUST parse as a `length` | **metric-affecting**: changes measured label boxes | sets default font size |
| `typography.color` | MUST resolve (literal or token) | paint-only | sets default text color |
| `rules[].selector` | MUST match the closed grammar (§ schema) and MUST be unique across `rules` (no cascade — duplicate is a compile error, not an override) | none directly | selects which structural/content role a rule paints |
| `rules[].properties.fill` | color MUST resolve | paint-only | fill color |
| `rules[].properties.borderColor` | color MUST resolve | paint-only | stroke color |
| `rules[].properties.borderWidth` | MUST parse as `length` | **metric-affecting**: thicker borders can change an element's occupied box | stroke width |
| `rules[].properties.borderStyle` | MUST be `solid` or `dashed` | paint-only | stroke dash pattern |
| `rules[].properties.accentColor` | color MUST resolve | paint-only | secondary/accent paint (Reference A's colored area bands) |
| `rules[].properties.icon` | MUST resolve to a mapped asset | **metric-affecting** (supplies the icon's own intrinsic box) | selects the drawn icon |
| `rules[].properties.iconSize` | MUST parse as `length` | **metric-affecting**: directly sets the icon's measured box | icon's rendered size |

## ID resolution rule (referenced by `content.schema.json`'s `cells.mirrored` and `crosscut.members`)

A `cells.mode: "mirrored"` area is authored once but instantiated twice — once per partition.
Every id inside it (the area's own id, and each of its resources' ids) is suffixed at compile
time: `<authoredId>@left` and `<authoredId>@right`. This:

- avoids inventing the brief §6 example's glob syntax (`members: web.*`) for something a plain
  resolution rule already covers: a `crosscut.members` entry naming an authored id that came
  from a mirrored cell resolves to **both** derived instances automatically, since a crosscut
  wanting "this thing in both partitions" is the only demonstrated use case in either reference;
- keeps `crosscut.members` referencing content the author actually wrote, not a
  compiler-internal naming convention they'd have to know about;
- gives every rendered element (mirrored or not) one unique, stable SVG id for Milestone 6/7's
  independent observer to key off of.

An `independent`-mode area's ids are used exactly as authored (no suffix), since it only ever
produces one instance.
