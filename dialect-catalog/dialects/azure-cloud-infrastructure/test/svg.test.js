import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { renderSvg } from "../src/render-svg.ts";
import { computeLayout } from "../src/layout.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const example = JSON.parse(readFileSync(path.join(root, "examples/mylly-ai-architecture.content.json"), "utf8"));

function count(svg, re) {
  return (svg.match(re) || []).length;
}

test("renders a well-formed SVG document", () => {
  const svg = renderSvg(example);
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 [\d.]+ [\d.]+" role="img" aria-label="Mylly\.AI Azure cloud infrastructure">/);
  assert.match(svg, /<\/svg>$/);
  for (const tag of ["svg", "g", "text", "defs", "marker", "symbol"]) {
    const opens = count(svg, new RegExp(`<${tag}[ >]`, "g"));
    const closes = count(svg, new RegExp(`</${tag}>`, "g"));
    assert.equal(opens, closes, `mismatched <${tag}> open/close count`);
  }
});

test("embeds the Inter font as a self-contained @font-face style block", () => {
  const svg = renderSvg(example);
  assert.match(svg, /<style>@font-face\{font-family:"Inter";.*format\("woff2"\);\}<\/style>/);
});

test("embeds the full curated icon sprite sheet (one <symbol> per curated icon)", () => {
  const svg = renderSvg(example);
  const symbolCount = count(svg, /<symbol id="azico-/g);
  assert.ok(symbolCount >= 25, `expected at least 25 curated icon symbols, found ${symbolCount}`);
});

test("every resource draws a <use> referencing a <symbol> that actually exists in the sprite sheet", () => {
  const svg = renderSvg(example);
  const symbolIds = new Set([...svg.matchAll(/<symbol id="(azico-[^"]+)"/g)].map(m => m[1]));
  const useRefs = [...svg.matchAll(/<use href="#(azico-[^"]+)"/g)].map(m => m[1]);
  assert.ok(useRefs.length > 0, "expected at least one <use> reference");
  for (const ref of useRefs) assert.ok(symbolIds.has(ref), `<use href="#${ref}"> has no matching <symbol id="${ref}">`);
});

test("one <g data-kind=\"container\"> per container the layout computed, one <g data-kind=\"resource\"> per resource", () => {
  const layout = computeLayout(example);
  const svg = renderSvg(example);
  assert.equal(count(svg, /<g data-kind="container"/g), layout.containers.length);
  assert.equal(count(svg, /<g data-kind="resource"/g), layout.resources.length);
});

test("containers render in pre-order (a parent's own <g> appears before every one of its children's)", () => {
  const svg = renderSvg(example);
  const rgIndex = svg.indexOf('data-container-id="rg"');
  const vnetIndex = svg.indexOf('data-container-id="vnet"');
  const subnetIndex = svg.indexOf('data-container-id="subnet-app"');
  assert.ok(rgIndex !== -1 && vnetIndex !== -1 && subnetIndex !== -1);
  assert.ok(rgIndex < vnetIndex && vnetIndex < subnetIndex, "a container must render before its own nested children");
});

test("data-depth increases by exactly one from a container to its own direct child", () => {
  const svg = renderSvg(example);
  const rgMatch = svg.match(/data-container-id="rg" data-container-kind="[^"]*" data-depth="(\d+)"/);
  const vnetMatch = svg.match(/data-container-id="vnet" data-container-kind="[^"]*" data-depth="(\d+)"/);
  assert.ok(rgMatch && vnetMatch);
  assert.equal(Number(vnetMatch[1]), Number(rgMatch[1]) + 1);
});

test("a service actor's rect is dashed; a person actor's is not", () => {
  const svg = renderSvg(example);
  const ciMatch = svg.match(/<g data-kind="actor" data-actor-id="ci" data-actor-kind="service">(<rect[^>]*>)/);
  const adminMatch = svg.match(/<g data-kind="actor" data-actor-id="admin" data-actor-kind="person">(<rect[^>]*>)/);
  assert.ok(ciMatch && adminMatch);
  assert.match(ciMatch[1], /stroke-dasharray/);
  assert.doesNotMatch(adminMatch[1], /stroke-dasharray/);
});

test("a dashed accessPath carries stroke-dasharray on its <line>; a solid one doesn't", () => {
  const svg = renderSvg(example);
  const dashedMatch = svg.match(/<line data-kind="access-path" data-actor-id="admin" data-target="entra"[^>]*>/);
  const solidMatch = svg.match(/<line data-kind="access-path" data-actor-id="admin" data-target="bastion"[^>]*>/);
  assert.ok(dashedMatch && solidMatch);
  assert.match(dashedMatch[0], /stroke-dasharray/);
  assert.doesNotMatch(solidMatch[0], /stroke-dasharray/);
});

test("data-product lives on the resource <g>, never on the <rect>/<use> inside it", () => {
  const svg = renderSvg(example);
  assert.doesNotMatch(svg, /<rect[^>]*data-product/);
  assert.doesNotMatch(svg, /<use[^>]*data-product/);
});
