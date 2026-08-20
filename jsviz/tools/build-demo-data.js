#!/usr/bin/env node
// Generates demo/demo-data.json, the single tree manifest demo/app.js reads
// to drive the interactive demo browser (docs: this is deliberately one
// data file holding a map of every showcased case, not one DSL file per
// example - see the "Diagrams" section below for why: those cases embed
// the actual examples/**/*.kaavando.json fixtures VERBATIM, read off
// disk at build time rather than hand-copied, so the demo can never itself
// go stale relative to the real fixtures it's showing off (same "never
// hand-copied" principle app.js already applies to its own routing-constant
// log line). test/demo-data.test.js fails the suite if the committed
// demo/demo-data.json drifts from what this script would produce now.
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
// Cross-PACKAGE relative import (jsviz/ and dialect-catalog/ are sibling
// directories under llmprojects/, no npm workspace/link needed - Node
// resolves this file's own relative/bare specifiers, including its
// "ajv/dist/2020.js" one transitively via validate-content.ts, against
// THAT file's own location, i.e. dialect-catalog/node_modules - not
// against this script). Build-time only: renderSvg() needs Node's `fs`
// (kaavando-components/embed-font.ts embeds a font file) and could never
// run in the browser, so era-dataflow examples are pre-rendered to a
// static SVG string HERE and embedded as a `staticSvg` case field -
// demo/app.js never imports a byte of dialect-catalog code, it only ever
// inserts an already-rendered string (see demo/app.js's own comment on
// this split). paired-partition-map's own renderSVG() needs the same
// treatment, for the same reason.
import { renderSvg as renderEraDataflowSvg } from "../../dialect-catalog/dialects/era-dataflow/src/render-svg.ts";
import { renderSVG as renderPairedPartitionMapSvg } from "../../dialect-catalog/dialects/paired-partition-map/src/render-svg.ts";
import { renderSvg as renderAzureCloudInfrastructureSvg } from "../../dialect-catalog/dialects/azure-cloud-infrastructure/src/render-svg.ts";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url))); // jsviz/
const OUT = "demo/demo-data.json";
const DIALECT_CATALOG = path.join(ROOT, "..", "dialect-catalog", "dialects");

// The dialect's own manifest.json is the single source of truth for its
// version/status (CONTRACT.md-adjacent, not hand-copied here) - shown in
// the tree so "how mature is this dialect" is visible without opening its
// own directory. See dialect-catalog's own manifest.json convention.
function readManifest(dialectName) {
  return JSON.parse(readFileSync(path.join(DIALECT_CATALOG, dialectName, "manifest.json"), "utf8"));
}

function readEraDataflowExample(filename) {
  const doc = JSON.parse(readFileSync(path.join(DIALECT_CATALOG, "era-dataflow", "examples", filename), "utf8"));
  return { doc, staticSvg: renderEraDataflowSvg(doc) };
}

function readPairedPartitionMapExample(contentFile, layoutProfileFile, presentationFile) {
  const dir = path.join(DIALECT_CATALOG, "paired-partition-map", "examples");
  const doc = JSON.parse(readFileSync(path.join(dir, contentFile), "utf8"));
  const layoutProfile = JSON.parse(readFileSync(path.join(dir, layoutProfileFile), "utf8"));
  const presentation = JSON.parse(readFileSync(path.join(dir, presentationFile), "utf8"));
  // paired-partition-map's own renderSVG() ends its output with a trailing
  // "\n" (era-dataflow's renderSvg() doesn't) - trimmed here so every
  // embedded staticSvg follows the one convention test/demo-data.test.js
  // checks for, rather than special-casing the test per dialect.
  return { doc, staticSvg: renderPairedPartitionMapSvg(doc, layoutProfile, presentation).trimEnd() };
}

function readAzureCloudInfrastructureExample(filename) {
  const doc = JSON.parse(readFileSync(path.join(DIALECT_CATALOG, "azure-cloud-infrastructure", "examples", filename), "utf8"));
  return { doc, staticSvg: renderAzureCloudInfrastructureSvg(doc) };
}

// --- Component tier: one DSL kind at a time, growing complexity ----------

function leafDoc(title, width, height, grid, elements, extra = {}) {
  return {
    dialect: "kaavando-dsl-architecture", dialectVersion: "1.0", title,
    canvas: { width, height },
    area: { padding: 16, content: { layout: "grid", grid, elements } },
    ...extra
  };
}

function node(id, c, r, w, h, label, style) {
  return { id, kind: "node", label, position: { c, r, w, h }, ...(style ? { style } : {}) };
}

const textCases = [
  {
    title: "Fits on one line",
    description: "A short label narrower than its box's wrap width: src/wrapParagraphs.ts's wrapLabel() returns it as a single line, unchanged.",
    doc: leafDoc("Text: fits on one line", 380, 130, { columns: 4, rows: 1, gap: 10 },
      [{ id: "t1", kind: "text", label: "Status: OK", position: { c: 0, r: 0, w: 4, h: 1 } }])
  },
  {
    title: "Wraps to multiple lines",
    description: "A longer label in a narrower box: wrapLabel() greedily packs words per line up to the box's real measured-font width budget, wrapping onto as many lines as needed.",
    doc: leafDoc("Text: wraps to multiple lines", 380, 160, { columns: 4, rows: 2, gap: 10 },
      [{ id: "t2", kind: "text", label: "This label is long enough that it needs to wrap across several lines inside its box.", position: { c: 0, r: 0, w: 2, h: 2 } }])
  },
  {
    title: "Explicit multi-paragraph text",
    description: "A label containing its own newlines is treated as separate paragraphs, each wrapped independently (wrapLabel() splits on \\n before wrapping each paragraph, a behavior kaavando-components/text-layout.ts's own wrapText() doesn't provide natively).",
    doc: leafDoc("Text: explicit paragraphs", 380, 200, { columns: 4, rows: 3, gap: 10 },
      [{ id: "t3", kind: "text", label: "Paragraph one explains the setup.\n\nParagraph two explains the consequence.", position: { c: 0, r: 0, w: 4, h: 3 } }])
  },
  {
    title: "Custom font size and centered alignment",
    description: "style.fontSize and style.labelAlign override the kind's defaults (text defaults to left-aligned, unlike node/container/outline/shape).",
    doc: leafDoc("Text: custom style", 380, 130, { columns: 4, rows: 2, gap: 10 },
      [{ id: "t4", kind: "text", label: "Big Centered Caption", position: { c: 0, r: 0, w: 4, h: 2 }, style: { fontSize: 22, labelAlign: "center" } }])
  }
];

const nodeCases = [
  {
    title: "Basic node",
    description: "A plain node: rounded rect, centered label, default fill/stroke.",
    doc: leafDoc("Node: basic", 260, 150, { columns: 1, rows: 1 }, [node("n1", 0, 0, 1, 1, "Service")])
  },
  {
    title: "Node with icon",
    description: "element.icon draws a small accent-colored square with an up-to-6-character abbreviation, above the label.",
    doc: leafDoc("Node: icon", 260, 170, { columns: 1, rows: 1 }, [{ ...node("n2", 0, 0, 1, 1, "API Gateway"), icon: "API" }])
  },
  {
    title: "Node with custom style",
    description: "style.fill / style.stroke / style.strokeWidth / style.radius override the kind's own defaults.",
    doc: leafDoc("Node: custom style", 260, 150, { columns: 1, rows: 1 },
      [node("n3", 0, 0, 1, 1, "Critical Path", { fill: "#1d3557", stroke: "#e63946", strokeWidth: 3, radius: 4 })])
  },
  {
    title: "Node with watermark",
    description: "style.watermark stamps large, low-opacity background text across the box - useful for status like DRAFT or DEPRECATED.",
    doc: leafDoc("Node: watermark", 260, 150, { columns: 1, rows: 1 },
      [node("n4", 0, 0, 1, 1, "Legacy Billing", { watermark: "DEPRECATED" })])
  }
];

const shapeContainerCases = [
  {
    title: "Shape",
    description: "kind:\"shape\" is visually close to a node (a filled, stroked rounded rect) but is meant for non-node concepts like a cache or a queue, and defaults to a slightly darker fill.",
    doc: leafDoc("Shape", 260, 150, { columns: 1, rows: 1 },
      [{ id: "sh1", kind: "shape", label: "Cache", position: { c: 0, r: 0, w: 1, h: 1 } }])
  },
  {
    title: "Outline (dashed frame)",
    description: "kind:\"outline\" draws a dashed border by default - a boundary marker around a region rather than a solid box.",
    doc: leafDoc("Outline", 260, 150, { columns: 1, rows: 1 },
      [{ id: "o1", kind: "outline", label: "Trust Boundary", position: { c: 0, r: 0, w: 1, h: 1 } }])
  },
  {
    title: "Container with a title bar and nested content",
    description: "An area's own frame (not a leaf element) can be kind:\"container\": it draws a title bar, and its content grid sits below that bar automatically.",
    doc: {
      dialect: "kaavando-dsl-architecture", dialectVersion: "1.0", title: "Container with nested content",
      canvas: { width: 340, height: 220 },
      area: {
        padding: 16,
        frame: { kind: "container", label: "Order Service" },
        content: {
          layout: "grid", grid: { columns: 2, rows: 1, gap: 12 },
          elements: [node("c1", 0, 0, 1, 1, "API"), node("c2", 1, 0, 1, 1, "Worker")]
        }
      }
    }
  }
];

const badgeCases = [
  {
    title: "Corner badge on a node",
    description: "An overlay badge names a target element and a corner (top-left/top-right/bottom-left/bottom-right) plus a canvas-px offset; it's drawn after the area tree, on top of everything.",
    doc: {
      dialect: "kaavando-dsl-architecture", dialectVersion: "1.0", title: "Badge",
      canvas: { width: 300, height: 160 },
      area: { padding: 24, content: { layout: "grid", grid: { columns: 1, rows: 1 }, elements: [node("bn1", 0, 0, 1, 1, "Queue")] } },
      overlays: [
        { id: "badges", elements: [
          { id: "badge-1", kind: "badge", label: "3", target: { id: "bn1", corner: "top-right", offset: { x: -6, y: 6 } }, style: { fill: "#ef4444" } }
        ] }
      ]
    }
  }
];

const connectionCases = [
  {
    title: "Straight connection",
    description: "A connection just names two element ids; the renderer picks the attachment side/point on each box itself.",
    doc: leafDoc("Connections: straight", 320, 150, { columns: 3, rows: 1, gap: 10 },
      [node("cn-a", 0, 0, 1, 1, "A"), node("cn-b", 2, 0, 1, 1, "B")], {
      connections: [{ id: "a-b", from: { element: "cn-a" }, to: { element: "cn-b" } }]
    })
  },
  {
    title: "Branching (one source, several targets)",
    description: "Multiple connections can share an endpoint; each is routed independently.",
    doc: leafDoc("Connections: branching", 340, 260, { columns: 3, rows: 3, gap: 10 },
      [node("br-src", 1, 0, 1, 1, "Source"), node("br-a", 0, 2, 1, 1, "A"), node("br-b", 1, 2, 1, 1, "B"), node("br-c", 2, 2, 1, 1, "C")], {
      connections: [
        { id: "src-a", from: { element: "br-src" }, to: { element: "br-a" } },
        { id: "src-b", from: { element: "br-src" }, to: { element: "br-b" } },
        { id: "src-c", from: { element: "br-src" }, to: { element: "br-c" } }
      ]
    })
  },
  {
    title: "Crossing connections",
    description: "Two connections whose natural straight lines would cross: src/avoidRouting.ts routes around the obstacle instead of drawing through it.",
    doc: leafDoc("Connections: crossing", 320, 320, { columns: 2, rows: 2, gap: 40 },
      [node("x-a", 0, 0, 1, 1, "A"), node("x-b", 1, 0, 1, 1, "B"), node("x-c", 0, 1, 1, 1, "C"), node("x-d", 1, 1, 1, 1, "D")], {
      connections: [
        { id: "a-d", from: { element: "x-a" }, to: { element: "x-d" } },
        { id: "b-c", from: { element: "x-b" }, to: { element: "x-c" } }
      ]
    })
  }
];

// kaavando-dsl-architecture's own example diagrams (quadrant/routing/ELK-
// partition/AWS-reference fixtures) are deliberately NOT shown in the demo
// tree right now - they're layout-engine test fixtures (libavoid vs ELK
// comparisons), not a finished, versioned "diagram type" the way the
// entries below are. They still exist under examples/ and are exercised
// by test/comparison-suite.test.js etc.; revisit once kaavando-dsl-
// architecture itself has a version worth showing off here too.

// --- Diagram types: dialect-catalog's own narrow, purpose-built DSLs -----
// (not kaavando-dsl-architecture at all - see dialect-catalog/AGENTS.md's
// "narrow dialects, not one general DSL" charter). Pre-rendered to static
// SVG at build time - see readEraDataflowExample()'s own comment for why.
// Each entry's own version comes from that dialect's own manifest.json -
// never hand-copied here, so this can't silently drift out of date.
//
// Only dialects worth showing off land here - a dialect that's still
// mid-development, or (like kaavando-dsl-architecture's own example
// diagrams used to be) still a layout-engine test fixture rather than a
// finished "diagram type," doesn't belong in this list yet. Right now
// that's era-dataflow and paired-partition-map; domain-slices (SVG-level
// composition of a paired-partition-map diagram into an outer domain) is
// deliberately not included yet - it needs its own composition step
// (testlib/compose-reference-a.js) wired here specially, not just a plain
// renderSVG() call like the other two.

const eraDataflowManifest = readManifest("era-dataflow");
const pairedPartitionMapManifest = readManifest("paired-partition-map");
const azureCloudInfrastructureManifest = readManifest("azure-cloud-infrastructure");

const diagramTypesChildren = [
  {
    id: "era-dataflow", title: `era-dataflow (v${eraDataflowManifest.version})`,
    intro: "A dialect-catalog dialect (../../dialect-catalog/dialects/era-dataflow/), not kaavando-dsl-architecture: a left-to-right sequence of time-period 'eras', each an alternating-background column showing a System/HumanRole graph connected by labeled MessageType flow arrows. A node is never separately declared - it's implied by appearing as some flow's from/to (CONTRACT.md invariant 3). v0.2 adds opt-in cross-era row alignment (track), a second text line (sublabel), and a status treatment. v0.3 (from real external usage feedback) adds left-aligned 1:1 flow arrows, a flow.trigger line, and numbered reference badges. v0.4 makes color a genuine status channel (grey=unchanged, green=new, red=changed, dashed=retired) driving fill directly, extended to flows too - kind (system/humanRole) lost its own color as a result. v0.5 adds nodes[id].stereotype, a UML-style '<<...>>' text line, as a text-based way to say what kind a node is now that color means status instead. v0.6 splits flow.status's \"new\" out of \"changed\", matching a node's own vocabulary. v0.7 adds an opt-in legend band explaining the status palette.",
    cases: [
      {
        title: "Vallu migration path",
        description: "The reference migration diagram this dialect was designed from, transcribed into era-dataflow's content JSON - track alignment (same row across every era), sublabels, a 'new'/'changed' status highlight, and left-aligned 1:1 flow arrows.",
        ...readEraDataflowExample("vallu-migration.content.json")
      },
      {
        title: "HumanRole demo - a manual approval step",
        description: "A smaller fixture exercising track alignment: 'Fulfillment system' stays on the same row across both eras even though the approval step in between disappears. Since v0.4, System and HumanRole render identically (color now means status, not kind) - see the stereotype demo below for how to tell them apart in text instead.",
        ...readEraDataflowExample("human-role-demo.content.json")
      },
      {
        title: "Retirement demo - a legacy system being sunset",
        description: "Exercises status:\"retired\" - a dashed, light-grey treatment for a node still connected by a flow but flagged as going away (never a cross/X mark - the designer considered and explicitly declined that).",
        ...readEraDataflowExample("retirement-demo.content.json")
      },
      {
        title: "Annotated chain - left-aligned arrows, triggers, and reference badges",
        description: "v0.3, built from real external usage feedback (CONSUMER-FEEDBACK.md): a long single-token messageType ('ViriatoTimetableImporter') that used to truncate now fits on one line, since its 1:1 flow's arrow is left-aligned and gives it the node's full width. Also shows flow.trigger (the muted second line beside each arrow), numbered note badges, and (v0.4) status-driven color on both a node ('changed', red) and its own flows ('changed' red / 'retired' dashed).",
        ...readEraDataflowExample("annotated-chain.content.json")
      },
      {
        title: "Stereotype demo - kind as text",
        description: "v0.5: nodes[id].stereotype renders a UML-style '<<system>>'/'<<human role>>' line ABOVE the main label (sublabel's mirror image, which stacks below) - a text-based way to distinguish System from HumanRole now that v0.4 gave that color channel to status instead.",
        ...readEraDataflowExample("stereotype-demo.content.json")
      },
      {
        title: "Legend demo - explaining the status palette",
        description: "v0.7: the top-level legend boolean renders a grey band below the diagram, always listing all 4 node statuses and all 4 flow statuses, unconditionally. Also exercises v0.6's flow.status: \"new\" (green), split out from \"changed\" so a reader can tell 'this route never existed' from 'this route existed and changed'.",
        notesUrl: "design-notes/legend.html",
        notesLabel: "Legend design notes",
        ...readEraDataflowExample("legend-demo.content.json")
      }
    ]
  },
  {
    id: "paired-partition-map", title: `paired-partition-map (v${pairedPartitionMapManifest.version})`,
    intro: "A dialect-catalog dialect (../../dialect-catalog/dialects/paired-partition-map/): an outer domain divided into two mirrored partitions (e.g. two Availability Zones), separated by a center region for what spans both, and viewed through a shared sequence of horizontal rows so the same row means the same thing on both sides. The first dialect built here, and the most thoroughly tested (all 8 milestones done - golden-pixel, property-based, and metamorphic tests, not just structural ones). Every resource is an IconLabelBlock (kaavando-components/icon-label-block.ts) and every label a TextArea (kaavando-components/text-area.ts) - the same shared components era-dataflow uses, not a separate implementation.",
    cases: [
      {
        title: "AWS VPC reference (two Availability Zones)",
        description: "The reference diagram this dialect was designed from: a Production VPC split into two Availability Zones, each with public/private subnets and matching resources, connected through a center Application Load Balancer.",
        ...readPairedPartitionMapExample("reference-a.content.json", "default.layout-profile.json", "aws-light.presentation.json")
      },
      {
        title: "AWS VPC reference B - edge attachments and a crosscut decoration",
        description: "A second reference diagram: center edge attachments (Transit gateway, S3 gateway) anchored to the domain's own left edge rather than sitting between the partitions, and a red crosscut box (area.decoration) highlighting the 'Public subnet' row across both Availability Zones at once.",
        ...readPairedPartitionMapExample("reference-b.content.json", "default.layout-profile.json", "aws-light.presentation.json")
      },
      {
        title: "Asymmetric row",
        description: "Not every row needs matching content on both sides: 'Primary database' exists only on the left (cells.mode: \"independent\"), while 'Web tier' below it mirrors both sides as usual - the row height still comes from whichever side is taller.",
        ...readPairedPartitionMapExample("asymmetric-row.content.json", "default.layout-profile.json", "aws-light.presentation.json")
      },
      {
        title: "Environment separation - subscription per environment",
        description: "Not an AWS diagram: this dialect's own generic domain/partition/area shape reused for a different comparison entirely - two Azure subscriptions side by side, each containing its own resource group(s). Built for a sibling azure-cloud-infrastructure dialect's own reference material (see that dialect's own CONTRACT.md References section) - a resource group placeholder (azure.resource-group) sits inside an area whose own label names the subscription, since a Partition's own label isn't rendered as text in this dialect (only a Scope's or an Area's is).",
        ...readPairedPartitionMapExample("env-separation-subscription-per-env.content.json", "default.layout-profile.json", "env-separation.presentation.json")
      },
      {
        title: "Environment separation - shared subscription, resource group per environment",
        description: "The alternative environment-separation strategy: one shared subscription (domain.scope, whose own label DOES render) containing two resource-group areas side by side, instead of two separate subscriptions.",
        ...readPairedPartitionMapExample("env-separation-shared-subscription.content.json", "default.layout-profile.json", "env-separation.presentation.json")
      }
    ]
  },
  {
    id: "azure-cloud-infrastructure", title: `azure-cloud-infrastructure (v${azureCloudInfrastructureManifest.version})`,
    intro: "A dialect-catalog dialect (../../dialect-catalog/dialects/azure-cloud-infrastructure/): Azure cloud architecture diagrams. One recursive Container primitive (subscription/resourceGroup/virtualNetwork/subnet/identityProvider/group) nests to any depth, holding leaf Resources - REAL Azure service icons this time, from a licensed curated subset (assets/icons/, see that directory's own LICENSE-NOTICE.md), not the placeholder rects every other dialect in this catalog still uses. External Actors (person/service) sit outside the container tree, each with labeled AccessPaths reaching into it - straight lines, no obstacle routing, with a small heuristic that spreads two crossing labels apart instead of stacking them exactly on top of each other.",
    cases: [
      {
        title: "Mylly.AI Azure cloud infrastructure",
        description: "A generic, environment-agnostic architecture: a resource group's own VNet/subnet/resource structure (Container App, PostgreSQL, Bastion), resources sitting directly in the resource group (Key Vault, Container Registry, OpenAI, Log Analytics, Managed Identity), an Entra ID identity box, and three access-path patterns - an infrastructure admin's SSH-tunnel-via-Bastion/Key-Vault/log/management access, browser users into a load balancer, and a CI/CD pipeline's OIDC authorization into App Registration.",
        ...readAzureCloudInfrastructureExample("mylly-ai-architecture.content.json")
      }
    ]
  }
];

export function buildDemoData() {
  const tree = [
    {
      id: "components", title: "Components",
      children: [
        { id: "text", title: "TextArea", intro: "The \"text\" kind is a plain caption: no box, no fill, no stroke - just wrapped label text. These variants grow from a single fitting line up to custom styling.", cases: textCases },
        { id: "node", title: "Node", intro: "The \"node\" kind is the default box: rounded rect, centered label, optional icon/watermark.", cases: nodeCases },
        { id: "shape-container", title: "Shape, Container & Outline", intro: "Three closely related kinds that share drawElement()'s box-drawing logic but differ in default styling and role.", cases: shapeContainerCases },
        { id: "badge", title: "Badge", intro: "Badges are overlay elements: small tags anchored to a target element's corner, drawn after the area tree so they always sit on top.", cases: badgeCases },
        { id: "connection", title: "Connections", intro: "A connection just names two element ids - never a port, side, or index. The renderer always picks the attachment point itself.", cases: connectionCases }
      ]
    },
    { id: "diagram-types", title: "Diagram types", children: diagramTypesChildren }
  ];
  return JSON.stringify({ tree }, null, 2) + "\n";
}

if (import.meta.url === `file://${process.argv[1]}`) {
  writeFileSync(path.join(ROOT, OUT), buildDemoData());
  console.log(`Wrote ${OUT}`);
}
