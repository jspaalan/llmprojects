# `azure-cloud-infrastructure@0.1` — SVG Output Contract

v0.1 scope note (see `CONTRACT.md` §0.2): no independent observer/predicate suite reads this
back yet — `test/svg.test.js` checks structure directly against the rendered string.

## Elements

- `<svg>` root: `viewBox="0 0 W H"`, `role="img"`, `aria-label` = the document's `title` if
  present.
- `<style>` (early child): `kaavando-components/embed-font.ts`'s `interFontFaceStyleTag()`
  output, unmodified — the same self-contained-font mechanism every other dialect uses
  (`AGENTS.md`'s "exported SVG must be self-contained" lesson).
- `<defs>` (icon sprite sheet): one `<symbol id="azico-<slug>" viewBox="0 0 18 18">` per
  curated icon actually referenced in the pack build (`ICON_DEFS`, `src/icons.generated.ts`) —
  always the FULL curated set, not filtered down to only the products this particular document
  uses (simpler and cheaper than per-document filtering; a few unreferenced `<symbol>`s cost
  nothing since nothing draws them). Every internal id inside a symbol (gradients, occasionally
  a clip-path) is prefixed `azico-<slug>--` at build time so no two icons' ids can collide once
  concatenated (`scripts/build-icons.mjs`'s own header).
- A second `<defs>` holding exactly one shared `<marker id="azure-cloud-infrastructure-
  arrowhead">`, reused by every access-path `<line>`'s `marker-end`.
- `<g data-kind="container" data-container-id="<id>" data-container-kind="<kind>"
  data-depth="<n>">` — one per container, in PRE-ORDER document order (a parent's own `<g>`
  always appears before its children's), so a nested child's fill paints on top of its
  parent's. Contains exactly:
  - one `<rect rx="6">` (fill/border resolved from `data-depth` via CONTRACT.md §4's table);
  - one `<text>` holding the container's own single-line title (no `<tspan>` wrapping — titles
    never wrap, CONTRACT.md §3.3).
- `<g data-kind="resource" data-resource-id="<id>" data-product="<product>">` — one per leaf
  resource. Contains exactly:
  - one `<use href="#azico-<slug>">` (`x`/`y`/`width`/`height` from the resource's own
    `IconLabelBlock`-computed icon rect);
  - one `<text text-anchor="middle">` with one `<tspan>` per wrapped label line (up to 2).
- `<line data-kind="access-path" data-actor-id="<id>" data-target="<id>">` with a
  `marker-end` arrowhead — one per `AccessPath`, solid or `stroke-dasharray="6 4"` per its own
  `style`. Followed by a sibling `<text>` holding that access path's own label (not nested
  inside the `<line>`).
- `<g data-kind="actor" data-actor-id="<id>" data-actor-kind="<person|service>">` — one per
  actor, drawn LAST (after every access-path line, so an actor box's own fill sits on top of
  any line that happens to touch its edge). Contains exactly one `<rect rx="8">` (dashed only
  for `kind="service"`) and one `<text text-anchor="middle">` with up to 2 `<tspan>`s.

## Stable ids

`data-container-id`/`data-resource-id`/`data-actor-id` are the AUTHORED ids, unique across the
**entire** document (CONTRACT.md invariant 2) — unlike era-dataflow's own per-era id scoping,
there is no "same id, different scope" case here at all; every id in the output is globally
unique by construction. `data-product` is the resource's own content-layer identity, not an id
— many resources commonly share one `data-product` value (e.g. two Container Apps).

## Colors

Exactly CONTRACT.md §4's fixed values — no other container/actor fill or stroke appears
anywhere in v0.1 output. Icon colors come from the curated SVGs themselves, unmodified (see
`assets/icons/LICENSE-NOTICE.md`) — not resolved through this dialect's own presentation
tables at all.
