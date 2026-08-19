// CONTRACT.md §0/§5: a fixed, hard-coded palette, not an authorable
// presentation profile like kaavando-components/presentation.ts's selector/token engine
// - there is nothing to select between yet (hard constraint #15).
//
// v0.4 (CONTRACT.md §0.4, designer direction): color is now a genuine
// STATUS channel, not a `kind` one. v0.1-v0.3 gave `system`/`humanRole`
// their own fill colors and used `status` only as a border accent - in
// practice, a cyan border on an already-blue box was nearly invisible
// (found by the designer actually looking at a rendered diagram, not
// guessed at). `status` now drives a node's own FILL directly: grey means
// "unchanged" (the same thing this era as last era), green means "new",
// red means "changed", and retired keeps its own separate light-grey/
// dashed treatment. `kind` (system/humanRole) is STILL part of the
// closed content vocabulary (invariant 5) and still carried as the
// `data-node-kind` SVG attribute, but no longer has its own dedicated
// color - status is the more load-bearing signal for the "how does this
// system landscape evolve" story this dialect tells, so it wins the
// fill/border channel. Revisit (e.g. a border-hue accent for kind) if losing
// that visual distinction turns out to matter in practice.
export type { NodeKind } from "./content-model.ts";
import type { NodeStatus, FlowStatus } from "./content-model.ts";

export interface NodeStyle { fill: string; border: string; label: string; strokeWidth: number; dashed: boolean }
export interface FlowStyle { stroke: string; dashed: boolean }

// "Unchanged" (no status, or status: "coexisting") - a neutral slate grey,
// solid. This is now what a plain, undecorated node/flow looks like.
const UNCHANGED_NODE = { fill: "#64748B", border: "#475569", label: "#FFFFFF" };
const UNCHANGED_FLOW_STROKE = "#475569"; // "slightly darker than the box's own grey" per designer direction

// "new" - the same green on both a node's fill and a flow's stroke (v0.6
// gave flows their own "new", see resolveFlowStyle).
const NEW_NODE = { fill: "#16A34A", border: "#15803D", label: "#FFFFFF" };
const NEW_FLOW_STROKE = "#16A34A";

// "changed" - the color of change itself, on both nodes and flows.
const CHANGED_NODE = { fill: "#DC2626", border: "#B91C1C", label: "#FFFFFF" };
const CHANGED_FLOW_STROKE = "#DC2626";

// "retired" - deliberately NOT a cross/X mark (the designer's own explicit
// call: "katkoviiva on hyvä, älä tee rukseja") - a light, muted, dashed
// treatment, distinct from "unchanged"'s solid mid-grey so the two don't
// read as the same thing.
const RETIRED_NODE = { fill: "#E5E7EB", border: "#9CA3AF", label: "#6B7280" };

export function resolveNodeStyle(status: NodeStatus | undefined): NodeStyle {
  if (status === "retired") return { ...RETIRED_NODE, strokeWidth: 1.5, dashed: true };
  if (status === "new") return { ...NEW_NODE, strokeWidth: 1.5, dashed: false };
  if (status === "changed") return { ...CHANGED_NODE, strokeWidth: 1.5, dashed: false };
  return { ...UNCHANGED_NODE, strokeWidth: 1.5, dashed: false }; // undefined or "coexisting"
}

// v0.4, revised v0.6: a flow's own status (CONTRACT.md §5). v0.4 gave this
// only two values and treated a genuinely new flow and a modified one as
// one red "changed" signal; v0.6 (CONTRACT.md §0.6) splits them the same
// way a node's own status already does - "new" (green, no current-state
// counterpart at all) vs "changed" (red, an existing integration whose
// behavior changes). "retired" dashes the line, same grey as unchanged -
// mirrors a node's own retired treatment (a flow that's going away, still
// drawn, not a node so it has no separate light-grey fill to speak of).
export function resolveFlowStyle(status: FlowStatus | undefined): FlowStyle {
  if (status === "retired") return { stroke: UNCHANGED_FLOW_STROKE, dashed: true };
  if (status === "new") return { stroke: NEW_FLOW_STROKE, dashed: false };
  if (status === "changed") return { stroke: CHANGED_FLOW_STROKE, dashed: false };
  return { stroke: UNCHANGED_FLOW_STROKE, dashed: false };
}

// Used for the auto-derived era-transition arrows (CONTRACT.md invariant
// 9), which have no content-authored status of their own - always the
// same neutral grey as an unchanged flow.
export const FLOW_STROKE = UNCHANGED_FLOW_STROKE;
export const FLOW_LABEL_COLOR = "#33475B";
export const ERA_HEADER_COLOR = "#1F2937";
export const ERA_BAND_COLORS: [string, string] = ["#FFFFFF", "#EEF2F7"];
export const SUBLABEL_OPACITY = 0.8;

export function eraBandColor(eraIndex: number): string {
  return ERA_BAND_COLORS[eraIndex % 2]!;
}

// v0.3 (CONTRACT.md §5, CONSUMER-FEEDBACK.md #2): `note` badges. One fixed
// treatment (white fill, black border/text) rather than an author choice
// between the two the requester floated (black-on-white or red-on-white) -
// adding a color-selection field would be presentation-authoring creep
// beyond today's "fixed palette, nothing to select between yet" decision
// (hard constraint #15); revisit if a real need for the second variant
// shows up.
export const BADGE_FILL = "#FFFFFF";
export const BADGE_BORDER = "#111827";
export const BADGE_LABEL = "#111827";
export const TRIGGER_COLOR = "#5B6B80";
export const TRIGGER_OPACITY = 0.85;
