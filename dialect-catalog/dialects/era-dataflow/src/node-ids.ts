// CONTRACT.md invariant 3: the node set for an era is every distinct
// from/to value across its flows, in first-appearance order. Pulled out of
// validate-content.ts into its own tiny, dependency-free module so that
// layout.ts/render-svg.ts's RENDER path never has to import ajv (or
// node:fs, via validate-content.ts's schema load) at all - the thing that
// makes dialects/era-dataflow/browser/embed.ts bundlable into a plain
// browser <script> with this dialect's own hand-rolled bundler, which only
// resolves relative imports, never bare npm specifiers like "ajv". See
// browser/README.md.
import type { Era } from "./content-model.ts";

export function eraNodeIds(era: Era): string[] {
  const seen = new Set<string>();
  for (const flow of era.flows) {
    if (!seen.has(flow.from)) seen.add(flow.from);
    if (!seen.has(flow.to)) seen.add(flow.to);
  }
  return [...seen];
}
