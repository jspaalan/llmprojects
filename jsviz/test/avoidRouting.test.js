// Exercises src/avoidRouting.js directly (one global libavoid Router per
// call, real elements as fixed obstacles, area frames excluded - see
// docs/ROUTING.md for why). Mirrors the two spikes that validated this
// approach before it was wired into the renderer.
import { test } from "node:test";
import assert from "node:assert/strict";
import { routeConnections } from "../src/avoidRouting.js";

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
  const routes = await routeConnections({ connections, boxes, obstacleIds: new Set(["a", "b", "obstacle"]), ports: new Map() });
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
  const routes = await routeConnections({ connections, boxes, obstacleIds: new Set(["a", "b"]), ports: new Map() });
  const points = routes.get("e1");
  // First segment must be a straight drop (same x) below a's bottom edge,
  // not an immediate horizontal jog along y=100.
  assert.equal(points[0].x, points[1].x, "must leave straight down, same x as the port");
  assert.ok(points[1].y > 100, "must move further down before any horizontal bend");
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
  const routes = await routeConnections({ connections, boxes, obstacleIds: new Set(["elemA", "elemB"]), ports: new Map() });
  const points = routes.get("cross");
  assert.ok(points.length >= 2);
  assert.equal(points.at(-1).x, 400);
  assert.equal(points.at(-1).y, 150);
});
