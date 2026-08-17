// Exercises src/avoidRouting.ts directly (one global libavoid Router per
// call, real elements as fixed obstacles, area frames excluded - see
// docs/ROUTING.md for why). Mirrors the two spikes that validated this
// approach before it was wired into the renderer.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { routeConnections } from "../src/avoidRouting.ts";
import { resolveDocument } from "../src/areas.ts";
import { autoAnchor } from "../src/ports.ts";
import { widenCorridors, assignCorridorTracks } from "../src/corridors.ts";

const here = path.dirname(fileURLToPath(import.meta.url));

function segmentsCross(a1, a2, b) {
  const minX = Math.min(a1.x, a2.x), maxX = Math.max(a1.x, a2.x);
  const minY = Math.min(a1.y, a2.y), maxY = Math.max(a1.y, a2.y);
  return minX < b.x + b.width && maxX > b.x && minY < b.y + b.height && maxY > b.y;
}
function routeCrosses(points, box) {
  for (let i = 1; i < points.length; i++) if (segmentsCross(points[i - 1], points[i], box)) return true;
  return false;
}

test("routes around a real obstacle sitting on the straight line between two elements", async () => {
  const boxes = new Map([
    ["a", { x: 0, y: 0, width: 100, height: 60 }],
    ["b", { x: 300, y: 0, width: 100, height: 60 }],
    ["obstacle", { x: 130, y: 0, width: 80, height: 60 }]
  ]);
  const connections = [{
    key: "e1",
    from: { element: "a", port: "right", point: { x: 100, y: 30 } },
    to: { element: "b", port: "left", point: { x: 300, y: 30 } }
  }];
  const routes = await routeConnections({ connections, boxes, obstacleIds: new Set(["a", "b", "obstacle"]) });
  const points = routes.get("e1");
  assert.ok(points.length >= 2);
  assert.equal(routeCrosses(points, { x: 130, y: 0, width: 80, height: 60 }), false);
});

test("a declared port side forces the route to exit perpendicular, not hug the box edge", async () => {
  // Regression for the exact bug a real LeanIX import surfaced: a
  // connection leaving a "bottom" port immediately jogging sideways along
  // its own source box before turning, instead of dropping straight down.
  const boxes = new Map([
    ["a", { x: 0, y: 0, width: 100, height: 100 }],
    ["b", { x: 200, y: 150, width: 100, height: 60 }]
  ]);
  const connections = [{
    key: "e1",
    from: { element: "a", port: "bottom", point: { x: 50, y: 100 } },
    to: { element: "b", port: "left", point: { x: 200, y: 180 } }
  }];
  const routes = await routeConnections({ connections, boxes, obstacleIds: new Set(["a", "b"]) });
  const points = routes.get("e1");
  // First segment must be a straight drop (same x) below a's bottom edge,
  // not an immediate horizontal jog along y=100.
  assert.equal(points[0].x, points[1].x, "must leave straight down, same x as the port");
  assert.ok(points[1].y > 100, "must move further down before any horizontal bend");
});

test("a destination with no obstacles blocking a direct approach still arrives perpendicular, not by sliding along its own edge", async () => {
  // Regression for a real bug: destination pins have no direction
  // constraint (see avoidRouting.ts's comment on ConnDirAll), so without
  // an explicit destination-side stub, libavoid was free to approach by
  // running flush along the entire length of a box's edge before stopping,
  // instead of turning in from the side - found by measuring a route that
  // rode a box's whole right edge top-to-bottom before terminating.
  const boxes = new Map([
    ["a", { x: 0, y: 0, width: 100, height: 100 }],
    ["b", { x: 300, y: 200, width: 100, height: 400 }]
  ]);
  const connections = [{
    key: "e1",
    from: { element: "a", port: "right", point: { x: 100, y: 50 } },
    to: { element: "b", port: "left", point: { x: 300, y: 390 } }
  }];
  const routes = await routeConnections({ connections, boxes, obstacleIds: new Set(["a", "b"]) });
  const points = routes.get("e1");
  const last = points.at(-1), secondLast = points.at(-2);
  assert.equal(last.y, secondLast.y, "must arrive horizontally (same y as the port), not by dropping down b's own edge");
  assert.ok(secondLast.x < last.x, "must turn in from b's left side, not slide down flush against it");
});

test("the destination approach stub stays clear of a tightly-packed neighbour (regression: 16px once exactly matched a real grid gap)", async () => {
  // Regression for a real bug: the destination stub distance originally
  // matched src/router.js's STUB (16px), which happened to exactly equal
  // examples/aws-reference.kaavandinho.json's own leaf-grid element gap -
  // the stub landed exactly on a neighbouring element's edge and forced a
  // real crossing. Three same-row boxes with a 16px gap, exactly
  // reproducing that geometry.
  const boxes = new Map([
    ["left", { x: 0, y: 0, width: 100, height: 100 }],
    ["middle", { x: 116, y: 0, width: 100, height: 100 }],
    ["right", { x: 232, y: 0, width: 100, height: 100 }]
  ]);
  const connections = [{
    key: "e1",
    from: { element: "left", port: "right", point: { x: 100, y: 50 } },
    to: { element: "right", port: "left", point: { x: 232, y: 50 } }
  }];
  const routes = await routeConnections({ connections, boxes, obstacleIds: new Set(["left", "middle", "right"]) });
  const points = routes.get("e1");
  assert.equal(routeCrosses(points, boxes.get("middle")), false, "must not cut through the neighbour sitting in the gap");
});

test("two connections sharing one undeclared port slot don't corrupt each other's route", async () => {
  // Regression for a real bug found via examples/aws-reference.
  // kaavandinho.json: when a side has no declared port count (the default,
  // one shared midpoint slot), every connection through that side used to
  // get its OWN ShapeConnectionPin at the identical coincident position -
  // avoidRouting.ts's earlier fix for a *different* bug (pins are
  // exclusive by default, so literally sharing one pin/classId across
  // ConnRefs failed for the 2nd+ use). libavoid silently mishandles two
  // coincident-position pins on one shape: the second connection's route
  // comes back anchored at the shape's bounding-box centre instead of its
  // declared side, cutting straight through whatever obstacles are in the
  // way instead of routing around them. The fix shares one non-exclusive
  // pin per (element, side, index) slot instead.
  //
  // Shape "hub" has two "left"-side connections (from left1, and to
  // left2), both defaulting to the same undeclared single-port slot -
  // exactly the coincident-pin setup that triggered the bug.
  const boxes = new Map([
    ["hub", { x: 1000, y: 500, width: 200, height: 100 }],
    ["left1", { x: 700, y: 500, width: 200, height: 100 }],
    ["left2", { x: 0, y: 200, width: 150, height: 700 }]
  ]);
  const connections = [
    {
      key: "into-hub",
      from: { element: "left1", port: "right", point: { x: 900, y: 550 } },
      to: { element: "hub", port: "left", point: { x: 1000, y: 550 } }
    },
    {
      key: "out-of-hub",
      from: { element: "hub", port: "left", point: { x: 1000, y: 550 } },
      to: { element: "left2", port: "right", point: { x: 150, y: 550 } }
    }
  ];
  const routes = await routeConnections({ connections, boxes, obstacleIds: new Set(["hub", "left1", "left2"]) });

  const outOfHub = routes.get("out-of-hub");
  // The bug's signature: the route starts at the shape's horizontal centre
  // (1100) instead of its declared "left" edge (1000).
  assert.equal(outOfHub[0].x, 1000, "must leave from hub's left edge, not its centre");
  // Not exactly 550 (the pin's own height): nudging (enabled so unrelated
  // connections sharing a straight stretch don't render as one visually
  // merged line - see avoidRouting.ts) now separates these two connections'
  // shared-pin exit by a few px rather than leaving them exactly
  // coincident, which is the improvement, not a regression.
  assert.ok(Math.abs(outOfHub[0].y - 550) < 10, `must leave near the pinned port height, got ${outOfHub[0].y}`);
  assert.equal(routeCrosses(outOfHub, boxes.get("left1")), false, "must not cut through the unrelated left1 obstacle");
});

test("frames (excluded from obstacleIds) don't block routing through their own boundary", async () => {
  const boxes = new Map([
    ["frameA", { x: 0, y: 0, width: 200, height: 200 }],
    ["elemA", { x: 20, y: 20, width: 80, height: 60 }],
    ["frameB", { x: 300, y: 0, width: 200, height: 200 }],
    ["elemB", { x: 400, y: 120, width: 80, height: 60 }]
  ]);
  const connections = [{
    key: "cross",
    from: { element: "elemA", port: "right", point: { x: 100, y: 50 } },
    to: { element: "elemB", port: "left", point: { x: 400, y: 150 } }
  }];
  // Only the real elements are obstacles - "frameA"/"frameB" boxes are
  // deliberately omitted from obstacleIds, exactly as renderer.js does.
  const routes = await routeConnections({ connections, boxes, obstacleIds: new Set(["elemA", "elemB"]) });
  const points = routes.get("cross");
  assert.ok(points.length >= 2);
  assert.equal(points.at(-1).x, 400);
  assert.equal(points.at(-1).y, 150);
});

test("a strict entry direction on the destination can force a wildly non-minimal loop even with nothing in the way", async () => {
  // Regression for a real bug found via examples/routing-canonical-chain.
  // kaavandinho.json: two closely-stacked, unrelated-in-between shapes,
  // both ends direction-constrained (source "bottom", destination "top").
  // Before the fix, this came back as an 8-point loop swinging out past
  // both shapes' own left/right edges and back up past the SOURCE shape's
  // own top, even though the straight vertical gap between them is
  // completely free of obstacles - libavoid's orthogonal A* search,
  // constraining the exact entry angle, chose a legal but absurd detour.
  // Fixed by only giving the *source* end a strict direction and leaving
  // the destination end ConnDirAll (see src/avoidRouting.ts).
  const boxes = new Map([
    ["task", { x: 60, y: 500, width: 90, height: 70 }],
    ["resource", { x: 60, y: 620, width: 100, height: 70 }]
  ]);
  const connections = [{
    key: "task-resource",
    from: { element: "task", port: "bottom", point: { x: 105, y: 570 } },
    to: { element: "resource", port: "top", point: { x: 110, y: 620 } }
  }];
  const routes = await routeConnections({ connections, boxes, obstacleIds: new Set(["task", "resource"]) });
  const points = routes.get("task-resource");
  // <=4, not <=3: shapeBufferDistance (see src/avoidRouting.ts) legitimately
  // adds one small jog here, to keep the route clear of the two shapes'
  // boundaries instead of hugging them - still nothing like the 8-point
  // loop this test guards against.
  assert.ok(points.length <= 4, `expected a near-direct route, got a ${points.length}-point detour: ${JSON.stringify(points)}`);
});

test("real complex diagram: no connection cuts through an unrelated element (examples/aws-reference.kaavandinho.json)", async () => {
  await assertNoCrossings(path.join(here, "..", "examples", "aws-reference.kaavandinho.json"));
});

test("real complex diagram: no connection cuts through an unrelated element (examples/routing-canonical-chain.kaavandinho.json)", async () => {
  await assertNoCrossings(path.join(here, "..", "examples", "routing-canonical-chain.kaavandinho.json"));
});

// Regression: a box's corner is rounded (12px radius - the largest any kind
// uses, src/renderer.js's drawElement), so an arrow landing within that
// radius of a corner visibly clips the curve instead of meeting the flat
// edge perpendicular to it - even though every route is orthogonal, a point
// too close to a corner no longer reads as hitting a flat surface. Found on
// examples/aws-reference.kaavandinho.json's full pipeline (widened
// corridors + track checkpoints + nudging, exactly what renderResolvedDiagram
// actually does - the simpler assertNoCrossings pipeline above doesn't
// exercise any of those): nudging (enabled so unrelated overlapping
// connections stay visually distinguishable, see docs/ROUTING.md) shifted a
// connector's final attachment point a couple of px closer to its corner
// than src/ports.ts's autoAnchor had placed it, inside the 12px radius.
test("real complex diagram: no connection lands within a corner's rounding radius (examples/aws-reference.kaavandinho.json)", async () => {
  const CORNER_RADIUS = 12;
  const resolved = widenCorridors(resolveDocument(JSON.parse(readFileSync(path.join(here, "..", "examples", "aws-reference.kaavandinho.json"), "utf8"))));
  const boxes = new Map(resolved.boxes);
  const frameIds = new Set(resolved.frames.map(f => f.id));
  const badgeIds = new Set(resolved.overlays.flatMap(o => o.elements || []).filter(el => el.kind === "badge").map(el => el.id));
  const obstacleIds = new Set([...boxes.keys()].filter(id => !frameIds.has(id) && !badgeIds.has(id)));
  const trackCheckpoints = assignCorridorTracks(resolved);
  const descriptors = resolved.connections.map((connection, index) => {
    const fromBox = boxes.get(connection.from.element), toBox = boxes.get(connection.to.element);
    const from = autoAnchor(fromBox, toBox), to = autoAnchor(toBox, fromBox);
    const key = connection.id ?? index;
    const checkpoint = trackCheckpoints.get(key);
    return {
      key, connection, checkpoints: checkpoint ? [checkpoint] : undefined,
      from: { element: connection.from.element, port: from.side, point: from.point, t: from.t },
      to: { element: connection.to.element, port: to.side, point: to.point, t: to.t }
    };
  });
  const routes = await routeConnections({ connections: descriptors, boxes, obstacleIds });

  for (const d of descriptors) {
    const points = routes.get(d.key);
    if (!points || points.length < 2) continue;
    for (const [label, ref, point] of [["from", d.from, points[0]], ["to", d.to, points.at(-1)]]) {
      const box = boxes.get(ref.element);
      const distFromCorner = ref.port === "top" || ref.port === "bottom"
        ? Math.min(point.x - box.x, box.x + box.width - point.x)
        : Math.min(point.y - box.y, box.y + box.height - point.y);
      assert.ok(distFromCorner >= CORNER_RADIUS, `${d.key} (${label} end, ${ref.element}.${ref.port}) lands ${distFromCorner.toFixed(1)}px from its corner, inside the ${CORNER_RADIUS}px rounding radius`);
    }
  }
});

// Full pipeline (resolveDocument -> avoidRouting), not the hand-built
// boxes/connections above - catches anything specific to a real document's
// scale, port declarations, or overlay-based (importer-style) element
// placement that a small hand-crafted fixture wouldn't exercise.
async function assertNoCrossings(file) {
  const resolved = resolveDocument(JSON.parse(readFileSync(file, "utf8")));
  const boxes = new Map(resolved.boxes);
  const frameIds = new Set(resolved.frames.map(f => f.id));
  const badgeIds = new Set(resolved.overlays.flatMap(o => o.elements || []).filter(el => el.kind === "badge").map(el => el.id));
  const obstacleIds = new Set([...boxes.keys()].filter(id => !frameIds.has(id) && !badgeIds.has(id)));

  const descriptors = resolved.connections.map((connection, index) => {
    const fromBox = boxes.get(connection.from.element);
    const toBox = boxes.get(connection.to.element);
    const from = autoAnchor(fromBox, toBox);
    const to = autoAnchor(toBox, fromBox);
    return {
      key: connection.id ?? index, connection,
      from: { element: connection.from.element, port: from.side, point: from.point, t: from.t },
      to: { element: connection.to.element, port: to.side, point: to.point, t: to.t }
    };
  });
  const routes = await routeConnections({ connections: descriptors, boxes, obstacleIds });

  for (const d of descriptors) {
    const points = routes.get(d.key);
    if (!points || points.length < 2) continue;
    for (const [id, box] of boxes) {
      if (!obstacleIds.has(id) || id === d.connection.from.element || id === d.connection.to.element) continue;
      assert.equal(routeCrosses(points, box), false, `connection "${d.key}" (${d.connection.from.element} -> ${d.connection.to.element}) cuts through unrelated element "${id}"`);
    }
  }
}
