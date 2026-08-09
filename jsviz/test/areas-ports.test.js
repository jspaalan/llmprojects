import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveDocument } from "../src/areas.js";
import { portPoint } from "../src/ports.js";

const doc = () => ({
  language: "kaavandinho",
  canvas: { width: 800, height: 400 },
  area: {
    frame: { id: "vpc", kind: "outline", label: "VPC", ports: { left: 2 } },
    columns: ["1fr", "1fr"],
    rows: ["1fr"],
    map: [["a", "b"]],
    areas: {
      a: { content: { layout: "grid", grid: { columns: 1, rows: 1 }, elements: [
        { id: "hub", kind: "node", label: "Hub", position: { c: 0, r: 0, w: 1, h: 1 }, ports: { right: 3 } }
      ] } },
      b: { content: { layout: "grid", grid: { columns: 1, rows: 3 }, elements: [
        { id: "e1", kind: "node", label: "E1", position: { c: 0, r: 0, w: 1, h: 1 } },
        { id: "e2", kind: "node", label: "E2", position: { c: 0, r: 1, w: 1, h: 1 } },
        { id: "e3", kind: "node", label: "E3", position: { c: 0, r: 2, w: 1, h: 1 } }
      ] } }
    }
  },
  connections: [
    { from: { element: "hub", port: "right", index: 1 }, to: { element: "e1", port: "left" } },
    { from: { element: "hub", port: "right", index: 2 }, to: { element: "e2", port: "left" } },
    { from: { element: "hub", port: "right", index: 3 }, to: { element: "e3", port: "left" } }
  ]
});

test("elements can declare multi-ports and connections can reference them by index", () => {
  const resolved = resolveDocument(doc());
  assert.equal(resolved.connections.length, 3);
  const hubBox = resolved.boxes.get("hub");
  const p1 = portPoint(hubBox, { port: "right", index: 1 }, resolved.ports.get("hub"));
  const p2 = portPoint(hubBox, { port: "right", index: 2 }, resolved.ports.get("hub"));
  const p3 = portPoint(hubBox, { port: "right", index: 3 }, resolved.ports.get("hub"));
  assert.ok(p1.y < p2.y && p2.y < p3.y, "the three ports must be ordered top to bottom");
  assert.ok(Math.abs((p2.y - p1.y) - (p3.y - p2.y)) < 1e-9, "gaps between ports must be equal");
});

test("connections reject an index outside the declared port count", () => {
  const bad = doc();
  bad.connections[0].from.index = 4;
  assert.throws(() => resolveDocument(bad), /declares 3 ports/);
});

test("connections require an explicit index once a side declares more than one port", () => {
  const missingIndex = doc();
  delete missingIndex.connections[0].from.index;
  assert.throws(() => resolveDocument(missingIndex), /index must be an integer/);
});

test("area frames get an addressable id and can declare their own ports", () => {
  const resolved = resolveDocument(doc());
  assert.ok(resolved.boxes.get("vpc"), "frame id must resolve to the area's outer box");
  assert.deepEqual(resolved.ports.get("vpc"), { left: 2 });
});

test("a connection can target an area frame by its declared id", () => {
  const withFrameConn = doc();
  withFrameConn.connections.push({ from: { element: "e3", port: "right" }, to: { element: "vpc", port: "left", index: 2 } });
  const resolved = resolveDocument(withFrameConn);
  assert.equal(resolved.connections.length, 4);
});

test("frame ids must be unique against element ids and other frames", () => {
  const clash = doc();
  clash.area.areas.a.content.elements[0].id = "vpc"; // collides with the root frame id
  assert.throws(() => resolveDocument(clash), /not unique/);
});

test("invalid ports declarations on elements and frames are rejected", () => {
  const badElementPorts = doc();
  badElementPorts.area.areas.a.content.elements[0].ports = { top: 0 };
  assert.throws(() => resolveDocument(badElementPorts), /positive integer/);

  const badFramePorts = doc();
  badFramePorts.area.frame.ports = { left: -1 };
  assert.throws(() => resolveDocument(badFramePorts), /positive integer/);
});
