# Kaavando / Kaavandinho — agent notes

Diagrams-as-code with nested areas. Project vision, spec, and roadmap live
in `jsviz/docs/` — read `ROADMAP.md` and `SPEC.md` before making design
decisions; keep `AUTHORING.md` (the RAG-injectable language guide for LLM
agents) in lockstep with `SPEC.md` whenever the language changes.

Run tests with `npm test` (`node --test`) from `jsviz/`.

## Lesson: complex/diverse data surfaces bugs that trivial demos hide

Two real rendering bugs (missing `fill="none"` on connection paths, causing
huge black-filled polygons; arrow marker `refX`/`refY` one unit off their
own tip, sinking the visible arrowhead into the target box by
1×stroke-width) were **invisible** in the small, simple demo diagrams used
during initial development, and only became obvious once a genuinely
complex, multi-level, multi-connection example (`examples/aws-reference.
kaavandinho.json`) was rendered and visually inspected.

Why simple cases hid them: a straight 2-point connection line encloses zero
area, so a missing `fill="none"` is invisible; a thin default 2.5px stroke
makes a 2.5px marker misalignment easy to miss at a glance.

**When changing the renderer, layout, or router**: don't trust `validate`
passing, or a trivial hand-built example rendering "fine", as evidence of
correctness. Specifically:
- Render (or extend) the complex example in `examples/`, not just small
  fixtures, and actually look at the output — rasterize the SVG (Inkscape
  is available: `inkscape file.svg --export-type=png --export-filename=out.png`)
  and read the PNG, or add pixel-level assertions.
- Deliberately exaggerate parameters that are normally small (e.g. a 10px
  `strokeWidth` instead of the 2.5px default) to turn subtle geometric
  offsets into obvious, measurable ones before trusting a fix.
- When fixing a rendering bug, verify quantitatively (measure pixel
  positions, don't just eyeball it) and add a regression test that
  independently re-derives the expected geometry rather than hard-coding the
  observed (possibly still-buggy) output.

## Lesson: exported SVG must be self-contained

`kaavando render` produces a standalone SVG file with no linked stylesheet
(SPEC calls this a "portable build artifact"). Any visual property that
matters for legibility (fill colors, text-anchor, dominant-baseline,
stroke fill/linecap) must be set as inline presentation attributes in
`src/renderer.js`, never left to rely on `styles.css` classes — that file
only ever loads in the browser demo page, not for CLI/MCP consumers.

The same idea applies one level up: `jsviz/dist/app.bundle.js` (see
`jsviz/docs/STANDALONE.md`) is a **generated, committed** build artifact
that lets the whole browser demo run from a plain `file://` double-click.
Regenerate it (`npm run build:bundle`) after touching `app.js` or anything
under `src/` — `test/bundle.test.js` fails the suite if it's stale, but
don't rely on remembering to run tests either; rebuild it as part of the
same change.
