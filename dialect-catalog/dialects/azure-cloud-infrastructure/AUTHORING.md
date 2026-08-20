# Authoring `azure-cloud-infrastructure` diagrams

> **Purpose of this document**: a self-contained, imperative, example-driven guide for an
> LLM agent whose job is to generate and maintain `azure-cloud-infrastructure` diagrams,
> typically as part of some OTHER repo's own documentation. Read this document alone — no
> other file in this repo needs to be opened to do the job. Kept in lockstep with
> `CONTRACT.md` (the normative spec this document summarizes) whenever the language changes.

You have two jobs: (1) write valid `azure-cloud-infrastructure` JSON, and (2) render it to
SVG. Both are covered below.

## 1. What this dialect draws

A left-to-right sequence of top-level boxes (usually just one — your cloud subscription or
resource-group tree), each recursively nested (resource group → VNet → subnet → resource, or
however deep your own architecture actually goes), plus optional external actors (people or
services) below the whole thing, each with labeled arrows reaching into specific boxes or
resources — access paths. Built for "here is our Azure architecture, who touches what, and
how" diagrams. NOT a general-purpose diagram tool — don't reach for it outside that shape.

**Not this dialect's job**: comparing two environments (PROD vs. TEST) side by side. Use the
existing `paired-partition-map` dialect for that instead — it's built specifically for
"visualize two structurally similar things next to each other, highlighting what's shared and
what differs," which is exactly what an environment comparison needs.

## 2. The document shape

```jsonc
{
  "dialect": "azure-cloud-infrastructure", "dialectVersion": "0.1",
  "title": "Optional, human-facing title",
  "containers": [
    {
      "id": "rg", "kind": "resourceGroup", "label": "Resource group",
      "children": [
        {
          "id": "vnet", "kind": "virtualNetwork", "label": "VNet",
          "children": [
            {
              "id": "subnet-app", "kind": "subnet", "label": "Subnet: Container App",
              "childLayout": "column",
              "children": [
                { "id": "app", "label": "Container App", "product": "azure.container-app" }
              ]
            }
          ]
        },
        { "id": "kv", "label": "Key Vault", "product": "azure.key-vault" }
      ]
    }
  ],
  "actors": [
    {
      "id": "admin", "kind": "person", "label": "Infrastructure admin",
      "accessPaths": [
        { "target": "kv", "label": "Key Vault access" }
      ]
    }
  ]
}
```

## 3. The rules (all of them — this is the complete language)

1. **`containers`**: an array, 1–4 entries, rendered left to right. Almost always exactly one
   (your main cloud tree) — a second entry is for a sibling top-level box drawn beside it, most
   commonly an `identityProvider` (Entra ID).
2. **Every id — container, resource, or actor — is unique across the WHOLE document**, not
   scoped to any one container. Pick short, descriptive ids (`rg`, `vnet`, `subnet-app`, `kv`)
   — they're referenced by `accessPaths[].target`.
3. **`Container`**: `{ id, kind, label, childLayout?, children }`.
   - **`kind`**: one of `subscription` | `resourceGroup` | `virtualNetwork` | `subnet` |
     `identityProvider` | `group`. `group` is the generic fallback for a labeled box that
     doesn't fit the other five (e.g. an Azure-generated sibling resource group).
   - **`childLayout`**: `"row"` (default, left-to-right) or `"column"` (top-to-bottom). Pick
     whichever matches how the real thing is usually drawn — a VNet's own subnets are usually
     `"row"`; a subnet's own resources are usually `"column"`.
   - **`children`**: 1–12 entries, a mix of nested `Container`s and/or leaf `Resource`s, in any
     order you like. A `Resource` can sit at ANY depth — you don't have to bury every resource
     inside a subnet; Key Vault, Container Registry, and similar resource-group-level resources
     sit directly inside their `resourceGroup` container, beside its `virtualNetwork`.
4. **`Resource`**: `{ id, label, product }` — always a leaf, never has children.
   - **`product`**: a namespaced string, `azure.<slug>` — see §4 below for the current list.
     Using a product not in that list is a validation error (with a typo suggestion if you're
     close). If the resource you need genuinely isn't curated yet, say so rather than guessing
     a slug — see §5's "extending the icon set" note.
   - **`label`**: short, specific text — this is what actually names the resource on the
     diagram (the icon alone doesn't carry a resource's own instance name).
5. **`actors`** (optional, top-level, sibling of `containers` — NOT inside any container): 0–6
   entries, each `{ id, kind, label, accessPaths }`.
   - **`kind`**: `"person"` (a human — an admin, a browser user) or `"service"` (an automated
     actor — a CI/CD pipeline). Both render as a plain labeled box; `service` gets a dashed
     border, the only visual difference. Neither gets a brand icon — don't ask for a GitHub or
     organization logo, that's out of scope.
   - **`accessPaths`**: 1–4 entries, each `{ target, label, style? }`. `target` MUST be some
     container or resource id elsewhere in the document. `label` says what the access actually
     is ("SSH tunnel via Bastion", "OIDC authz", "HTTPS"). `style: "dashed"` marks a secondary
     or less-common path — omit it (defaults to solid) for the primary path.
6. **Arrow placement happens automatically — don't try to control it.** Every access path draws
   as a straight line from its actor up into its target; there is nothing to configure about
   the line's shape, only which target and what label.

## 4. Currently curated `product` values

Grouped by what they're for — the exact list lives in `assets/known-azure-products.json`; ask
for it to be extended if you need something not here yet, rather than guessing a slug that will
fail validation:

- **Compute**: `azure.container-app`, `azure.container-app-environment`,
  `azure.container-registry`, `azure.virtual-machine`, `azure.disk`
- **Database/storage**: `azure.postgresql-flexible-server`, `azure.storage-account`
- **Networking**: `azure.virtual-network`, `azure.subnet`, `azure.bastion`, `azure.public-ip`,
  `azure.network-security-group`, `azure.network-interface`, `azure.dns-zone`,
  `azure.load-balancer`
- **Security/identity**: `azure.key-vault`, `azure.managed-identity`, `azure.app-registration`,
  `azure.enterprise-application`, `azure.entra-users`, `azure.entra-groups`,
  `azure.entra-custom-roles`
- **AI**: `azure.openai`, `azure.cognitive-search`
- **Monitoring**: `azure.log-analytics-workspace`
- **Management**: `azure.resource-group`, `azure.subscription`
- **Other**: `azure.browser`

## 5. Using this dialect from Node

```sh
node dialect-catalog/dialects/azure-cloud-infrastructure/render.mjs my-diagram.content.json out.svg
```

Validates first (prints diagnostics and exits non-zero on invalid content — fix and re-run,
don't guess) then writes a self-contained SVG (embedded font, embedded icons — opens correctly
anywhere, no external dependency). Or call the two functions directly from your own script:

```js
import { validateContent } from "dialect-catalog/dialects/azure-cloud-infrastructure/src/validate-content.ts";
import { renderSvg } from "dialect-catalog/dialects/azure-cloud-infrastructure/src/render-svg.ts";

const result = validateContent(myDoc);
if (!result.valid) { /* result.diagnostics: [{code, message, path, suggestion, ...}] */ }
const svg = renderSvg(myDoc);
```

**Extending the icon set**: if you need a `product` that isn't curated yet, copy the wanted SVG
from a licensed copy of Microsoft's Azure Public Service Icons pack into `assets/icons/`
(slug-named), add a matching entry to `assets/known-azure-products.json`, then run `npm run
build:azure-icons` from `dialect-catalog/` to regenerate the embedded icon sprite sheet.

### A complete, valid example

```json
{
  "dialect": "azure-cloud-infrastructure",
  "dialectVersion": "0.1",
  "title": "Example: containerized web app on Azure",
  "containers": [
    {
      "id": "rg", "kind": "resourceGroup", "label": "Resource group",
      "children": [
        {
          "id": "vnet", "kind": "virtualNetwork", "label": "VNet",
          "children": [
            {
              "id": "subnet-app", "kind": "subnet", "label": "Subnet: Container App",
              "childLayout": "column",
              "children": [
                { "id": "app", "label": "Container App", "product": "azure.container-app" }
              ]
            }
          ]
        },
        { "id": "kv", "label": "Key Vault", "product": "azure.key-vault" }
      ]
    }
  ],
  "actors": [
    {
      "id": "users", "kind": "person", "label": "App users (browser)",
      "accessPaths": [ { "target": "app", "label": "HTTPS" } ]
    }
  ]
}
```
