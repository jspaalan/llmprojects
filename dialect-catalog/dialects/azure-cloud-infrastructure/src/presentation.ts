// CONTRACT.md §0/§5: a fixed, hard-coded palette, not an authorable
// presentation profile (hard constraint #15 - no evidenced need for a
// second palette yet).
//
// Nesting depth (not container kind) drives fill: each container renders
// a progressively lighter neutral shade than its own parent, so the
// containment structure itself reads at a glance without needing to
// recognize which `kind` value means what - real icons on every resource
// leaf already carry the "what is this" signal (ARCHITECTURE.md's own
// note that real icons are largely their own legend); color here only
// needs to carry "how deep is this box nested."
import type { ContainerKind, ActorKind } from "./content-model.ts";

export interface ContainerStyle { fill: string; border: string; label: string }
export interface ActorStyle { fill: string; border: string; label: string }

// Four shades, lightest at the shallowest depth (a subscription/top-level
// box) darkening toward the deepest nesting a real Azure diagram is likely
// to need (subscription > resourceGroup > virtualNetwork > subnet) - a
// fifth+ level reuses the last shade rather than growing the table further
// (hard constraint #15: no machinery for a depth no reference diagram
// actually uses).
const DEPTH_SHADES: ContainerStyle[] = [
  { fill: "#F8FAFC", border: "#CBD5E1", label: "#1E293B" },
  { fill: "#EEF2F7", border: "#B7C3D1", label: "#1E293B" },
  { fill: "#E2E8F0", border: "#94A3B8", label: "#1E293B" },
  { fill: "#CBD5E1", border: "#64748B", label: "#0F172A" }
];

export function resolveContainerStyle(depth: number): ContainerStyle {
  return DEPTH_SHADES[Math.min(depth, DEPTH_SHADES.length - 1)]!;
}

// `kind` carries no color of its own (mirrors era-dataflow's own v0.4
// trade-off for its `kind` field, CONTRACT.md §0.4) - only depth does.
// `kind` is still emitted as `data-container-kind` in the SVG for anyone
// scripting against the output.
export function containerKindAttr(kind: ContainerKind): string {
  return kind;
}

const ACTOR_STYLES: Record<ActorKind, ActorStyle> = {
  person: { fill: "#FFFFFF", border: "#334155", label: "#0F172A" },
  service: { fill: "#F1F5F9", border: "#334155", label: "#0F172A" }
};

export function resolveActorStyle(kind: ActorKind): ActorStyle {
  return ACTOR_STYLES[kind];
}

export const ACCESS_PATH_STROKE = "#334155";
export const ACCESS_PATH_LABEL_COLOR = "#334155";
export const RESOURCE_LABEL_COLOR = "#0F172A";
