# Inter (Latin subset, Regular)

**Why this font:** deterministic rendering (this dialect's own rendering bug, 2026-08-13) requires
never depending on whatever font happens to be installed on the machine that opens the SVG -
`render-svg.js` embeds this file directly (`shared/embed-font.js`, base64 `@font-face` `<style>`
block, first child of `<svg>`) so every viewer sees the exact same glyphs regardless of local
font availability. See https://dev.solita.fi/2022/03/28/embed-google-webfonts.html for the same
technique applied to CSS/HTML instead of SVG.

**Source:** Google Fonts' own CSS API
(`https://fonts.googleapis.com/css2?family=Inter:wght@400&display=swap`), which serves Google's
own pre-subsetted `.woff2` files from `fonts.gstatic.com`. This is the `latin` subset (unicode
range `U+0000-00FF` plus a handful of typographic extras - punctuation, currency symbols) of
Inter Regular (weight 400), v20 as served 2026-08-13. Re-fetch from the same URL to update; the
version number is embedded in Google's own CDN path, not tracked separately here.

**License:** SIL Open Font License 1.1 (`OFL.txt`, fetched from
`google/fonts` GitHub, `ofl/inter/OFL.txt`) - explicitly permits embedding, bundling, and
redistribution, including modification (e.g. subsetting), with no royalty. Copyright 2020 The
Inter Project Authors (https://github.com/rsms/inter).

**Why Inter specifically:** designed for UI/dense-label legibility (the exact use case here -
short captions inside small boxes), one of the most widely used open-license faces for this
purpose, and Google Fonts serves it pre-subsetted per unicode range, so the file downloaded here
is already small (~48KB) without needing a separate subsetting step.

**Why only the `latin` subset, only weight 400:** `paired-partition-map@0.1`'s content schema has
no bold/emphasis concept and no evidenced non-Latin-script content in either reference image -
embedding cyrillic/greek/etc. subsets or a bold weight neither reference needs would only grow
every rendered SVG's size for no demonstrated benefit (hard constraint #15).
