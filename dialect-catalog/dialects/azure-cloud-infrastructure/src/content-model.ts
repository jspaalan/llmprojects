// Types for schemas/content.schema.json's authored document shape - mirrors
// the schema's own $defs one-to-one (era-dataflow/paired-partition-map's own
// content-model.ts convention). Container is the one recursive primitive
// for every Azure nesting level (subscription/resourceGroup/
// virtualNetwork/subnet/identityProvider/group) - CONTRACT.md §0's own
// reasoning for keeping the structural grammar generic (hard constraint
// #4: Azure-specific meaning lives only in the closed `kind` enum's
// VALUES, not as separate schema shapes per level).

export type ContainerKind = "subscription" | "resourceGroup" | "virtualNetwork" | "subnet" | "identityProvider" | "group";
export type ChildLayout = "row" | "column";
export type ActorKind = "person" | "service";
export type AccessPathStyle = "solid" | "dashed";

export interface Resource {
  id: string;
  label: string;
  product: string;
}

export interface Container {
  id: string;
  kind: ContainerKind;
  label: string;
  childLayout?: ChildLayout;
  children: (Container | Resource)[];
}

export interface AccessPath {
  target: string;
  label: string;
  style?: AccessPathStyle;
}

export interface Actor {
  id: string;
  kind: ActorKind;
  label: string;
  accessPaths: AccessPath[];
}

export interface ContentDoc {
  dialect: "azure-cloud-infrastructure";
  dialectVersion: "0.1";
  title?: string;
  containers: Container[];
  actors?: Actor[];
}

export function isResource(node: Container | Resource): node is Resource {
  return "product" in node;
}
