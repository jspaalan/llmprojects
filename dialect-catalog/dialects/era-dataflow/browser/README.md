# Embedding era-dataflow in any standalone HTML page

`dist/embed.bundle.js` is a **generated, committed** classic `<script>` — self-contained,
no ES module loader, no bundler, no `node_modules` — that any plain HTML page can drop in
to render era-dataflow diagrams entirely client-side. Mirrors `jsviz/docs/STANDALONE.md`'s
own `dist/app.bundle.js` pattern, at a smaller scale (era-dataflow has zero runtime
dependencies at all — no libavoid-js/elkjs-style WASM or bare-import problem to solve).

## Using it

```html
<script src="dist/embed.bundle.js"></script>
<script>
  const svg = EraDataflow.renderSvg(myContentDoc); // myContentDoc: era-dataflow content JSON
  document.getElementById("diagram").innerHTML = svg;
</script>
```

See `example.html` for a complete, working page (open it directly via `file://` — no
server needed).

`EraDataflow.renderSvg(content)` is the *only* thing exposed — a pure `content -> SVG
string` function. There is deliberately no bundled validator (`src/validate-content.ts`
needs `ajv`, a real npm package the bundler below can't resolve into the bundle, and
needs `node:fs` to load `schemas/content.schema.json` — neither works in a browser).
Validate untrusted content server-side, before it ever reaches this function.

## Regenerating the bundle

```sh
npm run build:embed
```

after touching `browser/embed.ts` or anything under `src/`. `test/embed-bundle.test.js`
(run by `npm test`) fails the suite if the committed bundle drifts from source, executes
the bundle for real (Node's `vm` module, since it's plain classic-script JS with no
browser-only API used at module-init time), and asserts it never resolves `node:fs` or
`ajv` at runtime.

The concatenated bundle is minified with `esbuild` (a `devDependency`, used only here at
build time — the shipped file stays a plain, dependency-free classic script either way,
so this changes nothing about how a page embeds it, only its byte size: ~129KB → ~83KB.
Smaller than `jsviz/dist/app.bundle.js`'s own ~67% cut, since a large fraction of this
particular bundle is `font-style.generated.ts`'s embedded base64 `.woff2` font data,
which minification can't shrink further).

## Why this needed two small refactors first

Getting from "a Node CLI/test renderer" to "a bundlable browser script" took two
changes, both already landed in `src/`, not specific to the bundler itself:

1. **`kaavando-components/embed-font.ts`'s `interFontFaceStyleTag()` reads a `.woff2` file via
   `node:fs` at call time** — impossible in a browser. Fixed by precomputing it *once*
   into `src/font-style.generated.ts` (`npm run build:font-style`, only needs rerunning
   if `kaavando-components/fonts/inter/*.woff2` itself is ever replaced) and having `render-svg.ts`
   import that constant instead of calling `embed-font.ts` at render time.
2. **`src/validate-content.ts` calls `ajv.compile()` eagerly at module load**, and
   `src/layout.ts` used to import `eraNodeIds` from it — so merely importing the
   renderer transitively pulled in `ajv`. Fixed by moving `eraNodeIds` into its own
   tiny, dependency-free `src/node-ids.ts` that both `layout.ts` and
   `validate-content.ts` import, so the *render* path (`layout.ts` → `render-svg.ts` →
   `browser/embed.ts`) never touches `ajv` or `node:fs` at all. Validation stays a
   separate, Node-only, opt-in step.

## The bundler itself

`tools/build-bundle.js` is a deliberate copy of `jsviz/tools/build-bundle.js`'s core
algorithm (walk the static `import`/`export` graph, wrap each module in its own closure,
rewrite relative-import specifiers to `__require()` calls against that closure map) —
not a shared package between the two packages (hard constraint #15: no premature
cross-package tooling abstraction for a ~100-line, dependency-free script). Trimmed of
that file's `jsviz/`-specific `libavoid-js`/`elkjs` import-map machinery, since
era-dataflow's browser entry has no bare npm imports to work around — and extended with
one thing `jsviz/tools/build-bundle.js` doesn't need: inlining `kaavando-components/text-layout.ts`'s
`import metricsData from "./fonts/inter/metrics.json" with { type: "json" }` as a
literal at build time (a default JSON import, a different shape than the named
`import { a, b } from "./x.ts"` the rest of the bundler handles).

If you add a new dialect wanting the same treatment, copy this file's approach rather
than generalizing it prematurely across dialects that don't share build-time needs yet.
