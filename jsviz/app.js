import { validateModel } from "./src/model.ts";
import { resolveDocument } from "./src/areas.ts";
import { renderDiagram, renderResolvedDiagram, renderElkComparisonDiagram, renderElkHierarchyComparisonDiagram, renderElkPartitionedComparisonDiagram } from "./src/renderer.ts";
import { toDom } from "./src/vdom.ts";
import { parseDrawio } from "./src/importers/drawio.ts";
import { convertToArchitectureDsl } from "./src/importers/toArchitectureDsl.ts";
import { SHAPE_BUFFER_DISTANCE } from "./src/avoidRouting.ts";
import { CORNER_MARGIN } from "./src/ports.ts";

// Read directly from the actual live modules, never hand-copied, so this
// can never itself be the stale thing when diagnosing "is my fix actually
// loaded" (a real recurring problem testing the standalone file:// build,
// which browsers can cache surprisingly aggressively - see docs/STANDALONE.
// md). tools/build-bundle.js additionally logs a git commit stamp right
// before this, since that's genuinely build-specific and not something a
// runtime import can see.
console.log(`[Kaavando] routing constants: SHAPE_BUFFER_DISTANCE=${SHAPE_BUFFER_DISTANCE} CORNER_MARGIN=${CORNER_MARGIN}`);

// Logs whatever a loaded document's own `_debug` field says (an ad-hoc,
// author-set marker - see e.g. examples/aws-reference.kaavando.json -
// not a real kaavando-dsl-architecture schema field, just a convention for telling loaded
// example fixtures apart during manual testing) plus the File object's own
// size/mtime, which needs no cooperation from the file's content at all and
// so can't itself go stale - both printed after every "Browse…" import so
// it's obvious which exact file version actually got loaded.
function logLoadedFile(file, data) {
  const stamp = file ? `${file.name} (${file.size}B, mtime ${new Date(file.lastModified).toISOString()})` : "(no file)";
  const debug = data && typeof data === "object" ? data._debug : undefined;
  console.log(`[Kaavando] loaded ${stamp}${debug ? ` _debug=${JSON.stringify(debug)}` : ""}`);
}

const host = document.querySelector("#diagram");
const error = document.querySelector("#error");
const toggle = document.querySelector("#grid-toggle");
const importFile = document.querySelector("#import-file");
const loadFile = document.querySelector("#load-file");
const importStatus = document.querySelector("#import-status");
const importDownload = document.querySelector("#import-download");
const tabLibavoid = document.querySelector("#tab-libavoid");
const tabElkFlat = document.querySelector("#tab-elk-flat");
const tabElkHierarchy = document.querySelector("#tab-elk-hierarchy");
const tabElkPartitioned = document.querySelector("#tab-elk-partitioned");
const elkTabs = [tabElkFlat, tabElkHierarchy, tabElkPartitioned].filter(Boolean);

const SOURCES = ["./diagram.kaavando.json", "./diagram.json"];

let currentData = null;
let engine = "libavoid"; // or "elk-flat" | "elk-hierarchy" | "elk-partitioned" - see docs/ROUTING.md
let renderGeneration = 0;

async function load() {
  for (const source of SOURCES) {
    const response = await fetch(source, { cache: "no-cache" });
    if (response.ok) {
      try { return await response.json(); } catch (cause) { throw new Error(`${source} is not valid JSON: ${cause.message}`); }
    }
  }
  throw new Error(`Could not load any of: ${SOURCES.join(", ")}`);
}

// The ELK comparison (src/elkLayout.js) only makes sense for a kaavando-dsl-architecture
// v1 document - it re-lays-out the same elements/connections flat, ignoring
// areas, which the legacy v0 model doesn't have anyway.
async function renderData(data, engineChoice) {
  const isArchitectureDsl = data.dialect === "kaavando-dsl-architecture" || data.area != null;
  if (!isArchitectureDsl) {
    return { vnode: await renderDiagram(validateModel(data)), warnings: [], supportsElk: false };
  }
  const resolved = resolveDocument(data);
  if (engineChoice === "elk-flat") {
    return { vnode: await renderElkComparisonDiagram(resolved), warnings: resolved.warnings, supportsElk: true };
  }
  if (engineChoice === "elk-hierarchy") {
    return { vnode: await renderElkHierarchyComparisonDiagram(resolved), warnings: resolved.warnings, supportsElk: true };
  }
  if (engineChoice === "elk-partitioned") {
    return { vnode: await renderElkPartitionedComparisonDiagram(resolved), warnings: resolved.warnings, supportsElk: true };
  }
  return { vnode: await renderResolvedDiagram(resolved), warnings: resolved.warnings, supportsElk: true };
}

function show(vnode, warnings) {
  warnings.forEach(warning => console.warn(`kaavando-dsl-architecture: ${warning}`));
  const svg = toDom(vnode);
  host.replaceChildren(svg);
  error.hidden = true;
  toggle.onchange = () => svg.classList.toggle("show-grid", toggle.checked);
  svg.classList.toggle("show-grid", toggle.checked);
}

function fail(message) {
  host.replaceChildren(); error.hidden = false;
  error.textContent = message;
}

function updateTabs(supportsElk) {
  if (!tabLibavoid) return;
  tabLibavoid.classList.toggle("active", engine === "libavoid");
  tabLibavoid.setAttribute("aria-selected", String(engine === "libavoid"));
  for (const tab of elkTabs) {
    const isThis = tab === tabElkFlat ? engine === "elk-flat" : tab === tabElkHierarchy ? engine === "elk-hierarchy" : engine === "elk-partitioned";
    tab.classList.toggle("active", isThis);
    tab.setAttribute("aria-selected", String(isThis));
    tab.disabled = !supportsElk;
  }
}

// Every render (initial load, a tab switch, a fresh import/file load) goes
// through here, tagged with a generation number. Two renders can be in
// flight at once - e.g. the initial demo fetch racing a file the user loads
// immediately after - and without this guard, whichever happens to finish
// last (often the libavoid path on its first, WASM-cold-start call) would
// silently clobber a newer result purely by timing, regardless of which the
// user actually asked to see last. Returns the render result so callers can
// build their own status message, or null if it was superseded or failed.
async function applyRender(data, engineChoice) {
  const myGeneration = ++renderGeneration;
  try {
    const result = await renderData(data, engineChoice);
    if (myGeneration !== renderGeneration) return null;
    show(result.vnode, result.warnings);
    updateTabs(result.supportsElk);
    return result;
  } catch (cause) {
    if (myGeneration !== renderGeneration) return null;
    fail(`Unable to render (engine: ${engineChoice}).\n${cause.message}`);
    return null;
  }
}

async function renderCurrent() {
  if (!currentData) return;
  await applyRender(currentData, engine);
}

tabLibavoid?.addEventListener("click", () => { engine = "libavoid"; renderCurrent(); });
tabElkFlat?.addEventListener("click", () => { if (!tabElkFlat.disabled) { engine = "elk-flat"; renderCurrent(); } });
tabElkHierarchy?.addEventListener("click", () => { if (!tabElkHierarchy.disabled) { engine = "elk-hierarchy"; renderCurrent(); } });
tabElkPartitioned?.addEventListener("click", () => { if (!tabElkPartitioned.disabled) { engine = "elk-partitioned"; renderCurrent(); } });

async function start() {
  // Opened via file:// (the standalone bundle's usual mode): fetch() of a
  // local file is blocked by the browser's CORS policy before it even
  // reaches our code, so skip straight to "use Import" instead of showing a
  // confusing network error for a load nothing actually asked for.
  if (location.protocol === "file:") {
    host.replaceChildren();
    host.innerHTML = '<p class="loading">Use "Import a draw.io / LeanIX export" above to load a diagram.</p>';
    return;
  }
  try {
    currentData = await load();
    await renderCurrent();
  } catch (cause) {
    fail(`Unable to render the architecture diagram.\n${cause.message}\n\nCheck diagram.json and reload the page.`);
  }
}

importFile?.addEventListener("change", async () => {
  const file = importFile.files?.[0];
  if (!file) return;
  importStatus.hidden = false;
  importStatus.className = "import-status";
  importStatus.textContent = `Parsing ${file.name}…`;
  importDownload.hidden = true;
  try {
    const xml = await file.text();
    const parsed = parseDrawio(xml, file.name);
    const { document: doc, warnings: importWarnings } = convertToArchitectureDsl(parsed, { title: file.name });
    currentData = doc;
    logLoadedFile(file, doc);
    engine = "libavoid";
    const result = await applyRender(currentData, engine);
    if (!result) return;

    const allWarnings = [...importWarnings, ...result.warnings];
    importStatus.textContent = `${parsed.counts.nodes} nodes, ${parsed.counts.edges} edges imported from ${file.name}.` +
      (allWarnings.length ? `\n${allWarnings.length} warning(s):\n- ${allWarnings.join("\n- ")}` : " No warnings.");
    if (allWarnings.length) importStatus.classList.add("warn");

    const blob = new Blob([JSON.stringify(doc, null, 2)], { type: "application/json" });
    importDownload.href = URL.createObjectURL(blob);
    importDownload.download = file.name.replace(/\.[^.]+$/, "") + ".kaavando.json";
    importDownload.hidden = false;
  } catch (cause) {
    importStatus.classList.add("error");
    importStatus.textContent = `Could not import ${file.name}: ${cause.message}`;
    fail(`Unable to render the imported diagram.\n${cause.message}`);
  }
});

loadFile?.addEventListener("change", async () => {
  const file = loadFile.files?.[0];
  if (!file) return;
  importStatus.hidden = false;
  importStatus.className = "import-status";
  importStatus.textContent = `Loading ${file.name}…`;
  importDownload.hidden = true;
  try {
    const text = await file.text();
    currentData = JSON.parse(text);
    logLoadedFile(file, currentData);
    engine = "libavoid";
    const result = await applyRender(currentData, engine);
    if (!result) return;
    importStatus.textContent = `Loaded ${file.name}.` + (result.warnings.length ? `\n${result.warnings.length} warning(s):\n- ${result.warnings.join("\n- ")}` : " No warnings.");
    if (result.warnings.length) importStatus.classList.add("warn");
  } catch (cause) {
    importStatus.classList.add("error");
    importStatus.textContent = `Could not load ${file.name}: ${cause.message}`;
    fail(`Unable to render ${file.name}.\n${cause.message}`);
  }
});

start();
