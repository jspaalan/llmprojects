import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveDocument } from "../src/areas.ts";

const leaf = (elements = []) => ({ content: { layout: "grid", grid: { columns: 2, rows: 2 }, elements } });
const node = (id, c = 0, r = 0) => ({ id, kind: "node", label: id, position: { c, r, w: 1, h: 1 } });

const doc = () => ({
  dialect: "kaavando-dsl-architecture",
  dialectVersion: "1.0",
  canvas: { width: 1000, height: 600 },
  area: {
    columns: ["200", "5fr", "3fr"],
    rows: ["1fr"],
    gap: 10,
    map: [["actors", "dm", "external"]],
    areas: {
      actors: leaf([node("user")]),
      dm: {
        frame: { kind: "outline", label: "DM" },
        padding: 12,
        columns: ["1fr", "1fr"],
        rows: ["1fr"],
        map: [["modulith", "integrations"]],
        areas: {
          modulith: { frame: { kind: "container", label: "Modulith" }, ...leaf([node("apis")]) },
          integrations: leaf([node("bus")])
        }
      },
      external: leaf([node("hub")])
    }
  },
  connections: [
    { from: { element: "apis", port: "right" }, to: { element: "bus", port: "left" } }
  ]
});

test("resolves three nesting levels to absolute boxes", () => {
  const resolved = resolveDocument(doc());
  assert.ok(resolved.boxes.get("user"));
  assert.ok(resolved.boxes.get("apis"));
  assert.ok(resolved.boxes.get("hub"));
  const dm = resolved.areaBoxes.get("dm");
  assert.equal(dm.x, 210); // 200px track + 10 gap
  assert.equal(dm.width, (1000 - 20 - 200) * 5 / 8);
  // modulith is inside dm, below its title bar and padding
  const modulith = resolved.areaBoxes.get("dm/modulith");
  assert.ok(modulith.x >= dm.x + 12 && modulith.y >= dm.y + 12 + 28);
  // element box stays inside its area
  const apis = resolved.boxes.get("apis");
  assert.ok(apis.x >= modulith.x && apis.x + apis.width <= modulith.x + modulith.width + 1e-9);
});

test("STABILITY: editing one area's content moves nothing outside it", () => {
  const before = resolveDocument(doc());
  const edited = doc();
  edited.area.areas.external.content.elements.push(node("newSystem", 1, 1));
  edited.area.areas.external.content.grid = { columns: 2, rows: 4 };
  const after = resolveDocument(edited);

  for (const id of ["user", "apis", "bus"]) {
    assert.deepEqual(after.boxes.get(id), before.boxes.get(id), `${id} must not move`);
  }
  for (const path of ["actors", "dm", "dm/modulith", "dm/integrations", "external"]) {
    assert.deepEqual(after.areaBoxes.get(path), before.areaBoxes.get(path), `area ${path} must not move`);
  }
  assert.ok(after.boxes.get("newSystem"));
});

test("map cells must form contiguous rectangles", () => {
  const bad = doc();
  bad.area.rows = ["1fr", "1fr"];
  bad.area.map = [["actors", "dm", "external"], ["dm", "dm", "external"]];
  assert.throws(() => resolveDocument(bad), /contiguous rectangle/);
});

test("map names and area definitions must match both ways", () => {
  const undefinedName = doc();
  undefinedName.area.map = [["actors", "dm", "ghost"]];
  assert.throws(() => resolveDocument(undefinedName), /undefined area "ghost"/);

  const unusedDefinition = doc();
  unusedDefinition.area.map = [["actors", "dm", "dm"]];
  assert.throws(() => resolveDocument(unusedDefinition), /does not appear in the map/);
});

test("area cannot be both split and leaf, or neither", () => {
  const both = doc();
  both.area.areas.actors = { ...leaf(), map: [["x"]], areas: { x: leaf() } };
  assert.throws(() => resolveDocument(both), /cannot be both/);

  const neither = doc();
  neither.area.areas.actors = {};
  assert.throws(() => resolveDocument(neither), /must define either/);
});

test("element ids must be globally unique across areas", () => {
  const dup = doc();
  dup.area.areas.external.content.elements.push(node("user", 1, 1));
  assert.throws(() => resolveDocument(dup), /not unique/);
});

test("overflow: error mode throws, warn mode collects warnings", () => {
  const tight = doc();
  tight.canvas = { width: 150, height: 600 };
  assert.throws(() => resolveDocument(tight), /overflows/);
  tight.overflow = "warn";
  const resolved = resolveDocument(tight);
  assert.ok(resolved.warnings.length > 0);
});

test("connections validate endpoints and px waypoints", () => {
  const missing = doc();
  missing.connections[0].to.element = "ghost";
  assert.throws(() => resolveDocument(missing), /missing element/);

  const badWaypoint = doc();
  badWaypoint.connections[0].waypoints = [{ c: 1, r: 2 }];
  assert.throws(() => resolveDocument(badWaypoint), /waypoints must be \{x, y\}/);
});

test("overlay badges must target existing elements", () => {
  const withBadge = doc();
  withBadge.overlays = [{ id: "refs", elements: [{ id: "b1", kind: "badge", label: "1", target: { id: "apis" } }] }];
  assert.ok(resolveDocument(withBadge));
  withBadge.overlays[0].elements[0].target = { id: "ghost" };
  assert.throws(() => resolveDocument(withBadge), /missing target/);
});
