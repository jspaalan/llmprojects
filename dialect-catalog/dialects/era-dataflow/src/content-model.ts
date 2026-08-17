// Types for schemas/content.schema.json's authored document shape - mirrors
// the schema's own $defs one-to-one (see paired-partition-map/src/
// content-model.ts's identical convention). Deliberately edge-first: there
// is no `Node` type here at all - a node is always just a string id that
// happens to appear as some Flow's from/to (CONTRACT.md invariant 3/4).
//
// v0.2 (CONTRACT.md §0): replaces v0.1's single-purpose `humanRoles: []`
// array with one general `nodes: {}` per-node metadata map - `kind` moved
// inside it (still defaults to "system"), plus `track` (opt-in cross-era
// row alignment/identity), `sublabel` (a second, smaller text line), and
// `status` (a visual "what changed" marker). All optional, all additive
// per node id - still no separate node *declaration*, only metadata for
// ids that already exist via some flow's from/to.
//
// v0.3 (CONTRACT.md §0, from real external usage - CONSUMER-FEEDBACK.md):
// `flow.trigger` (a second, muted line beside messageType - what causes
// the flow, e.g. "manual" or "scheduled (hourly)") and `note` (a short
// numbered-badge tag, on a node OR a flow, anchored for a companion table
// below the diagram to expand on).
//
// v0.4 (CONTRACT.md §0.4, designer direction): color becomes a genuine
// STATUS channel, not a `kind` one - `NodeStatus` gains "changed" (grey ->
// red, alongside new's own grey -> green), and `status` now drives a
// node's own FILL, not just its border (a cyan border alone on an already-
// blue box turned out to be nearly invisible in practice). `FlowStatus` is
// the same idea for a flow's own line: "changed" (red, covers both a
// genuinely new flow and a modified one - the designer treats these as one
// signal for flows, unlike nodes) and "retired" (dashed, mirroring a
// node's own retired treatment - explicitly NOT a cross/X mark).
//
// v0.5 (CONTRACT.md §0.5, VR-Suunta again): `stereotype` - a UML-style
// `<<kind name>>` line ABOVE the main label, e.g. `<<system>>` / `<<human
// role>>`. Direct response to v0.4's own stated trade-off (§0.4: kind lost
// its color once status took over the fill channel) - the requester tried
// approximating this by prefixing the node id itself ("<<system>> Viriato")
// and found it doesn't work: the wrapper fills lines by available width,
// not by the stereotype boundary, so short names stay on one line and long
// ones wrap at the wrong place. `stereotype` is a THIRD stacked text block,
// same mechanism as `sublabel` (v0.2, invariant 11) but above the main
// label instead of below - not derived from `kind` automatically, because
// the two are allowed to diverge (CONTRACT.md §0.5).

export type NodeKind = "system" | "humanRole";
export type NodeStatus = "new" | "changed" | "coexisting" | "retired";
export type FlowStatus = "changed" | "retired";

export interface NodeMeta {
  kind?: NodeKind;
  track?: string;
  stereotype?: string;
  sublabel?: string;
  status?: NodeStatus;
  note?: string;
}

export interface Flow {
  from: string;
  to: string;
  messageType: string;
  trigger?: string;
  note?: string;
  status?: FlowStatus;
}

export interface Era {
  era: string;
  flows: Flow[];
  nodes?: Record<string, NodeMeta>;
}

export interface ContentDoc {
  dialect: "era-dataflow";
  dialectVersion: "0.5";
  title?: string;
  eras: Era[];
}
