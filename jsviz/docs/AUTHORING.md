# Authoring diagrams in kaavando-dsl-architecture

> **Purpose of this document**: this is the RAG-injectable guide that teaches
> an LLM agent to write kaavando-dsl-architecture diagram specifications. (kaavando-dsl-architecture is
> the diagram-as-code language of the Kaavando tool suite — as DOT is to
> Graphviz.) It is written for
> in-context consumption: self-contained, imperative, example-driven. Keep it
> in lockstep with `SPEC.md` — every language change lands in both. (STUB:
> content grows with the v1 implementation.)

## What kaavando-dsl-architecture is

kaavando-dsl-architecture is a JSON diagram-as-code language for architecture diagrams,
stored in `.kaavando.json` files (e.g. `architecture.kaavando.json`). You
(the agent) define:

1. **Nested areas** — the stable architecture of the picture: a recursive
   partitioning of the canvas via track lists and a name map. Areas sit
   exactly where their definition says; no algorithm ever moves them.
2. **Content** — elements inside leaf areas, placed on the area's local grid.
   Never use pixel coordinates anywhere.
3. **Connections** — arrows between element ids. Just name the two ids; the
   renderer always picks a sensible attachment point on each box itself —
   there is no port/side/index to declare (mirrors ELK's own edge model).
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
  "dialect": "kaavando-dsl-architecture",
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
    { "id": "a-b", "from": { "element": "a" }, "to": { "element": "b" } }
  ]
}
```

## Partitions (experimental — skip this unless asked to test ELK layout)

Normal diagrams never need this section — areas (above) are the only thing
that positions content, and they always do so exactly where you say. A
document may *additionally* declare top-level `partitions` (flat,
non-overlapping named rectangles, never nested) and tag individual leaf
elements with `"partition": "<id>"`. This is inert metadata for the main
renderer; it only matters to `kaavando`'s experimental ELK-partitioned
comparison mode, which is allowed to move a tagged element anywhere inside
its partition's rectangle instead of the exact position you gave it. See
SPEC.md §12 before using this — do not add `partitions` to a diagram unless
specifically asked to.

## TODO (filled in as v1 lands)

- Full key reference with allowed values and defaults.
- Recipes: add an area, resize tracks, frame an area, badges, overflow modes.
- Common errors and how the validator reports them.
- Worked example: the VR/DM reference diagram.
