# `era-dataflow@0.7` — SVG Output Contract

v0.4 scope note (see `CONTRACT.md` §0.2): no independent observer/predicate suite reads this
back yet — `test/svg.test.js` checks structure directly against the rendered string. This
document still exists because it's cheap and is the thing a future observer would be built
against.

## Elements

- `<svg>` root: `viewBox="0 0 W H"`, `role="img"`, `aria-label` = the document's `title` if
  present.
- `<style>` (first child): `kaavando-components/embed-font.ts`'s `interFontFaceStyleTag()` output, unmodified
  — the same self-contained-font mechanism every other dialect uses (AGENTS.md's "exported SVG
  must be self-contained" lesson).
- `<rect data-kind="era-band" data-era="<era label>">` — one per era, full document height,
  alternating fill (CONTRACT.md §5), drawn first (behind everything).
- `<text data-kind="era-header">` — one per era, the column's `era` label, bold.
- `<line data-kind="era-transition">` with a `marker-end` arrowhead — one per adjacent era pair.
- `<g data-kind="node" data-node-id="<id>" data-node-kind="system|humanRole" data-era="<era>"
  data-track="<track>"? data-status="new|changed|coexisting|retired"?>` — one per implied node,
  containing:
  - exactly one `<rect>` (fill/border/dash per CONTRACT.md §5's status resolution — `data-node-
    kind` is carried for reference only and no longer affects fill/border, §0.4; `rx` rounded);
  - one `<text>` with up to three possible tspan groups, in this order: (v0.5) only when
    `nodes[id].stereotype` was given, a group ABOVE the main label (`font-size="11"`,
    `opacity="0.8"`, CONTRACT.md invariant 19); the main label itself (one `<tspan>` per
    wrapped line, `font-size="14"`); and, only when `nodes[id].sublabel` was given, a group
    BELOW it (`font-size="11"`, `opacity="0.8"`) — all present groups centered together
    within the box (CONTRACT.md invariants 11/19);
  - (v0.3) only when `nodes[id].note` was given, one `<g data-kind="node-note" data-note="<
    text>">` badge (see below), anchored to the node's own top-right corner.

  `data-track`/`data-status` are omitted entirely (not written as empty strings) when the node
  has neither.
- `<line data-kind="flow" data-from="<id>" data-to="<id>" data-status="new|changed|retired"?>`
  with a `marker-end` arrowhead — one per `flow`. Stroke color and `stroke-dasharray` (v0.4,
  `new` added v0.6) resolve from the flow's own `status` (CONTRACT.md §5/invariant 17-18) —
  `data-status` is omitted entirely when the flow has none.
- `<text data-kind="flow-label" data-message-type="<messageType>">` — one per flow, `text-
  anchor` `"start"` or `"end"` depending on which side the arrow leans (CONTRACT.md §3.8), with
  two possible tspan groups: the messageType line(s) (`font-size="12"`) and, only when
  `flows[].trigger` was given (v0.3), a second, smaller/muted group (`font-size="11"`, `fill=
  "#5B6B80"`, `opacity="0.85"`) beneath it (CONTRACT.md invariant 14) — both centered together
  around the label's own y, same "stack two blocks" shape as a node's own sublabel.
- (v0.3) only when `flows[].note` was given, one `<g data-kind="flow-note" data-note="<text>">`
  badge (see below) beside the flow's own line, as a sibling of `<line data-kind="flow">` and
  `<text data-kind="flow-label">` in document order (not nested inside either).
- (v0.3) **Badge shape** (`node-note`/`flow-note`, CONTRACT.md invariant 15): one `<circle
  cx=".." cy=".." r="..">` (`r="11"` for a node badge, `r="9"` for a flow badge) plus one
  `<text text-anchor="middle" dominant-baseline="middle">` holding the note string, both using
  CONTRACT.md §5's one fixed badge treatment (`fill="#FFFFFF"`, `stroke`/text `fill=
  "#111827"`).
- Exactly one `<marker>` def (id `era-dataflow-arrowhead`), reused by every `<line>`'s
  `marker-end` — a single shared arrowhead shape, not one per line.
- (v0.7) only when the top-level `legend` was `true`, one legend band, LAST in document order
  (drawn on top, below every other element in y): `<rect data-kind="legend">` (full document
  width, `#F3F4F6`), followed by two groups' worth of content, `kaavando-components/legend.ts`'s own output
  (CONTRACT.md §0.7) — a `<text>` heading ("Nodes"/"Flows") per group, then per entry either one
  `<rect rx="4">` swatch (a node status) or one `<line>` swatch (a flow status), each paired with
  its own `<text>` label. No `data-kind` on individual swatches/labels/headings — only the outer
  band `<rect>` is tagged, since nothing inside it corresponds to a real diagram element (it's
  explanatory chrome, not content).

## Stable ids

`data-node-id`/`data-era`/`data-from`/`data-to` are the AUTHORED node ids (which, per
CONTRACT.md invariant 4, are already the display label) — not synthesized. No two nodes in the
same era can collide (schema `minLength`/dedup by construction, invariant 3); the same id in two
different eras is expected and not a collision (invariant 6), so ids are only unique **within**
one `data-kind="node"` group's own era-band, never asserted unique document-wide. `data-track`
(v0.2) is the one place two DIFFERENT node ids' `<g>` elements are expected to share a value on
purpose — that's what row alignment is keyed on. `data-note` (v0.3, on a badge's own `<g>`) is
the note's own short text, not an id — two different badges commonly share the same value (e.g.
two nodes both tagged `"1"`) by design; it's a reference key into a table outside this diagram,
not an identifier.

## Colors

Exactly CONTRACT.md §5's fixed values — no other fill/stroke appears anywhere in v0.7 output,
including the legend band's own swatches, which reuse these same values via `resolveNodeStyle()`/
`resolveFlowStyle()` rather than a separate color table (§0.7).
