// Types for schemas/content.schema.json's authored document shape - same
// reasoning as paired-partition-map/src/content-model.ts's own header
// (mirrors the schema's own $defs one-to-one, structural fields only, no
// re-encoding of pattern/const/minLength constraints as branded types).

export interface Resource {
  id: string;
  product: string;
  label?: string;
}

export type Slice =
  | { id: string; mode: "resources"; resources: Resource[] }
  | { id: string; mode: "embedded"; embedded: { ref: string } };

export interface DomainIcon { product: string }

export interface Domain {
  label?: string;
  icon?: DomainIcon;
  slices: Slice[];
}

export interface ContentDoc {
  dialect: "domain-slices";
  dialectVersion: "0.1";
  domain: Domain;
}
