# era-dataflow — improvement ideas from an external consumer

**Status (2026-08-17):** #1, #2, #3, and #4 adopted for `era-dataflow@0.3` — see
`CONTRACT.md` §0.3 for what shipped and how (notably: #2 was built directly into this
dialect's own schema, not as the shared cross-dialect primitive one of its two options
proposed - no second consumer exists yet to design that from). #5 and #6 were already
resolved/noted as non-issues by the reporter's own writeup below; not acted on further.

Collected while the VR-Suunta project (a separate repo) tried `era-dataflow` for a real
diagram — DF003's system landscape across four eras — first by hand-authoring an SVG to
match a reference picture, then by writing that same content as era-dataflow JSON and
rendering it through `dist/embed.bundle.js`. Six ideas below: the requester's three, plus
three more that came directly out of comparing a 4-era and a 2-era render of the same
content.

Not filed as issues in this repo's own tracker (there doesn't appear to be one yet) - just
written where the dialect's other docs live, in the same imperative style, so it's easy to
turn into `CONTRACT.md` changes later.

## 1. Left-align a 1:1 flow's arrow, to free width for its label

**The problem.** A flow between two nodes that only ever have one edge between them (the
common case - most of DF003's chain is exactly this) draws its arrow down the horizontal
center of both boxes. The label sits beside that centered line, in whatever width happens
to be left of it - typically less than half the node's own width - even though nothing
else needs the other half of that horizontal space.

**The idea.** When a flow is the only edge touching both its `from` and `to` node (in that
era), anchor the arrow to the **left edge** of both boxes instead of the center. The full
node width to the right of the arrow becomes available to the label, which is exactly the
axis where labels are currently truncating.

**Where this doesn't apply cleanly.** A fan-out (one node, several outgoing flows in the
same era - DF003's own Transition era, `Mylly Data Hub` to both `APS` and `Suunta`) can't
left-align every arrow at the same node without them overlapping at the source. Worth
deciding whether fan-out keeps today's centered/angled behavior and only the true 1:1 case
gets left-aligned, or whether fan-out arrows leave the source at evenly-spaced points along
its left half instead of radiating from center.

## 2. Numbered reference badges, for a companion table below the diagram

**The idea.** Support small numbered badges (e.g. "1", "2", ...) on high-contrast fills -
black-on-white or red-on-white text were the two suggested - anchored to a node or a flow.
The diagram then stays uncluttered, and a table underneath it spells out in longer prose
what each numbered point means: an assumption, a caveat, a piece of evidence, a question
still open.

**This is already the project's own stated direction, not a new idea for the suite as a
whole:** `jsviz/docs/ROADMAP.md`'s vision list already names "**Layers**: e.g. numbered
reference badges drawn on a layer above the diagram, anchored to element corners" as a
first-class feature of the broader tool family. era-dataflow doesn't have anything like it
yet. Two ways to get there:

- Build it directly into era-dataflow's own content schema (`flows[].note` /
  `nodes[id].note`, each holding a number or a short tag, rendered as a corner badge).
- Or treat it as validation that the shared "layers" primitive `jsviz/docs/ROADMAP.md`
  already envisions should live in `kaavando-components/`, not be re-invented per dialect -
  era-dataflow would be its
  second consumer rather than its first, which is a reason to build it there once the
  shape is clear from real use (this diagram) rather than speculatively.

## 3. A trigger annotation on the flow

**The idea, as proposed:** don't invent a new visual element yet - add the trigger as a
second line of text next to the arrow, alongside the existing `messageType` line, styled
like `trig: manual` or `trig: scheduled (hourly)`. Simplest possible version: an optional
`flow.trigger` string in the content schema, rendered as a second `<text>`/`<tspan>` group
under the messageType label, in a visually distinct (smaller / muted / different color)
style so the two lines don't read as one label.

**Worth deciding alongside this:** whether `trigger` deserves its own icon later (the
"maybe later" the requester already flagged) is really the same question as idea #2 above
- an icon anchored to a flow is exactly what a badge/layer primitive would be for. Text now,
icon later once layers exist, is a reasonable sequencing.

## 4. The flow-label wrap width is a fixed constant, not a function of available space

**Found by direct comparison, not proposed - this is a bug report rather than a feature
idea.** Rendered the same DF003 content twice: once with all four eras, once with only
"Current state" and "Suunta target state" (`examples/df003-era-evolution*.content.json`,
tested against today's `dist/embed.bundle.js`). Dropping from four columns to two roughly
doubled the rendered node width and font size - the whole diagram scaled up - but
`"ViriatoTimetableImporter (file import)"` truncated to `"ViriatoTimetableImporte r..."`
identically in both renders, at the same character count.

**Root cause, from reading the source rather than guessing:** `src/layout.ts` gives nodes
`NODE_WIDTH_PREFERRED = 200` / `NODE_WIDTH_MAX = 240`, and the flow label's own text area
(`resolveTextArea(flow.messageType, FLOW_LABEL_FONT_SIZE, {...})`, same file) is sized from
a tier system that is entirely independent of both of those and of how many eras are in the
document. A label with a space in it wraps onto a second line fine (`"Timetable/FULL
(RailML over JMS)"` did, in both renders); a label with one long unbroken token (no space
to wrap at) is what actually triggers the truncation - `"ViriatoTimetableImporter"` alone
is 24 characters with nowhere to break.

**Two independent fixes, either worth doing on its own:**
- Let the flow label's wrap width grow with the actual node width these two dialects are
  choosing today (200-240px) rather than using its own fixed tier - free width already
  exists beside a 1:1 arrow (more still, if idea #1 above ships) and isn't being used.
- Widen the truncation threshold's tolerance for a single unbroken token specifically, since
  that's the one shape a wider text area can't rescue on its own - a 24-character system or
  API name is not unusual in this domain (`ViriatoTimetableImporter`, `EmployeeAllocation`).

## 5. An optional size hint to `renderSvg` (lower priority)

`renderSvg(content)` takes exactly one argument and the output `<svg>` sets `viewBox` but no
`width`/`height` attributes (confirmed in `src/render-svg.ts`) - which already means a
consumer can constrain the rendered diagram with ordinary CSS (`max-width`, `height:auto`)
with no library change needed, and that's what VR-Suunta will do to fit this into its own
page. Not a real gap for that reason.

The one thing CSS can't do is ask the *layout itself* to re-flow more compactly at a
smaller target size - CSS scaling shrinks everything uniformly, including text, rather than
choosing a tighter tier the way idea #4's `resolveTextArea` tiers already imply is possible
internally. If that ever matters, `renderSvg(content, { maxWidth?: number })` re-running
layout at a more compact tier is the shape to reach for - flagged here mainly so it isn't
re-discovered as a request later without this context.

## 6. Palette overridability - already a known, deliberate constraint

`src/presentation.ts` already says this out loud: `NODE_PALETTE` is "a fixed, hard-coded
2-entry palette, not an authorable presentation profile... there is nothing to select
between yet (hard constraint #15)." Not filing this as a new idea, just noting where it
surfaced in practice: VR-Suunta asked for the diagram to reuse a specific existing house
palette ("The Metamodel"'s own colors), and it happened to work out because
`NODE_PALETTE.system`'s `#0F7EB5` was itself sampled by PIL from VR-Suunta's own hand-drawn
reference SVG per the comment in that file - a coincidence this time, not a guarantee for
the next consumer with a different palette. Worth remembering when hard constraint #15 is
next revisited.
