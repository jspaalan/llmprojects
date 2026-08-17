// The public browser API surface, bundled by tools/build-bundle.js into
// dist/embed.bundle.js. Deliberately a THIN wrapper, not new logic: the
// whole point is exposing src/render-svg.ts's already-tested renderSvg()
// as a global any plain HTML page's own inline <script> can call, without
// that page needing an ES module loader, a bundler of its own, or
// node_modules. See browser/README.md for the full embedding recipe.
//
// Deliberately does NOT import src/validate-content.ts (ajv + node:fs) -
// validation stays a separate, Node-only, opt-in step (dialect-catalog's
// own CLI/tests), never bundled into this browser-facing surface. A
// caller who wants to validate untrusted content before rendering it
// should still do so server-side first.
import { renderSvg } from "../src/render-svg.ts";
import type { ContentDoc } from "../src/content-model.ts";

export interface EraDataflowGlobal {
  renderSvg: (content: ContentDoc) => string;
}

const global: EraDataflowGlobal = { renderSvg };
(globalThis as unknown as { EraDataflow: EraDataflowGlobal }).EraDataflow = global;
