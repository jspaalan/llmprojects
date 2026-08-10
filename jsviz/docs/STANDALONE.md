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
  static `import {...} from "./x.js"` lines. In the bundled/standalone
  context there's no module registered under that bare name, so the
  dynamic import rejects and obstacle-avoiding routing falls back to the
  plain stub-based router (`docs/ROUTING.md`) — a known, accepted
  limitation of the file:// build specifically.
- `dist/app.bundle.js` is the **generated, committed** output — regenerate
  it with `npm run build:bundle` after changing `app.js` or anything under
  `src/`. `test/bundle.test.js` rebuilds it in-memory and fails the suite if
  the committed file has drifted, so a forgotten rebuild is caught by `npm
  test`, not discovered later by a stale standalone build.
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
e.g. `python3 -m http.server`); the bundle is purely a distribution
artifact for the file:// case, the same relationship the SPEC documents
between a hand-authored diagram and its exported SVG (see AGENTS.md's
"exported SVG must be self-contained" lesson — same idea, one level up).
