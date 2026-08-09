---
name: jsviz-diagram-language-vision
description: "Core vision and decisions for the jsviz diagrams-as-code project (region-based layout, dual LLM/human users)"
metadata: 
  node_type: memory
  type: project
  originSessionId: 44123791-ef16-4009-968b-51523928183f
  modified: 2026-08-06T08:35:43.267Z
---

jsviz (in llmprojects repo) is a diagrams-as-code system for architecture diagrams. Naming: **Kaavando** = the tool/library suite (like Graphviz/Mermaid), **Kaavandinho** = the diagram-as-code language itself (like DOT/HCL; `"language": "kaavandinho"`, file convention `.kaavandinho.json` — bare `.kava` was rejected, clashes on GitHub); the core new concept is named **nested areas** (JSON key `areas`; decided 2026-08-06); the v0 uniform grid is frozen as the leaf-area content mechanism. Two cardinal principles (2026-08-06): areas are NEVER algorithmically positioned (author-defined, stable; algorithms only place content inside areas, never pixel-authored), and the language is designed for LLM agents as its ONLY authoring audience (LLM-ergonomics beats human-ergonomics; taught via RAG-injectable docs/AUTHORING.md, since it will never be in training corpora); humans use the editor instead. Core goals: (1) recursive partitioning of the canvas into named *areas* with CSS-grid-style non-uniform tracks (fr/px), grids inside regions, ≥3 nesting levels; (2) **edit stability** — editing one region's contents must not move other regions' layouts; (3) layers with corner-anchored badges; (4) two first-class users from the start: an LLM agent via an MCP toolset (schema/validate/render) and a human via a browser editor (partitioning templates or mouse-drawn regions, export to schema, later resize/add/delete regions with auto re-layout).

Decided 2026-08-06: CSS-grid-style tracks; ports = per-side declarable numbered anchors distributed evenly along the side (plus corners), waypoints relative to elements, never absolute grid coords; isomorphic core (Node + browser); icons stay placeholders for now. Key milestone: delegate intra-region node positioning to Graphviz dot (WASM) per leaf region before deciding whether to write own positioning algorithms. Full plan: jsviz/docs/ROADMAP.md.
