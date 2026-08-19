# Standalone (file://) build

`index.html` loads `app.js` as an ES module, which needs a local server —
Chrome/Chromium refuse to load ES module imports from a bare `file://` URL
(a CORS restriction on the module loader itself, unrelated to any network
fetch the app makes). For handing the demo out as a folder someone can just
double-click, `standalone.html` + `dist/app.bundle.js` avoid that:

- `tools/build-bundle.js` is a small, dependency-free bundler. It only has
  to handle the subset of ES modules actually used here (named imports/
  exports, no default imports, no aliasing) — it walks `app.js`'s static
  import graph and wraps each file in its own closure, registered under its
  repo-relative path (CommonJS-in-the-browser style), so two files'
  same-named private helpers (there are several, e.g. `round`) never
  collide. No path resolution happens at runtime; every import is resolved
  to its target's registration key at build time. It doesn't resolve bare
  npm specifiers (e.g. `"libavoid-js"`) at all — those only ever appear
  behind a **dynamic** `import()` (see `src/avoidRouting.js`), which the
  bundler's regex-based rewriter never touches, since it only matches
  static `import {...} from "./x.js"` lines.
- **libavoid-js works in the standalone build too**, via a second thing
  `tools/build-bundle.js` generates: a `<script type="importmap">` in
  `standalone.html` (between `<!-- BEGIN/END GENERATED libavoid-js importmap
  -->` markers) mapping the bare specifier `"libavoid-js"` to a `data:`
  URI containing the *entire* module - its Emscripten glue code and its
  `.wasm` binary, both inlined as base64 - instead of a real path. This
  needs the `data:` URI specifically, not a relative path: libavoid-js is a
  real ES module (unlike `elkjs`'s classic-script UMD bundle, loaded
  directly above it in the same file), and its own glue code additionally
  refuses outright to fetch its `.wasm` companion from a `file://` URL
  (`readAsync does not work with file:// URLs`, an assertion baked into the
  Emscripten output, not a browser restriction that could vary). Neither
  restriction is about `data:` URIs specifically, so pointing the import
  map at one sidesteps both at once - confirmed end-to-end (WASM actually
  initializing, a `Router`/`ShapeRef` actually usable) in headless Chromium
  under real `file://` before this was trusted to ship. Dynamic `import()`
  honors import maps regardless of whether the *calling* script is a module
  or (as here) classic - only the imported module's own loading is
  affected by the `file://` restriction, and a `data:` URI never triggers
  it. `test/bundle.test.js` covers this block's freshness the same way it
  covers `dist/app.bundle.js`.
- `dist/app.bundle.js` is the **generated, committed** output — regenerate
  it with `npm run build:bundle` after changing `app.js` or anything under
  `src/`. `test/bundle.test.js` rebuilds it in-memory and fails the suite if
  the committed file has drifted, so a forgotten rebuild is caught by `npm
  test`, not discovered later by a stale standalone build. The concatenated
  bundle is minified with `esbuild` (a `devDependency`, used only here at
  build time — `dist/app.bundle.js` itself stays a plain, dependency-free
  classic script either way, so this changes nothing about how a page
  embeds it or `file://`/CORS behavior, only its byte size — ~171KB → ~56KB
  for this bundle, ~30% of which was this repo's own unusually long
  comments).
- `standalone.html` is a copy of `index.html`'s body wired to
  `<script src="dist/app.bundle.js">` (a classic script, not a module)
  instead of `app.js` directly.
- `app.js` itself detects `location.protocol === "file:"` and skips its
  normal `fetch()` of `diagram.kaavandinho.json` (which would also be
  blocked under `file://`, with a confusing network error) in favor of a
  plain "use Import" prompt — the standalone build's primary use case is
  importing a draw.io/LeanIX export (`docs/IMPORT.md`), not the demo
  diagram.

Source stays plain ES modules for development (`index.html`, served via
`npm run dev` — a minimal static server, `tools/dev-server.js`; **not**
`python3 -m http.server`, whose built-in MIME guesser serves `.ts` files as
`text/vnd.trolltech.linguist` on many systems, which browsers' strict
module-script MIME checking then refuses to load); the bundle is purely a
distribution artifact for the file:// case, the same relationship the SPEC
documents between a hand-authored diagram and its exported SVG (see
AGENTS.md's "exported SVG must be self-contained" lesson — same idea, one
level up).
