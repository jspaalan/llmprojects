# Importing draw.io / LeanIX diagrams into kaavando-dsl-architecture

`kaavando import file.xml` (CLI) and the upload control in the browser demo
convert an existing free-draw diagram into a kaavando-dsl-architecture v1 document, which
is then rendered exactly like a hand-authored one.

## Input format

An **uncompressed** draw.io / mxGraph XML document (a bare `<mxGraphModel>`,
or `<mxfile><diagram>` wrapping one). LeanIX's "free-draw" diagram export is
this same format plus a thin, optional layer (`<lx-settings>`,
`<object factSheetType=... factSheetId=...>` fact-sheet bindings), so LeanIX
exports work unmodified. **Not supported**: a `<diagram>` whose body is a
compressed (base64 + deflate) blob — export/save as uncompressed XML first
(draw.io: File → Export → XML → uncheck "Compressed").

## The core problem this solves

A draw.io box has a free pixel position. A kaavando-dsl-architecture area requires an
explicit, non-overlapping grid (`SPEC.md`'s stability contract: geometry is
author-exact, never algorithmically inferred). `src/importers/toArchitectureDsl.js`
bridges this with **coordinate compression**, recursively:

1. At each containment level (starting at the canvas root), collect the
   direct children's edges (left/right/top/bottom, in coordinates local to
   the parent) into a set of column/row boundaries. The parent's own
   top-left corner (`0`) is always included, so a child's natural leading
   margin — typically exactly the space a real diagram leaves for its own
   title — is preserved rather than collapsing to zero.
2. Snap each child to the resulting grid cell span.
3. A child whose bounds don't align to a clean, non-conflicting rectangular
   span — because it overlaps a sibling, or sits at an angle the grid can't
   represent — is **not** forced into a broken area. It, and everything it
   contains, is demoted to a free-floating **overlay element**: still
   rendered, at its original absolute position, just outside the grid's
   stability guarantees.
4. Children with their own children recurse into nested split areas
   (rendered as a `frame`); children with none become a single-element leaf
   area.
5. Every level also **measures**, bottom-up: a draw.io box is sized around
   *its own* word-wrapped rendering, which the source XML never records as
   explicit line breaks, so a label needing 3 lines at kaavando-dsl-architecture's font can
   easily need more height than the original box had. Each level's row(s)
   grow to fit the tallest thing placed in them — using the same wrap
   estimate the renderer itself uses (`src/textMetrics.js`), so the two never
   disagree — and that growth cascades up through every ancestor to the
   canvas itself if needed. This only grows **row heights**, not column
   widths (see Known fidelity limitations); nothing here is a fixed,
   author-declared size to begin with, so there's no stability contract
   being violated by growing it.

This guarantees every drawio node ends up somewhere in the output — the
nested area tree or the overlay layer — never silently dropped. It does
**not** guarantee pixel-identical output: kaavando-dsl-architecture's grid-based
expressiveness trades a little visual fidelity for structural stability, by
explicit design decision (small differences are acceptable; losing content
is not).

## Language extension: free-form overlay elements

`overlays[].elements` previously only accepted `kind: "badge"` (a small
target-relative tag). It now also accepts any element `kind` with an
absolute `box: {x, y, width, height}` in canvas px, bypassing the grid
entirely — the general mechanism the importer relies on for demoted content,
and usable directly by hand-authors for one-off annotations that don't need
grid stability.

## Containment heuristic (inherited from `leanix-parser`)

An explicit mxGraph parent (other than the root layer) always wins.
Otherwise, the **smallest node whose bounding box fully contains** a node's
bounding box becomes its container. Diagrams that draw "area" boxes and
place entities visually on top of them (rather than using real mxGraph
nesting) resolve correctly under this rule. A node that geometrically (but
not semantically) contains another — e.g. a large background shape behind
an unrelated label — will be mis-nested; this is a known heuristic
limitation, not a bug to chase.

## Edges → connections

- Direction: `forward`/`backward` pick which element is `from`/`to`;
  `bidirectional` sets `style.arrow: "both"`; `undirected`/`association`
  (all-ER-cardinality edges) sets `style.arrow: "none"`.
- `dashed` line style maps to `style.dash`.
- The edge's own label plus any attached label-cell text becomes the
  connection's `label` (rendered at the path's midpoint).
- Ports are **best-effort single-slot**: the side is chosen by comparing the
  two endpoints' centers (whichever axis has the larger separation), always
  index 1. Multiple edges landing on the same side of one element currently
  overlap at that side's midpoint — there is no fan-out spacing yet (the
  hand-authored language already supports per-side port counts for this;
  the importer doesn't yet infer them from edge counts, deliberately, since
  inferring ports from usage would violate the same stability principle
  ports were built to protect. See `SPEC.md` §6a).
- An edge with a free-floating endpoint (not attached to any shape) is
  skipped, with a warning.

## Known fidelity limitations

- **Kind mapping is coarse**: every leaf box becomes a kaavando-dsl-architecture `node`,
  except draw.io's borderless "text" annotation cells, which become
  kaavando-dsl-architecture's native `text` kind (SPEC.md §4 — no box, ever; left-aligned
  by default) so they read as plain captions rather than cards. Every
  container becomes `container` (or `outline` if dashed). Other draw.io
  shape types (hexagon, cylinder, cloud, ER entities, callouts, ...) are not
  mapped to distinct kaavando-dsl-architecture visuals yet — they still render as a plain
  `node`/`container` card.
- **Row height grows to fit wrapped text, column width does not.** Each
  area's row(s) grow (see step 5 above) so a multi-line wrapped label has
  room, but a label that's simply too *wide* for its original column isn't
  currently rescued the same way — column widths still come directly from
  the source geometry. This is deliberately scoped smaller than full
  content-driven sizing (which would also need to renegotiate widths across
  column-spanning children); revisit if width overflow turns out to matter
  in practice.
- **No obstacle-avoiding routing**: connections are orthogonal but don't
  avoid boxes or each other, same as hand-authored diagrams.
- **Not a pixel-accurate visual diff target.** A LeanIX/draw.io SVG export
  of the same diagram is a good source for spotting *content* gaps (a kind
  mis-mapped, a node dropped) by comparing structurally, but comparing it
  pixel-for-pixel against Kaavando's SVG output isn't meaningful: the two
  use fundamentally different layout models (free canvas vs. kaavando-dsl-architecture's
  grid-based areas), so large geometric differences are expected and are
  not, by themselves, evidence of a bug.

## Usage

```bash
kaavando import diagram.xml -o diagram.kaavando.json
kaavando validate diagram.kaavando.json
kaavando render diagram.kaavando.json -o diagram.svg
```

Or via the browser demo (`index.html`): use the "Import a draw.io / LeanIX
export" file picker; the page renders the result immediately and offers the
converted JSON as a download.
