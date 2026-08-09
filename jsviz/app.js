import { validateModel } from "./src/model.js";
import { resolveDocument } from "./src/areas.js";
import { renderDiagram, renderResolvedDiagram } from "./src/renderer.js";
import { toDom } from "./src/vdom.js";

const host = document.querySelector("#diagram");
const error = document.querySelector("#error");
const toggle = document.querySelector("#grid-toggle");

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

async function start() {
  try {
    const data = await load();
    const isKaavandinho = data.language === "kaavandinho" || data.area != null;
    let vnode;
    if (isKaavandinho) {
      const resolved = resolveDocument(data);
      resolved.warnings.forEach(warning => console.warn(`Kaavandinho: ${warning}`));
      vnode = renderResolvedDiagram(resolved);
    } else {
      vnode = renderDiagram(validateModel(data));
    }
    const svg = toDom(vnode);
    host.replaceChildren(svg);
    toggle.addEventListener("change", () => svg.classList.toggle("show-grid", toggle.checked));
  } catch (cause) {
    host.replaceChildren(); error.hidden = false;
    error.textContent = `Unable to render the architecture diagram.\n${cause.message}\n\nCheck diagram.json and reload the page.`;
  }
}
start();
