# Connection routing

## Side-by-side comparison tab (done, 2026-08-10)

The browser demo (`index.html`, `standalone.html`) has two tabs so the
tradeoff below can be seen directly, not just read about:

- **"kaavando-dsl-architecture + libavoid"** — the real thing: kaavando-dsl-architecture's own
  area-based layout, libavoid routing around fixed obstacles.
- **"ELK (comparison, flat auto-layout)"** — `src/elkLayout.js` runs
  elkjs's `layered` algorithm over the *same* elements and connections,
  flattened (no areas/frames modeled) and fully free to place nodes
  wherever it wants. This is deliberately **not** a same-layout,
  different-router comparison (see "Why libavoid-js and not ELK" below for
  why that isn't achievable) — it answers a different, still useful
  question: "what would a conventional auto-layout engine produce for this
  data?"

elkjs ships as CommonJS/UMD, not ESM, so unlike libavoid-js it can't go
through a browser import map. It's loaded as a plain classic
`<script src="node_modules/elkjs/lib/elk.bundled.js">`, setting a
`window.ELK` global — and because classic scripts (unlike ES modules)
aren't subject to the `file://` CORS restriction, this comparison tab
actually works in the standalone build too, unlike the real libavoid path.

## Obstacle-avoiding routing via libavoid-js (done, 2026-08-10)

Connections are routed by a single global `libavoid-js` `Router` per render
call (`src/avoidRouting.js`), covering the whole canvas at once:

- Every **real element** (leaf content, plus any free overlay element) is
  registered as a fixed-position obstacle (`Avoid.ShapeRef`). Positions are
  never adjusted by the router - it only computes connector paths around
  them, never where they go (see "Why not ELK" below).
- **Area frames are deliberately excluded from the obstacle set.** They're
  visual boundaries, not routing obstacles. Confirmed by direct experiment:
  a single flat graph with frames excluded routes cross-area connections
  correctly with no bespoke "boundary crossing point" algorithm of our own
  - the crossing point simply falls out of the same global visibility-graph
    search that avoids every other obstacle, since a frame is transparent
    to it. (The alternative considered - one Router per area, with our own
    logic to pick where a cross-area edge crosses each boundary - was ruled
    out after this simpler approach was shown to just work.)
- **Badges are also excluded** (small reference tags that often
  deliberately sit on top of their target's corner).
- A connection endpoint's auto-picked side (`src/ports.js`'s `autoAnchor` -
  see docs/SPEC.md §6a; there's no author-declared port/side any more)
  becomes a proportional `ShapeConnectionPin`. Only the *source* end gets a
  single strict visibility direction matching its side - this is what makes
  the router exit a `bottom` side heading straight down before it does
  anything else, at the library level, with real obstacle avoidance behind
  it. Connections targeting a frame's boundary (frames have no `ShapeRef` to
  pin to) fall back to a bare fixed point.
- **The pin's position along its side slides toward the other endpoint,
  it isn't always the side's exact midpoint.** `autoAnchor` clamps the
  other box's center coordinate into the side's own span (minus a small
  corner margin) instead of always returning the midpoint - found via a
  real diagram (`examples/aws-reference.kaavando.json`'s EFS/S3-to-ELB
  connections) where a fixed midpoint pin forced a pointless dogleg to the
  middle of a tall box when the incoming route was already aligned near one
  edge. Mirrors the shortcut a person sketching this by hand would take by
  eye - aim roughly at the target, not always dead-center.
- **Destination pins get `ConnDirAll` (no direction constraint), not the
  matching side.** Found via examples/routing-canonical-chain.
  kaavando.json (a vertical chain of closely-stacked elements, one hop
  apart, modeling a real ER-style import): constraining *both* ends of a
  connection produced legal but wildly non-minimal routes - libavoid's
  orthogonal A* search would loop a connector out past neighbouring shapes
  and back just to satisfy a strict *entry* angle, even when a near-direct
  line already satisfied every real obstacle. This didn't show up in this
  project's earlier, more generously-spaced spike fixtures; tightly-packed
  real layouts (a short hop between two stacked entities) hit it easily.
  Since a pin is shared by every connection landing on that (element, side,
  `t`) slot (see below) and can only hold one direction value, a slot
  keeps the strict direction if *any* connection uses it as a source,
  otherwise it gets the loose one. Regression test:
  `test/avoidRouting.test.js` ("a strict entry direction on the
  destination can force a wildly non-minimal loop...").
- **One pin per (element, side, `t`) slot, shared by every connection
  that lands on it**, marked `setExclusive(false)` so libavoid allows the
  sharing. This replaced an earlier, broken approach: a fresh
  `ShapeConnectionPin` per connection *endpoint*, even when several
  connections legitimately shared one slot. That was itself a fix for a
  real bug (`ShapeConnectionPin` defaults to exclusive - one connector only
  - so literally sharing one classId across `ConnRef`s failed at runtime
  with "no pins with class id of N" for the 2nd+ use), but it traded that
  bug for a worse, silent one: two or more pins sitting at the *exact same
  coincident position* on one shape (which is what "several connections,
  one slot" means geometrically) makes libavoid mishandle the second+ pin -
  its connector's route comes back anchored at the shape's bounding-box
  centre instead of the intended side, cutting straight through whatever
  real obstacles happen to be in the way. Found via examples/aws-reference.
  kaavando.json (a real-complexity fixture, not a toy case - the toy
  cases this session's spikes used all along happened to have at most one
  connection per slot, so they never exercised this path) and isolated to a
  6-line reproduction against the raw libavoid-js API before fixing.
  Regression test: `test/avoidRouting.test.js` ("two connections sharing
  one undeclared port slot don't corrupt each other's route").
- **A `shapeBufferDistance` of 3.5px, not libavoid's default of 0**
  (`SHAPE_BUFFER_DISTANCE` in `src/avoidRouting.js`). A route running
  exactly flush along an unrelated shape's boundary (not through its
  interior) is a perfectly valid, sometimes even shortest, orthogonal path
  with zero buffer - found via a real diagram where several connections ran
  flush along shape edges instead of visibly clearing them. Not a rounder,
  larger number: swept in 0.1px steps against examples/aws-reference.
  kaavando.json (with corridor widening below already reserving room for
  whatever this value is) and found libavoid's routing becomes infeasible
  somewhere between 3.9 and 4 in a few spots unrelated to any corridor -
  past that point it fails *silently*, falling back to a straight
  as-the-crow-flies line through every obstacle between the two shapes'
  centres, which is worse than the hugging this is meant to fix. 3.5 keeps
  a small margin below the observed breaking point.
- **Nudging enabled for shared/touching colinear segments between
  *different* connectors** (`RoutingOption.nudgeOrthogonalTouchingColinear
  Segments`, `...SegmentsConnectedToShapes`, `...SharedPathsWithCommon
  EndPoint` - all off by default in libavoid-js). Two unrelated connections
  can legitimately want the exact same straight path for a stretch (e.g.
  two adjacent sources both heading into the same corridor -
  assignCorridorTracks below only pins each one's position *at* the
  corridor, not along their whole route); without nudging they render as
  one visually merged line, and a reader can no longer tell which end
  belongs to which. Found via a real diagram where two connections leaving
  adjacent boxes shared one indistinguishable overlapping run.
- **A destination-side approach stub** (`destinationStub`, `DESTINATION_
  STUB_DISTANCE = 8`): a source pin's strict direction constraint reliably
  makes it *exit* perpendicular to its side, but a destination pin has no
  direction constraint at all (`ConnDirAll` - see above), so nothing stopped
  it from *arriving* by sliding flush along its own box's edge for a real
  stretch before terminating, instead of turning to approach from the side -
  found by measuring a route that ran the entire height of a box's right
  edge before stopping, rather than turning in from the right like a
  perpendicular entry should. Fixed the same way the pre-libavoid stub
  router (`src/router.js`'s `STUB`) always has, just at the library level:
  every destination gets an extra forced `Checkpoint` a few px straight out
  from its pin along its own side's outward normal, so the final approach
  is pinned to a straight perpendicular line regardless of which direction
  the route arrives from further out. **8px, not the first value tried
  (16px, matching `router.js`'s `STUB`)**: 16px happened to exactly match a
  real diagram's own leaf-grid element gap, so the stub landed exactly on a
  neighbouring element's edge and forced a real crossing - swept back down
  and settled on 8px, comfortably clear of that fixture's tightest gaps
  while still enough to force the turn.
- **Graceful fallback**: if libavoid can't be loaded (WASM unavailable),
  rendering falls back to the plain per-connection stub-based router
  (`src/router.js`) for *all* connections in that render, never a mix of
  routing styles in one diagram. A console warning names the cause. The
  bundled standalone build used to always hit this fallback (see "Browser
  loading" below) - it no longer does.

### Crossing bridges (done, 2026-08-11)

Two *different* connections' routes crossing (as opposed to meeting at a
shared endpoint - a real junction, e.g. several connections fanning into one
box) used to render as a plain line intersection - visually indistinguishable
from an actual junction once several routes converge in the same area.
`src/crossings.js`'s `computeBridges` finds every proper interior crossing
between two connections' orthogonal polylines (a shared endpoint, or two
segments merely touching without crossing through, is deliberately excluded
- see its `segmentCrossing`), and `pathWithBridges` redraws the *later*
connection (document order - drawn on top in SVG, like a physical wire laid
over another) with a small semicircular hop at each crossing point instead
of a straight pass-through. Deterministic and stable under edits: reordering
only the connection that actually moved is the only thing that changes which
one bridges. A crossing point too close to either end of its segment (a hop
that would overshoot into the previous/next bend) is skipped rather than
drawn malformed. Applied uniformly to every renderer that draws routed
polylines (`drawRoutedConnections` in `src/renderer.js`) - the stub-router
fallback's paths aren't real polylines to cross-check, so they never bridge.

### Corridor widening (done, 2026-08-11)

Even with sliding anchors, buffer clearance and crossing bridges, several
connections that all happen to cross the *same* gap between two sibling
areas were still routed independently by libavoid - each one individually
valid, but the set of them bunching up messily since nothing planned them
as a group (see docs/ROADMAP.md's "Routing quality, round 2" for the fuller
write-up and the design discussion behind it). The fix leans entirely on an
already-true structural fact instead of inventing new machinery: because
kaavando-dsl-architecture's areas are always non-overlapping, the gap between two sibling
areas is *already* a guaranteed node-free corridor - `src/corridors.js`
just widens it, on demand, when several connections need to share it.

- **A post-processing pass over already-resolved geometry**
  (`resolveDocument`'s output), not a change to the recursive
  `walkArea`/`walkSplit`/`resolveTracks` layout algorithm. Because areas
  never overlap, "widen this one gap" is exactly a spreadsheet "insert a
  column/row" operation.
- **`findCorridors`** groups connections by which pair of sibling areas
  their endpoints' `.area` paths' lowest-common-ancestor split them into
  (`commonAncestorSplit`), then confirms that pair is actually,
  geometrically, directly adjacent along one axis with nothing else - not
  just any other area, checked exhaustively, not merely declared siblings -
  sitting in the gap between them (`clearGapBetween`). **v1 scope: direct
  sibling adjacency only** - a corridor spanning more than one gap (e.g.
  crossing over a third area in between) is deliberately left alone rather
  than guessed at.
- **`widenCorridors`** inserts extra space at the far side of any corridor
  whose demand (connection count) needs more room than it currently has.
  Every box is adjusted along each axis independently via `insertionEffect`:
  a box entirely before the cut is untouched; a box entirely at/after it is
  *translated*; a box that *spans* the cut (an ancestor area containing the
  widened gap, e.g. a VPC frame around a widened AZ↔ELB gap) has its size
  *grown* instead, its own near edge left exactly where the author put it -
  found as a real bug (an ancestor's frame border ending up drawn *inside*
  its own now-wider child instead of around it) before this distinction was
  added. No area's own declared size is ever shrunk or grown to make room
  for a sibling - only pushed further away, or (for an ancestor) grown to
  keep containing its children.
  - **Every insertion is judged against each box's ORIGINAL position, and
    its effects summed independently**, never applied one after another to
    an already-shifted box. Found as a real bug: two widened corridors on
    the same axis (an ELB sitting directly between AZ1↔ELB and AZ2↔ELB, two
    separate corridors) let the first insertion's translation push the ELB
    column's far edge past the *second* corridor's cut, misclassifying it
    as spanning that gap and wrongly growing it instead of just translating
    it along with everything else.
  - **Each insertion only affects boxes that overlap its own corridor's
    cross-range on the other axis** - not every box at-or-after its cut,
    canvas-wide. Found as a second real bug in a mirrored layout: AZ1's
    `app`↔`db` gap and AZ2's `app`↔`db` gap sit at the *exact same*
    y-coordinate (the two AZs are symmetric), so treating either insertion
    as a canvas-wide cut line let AZ1's own widening leak into AZ2's
    identical-coordinate gap and vice versa, double-widening both from a
    single corridor's demand.
- **`canvas.width`/`height` become a minimum, not an exact size**, once
  widening actually happens (agreed explicitly with the user as an
  acceptable semantic change - nothing to widen still means byte-identical
  output). `renderResolvedDiagram` calls `widenCorridors` unconditionally;
  it's a no-op (same object back) for the common case of no crowded
  corridors.
- **A `bufferReserve` matching `SHAPE_BUFFER_DISTANCE`** is folded into how
  much room a corridor needs, on top of `margin` and the per-connection
  `trackPitch` - both edges of a gap eat into its routable width by the
  router's buffer amount, so without this, raising the global buffer
  setting could silently shrink an exactly-sized corridor back below what
  its own connections need. Defaults to matching `src/avoidRouting.js`'s
  actual value so the two never drift out of sync by hand.
- **Known v1 limitation**: a connection's explicit `waypoints` (SPEC §6,
  absolute canvas px) are not shifted by widening - they're a rarely-used
  authoring escape hatch, and combining hand-placed absolute points with
  automatic corridor widening isn't something v1 tries to reconcile yet.
- **Not yet done** (see docs/ROADMAP.md): a layer-aware "global" corridor.
  Left for a follow-up once real complex data shows it's actually needed.

### Track assignment (done, 2026-08-11)

Widening makes room for several connections to share a corridor cleanly,
but doesn't by itself decide *where* in that room each one runs - without
it, libavoid still finds each one a locally valid route independently, and
they can bunch up or cross each other pointlessly within the corridor
that's now spacious enough to keep them apart.

- **`assignCorridorTracks`** (`src/corridors.js`) keeps every connection's
  track at its own **destination pin's** actual position, only pushing it
  away from a neighbour by the minimum needed to keep `trackPitch` between
  them (a standard 1D overlap-resolution sweep: push forward for minimum
  separation, then pull back from the far end, so the necessary movement is
  distributed across every close pair instead of piling onto whichever end
  a single sweep reaches last) - NOT spread evenly across the connections'
  full span, and NOT anchored on some average of both endpoints. Both of
  those were tried and found, by rendering a real example, to reintroduce
  the exact problem this exists to prevent: evenly spreading across the
  full `crossStart`..`crossEnd` area-to-area overlap (far bigger than the
  handful of small elements actually using the corridor) put one
  connection's track far outside its own destination box entirely, forcing
  a pointless loop to reach it; anchoring on an average of both endpoints'
  box centers put a track ~12px from its own destination pin for no reason
  other than the average not caring where the pin actually was, forcing an
  ugly double-bend right next to the destination to reconcile the two.
  Anchoring specifically on the *destination* (not source, not an average)
  matches which end actually needs this: avoidRouting.js only ever gives
  the destination an extra forced perpendicular-approach stub (see below) -
  a source already gets a strict exit direction, which tolerates a
  mismatched track gracefully since the correction happens right after a
  clean exit, not right before the one part of the route (arrival) this
  project specifically promises reads as perpendicular.
- **Ordered by actual (destination) position, not declaration order**: sorted
  before the above adjustment so tracks end up in the same order the
  connections' real destinations already are - not the order they happen to
  appear in the document. A regression test (`test/corridors.test.js`)
  specifically declares two connections in a "crossing" order (the one
  whose real endpoints are lower is declared *first*) and checks the
  assigned tracks still come out in true top-to-bottom order.
- **Handed to libavoid as a `Checkpoint`**, one point per connection at its
  assigned track (centered on the corridor's width), via `ConnRef.
  setRoutingCheckpoints(...)` (`src/avoidRouting.js`) - an already-available
  API this project hadn't used before. libavoid still owns the actual
  fine-grained obstacle avoidance and nudging around each checkpoint; this
  only decides the topological choice (which track), not the geometry
  around it.
- **No bespoke MIP/CP-SAT solver was needed**, per the original plan
  (docs/ROADMAP.md) - libavoid's own A* search plus its built-in nudging
  turned out to carry the rest once each connection's track was decided for
  it.
- A corridor with only one connection gets no checkpoint at all (nothing to
  separate it from) - `assignCorridorTracks` is a no-op for the common case
  just like `widenCorridors`.

### Why libavoid-js and not ELK

Eclipse Layout Kernel is a full auto-*layout* engine: giving it a graph
means it decides node positions too, and even in its "interactive" modes
that's a soft hint, not a hard constraint - confirmed by direct experiment
(`elk.interactiveLayout` + `elk.position` hints on a 3-node test graph;
ELK Layered still relocated every node and dropped the intended obstacle
entirely). That's a non-starter: kaavando-dsl-architecture's stability contract requires
element/area positions to never move as a side effect of anything else,
including adding a connection. libavoid's whole purpose, by contrast, is
routing connectors between *fixed* shapes - confirmed by the same kind of
direct experiment, this time succeeding: obstacles stayed exactly where
placed, and the connector correctly detoured around one placed directly in
its path.

### On relying on libavoid (LGPL-2.1) specifically

The core algorithm - build an orthogonal visibility graph from obstacle
corners, A* search it for a bend/length-minimal route, then nudge parallel
shared segments apart - is not proprietary or hard-won: it's published,
peer-reviewed, freely downloadable research (Wybrow, Marriott, Stuckey,
"Orthogonal Connector Routing", Graph Drawing 2009, LNCS 5849; follow-up
"Seeing Around Corners", 2014). If this dependency ever needs to go, a
from-scratch reimplementation following those papers is real but bounded
engineering work, not a research problem - see
https://users.monash.edu/~mwybrow/papers/wybrow-gd-2009.pdf.

### Browser loading

`src/avoidRouting.js` loads libavoid via a **dynamic** `import("libavoid-js")`
(not a static top-level import), specifically so the hand-rolled bundler
(`tools/build-bundle.js`, see docs/STANDALONE.md) never has to resolve a
bare npm specifier - it only rewrites static `import {...} from "./x.js"`
lines, and a dynamic `import()` call is just a runtime expression to it.
`index.html`'s dev flow (served over http, not `file://`) resolves the bare
specifier via a browser-native `<script type="importmap">` pointing at
`./node_modules/libavoid-js/dist/index.js`.

The bundled `standalone.html` (`file://`, no server) used to have no
equivalent and always fell back to the stub-based router - real ES module
fetches (of either libavoid-js's own glue code, or its `.wasm` companion,
which the glue fetches itself) are blocked under `file://`. It now embeds a
real, working libavoid via the same import-map mechanism, just pointed at a
`data:` URI instead of a path (see the generated `<script type="importmap">`
in `standalone.html` and `buildLibavoidImportMap` in `tools/build-bundle.
js`): dynamic `import()` honors import maps even from a classic (non-module)
script, and neither the module source nor its `.wasm` binary needs an
actual `file://` or network fetch when both are inlined as base64 `data:`
URIs - confirmed end-to-end in headless Chromium under `file://` before
shipping this, not just assumed. See docs/STANDALONE.md.

## Port-direction routing stubs, pre-libavoid (superseded, kept as fallback)

Before libavoid was wired in, `src/router.js`'s `orthogonalPath()` grew a
hand-rolled fixed-length "stub" so a connection leaving a declared port
side would exit perpendicular before bending, instead of jogging sideways
along its own box's edge. It's still there and still used whenever the
libavoid path is unavailable (see "Graceful fallback" above) - it just no
longer does the heavy lifting when libavoid is present, since a
`ShapeConnectionPin`'s direction constraint achieves the same thing with
real obstacle avoidance behind it.
