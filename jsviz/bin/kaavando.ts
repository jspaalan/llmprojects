#!/usr/bin/env node
import { readFile, writeFile } from "node:fs/promises";
import { validateModel } from "../src/model.ts";
import { resolveDocument } from "../src/areas.ts";
import { renderDiagram, renderResolvedDiagram } from "../src/renderer.ts";
import { serialize } from "../src/vdom.ts";
import { parseDrawio } from "../src/importers/drawio.ts";
import { convertToArchitectureDsl } from "../src/importers/toArchitectureDsl.ts";
import type { RawModel } from "../src/model.ts";
import type { ArchitectureDslDoc } from "../src/areas.ts";
import type { VNode } from "../src/vdom.ts";

const [command, file, ...rest] = process.argv.slice(2);

function usage(): void {
  console.error("Usage: kaavando <render|validate> <file.kaavando.json> [-o out.svg]");
  console.error("       kaavando import <file.xml> [-o out.kaavando.json] [--title \"...\"]");
}

type UnknownDocument = Record<string, unknown>;

async function loadDocument(path: string): Promise<UnknownDocument> {
  const raw = await readFile(path, "utf8");
  try {
    return JSON.parse(raw);
  } catch (cause) {
    throw new Error(`${path} is not valid JSON: ${(cause as Error).message}`);
  }
}

function isArchitectureDsl(data: UnknownDocument): boolean {
  return data.dialect === "kaavando-dsl-architecture" || data.area != null;
}

async function runValidate(data: UnknownDocument, path: string): Promise<void> {
  if (isArchitectureDsl(data)) {
    const resolved = resolveDocument(data as unknown as ArchitectureDslDoc);
    resolved.warnings.forEach(warning => console.warn(`warning: ${warning}`));
    console.log(`OK: ${path} is a valid kaavando-dsl-architecture document (${resolved.elements.length} elements, ${resolved.areaBoxes.size} areas)`);
  } else {
    const model = validateModel(data as unknown as RawModel);
    console.log(`OK: ${path} is a valid v0 diagram (${model.elements.length} elements)`);
  }
}

async function renderToVNode(data: UnknownDocument): Promise<VNode> {
  if (isArchitectureDsl(data)) {
    const resolved = resolveDocument(data as unknown as ArchitectureDslDoc);
    resolved.warnings.forEach(warning => console.warn(`warning: ${warning}`));
    return renderResolvedDiagram(resolved);
  }
  return renderDiagram(validateModel(data as unknown as RawModel));
}

async function runRender(data: UnknownDocument, path: string, args: string[]): Promise<void> {
  const vnode = await renderToVNode(data);
  const svg = `<?xml version="1.0" encoding="UTF-8"?>\n${serialize(vnode)}\n`;
  const outFlag = args.indexOf("-o");
  if (outFlag !== -1 && args[outFlag + 1]) {
    await writeFile(args[outFlag + 1]!, svg);
    console.log(`Wrote ${args[outFlag + 1]}`);
  } else {
    process.stdout.write(svg);
  }
}

async function runImport(path: string, args: string[]): Promise<void> {
  const xml = await readFile(path, "utf8");
  const parsed = parseDrawio(xml, path);
  const titleFlag = args.indexOf("--title");
  const title = titleFlag !== -1 && args[titleFlag + 1] ? args[titleFlag + 1] : undefined;
  const { document, warnings } = convertToArchitectureDsl(parsed, { title });
  warnings.forEach(warning => console.warn(`warning: ${warning}`));
  const json = JSON.stringify(document, null, 2) + "\n";
  const outFlag = args.indexOf("-o");
  if (outFlag !== -1 && args[outFlag + 1]) {
    await writeFile(args[outFlag + 1]!, json);
    console.log(`Wrote ${args[outFlag + 1]} (${parsed.counts.nodes} nodes, ${parsed.counts.edges} edges, ${warnings.length} warning(s))`);
  } else {
    process.stdout.write(json);
  }
}

async function main(): Promise<void> {
  if (!command || !file) { usage(); process.exitCode = 1; return; }
  if (command === "import") return runImport(file, rest);
  const data = await loadDocument(file);
  if (command === "render") return runRender(data, file, rest);
  if (command === "validate") return runValidate(data, file);
  usage();
  process.exitCode = 1;
}

main().catch(cause => {
  console.error(`Error: ${(cause as Error).message}`);
  process.exitCode = 1;
});
