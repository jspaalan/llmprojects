# `domain-slices@0.1` — SVG output contract

**Status:** Milestone 6 deliverable, same process as `paired-partition-map@0.1`'s own
SVG-CONTRACT.md (that file's header explains hard constraints #8/#9 this one also follows).

## 0. No edges in v0.1

Same as `paired-partition-map@0.1` - no edges/connections exist in this dialect's content
schema, so none of the brief's marker/arrowhead observer machinery applies.

## 1. Allowed elements (closed set)

| Element | Purpose | Allowed attributes |
|---|---|---|
| `<svg>` | Root; canvas bounds. ALSO permitted nested (see §2 - the one way this dialect's subset differs from `paired-partition-map`'s) | `xmlns`?, `width`, `height`, `viewBox`?, `x`?, `y`? |
| `<rect>` | domain frame, resource icon placeholder | `id`, `data-kind`, `data-variant`?, `x`, `y`, `width`, `height`, `fill`, `stroke`, `stroke-width`, `stroke-dasharray`? |
| `<text>` | domain label, resource labels | `id`, `data-kind`, `data-width`, `data-height`, `x`, `y`, `dominant-baseline`, `text-anchor`, `font-family`, `font-size`, `fill` |
| `<tspan>` | One line of a (possibly wrapped) `<text>` label | `x`, `dy` |
| `<style>` | Exactly one, first child of the ROOT `<svg>` only - font embedding | none (content checked, not attributes) |
| `<g>` | Purely structural icon+label grouping - same SVG-editor-selectability reasoning as `paired-partition-map`'s own SVG-CONTRACT.md §1 addendum (2026-08-16). As of 2026-08-17 this dialect's OWN renderer emits one too, for every slice resource with a label (fixing the identical stacked-rect bug that dialect had - see `src/layout.js`'s `measureResource`) - not merely tolerated from an embed anymore | `id`, `data-kind` (no geometry) |

No `<path>`/`<line>`/`<image>`, no `<script>`, `<animate>`/`<animateTransform>`, `<filter>`,
`<foreignObject>`, no `on*` event-handler attribute, and (§3) no `transform` attribute anywhere,
including on `<g>`.

## 2. Nested `<svg>`: embedding, not general composition

**This is the one structural difference from `paired-partition-map@0.1`'s own SVG-CONTRACT.md**,
which permits `<svg>` only as the document root. Here, CONTRACT.md §4's whole reason to exist -
embedding another dialect's already-rendered diagram - requires exactly one more case: a nested
`<svg x=".." y=".." width=".." height="..">` element, standing in for one `embedded`-mode slice,
with its own `width`/`height`/`viewBox`/content completely untouched (this dialect never inspects
or depends on what's inside it - CONTRACT.md §4). `x`/`y` position it; **no `transform`
attribute is used even here** - positioning via `x`/`y` on a nested `<svg>` is native SVG
behavior, not a transform, so the "no transforms" rule (§3) still holds without exception.

A nested `<svg>` is treated by `src/svg-observer.js` as ONE opaque scene element
(`data-kind="slice-embedded"`, sized by its own `width`/`height` attributes) - the observer does
NOT recurse into its content. Whatever's inside is that embedded diagram's own, independently
testable concern (its own dialect's own SVG-CONTRACT.md, its own observer, run separately against
it directly - hard constraint #9 still holds, just one level removed).

## 3. Coordinate system: no transforms, ever

Same rule as `paired-partition-map@0.1` SVG-CONTRACT.md §3, extended to cover nested `<svg>`
positioning: never a `transform` attribute, anywhere, including on a nested `<svg>` (§2 explains
why `x`/`y` are sufficient and no exception is needed).

## 4. Stable IDs

Every `<rect>`/`<text>`'s `id` is its corresponding `src/layout.js` element's own stable id.
A nested (embedded) `<svg>` keeps its OWN `id`-space entirely - `domain-slices` never assigns or
rewrites ids inside it (CONTRACT.md §4: it never inspects what it embeds). This means a
`domain-slices` document's own element ids and an embedded diagram's own element ids are never
required to be mutually unique - they are two independent id namespaces, same as two unrelated
files.

## 5. `data-kind`

One of `domain | domain-icon | domain-label | resource | resource-label | slice-embedded`.
`slice-embedded` is unique to this dialect: it marks the nested `<svg>` wrapper itself, not
anything inside it.

## 6. Text handling

Identical mechanism to `paired-partition-map@0.1` SVG-CONTRACT.md §6: `data-width`/`data-height`
approximate ink boxes, `dominant-baseline="text-before-edge"` + `text-anchor="start"` always set
explicitly (not the misleadingly-named `hanging` - see that file's own note on why), one or more
`<tspan>` lines per `<text>`, wrapping/truncation governed by this dialect's own
`layout-profile.schema.json`'s `textBounds.resource` via the same shared
`kaavando-components/text-layout.js`.

## 7. Paint properties

Identical mapping to `paired-partition-map@0.1` SVG-CONTRACT.md §7 (`fill`/`stroke`/
`stroke-width`/`stroke-dasharray`, `transparent` normalized to `none` for the same
cross-renderer-support reason).

## 8. Font embedding

Identical mechanism and the exact same embedded font as `paired-partition-map@0.1`
SVG-CONTRACT.md §8 (`kaavando-components/embed-font.js` - one `<style>` with one `@font-face` rule,
base64 `data:` URI, first child of the ROOT `<svg>` only, never inside a nested/embedded one -
an embedded diagram brings its own `<style>` block already, from when it was rendered
independently; `domain-slices` does not strip or deduplicate it, so a document with an embedded
slice legitimately contains the same font embedded twice. A deliberate simplification, not an
oversight - see CONTRACT.md §4: each dialect's output stays independently self-contained even
after composition, so an embedded diagram extracted back out on its own is still valid,
standalone, and correctly rendered).

## Exit criterion (brief's own wording)

> Deliberately corrupting the final SVG without changing the production scene model is detected
> by the observer.

Same approach as `paired-partition-map@0.1`'s own `test/svg.test.js` - see that file for the
established pattern this dialect's own tests follow.
