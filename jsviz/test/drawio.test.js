import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { parseDrawio, edgeDirection, htmlToText, parseStyle } from "../src/importers/drawio.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = path.join(here, "..", "fixtures", "sample.drawio.xml");

function load() {
  return parseDrawio(readFileSync(FIXTURE, "utf8"), FIXTURE);
}

test("htmlToText strips tags, converts breaks and collapses whitespace", () => {
  assert.equal(htmlToText("<b>Web</b>  server<br>line2"), "Web server\nline2");
  assert.equal(htmlToText(""), "");
});

test("parseStyle parses key=value tokens and bare flags", () => {
  assert.deepEqual(parseStyle("rounded=1;dashed=1;shape=hexagon"), { rounded: "1", dashed: "1", shape: "hexagon" });
  assert.deepEqual(parseStyle("rounded=0;html=1;"), { rounded: "0", html: "1" });
});

test("edgeDirection classifies arrowheads", () => {
  assert.equal(edgeDirection(undefined, undefined), "forward"); // mxGraph default: classic end arrow
  assert.equal(edgeDirection("none", "none"), "undirected");
  assert.equal(edgeDirection("classic", "classic"), "bidirectional");
  assert.equal(edgeDirection("classic", "none"), "backward");
  assert.equal(edgeDirection("ERone", "ERmany"), "association");
});

test("parses vertices with absolute bounds and geometric containment", () => {
  const parsed = load();
  assert.equal(parsed.counts.nodes, 12);
  const byId = new Map(parsed.nodes.map(n => [n.id, n]));
  assert.equal(byId.get("web1").container, "web");
  assert.equal(byId.get("web").container, "vpc");
  assert.equal(byId.get("vpc").container, null);
  assert.deepEqual(byId.get("web1").bounds, { x: 80, y: 120, width: 160, height: 60 });
});

test("parses edges with direction, labels and dashed style", () => {
  const parsed = load();
  const byId = new Map(parsed.edges.map(e => [e.id, e]));
  assert.equal(byId.get("e1").direction, "forward");
  assert.equal(byId.get("e1").source.nodeId, "web1");
  assert.equal(byId.get("e1").target.nodeId, "rds");
  assert.deepEqual(byId.get("e2").labels, ["HTTPS"]);
  assert.equal(byId.get("e2").lineStyle, "dashed");
  assert.equal(byId.get("e3").direction, "undirected");
});

test("hierarchy is a nested id/label tree rooted at container-less nodes", () => {
  const parsed = load();
  const vpc = parsed.hierarchy.find(n => n.id === "vpc");
  assert.ok(vpc);
  const web = vpc.children.find(n => n.id === "web");
  assert.ok(web.children.some(n => n.id === "web1"));
});
