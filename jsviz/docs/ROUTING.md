# Connection routing

## Side-by-side comparison tab (done, 2026-08-10)

The browser demo (`index.html`, `standalone.html`) has two tabs so the
tradeoff below can be seen directly, not just read about:

- **"Kaavandinho + libavoid"** — the real thing: Kaavandinho's own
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
- A connection endpoint on a declared port side (`top`/`right`/`bottom`/
  `left`) becomes a proportional `ShapeConnectionPin` with a single
  visibility direction matching that side - this is what makes the router
  exit a `bottom` port heading straight down before it does anything else,
  at the library level, with real obstacle avoidance behind it. Corner
  ports and connections targeting a frame's boundary (frames have no
  `ShapeRef` to pin to) fall back to a bare fixed point.
- **Pins are never shared between connections**, even when several
  connections legitimately land on the same undeclared (single-slot) port.
  `ShapeConnectionPin` defaults to exclusive (one connector may use a given
  pin); sharing one classId across multiple `ConnRef`s made every use after
  the first fail at runtime ("no pins with class id of N") - found by
  testing against a real diagram with several edges on one port, not by
  reading the docs. A fresh pin per connection endpoint, at the same
  proportional position, looks identical and sidesteps the issue.
- **Graceful fallback**: if libavoid can't be loaded (WASM unavailable, or
  the bundled standalone build - see docs/STANDALONE.md, which can't bundle
  a bare npm specifier), rendering falls back to the plain per-connection
  stub-based router (`src/router.js`) for *all* connections in that render,
  never a mix of routing styles in one diagram. A console warning names the
  cause.

### Why libavoid-js and not ELK

Eclipse Layout Kernel is a full auto-*layout* engine: giving it a graph
means it decides node positions too, and even in its "interactive" modes
that's a soft hint, not a hard constraint - confirmed by direct experiment
(`elk.interactiveLayout` + `elk.position` hints on a 3-node test graph;
ELK Layered still relocated every node and dropped the intended obstacle
entirely). That's a non-starter: Kaavandinho's stability contract requires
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
`./node_modules/libavoid-js/dist/index.js`. The bundled `standalone.html`
has no equivalent (import maps don't apply to classic `<script>`s) and
falls back to the stub-based router - a known, accepted limitation of the
file:// build, not the dev-server one.

## Port-direction routing stubs, pre-libavoid (superseded, kept as fallback)

Before libavoid was wired in, `src/router.js`'s `orthogonalPath()` grew a
hand-rolled fixed-length "stub" so a connection leaving a declared port
side would exit perpendicular before bending, instead of jogging sideways
along its own box's edge. It's still there and still used whenever the
libavoid path is unavailable (see "Graceful fallback" above) - it just no
longer does the heavy lifting when libavoid is present, since a
`ShapeConnectionPin`'s direction constraint achieves the same thing with
real obstacle avoidance behind it.
