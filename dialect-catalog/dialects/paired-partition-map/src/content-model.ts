// Types for schemas/content.schema.json's authored document shape - the
// first dialect-specific content model in this migration (model-walk.ts is
// its first consumer; layout.ts/validate-content.ts are the natural next
// ones once they convert). Deliberately mirrors the schema's own $defs
// one-to-one rather than inventing a different shape, so a reader can put
// the schema and this file side by side. Only structural fields are
// modeled - the schema's own `pattern`/`const`/`minLength` constraints
// (id format, product namespacing, dialect/version literals) are
// validate-content.js's job, not re-encoded as branded types here (no
// evidenced need yet for that extra rigor - hard constraint #15).

export interface Resource {
  id: string;
  product: string;
  label?: string;
}

export interface CenterResource extends Resource {
  slot: "before-rows";
}

export interface Area {
  id: string;
  label?: string;
  icon?: string;
  resources?: Resource[];
  decoration?: Resource;
}

export type Cells =
  | { mode: "mirrored"; area: Area }
  | { mode: "independent"; left?: Area; right?: Area };

export interface Crosscut {
  id: string;
  label?: string;
  bounds: "member-hull" | "row-span";
  members: string[];
  decoration?: Resource;
}

export type Outward =
  | { mode: "mirrored"; resources: Resource[] }
  | { mode: "independent"; left?: Resource[]; right?: Resource[] };

export interface Row {
  id: string;
  label?: string;
  cells: Cells;
  crosscuts?: Crosscut[];
  outward?: Outward;
}

export interface Partition {
  label?: string;
}

export interface ScopeEdgeAttachment {
  id: string;
  product: string;
  label?: string;
  edge: "left" | "right";
}

export interface Scope {
  label?: string;
  icon?: string;
  edgeAttachments?: ScopeEdgeAttachment[];
}

export interface Domain {
  label?: string;
  scope?: Scope;
  partitions: {
    left?: Partition;
    right?: Partition;
    center?: CenterResource[];
    rows: Row[];
  };
  outsideLeft?: Resource[];
  outsideRight?: Resource[];
}

export interface ContentDoc {
  dialect: "paired-partition-map";
  dialectVersion: "0.1";
  domain: Domain;
}
