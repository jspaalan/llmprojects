import { validateModel } from "./src/model.js";
import { resolveDocument } from "./src/areas.js";
import { renderDiagram, renderResolvedDiagram } from "./src/renderer.js";
import { toDom } from "./src/vdom.js";
import { parseDrawio } from "./src/importers/drawio.js";
import { convertToKaavandinho } from "./src/importers/toKaavandinho.js";

const host = document.querySelector("#diagram");
const error = document.querySelector("#error");
const toggle = document.querySelector("#grid-toggle");
const importFile = document.querySelector("#import-file");
const importStatus = document.querySelector("#import-status");
const importDownload = document.querySelector("#import-download");

const SOURCES = ["./diagram.kaavandinho.json", "./diagram.json"];

async function load() {
  for (const source of SOURCES) {
    const response = await fetch(source, { cache: "no-cache" });
    if (response.ok) {
      try { return await response.json(); } catch (cause) { throw new Error(`${source} is not valid JSON: ${cause.message}`); }
    }
  }
  throw new Error(`Could not load any of: ${SOURCES.join(", ")}`);
}

async function renderData(data) {
  const isKaavandinho = data.language === "kaavandinho" || data.area != null;
  if (isKaavandinho) {
    const resolved = resolveDocument(data);
    return { vnode: await renderResolvedDiagram(resolved), warnings: resolved.warnings };
  }
  return { vnode: await renderDiagram(validateModel(data)), warnings: [] };
}

function show(vnode, warnings) {
  warnings.forEach(warning => console.warn(`Kaavandinho: ${warning}`));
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
    const data = await load();
    const { vnode, warnings } = await renderData(data);
    show(vnode, warnings);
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
    const { document: doc, warnings: importWarnings } = convertToKaavandinho(parsed, { title: file.name });
    const { vnode, warnings: renderWarnings } = await renderData(doc);
    show(vnode, renderWarnings);

    const allWarnings = [...importWarnings, ...renderWarnings];
    importStatus.textContent = `${parsed.counts.nodes} nodes, ${parsed.counts.edges} edges imported from ${file.name}.` +
      (allWarnings.length ? `\n${allWarnings.length} warning(s):\n- ${allWarnings.join("\n- ")}` : " No warnings.");
    if (allWarnings.length) importStatus.classList.add("warn");

    const blob = new Blob([JSON.stringify(doc, null, 2)], { type: "application/json" });
    importDownload.href = URL.createObjectURL(blob);
    importDownload.download = file.name.replace(/\.[^.]+$/, "") + ".kaavandinho.json";
    importDownload.hidden = false;
  } catch (cause) {
    importStatus.classList.add("error");
    importStatus.textContent = `Could not import ${file.name}: ${cause.message}`;
    fail(`Unable to render the imported diagram.\n${cause.message}`);
  }
});

start();
