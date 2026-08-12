# LLM-Generated Diagram DSLs and Their Production Toolchains

## Working brief for the next LLM agent

**Status:** Architecture and research brief; terminology and surface syntax are still provisional unless marked as a constraint.

**Audience:** An LLM agent continuing the design and beginning the first test-driven implementation.

---

# Part I — The idea, the reasoning behind it, and the current design

## 1. The central idea

We are designing an LLM-assisted system for producing high-quality, deterministic diagrams from code. The key departure from Mermaid, Graphviz, PlantUML, and similar systems is that we do **not** seek one small set of highly generic diagram languages.

Instead, we deliberately allow a catalog containing hundreds of narrow diagram DSLs. Each DSL is optimized for one tightly bounded visual grammar and one family of diagrams. A DSL may hard-code assumptions that would be unacceptable in a general-purpose diagram engine:

- a fixed or tightly bounded number of structural regions;
- a maximum canvas size, for example 1920×1080;
- low maximum counts for nodes, edges, rows, partitions, and containers;
- a fixed family of containment and alignment patterns;
- only orthogonal edges;
- only a small set of supported cross-cutting groups;
- refusal to render inputs outside the dialect's contract.

The large number of DSLs is not regarded as a usability failure. Human users are not expected to learn, browse, or manually select among all of them. An LLM acts as the intermediary: it interprets the user's intent, searches the catalog, selects a suitable dialect, writes a valid program, invokes validation and rendering, and inspects or repairs the result.

This changes the economics of diagram-as-code.

| Traditional diagram-as-code | Proposed LLM-mediated model |
|---|---|
| A few broad DSLs | Hundreds of narrow DSLs |
| A human chooses and learns the language | An LLM selects and writes the language |
| A general layout engine accepts broad input | A dialect rejects structures outside its hard contract |
| Genericity is a requirement | Specificity is an optimization resource |
| Layout must infer many visual conventions | The dialect encodes strong visual priors |
| New use cases expand a general language | New use cases may create a new dialect |

The guiding maxim is:

> In a human-authored diagram system, many DSLs are a usability burden. In an LLM-mediated system, many DSLs are a library of strong visual priors.

## 2. The system is an LLM-assisted work in two stages

The complete system has two separate LLM workflows.

### Stage A: DSL and toolchain production

Input:

- one or more human-created reference diagrams;
- prose explaining which properties are intentional;
- answers to questions about invariants and permitted variation;
- an existing and continuously growing library of layout, routing, geometry, rendering, and testing components.

The LLM-assisted production process:

1. observes the visual elements and relationships in the references;
2. separates invariants, parameters, bounded variations, derived geometry, and accidental drawing artifacts;
3. proposes a narrow visual grammar;
4. asks only questions whose answers materially change the grammar, layout, or hard constraints;
5. designs a surface DSL for expressing the variable content;
6. composes a deterministic compiler from existing components;
7. identifies missing capabilities and, when necessary, implements new reusable components;
8. develops the compiler test-first;
9. evaluates its output against structural, geometric, and visual tests;
10. publishes a versioned dialect package to the catalog.

### Stage B: diagram production

Input may be prose, data, source code, an existing diagram, or a combination of these.

The LLM-assisted drawing process:

1. derives a diagram intent model;
2. searches the dialect catalog;
3. filters candidates using hard capabilities and limits;
4. compares the most suitable dialects using their prose guidance and reference examples;
5. selects a dialect;
6. generates source in that dialect;
7. calls `validate`;
8. renders the result;
9. runs geometric and visual verification;
10. repairs the source, changes a presentation profile, or selects another dialect when needed.

The two stages feed each other. Repeated failures during diagram production can create proposals to improve a dialect, split it into variants, revise its selection guidance, or add a new reusable tool. Published versions remain immutable; feedback produces a new version rather than silently changing old output.

## 3. The catalog is a first-class product

Imagine the catalog as an MCP service. It should not expose 500 unrelated tools directly. It should expose a small stable interface for search, inspection, validation, rendering, testing, and controlled publication.

Conceptual tools:

```text
dialect.search
dialect.inspect
dialect.examples
dsl.validate
dsl.render
render.verify

dialect.propose
dialect.build
dialect.evaluate
dialect.publish
```

A dialect package should contain more than grammar:

```text
paired-partition-map@1
├── manifest
├── selection-card
├── surface grammar and AST schema
├── hard constraints
├── layout plan
├── supported presentation schema
├── semantic diagnostics
├── example programs
├── reference images
├── test fixtures and negative mutants
├── golden renderings
└── compatibility and version metadata
```

The short selection card is important. It states the dialect's intended communicative purpose, visual signature, supported structures, hard exclusions, and nearby alternatives. An LLM should search these cards first and load a complete grammar only after narrowing the candidates.

## 4. Case study: the shared pattern in the two reference diagrams

The two AWS reference images initially looked like `cloud_vpc` diagrams. A more useful abstraction emerged after comparing them.

Their layout grammar is not fundamentally “AWS,” “cloud,” or even “VPC.” It is:

> An outer domain divided into two corresponding partitions, separated by a center region and viewed through a shared sequence of horizontal logical rows.

The main structure is always three vertical columns:

```text
left partition | center region | right partition
```

The left and right partitions share the same row schema. A row may contain corresponding content in both partitions, content only on one side, or differing content on each side. Even an empty cell remains a layout slot so that later rows stay aligned.

This row model is essential because a cross-cutting rectangle can be drawn across corresponding elements in the two partitions only when those elements share a vertical coordinate system.

Examples of cross-cutting structures:

- an Auto Scaling Group tightly surrounding two corresponding workload nodes plus a center icon and label;
- a Security Group spanning an entire logical row across the two partitions and center region.

The outer and inner terminology currently favored is:

```text
domain
├── scope*
├── partitions
│   ├── partition left
│   ├── center
│   ├── partition right
│   └── rows
│       └── row
│           ├── cell left?
│           ├── cell right?
│           └── crosscut*
└── outside left/right?
```

`partition` was selected deliberately. It implies that the outer domain is organized into comparable parts that share a structural schema, while allowing local differences. It is more appropriate than `subdomain`, `mirror`, `replica`, or `peer`:

- `subdomain` communicates only containment;
- `mirror` implies exact geometric reflection;
- `replica` implies excessive identity;
- `peer` states equality but not the shared structural axes;
- `partition` naturally suggests parts of one context organized using a common scheme.

The DSL does not need an attribute such as `relation: peers`. Peer-like correspondence is already part of the fixed semantics of `partition` in this dialect. A surface-language concept is permitted only when it influences generation, validation, layout, rendering, or reference resolution.

### Q&A: Why remove `relation: peers`?

**Designer:** Why would we write `relation: peers`? Every concept in the DSL must actually be used in drawing. If changing an attribute cannot affect the output or validity, it should not exist.

**Assistant:** Agreed. In this dialect, partitions are peers by definition. A configurable relation would be justified only if its values produced genuinely different geometry—for example mirrored content versus parallel left-to-right ordering. If only one relation is supported, it belongs in the compiler contract, not the surface program.

**Decision:** No descriptive-only relationship attributes. Encode fixed relationships into the dialect semantics.

## 5. A provisional content DSL

The surface syntax remains provisional. The following example illustrates the intended abstraction level rather than fixing a grammar.

```dac
domain {
  label: "Region"

  scope network-boundary {
    label: "VPC"
  }

  partitions {
    partition left {
      label: "Availability Zone 1"
    }

    center {
      resource gateway {
        product: aws.internet-gateway
        slot: before-rows
      }
    }

    partition right {
      label: "Availability Zone 2"
    }

    rows {
      row public {
        cell each {
          area public-network {
            label: "Public subnet"

            resource web {
              product: aws.ec2
              label: "Web servers"
            }
          }
        }

        crosscut security-boundary {
          label: "Security group"
          members: web.*
        }
      }

      row database {
        cell left {
          area private-network {
            label: "Private subnet"

            resource database {
              product: aws.aurora
              label: "Primary database"
            }
          }
        }
      }
    }
  }

  outside left {
    resource storage {
      product: aws.s3
    }
  }
}
```

Important semantics:

- The dialect contains exactly two partitions unless a different dialect is created.
- The partitions are equal-width vertical containers separated by one center region.
- `cell each` instantiates the same cell schema in both partitions.
- `cell left` and `cell right` express exceptions.
- An absent cell does not collapse its row.
- Rows determine shared vertical coordinates.
- Crosscuts belong to rows and may span members, cells, or the full row.
- `inward` and `outward`, when needed, are preferable to absolute left/right placement inside mirrored partitions.
- `outside left/right` contains objects in the outer domain but outside the main partition structure.
- AWS, Azure, GCP, or another visual system is a semantic/presentation profile, not the structural identity of the language.

### Q&A: Why abstract away `cloud`?

**Designer:** The same layout pattern could describe more than cloud diagrams. Why should `cloud` be a structural keyword?

**Assistant:** It should not. Structural keywords should describe layout roles. AWS Region, two data centers, primary and secondary sites, or two clusters can share the same pattern. The cloud provider belongs in content metadata, assets, and presentation.

**Decision:** Use neutral structural terms such as `domain`, `partition`, `row`, `cell`, `center`, `scope`, and `crosscut`. Provider-specific concepts remain content or presentation data.

## 6. Crosscuts are first-class layout objects

Auto Scaling Groups and Security Groups appear different semantically but share one layout role: they cut horizontally across corresponding content in multiple partitions.

A `crosscut` is attached to one logical row and has a bounds policy. Examples:

```dac
crosscut scaling-group {
  members: web.*
  bounds: member-hull

  decoration {
    product: aws.auto-scaling
    label: "Auto Scaling Group"
    place: center
  }
}
```

```dac
crosscut security-boundary {
  members: web.*
  bounds: row-span
  label: "Security group"
}
```

Possible bounds policies include:

| Policy | Result |
|---|---|
| `member-hull` | Tight hull around members and center decoration |
| `cell-hull` | Hull of selected row cells |
| `row-span` | Full width of left cell, center region, and right cell |

Only policies used by this diagram family should be exposed. If a policy is fixed for a typed crosscut variant, it can be omitted from the content source and supplied by the layout profile.

The center is not merely a gap. It is a measured layout region that can hold shared resources, crosscut labels, icons, or other decorations. Its width is determined by the widest intrinsic requirement among its occupants and a fixed minimum gap.

## 7. Separate content, layout, presentation, and assets

The system should enforce four distinct responsibilities.

| Layer | Responsible for | Must not define |
|---|---|---|
| Content | Elements, labels, semantic product identities, memberships | Coordinates, colors, fonts |
| Layout | Rows, partitions, spacing, sizing, alignment, crosscut geometry | Icon files, colors, font families |
| Presentation | Typography, colors, strokes, visible icon sizes | Relative placement or arbitrary transforms |
| Assets | Icon and graphic resources | Layout behavior |

Source-level separation does not mean that layout can ignore presentation metrics. Font and icon sizes affect measurement. The compile pipeline is therefore:

```text
content + presentation metrics + assets
                  ↓
            measured content
                  ↓
                layout
                  ↓
               geometry
                  ↓
       presentation paint + rendering
```

Layout consumes measured boxes but does not need to know the identity of the font or icon.

Presentation properties should be classified as either:

- **metric-affecting**, such as font size, icon size, or stroke width;
- **paint-only**, such as color, opacity, or a dash pattern that does not alter layout bounds.

Two presentation themes sharing the same metric profile must produce the same geometry hash.

### Q&A: Should the presentation language simply be CSS?

**Designer:** A CSS-like language could perhaps compile to real CSS for SVG or HTML renderers.

**Assistant:** Its surface can resemble CSS, but it should not inherit CSS's complete semantics. CSS provides a useful selector/declaration mental model. Its unrestricted cascade, specificity, complex selectors, shorthand syntax, silent error handling, and layout properties would increase ambiguity and make agent errors harder to catch.

**Decision:** Use a closed-world, statically validated, CSS-like presentation language. It may compile to CSS for an SVG/HTML backend, but CSS is a backend rather than the semantic source of truth.

## 8. A typed, closed-world presentation language

Example:

```dac
presentation aws-light {
  tokens {
    color.text: #232f3e
    color.public: #e9f3df
    color.private: #dceff5
    color.security: #e02020
    stroke.thin: 1px
  }

  typography {
    family: "Amazon Ember"
    size: 16px
    color: token(color.text)
  }

  partition {
    fill: transparent
    border-color: #147eba
    border-width: token(stroke.thin)
    border-style: dashed
  }

  area.public-network {
    fill: token(color.public)
    accent-color: #2e8b18
  }

  crosscut.security-boundary {
    fill: transparent
    border-color: token(color.security)
    border-width: token(stroke.thin)
    border-style: solid
  }

  resource.aws-s3 {
    icon: aws.s3
    icon-size: 52px
  }
}
```

Recommended selector grammar:

```text
element
element.variant
element:state
element.variant:state
```

Do not support arbitrary descendant selectors, sibling selectors, attribute selectors, specificity contests, source-order overrides, or `!important`. Each element type exposes a finite property schema. Unknown selectors, unsupported properties, duplicate assignments at the same resolution level, missing units, and invalid values are compile-time errors.

Use one canonical spelling for every property. Do not support synonymous names or CSS shorthand. This is an agent-first language: minimizing ambiguity is more important than minimizing keystrokes.

### Q&A: What belongs in the content DSL rather than presentation?

**Designer:** Does an attribute such as `kind` belong in content if appearance is separate?

**Assistant:** Split the overloaded concept. A real product identity such as `aws.s3` belongs in content because it changes what the diagram says. A structural role belongs in content only if it selects layout behavior. Pure icon, color, font, or stroke decisions belong in presentation. Descriptive metadata that affects neither validity nor rendering should be removed from the surface DSL.

**Decision:** Every surface attribute must have a traceable effect on structure, validation, layout, rendering, or reference resolution.

## 9. Validation is part of the language design

The primary authors are LLM agents. Every design choice should make invalid or ambiguous programs difficult to express and easy to repair.

`kaavando validate` should perform closed-world validation across all layers:

1. parse and type-check the content source;
2. resolve all names, memberships, products, and assets;
3. check dialect hard limits;
4. verify layout-profile compatibility;
5. validate presentation selectors and properties;
6. classify geometry-affecting changes;
7. measure content;
8. determine whether the layout is feasible;
9. return local, stable, machine-readable diagnostics.

Example:

```text
KVD-PRES-014 UNKNOWN_SELECTOR_VARIANT

File: aws-light.kvp:31:5
Selector: crosscut.security-group

Valid crosscut variants:
  - security-boundary
  - scaling-group

Suggested replacement:
  crosscut.security-boundary
```

The same error should be available as structured JSON. Diagnostics should identify the exact source range, offending value, expected alternatives, and when possible a safe replacement.

## 10. Test-driven development requires a language independent of every production DSL

The number of production DSLs may grow indefinitely. Their visual output must be testable through one stable, lower-level language.

The testing system must not merely ask the same compiler whether it behaved correctly. Independence comes from a different observation boundary and an independently implemented geometry interpreter.

Recommended architecture:

```text
DSL_i → compiler_i → SVG
                       ↓
             independent SVG observer
                       ↓
          canonical rendered-scene model
                       ↓
      universal visual assertion language
```

SVG is the preferred first output boundary because it preserves shapes, paths, transforms, strokes, markers, text objects, clipping, and semantic IDs. It contains much more information than a raster image while remaining independent of any high-level production DSL.

Canvas is not equivalent as an observation format: it is an imperative drawing API and normally leaves only pixels after execution. A Canvas backend should render from the same canonical display list and be tested separately through instrumentation or raster comparison.

## 11. The canonical test model: directed non-overlapping boxes

For the restricted class of rectilinear diagrams under consideration, the universal rendered-scene model can be based primarily on a small set of **directed axis-aligned boxes**, or ink tiles.

Do not approximate an entire complex path with one bounding box. Decompose it into a small collection of boxes:

- one box per horizontal or vertical edge segment;
- explicit bend/contact objects;
- marker footprint boxes;
- marker ingress and keepout boxes;
- node body, border, label, and icon boxes as needed;
- container and crosscut border tiles;
- text and icons as atomic boxes unless their internal geometry matters.

A primitive box may contain:

```text
id
owner
role
bounds
direction, when relevant
layer
```

Example:

```dac
box {
  id: request.marker
  owner: edge.request
  role: marker
  bounds: [420px, 180px, 12px, 14px]
  direction: east
}
```

The default relation between unrelated visible boxes is `disjoint`. Every permitted contact or overlap must have a typed justification:

| Relation | Example |
|---|---|
| `inside` | Icon inside a node |
| `touches` | Arrow tip touching a node boundary |
| `connects` | Adjacent segments of one edge |
| `crosses` | Deliberate point crossing of two edges |
| `occludes` | Filled marker hiding the centerline below it |
| `spans` | Crosscut drawn across partition content |
| `bundles-with` | Explicitly shared bus segment |

This model can draw on known spatial relation systems such as rectangle algebra and RCC8, but the public assertion language should expose only terms that improve diagram testing.

### Q&A: Can every visual object really be represented as non-overlapping boxes?

**Designer:** If everything is decomposed into boxes with direction, many topology errors become trivial. A wrong arrow orientation is a direction mismatch; a line emerging from inside the arrowhead is an overlap.

**Assistant:** This is especially strong for orthogonal diagrams. The claim should be limited to the geometry relevant for correctness. Arbitrary icon internals need not be decomposed; they can be atomic assets. A curved or diagonal shape may require conservative tiles, polygons, or raster testing. The dialect may impose a hard requirement that fully geometry-tested output be rectilinearly normalizable.

**Decision:** Use directed box decomposition as the primary universal geometry model for rectilinear diagram features. Permit specialized polygon or raster fallback only where boxes cannot preserve the relevant fact.

## 12. Why direction is first-class

Direction converts several subtle visual errors into discrete assertions.

If an arrow touches the left side of a target node, both the marker and terminal edge segment must point east. If it touches the top side, they must point south.

```text
top boundary     inward direction = south
right boundary   inward direction = west
bottom boundary  inward direction = north
left boundary    inward direction = east
```

Validation can state:

```dac
assert marker.direction == target.contact-side.inward-direction
assert terminal-segment.direction == marker.direction
```

This detects an edge that runs parallel to the node boundary instead of entering it perpendicularly.

An arrow marker also needs:

- a footprint;
- a tip contact point;
- an ingress port;
- a direction;
- a keepout zone behind or within the marker.

The line may be intentionally hidden beneath a filled marker, so a naïve “edge and marker boxes must never overlap” rule is too strict. The correct rules are:

```dac
assert terminal-segment connects marker.ingress
assert terminal-segment.direction == marker.direction
assert no-bend inside marker.keepout
assert marker.tip touches target.boundary
assert no-unoccluded-edge-ink intersects marker.visible-ink
```

## 13. The five motivating routing failures become direct invariants

### 13.1 Arrowhead does not fit between nodes

Test the complete visible footprint, not only the edge centerline. Marker body, stroke width, node border, and required clearance must fit. If they cannot fit, the renderer must increase spacing or report infeasibility.

### 13.2 Arrow approaches a node parallel to its boundary

Compare marker and terminal-segment directions with the inward direction of the contacted node side.

### 13.3 Distinct edges overlap and lose their identities

Different edges may cross at a point, but they may not share a collinear segment unless an explicit bundle relation authorizes it. Edges with different targets must have distinct terminal tracks.

### 13.4 Edge contains unnecessary loops or doglegs

Assert limits on bend count, path length relative to a lower bound, forbidden immediate reversals, self-intersections, repeated coordinates, and permitted route corridors.

### 13.5 The first bend occurs inside or immediately behind the arrowhead

Require a terminal straight run whose minimum length is derived from marker depth plus a presentation-defined post-marker clearance.

Example universal test syntax:

```dac
visual-test "valid target approach" {
  artifact: "diagram.svg"

  let target = element("web")
  let edge = path("request")

  assert edge.end-marker.tip touches target.boundary
  assert edge.target-incidence == perpendicular
  assert edge.terminal-run >= marker-depth(edge) + 6px
  assert bends(edge) <= 3
  assert self-intersections(edge) == 0
}
```

Most agents should use standard predicates instead of manually composing low-level geometry:

```dac
assert edge("request") {
  target-contact: valid
  terminal-approach: valid
  marker-clearance: valid
  bends: at-most 3
}
```

The standard predicate implementation must expand into independent geometry checks and explain failures using primitive box relationships.

## 14. Existing work to learn from

There does not appear to be one established universal diagram assertion language covering boxes, paths, strokes, markers, text, and diagram routing. Relevant precedents are complementary:

- **Galen Specs Language** is the closest direct language precedent. It expresses relationships such as `inside`, `near`, `above`, `below`, alignment, dimensions, visibility, and containment for rendered web objects. Its box-oriented language and highlighted failure reports are highly relevant. Its main limitation is that it primarily observes DOM element rectangles rather than diagram path and marker geometry. See <https://www.galenframework.com/docs/reference-galen-spec-language-guide/>.
- **W3C/browser reftests** compare a test rendering with an independently constructed visual reference. They are useful as a final rendering oracle but provide little semantic diagnosis.
- **Cassius** formalizes a fragment of CSS layout and uses SMT solving for verification, counterexamples, debugging, and synthesis. It suggests a future route for proving bounded layout properties rather than only sampling cases. See <https://sandcat.cs.washington.edu/papers/Torlak-cassius-oopsla-2016.pdf>.
- **PVD/VDLM** translates SVG into textual visual primitives for more accurate LLM reasoning. It supports the value of an explicit low-level visual representation, although it is not itself an assertion language. See <https://arxiv.org/abs/2404.06479>.
- **resvg/usvg** is a useful candidate for deterministic SVG normalization and rasterization. See <https://github.com/linebender/resvg>.
- **Playwright visual comparison** is useful for locked-environment browser screenshots and pixel regression, but should be the final safety net rather than the primary geometric oracle. See <https://playwright.dev/docs/test-snapshots>.
- **Property-based testing**, for example with fast-check in TypeScript, is valuable because failing generated DSL programs can be shrunk to small counterexamples. See <https://github.com/dubzzz/fast-check>.

## 15. Test the tests

An LLM may generate both implementation and tests. Therefore, a passing test is not sufficient evidence that the test detects the intended defect.

Every important invariant should have:

1. a minimal valid fixture;
2. one or more deliberately invalid mutants;
3. the expected stable error code;
4. the expected implicated element IDs;
5. a debug SVG or crop showing the violation.

Examples of mutations:

| Mutation | Expected detector |
|---|---|
| Move two nodes closer | Arrowhead footprint no longer fits |
| Move endpoint to the wrong side | Direction/contact mismatch |
| Place two edges on the same track | Forbidden collinear overlap |
| Insert an orthogonal dogleg | Bend or detour budget exceeded |
| Move the final bend into marker keepout | Terminal-run violation |
| Shift an edge into a node | Stroke-aware obstacle collision |
| Remove one crosscut member | Membership or hull mismatch |

A newly written test is accepted only when it passes the valid fixture and kills the intended mutant.

## 16. Three complementary testing modes

### Example-based tests

Small hand-designed fixtures isolate one behavior. Avoid using only full reference diagrams, because failures are harder to localize.

### Property-based and metamorphic tests

Generate valid programs within dialect hard limits and assert universal properties:

- no forbidden overlaps;
- all required containment holds;
- corresponding row cells align;
- equal-width partitions remain equal;
- edges avoid obstacles;
- marker contacts are valid;
- output stays within the canvas contract;
- the same seed produces identical output.

Metamorphic tests include:

- swapping partitions produces a mirror image;
- a paint-only theme change preserves the geometry hash;
- reordering source declarations without semantic effect preserves output;
- removing one partition's row content preserves shared row coordinates;
- lengthening one label changes only geometry that must respond;
- every post-processing stage preserves validity.

### Raster and golden tests

Rasterize in a pinned environment and compare approved images. These tests catch font rasterization, antialiasing, opacity, clipping, CSS backend behavior, and other issues not fully represented by vector geometry. They answer “did the visible result change?” rather than “which invariant failed?”

---

# Part II — Your goal, milestones, next actions, and constraints

## Your goal

Design and prototype the first end-to-end, test-driven slice of this system.

The target is **not** a general diagram engine. The target is one narrow paired-partition diagram dialect, plus the beginnings of reusable infrastructure that later dialect generators can compose.

The prototype should demonstrate this complete loop:

```text
typed content DSL
→ validation
→ measured scene
→ deterministic paired-partition layout
→ typed presentation
→ SVG
→ independent SVG observation
→ directed-box scene model
→ universal assertions
→ structured diagnostics and debug SVG
```

The first implementation is successful when a future LLM agent can create a small fixture, state visual invariants without writing geometry code, run one command, and receive precise machine-readable and visual feedback.

## Milestone 1: freeze the minimum visual contract

Write a short normative contract for the first dialect. Decide only what is required for the two reference patterns and a few controlled variations.

At minimum, specify:

- exactly two partitions;
- one intrinsic-width center region;
- one to four shared rows;
- `cell each`, `cell left`, and `cell right` semantics;
- empty-cell preservation;
- equal partition widths;
- two crosscut variants: member-hull and row-span;
- optional outside-left and outside-right stacks;
- a bounded canvas;
- whether edges are excluded from the first dialect or supported only in a very small form.

Record every uncertainty explicitly. Do not generalize beyond demonstrated need.

**Exit criterion:** A human can classify every intended element in both reference diagrams using the contract, and unsupported cases are stated plainly.

## Milestone 2: define three schemas, not one ad hoc AST

Define versioned schemas for:

1. content;
2. layout profile;
3. presentation profile.

The schemas must make illegal combinations unrepresentable where practical. Prefer typed variants over free-form `kind` strings. Every property must document its observable effect.

Create a traceability table:

| Surface construct | Validation effect | Layout effect | Rendering effect |
|---|---|---|---|
| `cell each` | Instantiation allowed in both partitions | Creates two aligned cells | None directly |
| `crosscut row-span` | Requires one owning row | Uses full row bounds | Draws styled boundary |
| `product aws.s3` | Requires mapped asset | Supplies measured icon box | Selects S3 asset |

Delete any construct whose entire row would be empty.

**Exit criterion:** Every accepted source property has a demonstrated compiler or validator use.

## Milestone 3: build the validator before the renderer

Implement parsing, type checking, reference resolution, hard-limit checking, and compatibility validation first.

Diagnostics must have:

- stable codes;
- exact source locations;
- the invalid value;
- the allowed alternatives;
- a concise correction suggestion;
- structured JSON output.

Create negative tests for unknown variants, duplicate IDs, missing members, invalid partition references, unsupported selector properties, missing asset mappings, and canvas infeasibility detectable before rendering.

**Exit criterion:** An LLM can repair every deliberately invalid sample using only validator output.

## Milestone 4: implement deterministic paired-partition layout

Use direct measurement and constraint propagation rather than a general graph-layout solver.

Suggested sequence:

1. measure labels and atomic assets;
2. compute each cell's intrinsic size;
3. compute each row height as the maximum of left, center, and right demands;
4. compute equal partition width;
5. compute center width from its widest occupant;
6. place the three-column grid;
7. derive scope frames;
8. derive crosscut geometry from the selected bounds policy;
9. place outside stacks;
10. validate the hard canvas limit;
11. emit stable geometry and element IDs.

Do not introduce a solver unless a concrete fixture cannot be solved by this deterministic model.

**Exit criterion:** The two reference structures and asymmetric-row fixtures render deterministically without illegal overlaps.

## Milestone 5: implement the closed presentation subset

Define a CSS-like but non-CSS-complete presentation grammar.

Requirements:

- closed selector vocabulary;
- finite property set per element type;
- explicit units;
- no shorthand properties;
- no source-order cascade;
- no arbitrary layout properties;
- separate metric and paint fingerprints;
- optional compilation to SVG classes and CSS.

**Exit criterion:** Two paint profiles with identical metrics produce identical geometry hashes, while a metric change causes explicit remeasurement.

## Milestone 6: define the independent SVG output contract

Require stable semantic IDs for externally testable objects, but never trust output metadata as geometry truth.

Specify the supported SVG subset:

- rectilinear shapes and paths;
- known marker templates;
- transforms that the observer can flatten;
- deterministic text/font handling;
- controlled clipping;
- no scripts, animations, or arbitrary filters in the verified subset.

Implement the observer separately from production geometry helpers. It must parse the final SVG, flatten transforms, resolve presentation, expand strokes and markers, and produce the canonical directed-box scene.

**Exit criterion:** Deliberately corrupting the final SVG without changing the production scene model is detected by the observer.

## Milestone 7: create the universal visual assertion kernel

Start with a very small algebra:

```text
select by stable ID and role
inside / contains
disjoint / intersects / touches
clearance
left-of / right-of / above / below
aligned-x / aligned-y
direction equality
connects
collinear-overlap-length
bend count
path length
inside corridor
```

Add standard diagram predicates only after expressing them through the kernel:

```text
valid-target-contact
perpendicular-entry
sufficient-terminal-run
arrowhead-fits
no-obstacle-collision
distinct-target-routes
no-path-self-intersection
within-bend-budget
```

**Exit criterion:** Each of the five motivating failures is detected with a specific error code and highlighted debug geometry.

## Milestone 8: mutation, property-based, and visual testing

For each standard predicate, create one valid fixture and one mutant. Then add generated programs within the dialect's hard limits and metamorphic transformations.

Finally add pinned SVG-to-PNG golden tests. Do not approve a golden merely because it was newly generated; changes require review of both geometric test results and the visual diff.

**Exit criterion:** The test suite kills all intended mutants, shrinks generated failures to small examples, and reports deterministic visual diffs.

## Immediate next actions

1. Write `paired-partition-map@0.1` as a normative dialect contract, not implementation prose.
2. Encode the two AWS references as content fixtures using neutral structural terms and provider-specific products only where semantically necessary.
3. Add at least four variation fixtures: a missing right-cell resource, unequal labels, a member-hull crosscut, and a row-span crosscut.
4. Write invalid DSL fixtures before implementing layout.
5. Specify the first presentation schema and two paint profiles sharing one metric profile.
6. Specify the verified SVG subset and stable ID convention.
7. Prototype the directed-box observer on hand-authored SVG before connecting it to the compiler.
8. Encode the five routing failures as hand-authored SVG mutants and prove that the observer can distinguish each from its valid counterpart.
9. Only then implement the production layout and SVG emitter.
10. Package the resulting dialect, compiler plan, tests, examples, and selection card as the first catalog item.

## Hard constraints

The following are requirements unless explicitly revisited with the designer:

1. **Do not build one general diagram DSL.** Narrow dialects and refusal outside their contracts are intentional.
2. **Do not optimize primarily for manual human authoring.** LLM agents are the principal authors; favor one canonical, unambiguous form.
3. **Do not add descriptive-only surface concepts.** Every construct must affect validity, reference resolution, layout, or visible rendering.
4. **Do not hard-code cloud terminology into the structural grammar.** Cloud/provider concepts belong in semantic content, assets, or presentation.
5. **Use `partition` for the two corresponding inner containers.** Their shared row schema is part of the term's dialect semantics; do not add `relation: peers`.
6. **Keep content, layout, presentation, and assets separately versioned and independently testable.**
7. **Presentation may resemble CSS but must remain closed-world and statically validated.** CSS output is allowed; CSS semantics are not the source of truth.
8. **Treat the final SVG as an independent observation boundary.** Do not validate only the production compiler's internal geometry.
9. **Keep the observer implementation independent of production geometry helpers.** Shared bugs must not automatically validate themselves.
10. **Use directed box decomposition as the default geometry-testing model for rectilinear output.** Preserve explicit relations for intentional contacts and overlaps.
11. **Test visible geometry, including strokes and marker footprints, not merely centerlines or nominal bounding boxes.**
12. **Every important test must kill a matching mutant.** Passing a good fixture alone does not validate a test.
13. **Prefer deterministic algorithms and stable output.** Identical source, versions, and seed must produce identical geometry and SVG.
14. **Fail with actionable diagnostics instead of silently degrading.** If content cannot satisfy hard constraints, report infeasibility.
15. **Do not introduce advanced optimization machinery without a demonstrated need.** The narrow dialect should first be solved with direct measurement and constraint propagation.

## Decisions that remain open

The next agent may propose answers, but should make the trade-offs explicit:

- Final names and extensions for content, layout, presentation, and visual-test files.
- Whether `domain` is the final outer-root keyword or a more neutral term is preferable.
- Whether `scope` is visible in the surface DSL or inferred by typed structural constructs.
- Exact selector and inheritance rules for the presentation language.
- Whether the first universal test language is custom syntax, JSON, or a typed host-language API with a later surface syntax.
- Which SVG normalizer and polygon/offset library are sufficiently independent and deterministic.
- Whether text is tested using glyph outlines, measured ink rectangles, or both.
- How conservative the box tiling must be around rounded corners and non-rectilinear markers.
- How topological signatures and geometry hashes are normalized across equivalent SVG encodings.
- Which proofs, if any, should later use SMT rather than generated tests.

## Definition of done for the first research prototype

The prototype is complete when all of the following are true:

- A valid paired-partition content program renders to an SVG resembling the reference layout family.
- Asymmetric row content preserves alignment.
- Member-hull and row-span crosscuts both work.
- Presentation paint can change without changing geometry.
- Invalid source fails before rendering with structured, repairable errors.
- Final SVG is independently parsed into directed geometry boxes.
- The five motivating routing defects are detected from final SVG artifacts.
- Each detector kills a deliberate mutant.
- Tests produce annotated debug SVGs or crops.
- The dialect is packaged with selection guidance, hard limits, examples, tests, and immutable version metadata.
- No component claims generality beyond the implemented and tested contract.

The desired result is not merely a renderer that happens to draw two sample images. It is the first validated instance of a larger manufacturing system: a system in which LLM agents can derive narrow visual languages, build deterministic production tools for them through test-driven development, publish them into a catalog, and later select and use them reliably.
