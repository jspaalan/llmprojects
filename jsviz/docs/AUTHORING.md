# Authoring diagrams in Kaavandinho

> **Purpose of this document**: this is the RAG-injectable guide that teaches
> an LLM agent to write Kaavandinho diagram specifications. (Kaavandinho is
> the diagram-as-code language of the Kaavando tool suite — as DOT is to
> Graphviz.) It is written for
> in-context consumption: self-contained, imperative, example-driven. Keep it
> in lockstep with `SPEC.md` — every language change lands in both. (STUB:
> content grows with the v1 implementation.)

## What Kaavandinho is

Kaavandinho is a JSON diagram-as-code language for architecture diagrams,
stored in `.kaavandinho.json` files (e.g. `architecture.kaavandinho.json`). You
(the agent) define:

1. **Nested areas** — the stable architecture of the picture: a recursive
   partitioning of the canvas via track lists and a name map. Areas sit
   exactly where their definition says; no algorithm ever moves them.
2. **Content** — elements inside leaf areas, placed on the area's local grid.
   Never use pixel coordinates anywhere.
3. **Connections** — arrows between element ids, attached to ports.
4. **Overlays** — badges anchored to element corners, drawn on top.

## Golden rules

- Give every area and element a short, meaningful, unique name/id.
- Address content by **area path** (`dm/modulith`), coordinates only local.
- To add content to one area, touch only that area's `elements` — nothing
  else in the document changes.
- To add a sibling area, add one track and one map name; do not renumber or
  rename anything existing.
- Never invent keys not present in the schema; validate before rendering.

## Minimal valid document

```json
{
  "language": "kaavandinho",
  "version": 1,
  "title": "Example",
  "canvas": { "width": 800, "height": 400 },
  "area": {
    "columns": ["1fr", "1fr"],
    "rows": ["1fr"],
    "map": [["left", "right"]],
    "areas": {
      "left":  { "content": { "layout": "grid", "grid": { "columns": 2, "rows": 2 },
                 "elements": [ { "id": "a", "kind": "node", "label": "A",
                                 "position": { "c": 0, "r": 0, "w": 1, "h": 1 } } ] } },
      "right": { "content": { "layout": "grid", "grid": { "columns": 2, "rows": 2 },
                 "elements": [ { "id": "b", "kind": "node", "label": "B",
                                 "position": { "c": 1, "r": 1, "w": 1, "h": 1 } } ] } }
    }
  },
  "connections": [
    { "id": "a-b", "from": { "element": "a", "port": "right" },
                   "to":   { "element": "b", "port": "left" } }
  ]
}
```

## TODO (filled in as v1 lands)

- Full key reference with allowed values and defaults.
- Recipes: add an area, resize tracks, frame an area, badges, overflow modes.
- Common errors and how the validator reports them.
- Worked example: the VR/DM reference diagram.
