#!/usr/bin/env node
import { readFile, writeFile } from "node:fs/promises";
import { validateModel } from "../src/model.ts";
import { resolveDocument } from "../src/areas.ts";
import { renderDiagram, renderResolvedDiagram } from "../src/renderer.js";
import { serialize } from "../src/vdom.ts";
import { parseDrawio } from "../src/importers/drawio.js";
import { convertToKaavandinho } from "../src/importers/toKaavandinho.js";

const [command, file, ...rest] = process.argv.slice(2);

function usage() {
  console.error("Usage: kaavando <render|validate> <file.kaavandinho.json> [-o out.svg]");
  console.error("       kaavando import <file.xml> [-o out.kaavandinho.json] [--title \"...\"]");
}

async function loadDocument(path) {
  const raw = await readFile(path, "utf8");
  try {
    return JSON.parse(raw);
  } catch (cause) {
    throw new Error(`${path} is not valid JSON: ${cause.message}`);
  }
}

function isKaavandinho(data) {
  return data.language === "kaavandinho" || data.area != null;
}

async function runValidate(data, path) {
  if (isKaavandinho(data)) {
    const resolved = resolveDocument(data);
    resolved.warnings.forEach(warning => console.warn(`warning: ${warning}`));
    console.log(`OK: ${path} is a valid Kaavandinho document (${resolved.elements.length} elements, ${resolved.areaBoxes.size} areas)`);
  } else {
    const model = validateModel(data);
    console.log(`OK: ${path} is a valid v0 diagram (${model.elements.length} elements)`);
  }
}

async function renderToVNode(data) {
  if (isKaavandinho(data)) {
    const resolved = resolveDocument(data);
    resolved.warnings.forEach(warning => console.warn(`warning: ${warning}`));
    return renderResolvedDiagram(resolved);
  }
  return renderDiagram(validateModel(data));
}

async function runRender(data, path, args) {
  const vnode = await renderToVNode(data);
  const svg = `<?xml version="1.0" encoding="UTF-8"?>\n${serialize(vnode)}\n`;
  const outFlag = args.indexOf("-o");
  if (outFlag !== -1 && args[outFlag + 1]) {
    await writeFile(args[outFlag + 1], svg);
    console.log(`Wrote ${args[outFlag + 1]}`);
  } else {
    process.stdout.write(svg);
  }
}

async function runImport(path, args) {
  const xml = await readFile(path, "utf8");
  const parsed = parseDrawio(xml, path);
  const titleFlag = args.indexOf("--title");
  const title = titleFlag !== -1 && args[titleFlag + 1] ? args[titleFlag + 1] : undefined;
  const { document, warnings } = convertToKaavandinho(parsed, { title });
  warnings.forEach(warning => console.warn(`warning: ${warning}`));
  const json = JSON.stringify(document, null, 2) + "\n";
  const outFlag = args.indexOf("-o");
  if (outFlag !== -1 && args[outFlag + 1]) {
    await writeFile(args[outFlag + 1], json);
    console.log(`Wrote ${args[outFlag + 1]} (${parsed.counts.nodes} nodes, ${parsed.counts.edges} edges, ${warnings.length} warning(s))`);
  } else {
    process.stdout.write(json);
  }
}

async function main() {
  if (!command || !file) { usage(); process.exitCode = 1; return; }
  if (command === "import") return runImport(file, rest);
  const data = await loadDocument(file);
  if (command === "render") return runRender(data, file, rest);
  if (command === "validate") return runValidate(data, file);
  usage();
  process.exitCode = 1;
}

main().catch(cause => {
  console.error(`Error: ${cause.message}`);
  process.exitCode = 1;
});
