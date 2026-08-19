# Kaavando / kaavando-dsl-architecture

Diagrams-as-code with nested areas. **kaavando-dsl-architecture** is the JSON DSL
(`.kaavando.json`); **Kaavando** is this package — a validator, layout
engine, SVG renderer, CLI, and two browser demos built on it.

Read `docs/ROADMAP.md` and `docs/SPEC.md` before making design decisions;
`docs/AUTHORING.md` is the RAG-injectable language guide for LLM agents
authoring diagrams (kept in lockstep with `SPEC.md`). `docs/ROUTING.md`
covers the libavoid/ELK layout engines; `docs/IMPORT.md` covers importing
draw.io/LeanIX exports; `docs/STANDALONE.md` covers the `file://`-openable
builds (see below).

## Setup

```sh
npm install
```

## Tests and typechecking

```sh
npm test        # node --test
npm run typecheck   # tsc --noEmit (src/**, bin/**, demo/**, tools/**, test/** are TypeScript)
```

`app.js` and `demo/app.js` themselves stay plain JavaScript deliberately —
pure browser DOM orchestration, and `tsconfig.json` excludes `"dom"` from
`lib` (see `src/vdom.ts`'s own comments on why).

## CLI

```sh
npx kaavando validate diagram.kaavando.json
npx kaavando render diagram.kaavando.json -o out.svg
npx kaavando import export.drawio.xml -o converted.kaavando.json
```

## Browser demos

Two pages, both built on the same `src/**` (validate → resolve → render):

- **`index.html`** — the main architecture-diagram demo: renders
  `diagram.kaavando.json`, side-by-side layout-engine comparison tabs
  (libavoid / ELK flat / ELK hierarchical / ELK partitioned), and an
  import panel for draw.io/LeanIX exports.
- **`demo/index.html`** — an interactive, tree-navigable DSL-teaching demo
  browser: the top of the tree shows each element kind in isolation with
  growing-complexity variants (e.g. text wrapping), then descends into
  full example diagrams, some rendered through multiple engines side by
  side for comparison. Driven by `demo/demo-data.json`, a single generated
  manifest (`npm run build:demo-data`, from `tools/build-demo-data.js`)
  that embeds real content from `examples/**` verbatim rather than
  fetching it at runtime. A case may also carry a `notesUrl` pointing at a
  standalone write-up under `demo/design-notes/` — self-contained static
  HTML (no build step, no dependency on `demo.css`), for a case whose own
  design story is too long for the one-paragraph `description` field.

**Local development:** `npm run dev` (`tools/dev-server.js`), then open
`http://localhost:8080/index.html` or `.../demo/index.html`. **Do not**
use `python3 -m http.server` — see `docs/STANDALONE.md` for why that
silently breaks now that `src/**` is TypeScript (wrong MIME type for
`.ts`, and browsers can't execute TS syntax at all regardless of MIME
type; `npm run dev` strips types on the fly for every `.ts` response).

**`file://` (no server) builds:** `standalone.html` and
`demo/standalone.html`, each backed by a generated, committed bundle
(`dist/app.bundle.js`, `demo/dist/app.bundle.js`) that inlines
`libavoid-js`'s WASM module as a `data:` URI import map, since browsers
block both live ES module imports and WASM fetches from `file://`.
`demo/standalone.html` has no auto-loaded diagram at all — use its
"Import demo-json" file control to load `demo/demo-data.json` (or any
compatible file), since `file://` also blocks a plain `fetch()` of a
sibling file; a file **input**'s `FileReader` has no such restriction.
Regenerate both after touching `app.js`, `demo/app.js`, or anything under
`src/`:

```sh
npm run build:demo-data   # only if demo/app.js's own data changed
npm run build:bundle
```

`test/bundle.test.js` and `test/demo-data.test.js` fail the suite if
either drifts from source — but don't rely on remembering to run tests;
rebuild as part of the same change.

## Examples

`examples/*.kaavando.json` — hand-authored fixtures, including
`aws-reference.kaavando.json`, the largest and most complex example in
the repo (deliberately so — see the root `AGENTS.md`'s lesson on why
rendering bugs hide in simple demos and only surface in complex ones).
`examples/comparison-suite/` are smaller fixtures purpose-built to make
layout-engine arrangement differences easy to check by eye (and by test —
`test/comparison-suite.test.js`).
