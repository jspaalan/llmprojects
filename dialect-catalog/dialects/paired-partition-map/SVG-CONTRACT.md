# `paired-partition-map@0.1` — SVG output contract

**Status:** Milestone 6 deliverable (brief "Milestone 6: define the independent SVG output
contract"). Defines the SVG subset `src/render-svg.js` MUST emit and `src/svg-observer.js`
independently parses back into a canonical scene, per hard constraint #8 ("Treat the final SVG
as an independent observation boundary") and #9 ("Keep the observer implementation independent
of production geometry helpers").

## 0. No edges in v0.1

CONTRACT.md §5 excludes edges/connections entirely from `paired-partition-map@0.1`. The brief's
marker/arrowhead/routing observer machinery (§§11-13: marker footprints, ingress ports,
directed segments, the five routing-failure invariants) has **no applicable target in this
dialect** and is deliberately not built here. It becomes relevant only for a future
edge-supporting dialect, which would extend this contract with `<path>` + marker elements and
their own observer support.

## 1. Allowed elements (closed set)

| Element | Purpose | Allowed attributes |
|---|---|---|
| `<svg>` | Root; canvas bounds | `width`, `height`, `xmlns`, `viewBox` |
| `<rect>` | Every box (domain frame excluded - see §2), area, partition, center, scope, crosscut, resource icon placeholder | `id`, `data-kind`, `data-variant`?, `x`, `y`, `width`, `height`, `fill`, `stroke`, `stroke-width`, `stroke-dasharray`? |
| `<text>` | Every label (area/resource/etc.) | `id`, `data-kind`, `data-width`, `data-height`, `x`, `y`, `dominant-baseline`, `text-anchor`, `font-family`, `font-size`, `fill` |
| `<tspan>` | One line of a (possibly wrapped) `<text>` label - §6 | `x`, `dy` |
| `<style>` | Exactly one, first child of `<svg>` - font embedding, §8 | none (content is checked, not attributes) |
| `<g>` | Purely structural: wraps an icon+label pair (a header, an edge attachment, an inline outside-resource, or any resource with a label) so an SVG editor treats the two as one selectable/movable object - added 2026-08-16, see the addendum below | `id`, `data-kind` (no `x`/`y`/`width`/`height` - it never carries geometry of its own; its children's coordinates stay absolute, per §3) |

No other element is permitted: no `<path>`/`<line>`/`<image>` (no edges, no real icon
rasterization yet), no `<script>`, `<animate>`/`<animateTransform>`, `<filter>`, `<foreignObject>`,
or any `on*` event-handler attribute, and (§3) no `transform` attribute anywhere, including on
`<g>`. `src/svg-observer.js`'s `validateSvgSubset()` treats every one of these as a conformance
violation, not a silent no-op - including a `<style>` present more than once, or containing
anything other than exactly the one `@font-face` rule §8 specifies (arbitrary CSS is still not
part of the verified subset just because one narrow `<style>` use case now exists).

**`<g>` addendum (2026-08-16):** `src/svg-observer.js`'s `observeSVG()` deliberately does NOT
scan into `<g>` for scene elements - it still finds every `<rect>`/`<text>` by pattern regardless
of what wraps them, so grouping is invisible to every existing kind/geometry/overlap check. Only
icon+label PAIRS get grouped (a container's own background rect - `area`, `scope`, `partition`,
`center`, `crosscut` - is never grouped with its header, so dragging a header in an SVG editor
can never accidentally drag the whole container). A `<g>`'s own `id` exists purely for the SVG
editor's object list; nothing in this contract or `svg-observer.js` requires or checks it.

## 2. Canvas bounds

The domain box is never drawn as a visible `<rect>` - it IS the `<svg width height>` pair
(brief's own directed-box model doesn't require every conceptual box to be a visible mark; the
domain's bounds are already fully recoverable from the root element, so a redundant invisible
rect would only add a case the observer has to special-case away). `src/svg-observer.js` reads
`domain` as `{x: 0, y: 0, width, height}` from the root `<svg>` attributes.

## 3. Coordinate system: one flat space, no transforms

Every `<rect>`/`<text>` carries its own absolute `x`/`y` in the single top-level coordinate
space `computeLayout()` already produces (src/layout.js emits absolute, not
relative-to-parent, coordinates). **v0.1 uses no `transform` attribute anywhere** - not on
`<svg>`, not on any child. This is a deliberate simplification, not an oversight: nothing in
this dialect's geometry is rotated, skewed, or nested in a moving coordinate frame, so "transforms
the observer can flatten" (brief §Milestone 6) has nothing to flatten yet. A future dialect
that needs local coordinate frames would have to extend both the renderer AND
`svg-observer.js`'s (currently transform-free) parser together.

## 4. Stable IDs

Every `<rect>`/`<text>`'s `id` attribute is exactly the corresponding `src/layout.js` element's
own `id` (already unique within one document - content.schema.json's duplicate-id checks and the
`@left`/`@right` mirroring-suffix convention guarantee this, see TRACEABILITY.md). IDs are never
regenerated or renumbered at render time.

## 5. `data-kind` (and `data-variant`)

SVG has no native "this rect represents an area vs. a crosscut" concept, and inferring kind from
`id` shape would silently couple the observer to the content layer's own id-naming conventions
(a real independence leak, not just a style nit). Every element instead carries an explicit
`data-kind` attribute - one of `partition | center | scope | area | crosscut |
crosscut-decoration | resource | center-resource | outside-resource | outward-resource |
area-decoration | area-icon | scope-icon | scope-edge-attachment | area-label | scope-label |
resource-label` - and, where a presentation selector would target it by variant
(`area.<id>`, `crosscut.<id>`, `resource.<id>`), a `data-variant` attribute carrying that bare
(pre-suffix) id. This is itself part of the verified subset, not an implementation leak: a
conformant renderer for this dialect MUST emit these two attributes exactly as specified here.

**Milestone 7 addition:** `area` and `crosscut` elements additionally carry `data-row`, the
owning row's own authored id (CONTRACT.md's row model - `predicates.js`'s row-alignment
predicate groups elements by this attribute rather than inferring row membership from `id`
shape, for the same independence reason `data-kind`/`data-variant` exist). A row's empty-cell
slot (CONTRACT.md §2.7) is not drawn as any element at all (there is nothing to give it a fill/
stroke/label), so `data-row` grouping only ever finds the side(s) that actually have content -
row-alignment predicates can verify two present sides agree, but cannot yet visually assert
anything about a row with only one side present. Recorded as a known limitation, not silently
elided.

## 6. Text handling

No real glyph/font-metrics library is wired up yet (measure.js's own documented limitation -
also on the brief's own "Decisions that remain open" list). `<text>` elements therefore carry
`data-width`/`data-height` mirroring the same approximated ink box `measure.js` used to lay out
the diagram, so the observer can validate text placement without re-measuring glyphs itself.
Revisit together if/when a real text-measurement backend is integrated - at that point
`data-width`/`data-height` should be dropped in favor of the observer measuring the rendered
`<text>` itself (closer to brief §10's spirit of an independent observation boundary).

**Wrapping and truncation (CONTRACT.md's text-wrap addendum).** A resource label may not fit on
one line - `layout-profile.schema.json`'s `textBounds.resource` gives it a `maxWidth`/`maxLines`
budget, and `kaavando-components/text-layout.js`'s `wrapText()` (dialect-agnostic - see that module's
own header) produces one or more lines, truncating with `…` if the content still doesn't fit
within `maxLines`. Every `<text>` element's content is therefore one or more `<tspan>` children,
**never** raw text directly inside `<text>` - even an unwrapped single-line label gets exactly
one `<tspan>`, so `src/svg-observer.js` only ever has one shape to parse. Each `<tspan>` repeats
`x` (so every line stays left-aligned, rather than SVG's default of continuing horizontally from
the previous line) and sets `dy` to `0` on the first line, `${LINE_HEIGHT_EM}em` on every
subsequent one. Area and crosscut labels are not wrapped in v0.1 (no `textBounds` entry exists
for them yet - CONTRACT.md's Addendum explains why resource labels landed first) but still use
this same one-`<tspan>` shape, for a single element shape the observer has to handle.

Every `<text>` MUST carry `dominant-baseline="text-before-edge"` explicitly. (NOT
`dominant-baseline="hanging"` - despite the name, `hanging` is the Devanagari-style hanging
baseline near cap-height, not "top of the text box"; a first version of this renderer used it,
which looked plausible for top-anchored area labels but caused real bottom-edge overflow for
resource labels, whose `y` is computed backward from a precise `box.y + box.height - labelHeight`.)
`x`/`y` on the `<text>` element itself are ALWAYS the top-left corner of the label's own box (this
dialect's whole geometry model is top-left-origin), regardless of `text-anchor` below - SVG's
default text baseline is NOT the box top, so omitting `dominant-baseline` renders glyphs noticeably
above the intended position (a real bug found by rasterizing and looking, not by any test: a label
ended up flush against its enclosing area's top edge instead of respecting `cellPadding`).

`text-anchor` is `"start"` for area/crosscut labels always (v0.1 has no per-profile alignment
concept for them). For resource labels (`data-kind` one of `resource`, `center-resource`,
`outward-resource`, `outside-resource`, `area-decoration`, `crosscut-decoration`) `text-anchor` is
`"start"` or `"middle"` per the active layout profile's `alignment.resourceTextAlign`
(`layout-profile.schema.json`) - but only when `iconLabelLayout.resource`/`outsideResource` is one
of the two STACKED arrangements (`"icon-above-label"`/`"label-above-icon"`); `"beside"` labels are
always `text-anchor="start"` regardless (see the `iconLabelLayout` addendum below). When it's
`"middle"`, each `<tspan>`'s own `x` is set to the label box's horizontal CENTER instead of its
left edge - a child `<tspan>` with an explicit `x` overrides the parent `<text>`'s positioning for
that line (SVG semantics), so the parent `<text>`'s own `x`/`data-width` still literally describe
the label's own box's left edge/width either way, and `src/svg-observer.js`'s box model reading
those two attributes is unaffected by which alignment is active. `"start"` remains the schema
default so profiles authored before this field existed keep their exact prior rendering.

**`iconLabelLayout` (2026-08-17 rewrite - every resource-family element is now an IconLabelBlock):**
`kaavando-components/icon-label-block.ts`'s `resolveIconLabelBlock()` is the ONE shared primitive behind every
icon+label pair this dialect draws - `layout.js`'s `placeIconLabelBox()` is a thin adapter from its
relative geometry to this dialect's absolute coordinate space. `iconLabelLayout.resource`
(area/center/outward/decoration elements) and `iconLabelLayout.outsideResource`
(`domain.outsideLeft`/`outsideRight`) each pick one of three arrangements: `"beside"` (icon then
label, side by side - `text-anchor="start"` always), `"icon-above-label"` (stacked, icon on top -
the schema default, and the AWS-reference-typical look for a leaf service icon), or
`"label-above-icon"` (stacked, label on top). Whichever arrangement, the drawn `<rect>` keeps its
element's own established `data-kind` (`resource`/`center-resource`/`outward-resource`/
`outside-resource`/`area-decoration`/`crosscut-decoration`) and bare/suffixed id exactly as before -
only its GEOMETRY changed. The two are wrapped in one `<g>` (§1's icon+label grouping addendum).

Before this rewrite (through 2026-08-16), `resource`/`outsideResource` only had a "stacked"/
"inline" choice, and "stacked" (the schema default at the time) meant a real bug: the icon
"region" and the label shared ONE `<rect>` stretched to `max(iconSize, labelWidth)` - so a label
wider than its icon made the drawn shape balloon to match the LABEL's width, with no actual
icon-sized shape ever drawn (diagnosed from a screenshot: "EC2 instances (Web)" rendered as one
solid box with no separable icon at all). `"icon-above-label"` now means what "stacked" always
should have: a fixed `iconSize` icon, with the label as its own separately-sized/positioned
`<text>`.

**`iconLabelLayout.area`/`.scope` (container headers):** same three arrangements (plus `"none"` -
the container has no header at all beyond its plain label, or no `icon` was authored), applied to
an area's or the scope frame's own top-left header instead of a resource. This dialect's own
default profile uses `"beside"` for both (the AWS-reference look for a VPC/subnet label: small
icon, label immediately to its right) - a `<rect data-kind="area-icon">`/`<rect
data-kind="scope-icon">` at the container's own top-left corner (painted via the
`resource`/`resource.<id>` selector, not `area`/`scope` - those selectors already govern the
container's own big background fill/border, the wrong paint for a small icon glyph), with the
label `<text data-kind="area-label">`/`<text data-kind="scope-label">` immediately beside it,
`text-anchor="start"` ALWAYS (never `"middle"`, regardless of `resourceTextAlign` - a "beside"
label sits beside a fixed-position icon in its own sub-area, never centered inside a shared box the
way a stacked resource label can be), vertically centered against the icon's own height. A
container with no `icon` authored renders its label-only header exactly as before regardless of
this setting - purely additive, not a behavior change for existing content. The scope frame's own
label ALWAYS renders regardless of `iconLabelLayout.scope` (a real, always-present v0.1 gap, fixed
independently of this field - see the scope-frame addendum below); this field only controls
whether an authored scope `icon` additionally draws beside it.

Independently, `alignment.outsideStackAlign` (layout-profile.schema.json) controls whether each
`domain.outsideLeft`/`outsideRight` item is left-aligned within the stack's own shared width
(`"start"`, v0.1's original behavior - ragged wherever item widths differ) or centered on one
shared vertical line (`"center"`) - orthogonal to which `iconLabelLayout.outsideResource`
arrangement is active.

**Post-Milestone-7 addition - the scope frame's own label/icon:** v0.1 never rendered
`domain.scope.label` at all, in any mode - CONTRACT.md §2.11 always allowed the field, but
render-svg.js simply never drew it (a real, always-present gap, found and fixed together with the
other two additions on this list, not a regression from either of them). A scope now ALWAYS gets a
`<text data-kind="scope-label">`, flush at the scope frame's own literal corner (0px offset, the
same corner-pinning contract §6's alignment addendum gives an area's header) - independent of
`iconLabelLayout.scope` below. That field only controls whether an authored scope `icon`
(content.schema.json) ADDITIONALLY draws a `<rect data-kind="scope-icon">` beside the label (paint
via the `resource` selector, same reasoning as `area-icon`: `scope` itself already governs the
frame's own big background/border). A cross-cutting container spanning BOTH partitions (e.g. a
VPC) plays the exact same "top-left icon+label header" role an area plays for one partition's own
cell, so this reuses the identical geometry function, not a separate implementation. Because the
header is flush at the scope's own corner with zero inset, `spacing.scopeInset` is now also the
only vertical clearance available for it - see that field's own note in
layout-profile.schema.json.

**Post-Milestone-7 addition - `domain.scope.edgeAttachments`:** a DIFFERENT construct from
`domain.outsideLeft`/`outsideRight` (CONTRACT.md §2.10) - those float in their own column with no
visual relationship to the scope's own border; an edge attachment's `<rect
data-kind="scope-edge-attachment">` is instead centered ON the scope frame's own left or right
border line (half its width inside the scope, half outside - a real AWS reference draws gateway-
style resources, e.g. an S3 gateway or a transit/VPN gateway, straddling a VPC's own boundary this
way). Grouped by `edge`, stacked and vertically centered as a group on that edge (same vertical-
stacking shape `domain.outsideLeft` itself uses, just anchored differently). The label
(`<text data-kind="resource-label">`) always continues OUTWARD from the icon, away from the
scope's own content - `edge: "left"` puts the label to the icon's LEFT, `edge: "right"` to its
RIGHT - so it can never overlap the partition block sitting just behind the icon's inner half.

## 7. Paint properties

`fill`, `stroke`, `stroke-width`, `stroke-dasharray` (only ever `"6 4"` for `borderStyle:
dashed`, or omitted for `solid`) map directly from a resolved presentation rule
(`src/presentation.js`'s `computedPropertiesFor`) or a fixed default (`fill="none"`,
`stroke="none"`) when no rule targets that element. `borderStyle: "dashed"` is the only
presentation property with more than one legal SVG serialization, and its mapping is fixed here,
not left to the renderer's discretion, per the brief's "no arbitrary layout properties"/closed-world
principle extended to output.

## 8. Font embedding

Every rendered SVG embeds its own font, rather than naming a `font-family` and trusting whatever
happens to be installed on the machine that opens it - see `kaavando-components/embed-font.js`'s own header
and `kaavando-components/fonts/inter/SOURCE.md` for the full reasoning (the short version: relying on an
installed font is exactly what caused a real, visible text-overflow bug once a colleague opened
a rendered SVG on a machine without the font this dialect's presentation profiles named).

`src/render-svg.js` prepends exactly this, as the **first child of `<svg>`**, before any
`<rect>`/`<text>`:

```html
<style>@font-face{font-family:"Inter";font-style:normal;font-weight:400;src:url(data:font/woff2;base64,...) format("woff2");}</style>
```

One `<style>`, one `@font-face` rule, one weight (400/regular - CONTRACT.md's content schema has
no bold/emphasis concept), one subset (`latin` - neither reference image evidences non-Latin-script
content), embedded as a base64 `data:` URI so the SVG stays a single, fully self-contained
portable file (the same principle CLAUDE.md's own "exported SVG must be self-contained" lesson
already states, extended
here from paint properties to glyphs). `src/svg-observer.js`'s `validateSvgSubset()` checks the
`<style>` content against this exact shape - font embedding is a narrowly-scoped, verified
addition to the subset, not a general "arbitrary CSS is now allowed" door. A presentation
profile's `typography.family` SHOULD name `"Inter, ..."` with this same embedded font first in
its fallback chain, though nothing currently enforces that a profile author didn't pick a
different family name than what's actually embedded - revisit if that mismatch ever causes a
real problem (hard constraint #15: no machinery without demonstrated need).

## Exit criterion (brief's own wording)

> Deliberately corrupting the final SVG without changing the production scene model is detected
> by the observer.

`test/svg.test.js` exercises this directly: render a valid document, string-mutate the resulting
SVG text (change a `width`, delete an `id`, inject a forbidden `<script>` tag) without touching
`content`/`layoutProfile`/`presentation`, then show the observer's parsed scene (or
`validateSvgSubset()`'s violation list) reflects the corruption - proving the observer reads the
artifact itself rather than trusting cached production geometry.
