import { validateModel } from "../src/model.ts";
import { resolveDocument } from "../src/areas.ts";
import { renderDiagram, renderResolvedDiagram, renderElkComparisonDiagram, renderElkHierarchyComparisonDiagram, renderElkPartitionedComparisonDiagram } from "../src/renderer.ts";
import { toDom } from "../src/vdom.ts";

// engine id -> (v0 model | v1 resolved doc) -> Promise<VNode>. "libavoid" is
// the only engine that understands both a v0 Model and a v1 ResolvedDocument
// (renderDiagram/renderResolvedDiagram respectively - see app.js's own
// isArchitectureDsl() split); the ELK comparison engines only ever make sense
// for a v1 document (they ignore areas, which v0 doesn't have anyway - see
// ../src/elkLayout.ts and ../docs/ROUTING.md), so a case declaring an ELK
// engine is assumed to carry a v1 doc.
const ENGINE_LABELS = {
  libavoid: "kaavando-dsl-architecture + libavoid",
  "elk-flat": "ELK (flat auto-layout)",
  "elk-hierarchy": "ELK (hierarchical)",
  "elk-partitioned": "ELK (partitioned)"
};

// Parses an already-rendered SVG string (never innerHTML on data - same
// reasoning as this file's code-panel textContent use) into a real element
// ready to insert. Throws visibly (surfaced by the caller's own try/catch,
// same as a render failure) if the string somehow isn't well-formed SVG,
// rather than silently inserting nothing.
function parseSvg(svgText) {
  const doc = new DOMParser().parseFromString(svgText, "image/svg+xml");
  const parseError = doc.querySelector("parsererror");
  if (parseError) throw new Error(`staticSvg did not parse: ${parseError.textContent}`);
  return doc.documentElement;
}

function isArchitectureDsl(doc) {
  return doc.dialect === "kaavando-dsl-architecture" || doc.area != null;
}

async function renderWithEngine(doc, engine) {
  if (engine === "libavoid") {
    return isArchitectureDsl(doc) ? renderResolvedDiagram(resolveDocument(doc)) : renderDiagram(validateModel(doc));
  }
  const resolved = resolveDocument(doc);
  if (engine === "elk-flat") return renderElkComparisonDiagram(resolved);
  if (engine === "elk-hierarchy") return renderElkHierarchyComparisonDiagram(resolved);
  if (engine === "elk-partitioned") return renderElkPartitionedComparisonDiagram(resolved);
  throw new Error(`Unknown engine "${engine}"`);
}

const tree = document.querySelector("#tree");
const content = document.querySelector("#content");
const importFile = document.querySelector("#import-demo-json");
const importStatus = document.querySelector("#import-status");

let activeButton = null;
let leavesByPath = new Map();

// Every leaf gets a stable "/"-joined path of its ancestors' ids (e.g.
// "components/text"), written to location.hash on selection - this makes
// individual demo cases directly linkable/bookmarkable, and doubles as the
// hook openFromHash() uses to open a specific case once the tree is loaded.
function buildTree(nodes, container, parentPath) {
  const ul = document.createElement("ul");
  for (const node of nodes) {
    const path = parentPath ? `${parentPath}/${node.id}` : node.id;
    const li = document.createElement("li");
    if (node.children) {
      const details = document.createElement("details");
      const summary = document.createElement("summary");
      summary.textContent = node.title;
      details.appendChild(summary);
      buildTree(node.children, details, path);
      li.appendChild(details);
    } else {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "leaf";
      button.textContent = node.title;
      button.addEventListener("click", () => { location.hash = path; selectNode(node, button); });
      li.appendChild(button);
      leavesByPath.set(path, { node, button });
    }
    ul.appendChild(li);
  }
  container.appendChild(ul);
}

function fail(message) {
  content.replaceChildren();
  const error = document.createElement("div");
  error.className = "error";
  error.textContent = message;
  content.appendChild(error);
}

async function selectNode(node, button) {
  if (activeButton) activeButton.classList.remove("active");
  activeButton = button;
  button.classList.add("active");

  content.replaceChildren();
  if (node.intro) {
    const intro = document.createElement("p");
    intro.className = "case-intro";
    intro.textContent = node.intro;
    content.appendChild(intro);
  }

  for (const demoCase of node.cases) {
    const section = document.createElement("section");
    section.className = "case";

    const heading = document.createElement("h3");
    heading.textContent = demoCase.title;
    section.appendChild(heading);

    if (demoCase.description) {
      const description = document.createElement("p");
      description.className = "case-description";
      description.textContent = demoCase.description;
      section.appendChild(description);
    }

    // Optional, build-time-authored link to a standalone write-up living
    // alongside this page (e.g. demo/design-notes/*.html) - for a case
    // whose own design rationale is too long for a one-paragraph
    // `description` (a prototype-to-shipped-feature story, a rejected
    // alternative, etc). Not user data, so a plain relative href is fine.
    if (demoCase.notesUrl) {
      const notes = document.createElement("a");
      notes.className = "case-notes-link";
      notes.href = demoCase.notesUrl;
      notes.target = "_blank";
      notes.rel = "noopener";
      notes.textContent = demoCase.notesLabel || "Design notes";
      section.appendChild(notes);
    }

    const row = document.createElement("div");
    row.className = "diagram-row";
    section.appendChild(row);

    const code = document.createElement("pre");
    code.className = "code-panel";
    code.textContent = JSON.stringify(demoCase.doc, null, 2);
    section.appendChild(code);

    content.appendChild(section);

    // era-dataflow (and any future non-kaavando-dsl-architecture dialect-catalog
    // dialect) cases carry an already-rendered `staticSvg` string instead
    // of a `doc` this page's own renderWithEngine() knows how to run -
    // see tools/build-demo-data.js's readEraDataflowExample(). This page
    // never imports a byte of that dialect's code, just inserts the
    // string it already produced at build time.
    if (demoCase.staticSvg) {
      const pane = document.createElement("div");
      pane.className = "diagram-pane";
      const diagram = document.createElement("div");
      // dialect-catalog dialects don't paint their own full-canvas
      // background the way kaavando-dsl-architecture's era bands do (some
      // don't paint one at all) - "diagram-self-contained" forces a white
      // canvas regardless of this page's own dark theme (demo.css), since
      // "white background" is the universal assumption for this kind of
      // architecture diagram, the same way it would be if exported/opened
      // standalone. kaavando-dsl-architecture's OWN diagrams below keep
      // the plain dark ".diagram" treatment - their own text/label colors
      // (styles.css's element-label etc.) are chosen for a dark canvas,
      // not a light one, so forcing white here too would make them
      // illegible instead of fixing anything.
      diagram.className = "diagram diagram-self-contained";
      try {
        diagram.appendChild(parseSvg(demoCase.staticSvg));
      } catch (cause) {
        const error = document.createElement("div");
        error.className = "error";
        error.textContent = `Unable to render.\n${cause.message}`;
        diagram.appendChild(error);
      }
      pane.appendChild(diagram);
      row.appendChild(pane);
      continue;
    }

    const engines = demoCase.compareEngines || ["libavoid"];
    for (const engine of engines) {
      const pane = document.createElement("div");
      pane.className = "diagram-pane";
      if (engines.length > 1) {
        const label = document.createElement("div");
        label.className = "engine-label";
        label.textContent = ENGINE_LABELS[engine] || engine;
        pane.appendChild(label);
      }
      const diagram = document.createElement("div");
      diagram.className = "diagram";
      diagram.innerHTML = '<p class="loading">Rendering…</p>';
      pane.appendChild(diagram);
      row.appendChild(pane);

      try {
        const vnode = await renderWithEngine(demoCase.doc, engine);
        diagram.replaceChildren(toDom(vnode));
      } catch (cause) {
        diagram.replaceChildren();
        const error = document.createElement("div");
        error.className = "error";
        error.textContent = `Unable to render (engine: ${engine}).\n${cause.message}`;
        diagram.appendChild(error);
      }
    }
  }
}

function openFromHash() {
  const path = location.hash.slice(1);
  const entry = path && leavesByPath.get(path);
  if (!entry) return;
  let node = entry.button.parentElement;
  while (node && node !== tree) {
    if (node.tagName === "DETAILS") node.open = true;
    node = node.parentElement;
  }
  selectNode(entry.node, entry.button);
}

// Loads a parsed demo-data.json's {tree} into the sidebar - shared by the
// initial auto-load (served over http(s), see start() below) and the
// "Import demo-json" file control, which is the ONLY way to load the
// directory at all under file:// (see docs/STANDALONE.md - a bare file://
// page cannot fetch() a sibling file, but reading a user-picked File via
// FileReader is a completely different, unrestricted browser API).
function loadTree(data) {
  activeButton = null;
  leavesByPath = new Map();
  tree.replaceChildren();
  buildTree(data.tree, tree);
  content.replaceChildren();
  const placeholder = document.createElement("p");
  placeholder.className = "loading";
  placeholder.textContent = "Pick an entry from the directory on the left.";
  content.appendChild(placeholder);
  openFromHash();
}

importFile?.addEventListener("change", async () => {
  const file = importFile.files?.[0];
  if (!file) return;
  importStatus.hidden = false;
  importStatus.className = "import-status";
  importStatus.textContent = `Loading ${file.name}…`;
  try {
    const data = JSON.parse(await file.text());
    loadTree(data);
    importStatus.textContent = `Loaded ${file.name}.`;
  } catch (cause) {
    importStatus.classList.add("error");
    importStatus.textContent = `Could not load ${file.name}: ${cause.message}`;
  }
});

async function start() {
  window.addEventListener("hashchange", openFromHash);
  // Opened via file:// (this page's usual double-click mode - see
  // docs/STANDALONE.md): fetch() of a local sibling file is blocked by the
  // browser's CORS policy before it even reaches our code, same restriction
  // app.js's own start() works around for diagram.kaavando.json. Skip
  // straight to "use Import demo-json" instead of a confusing network error.
  if (location.protocol === "file:") {
    tree.replaceChildren();
    const prompt = document.createElement("p");
    prompt.className = "loading";
    prompt.textContent = 'Use "Import demo-json" above to load the demo directory.';
    tree.appendChild(prompt);
    return;
  }
  try {
    const response = await fetch("./demo-data.json", { cache: "no-cache" });
    if (!response.ok) throw new Error(`HTTP ${response.status} loading demo-data.json`);
    loadTree(await response.json());
  } catch (cause) {
    fail(`Unable to load the demo directory.\n${cause.message}\n\nOr use "Import demo-json" above.`);
  }
}

start();
