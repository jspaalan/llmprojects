# Authoring era-dataflow diagrams for embedding in an HTML page

> **Purpose of this document**: a self-contained, imperative, example-driven guide for an
> LLM agent whose job is to generate and maintain era-dataflow diagrams inside some OTHER
> HTML page it owns (not this repo). Read this document alone — no other file in this repo
> needs to be opened to do the job. Kept in lockstep with `CONTRACT.md` (the normative
> spec this document summarizes) whenever the language changes.

You have two jobs: (1) get the renderer into your HTML page correctly, and (2) write valid
era-dataflow JSON and call the renderer with it. Both are covered below.

## 1. Including the renderer in your HTML page

The renderer is one file: **`dialects/era-dataflow/dist/embed.bundle.js`**, a
self-contained classic script — no dependencies, no `node_modules`, no build step at
load time. Include it with a **plain `<script src="...">` tag, never
`<script type="module">`**:

```html
<script src="PATH/TO/embed.bundle.js"></script>
```

**Why it must be a classic script, not a module**: if your HTML page is opened via
`file://` (a plain double-click, no local server), browsers refuse to load ES module
imports from `file://` at all — a CORS-style restriction on the module loader itself,
unrelated to any network request. A classic script has no such restriction. This bundle
is built specifically to be loadable this way; do not `import` it as a module even if
your page is served over `http(s)` — it doesn't export anything as an ES module, it
defines a global (`EraDataflow`, see §2) the way any classic script does.

**Getting the file's actual path right**: `embed.bundle.js` is portable and
self-contained — copy it anywhere your HTML page can reach it with a relative `src=`
(next to the HTML file itself is simplest, especially if your page needs to be portable/
`file://`-openable on its own). If instead you're linking from inside this same repo
checkout, its path relative to the repo root is
`dialect-catalog/dialects/era-dataflow/dist/embed.bundle.js` — compute the correct
relative `src=` from wherever your own HTML file actually lives.

**If the bundle looks stale or missing a feature**: it's a generated, committed file.
Regenerate it from `dialect-catalog/` with:

```sh
npm run build:embed
```

(This only matters if you're working inside this repo and suspect the committed copy is
out of date. If you only have a standalone copy of `embed.bundle.js`, you can't regenerate
it yourself — ask for a fresh copy instead.)

## 2. The DSL and how to call the renderer

### Calling the renderer

Once the script tag (§1) is loaded, `window.EraDataflow.renderSvg(content)` is available:
it takes one JSON object (the content document, described below) and returns an SVG
string. Insert it into the page yourself:

```html
<div id="diagram"></div>
<script>
  const content = { /* ... see below ... */ };
  document.getElementById("diagram").innerHTML = EraDataflow.renderSvg(content);
</script>
```

`renderSvg` does **not** validate its input — malformed content throws a JavaScript
error (uncaught, visible in the console) rather than silently drawing something wrong.
Follow the rules below exactly and it will not throw.

### What era-dataflow draws

A left-to-right sequence of time-period **eras** (columns, each its own alternating
background band), each showing a small directed graph of **System**/**HumanRole** boxes
connected by labeled **MessageType** arrows. Built for diagrams like "how does this
system landscape evolve over several migration phases" — NOT a general-purpose diagram
tool; don't reach for it outside that shape.

### The document shape

```jsonc
{
  "dialect": "era-dataflow",
  "dialectVersion": "0.7",
  "title": "Optional, human-facing title",
  "legend": false,
  "eras": [
    {
      "era": "Current state",
      "flows": [
        { "from": "Source System", "to": "Integration Hub", "messageType": "nightly export" },
        { "from": "Integration Hub", "to": "Reporting DB", "messageType": "transformed load" }
      ],
      "nodes": {
        "Source System": { "track": "source" },
        "Integration Hub": { "track": "hub", "sublabel": "new this era", "status": "new" }
      }
    }
  ]
}
```

### The rules (all of them — this is the complete language)

1. **`eras`**: an array, 1–8 entries, rendered left to right in the order you write them.
   There is no separate ordering field — array position is the order.
2. **`era.era`**: a short string, the column's header text.
3. **`era.flows`**: an array, 1–20 entries. **This is the only place content comes
   from.** A node is never declared on its own — it exists simply by being named as some
   flow's `from` or `to`, in that same era. Do **not** invent a separate node list; there
   isn't one.
4. **`flow.from` / `flow.to`**: a node's id **is** its own display label — plain text,
   e.g. `"Order intake system"`, not a slug. A node id is scoped to its own era only: the
   same string in two different eras is two unrelated nodes by default (see `track`
   below to link them on purpose).
5. **`flow.messageType`**: required, short text. Drawn as a plain arrow with this text
   beside it (never as its own box). **`flow.trigger`** (optional): what causes this flow
   (e.g. `"manual"`, `"scheduled (hourly)"`) — a second, smaller/muted text line beneath
   `messageType`, never merged into one string with it. **`flow.note`** (optional): see
   rule 8 below — badges work identically for a flow or a node. **`flow.status`**
   (optional): `"new"` (green line — no current-state counterpart at all), `"changed"`
   (red line — an existing integration whose behavior changes this era), or `"retired"`
   (dashed line — still connected, but going away). Omit for a normal/unchanged flow.
6. **`era.flows` must form a DAG**: no cycles, and `from` must never equal `to` on the
   same flow. There is no other content-level requirement — a straight chain, a fan-out
   (one node, several outgoing flows), or a fan-in all work.
7. **`era.nodes`** (optional): metadata for node ids that need something beyond the
   default look. Every key **must** be an id that actually appears in that same era's
   `flows` — metadata for a node that isn't otherwise referenced is an error. Each
   entry may set:
   - **`kind`**: `"system"` or `"humanRole"` (default `"system"`) — a closed content
     vocabulary, still validated, but note it has **no color of its own** (see `status`
     below) — don't rely on `kind` to make two nodes look different. If you want the
     reader to actually see what kind a node is, use `stereotype` (below) to say so in
     text.
   - **`stereotype`**: a short string (max 30 characters), rendered as its own smaller
     line ABOVE the node's main label — e.g. `"<<system>>"` or `"<<human role>>"` (the
     UML convention, guillemets included in the string you write — the renderer doesn't
     add them). This is NOT derived from `kind` automatically; write it explicitly if you
     want it. Don't try to fake this by prefixing the node id itself
     (`"<<system>> Order intake"`) — the wrap algorithm fills lines by available width,
     not by the `>>` boundary, so it wraps at the wrong place; use this dedicated field
     instead.
   - **`track`**: a short string. Every node across every era sharing the same `track`
     value is pinned to the same row, so the reader can visually follow "the same thing"
     across eras even when its id/label changes between them (e.g. `"Vallu v1"` in one
     era and `"Vallu v2"` in the next, both `track: "vallu"`). Purely a layout hint — it
     does **not** create a flow between eras, and you don't have to set it on every era a
     track appears in, only where alignment matters.
   - **`sublabel`**: a short second line under the node's main label (e.g. `"planning
     system"`, `"coexisting"`).
   - **`status`**: this is what actually colors the box. `"new"` (green — a brand-new
     system this era), `"changed"` (red — this system needed real changes this era),
     `"coexisting"` (plain grey, no color change — use `sublabel` to say what's going on),
     or `"retired"` (dashed, light grey — signals "still connected but going away", never
     drawn as a cross/X). Omit for a normal/unchanged node — which is **also** plain grey,
     the same as `coexisting`. Note: a `retired` node still needs a flow touching it
     (rule 3) — there is no way to draw a fully disconnected "this no longer exists at
     all" ghost box.
   - **`note`**: see rule 8.
8. **`note`** (optional, on a node via `nodes[id].note` OR on a flow via `flows[].note`):
   a short string (max 3 characters, e.g. `"1"`, `"12"`) drawn as a small numbered-reference
   badge — a plain white circle with black text/border, anchored to the node's own
   top-right corner, or beside the flow's own label. It carries no meaning by itself; it's
   a key into a companion table you write yourself, in your own page, below the diagram
   (`renderSvg` draws only the badge, never the table). Don't overuse it — a badge with
   nothing to say in the table underneath is worse than no badge.
9. **Arrow alignment happens automatically — don't try to control it.** A flow whose
   `from` node has exactly one outgoing flow and whose `to` node has exactly one incoming
   flow (a true 1:1 link, most simple chains) draws its arrow flush against the left edge
   of both boxes, giving its label the rest of the node's own width. A flow touching a
   node with more than one edge (a fan-out or fan-in) keeps a centered arrow instead —
   there is nothing to configure here, it's derived purely from how many flows touch each
   node in that era.
10. **`legend`** (optional, top-level, alongside `title`/`eras` — NOT inside any one
    era): a boolean. When `true`, a grey legend band renders below the whole diagram,
    explaining the status color palette — two rows, "Nodes" (unchanged/new/changed/
    retired swatches) and "Flows" (the same four, as short line segments). It always
    lists all 4+4 statuses, even ones this particular document doesn't use — do not
    expect it to shrink or filter itself based on content. Omit (or set `false`) for no
    legend, the default.

### Golden rules

- Keep node ids short — they're both the identifier and the on-screen label.
- Use `track` whenever the same real-world system/role reappears (possibly under a
  different id, e.g. a version bump) across more than one era — it's what makes a
  multi-era evolution story actually readable.
- Don't invent a `nodes` entry for a node that needs no non-default treatment — it's
  metadata-only, not a declaration; leaving a node out of `nodes` entirely is normal and
  correct.
- One `messageType` per flow, always — it's required, not optional. `trigger` is genuinely
  optional; only add it when you actually know what causes the flow.
- If you use `note`, always plan the companion table in the same breath — a badge with no
  explanation anywhere is worse than the plain diagram without one.
- Color means status, and status alone: grey = unchanged, green = new, red = changed,
  dashed = retired/going away. Don't reach for `status` to express anything else (e.g.
  severity, ownership) — it has exactly these four values and this one meaning.
- Turn on `legend: true` for any diagram you're handing to someone who wasn't in the room
  when the color scheme was decided — it costs nothing to add and answers "what does red
  mean here" without you having to explain it in prose alongside the diagram.

### A complete, valid example

```json
{
  "dialect": "era-dataflow",
  "dialectVersion": "0.7",
  "title": "Legacy system retirement",
  "legend": true,
  "eras": [
    {
      "era": "Active",
      "flows": [
        { "from": "Reporting", "to": "Legacy Warehouse", "messageType": "nightly batch", "trigger": "scheduled (nightly)", "note": "1", "status": "changed" }
      ],
      "nodes": {
        "Reporting": { "track": "reporting", "stereotype": "<<system>>" },
        "Legacy Warehouse": { "track": "warehouse", "stereotype": "<<system>>" }
      }
    },
    {
      "era": "Sunsetting",
      "flows": [{ "from": "Reporting", "to": "Legacy Warehouse", "messageType": "final export" }],
      "nodes": {
        "Reporting": { "track": "reporting", "stereotype": "<<system>>" },
        "Legacy Warehouse": { "track": "warehouse", "stereotype": "<<system>>", "sublabel": "scheduled for removal", "status": "retired" }
      }
    }
  ]
}
```

Below this diagram, in your own page, you'd typically add a small table explaining what
`note: "1"` refers to — e.g. "1. Batch window confirmed with ops, 2026-08-01" — that prose
lives entirely in your own HTML, `renderSvg` only ever draws the badge itself.
