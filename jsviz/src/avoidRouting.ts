// Obstacle-avoiding connection routing via libavoid-js (WASM port of
// Adaptagrams' libavoid - https://www.adaptagrams.org, algorithm published
// in Wybrow/Marriott/Stuckey "Orthogonal Connector Routing", Graph Drawing
// 2009). See docs/ROUTING.md for why this library and not ELK: libavoid's
// whole purpose is routing connectors between FIXED shapes, unlike ELK
// (or any real layout engine), which decides shape positions itself - a
// non-starter given kaavando-dsl-architecture's stability contract (areas/elements are
// never algorithmically repositioned).
//
// One global Router per render call, covering the whole canvas: every real
// element (not area frames - those are visual only, not obstacles) is
// registered as a fixed-position obstacle. This is deliberately a single
// flat graph rather than one per area, confirmed by experiment to need no
// bespoke "boundary crossing point" algorithm of our own - a cross-area
// connection's crossing point simply falls out of the same global
// visibility-graph search that avoids every other obstacle, since a frame
// (not being an obstacle) is transparent to it.
//
// A connection endpoint on a real element's declared port becomes a
// proportional ShapeConnectionPin. Only *source* (the connection's "from")
// pins get a single strict visibility direction matching their side
// (top/right/bottom/left) - this is what makes the router exit a "bottom"
// port heading straight down before routing, doing at the library level
// what src/router.js's stub logic approximates by hand for the no-libavoid
// fallback. Destination ("to") pins get ConnDirAll instead: found by
// testing against a real diagram (a vertical chain of closely-stacked
// elements, one hop apart) that constraining *both* ends produces short,
// perfectly legal, but wildly non-minimal routes - libavoid's A* search
// can loop a connector out and around neighbouring shapes to satisfy a
// strict *entry* direction even when a near-straight line already
// satisfies every obstacle constraint, and tight real-world spacing (not
// the generously-spaced spike fixtures used earlier) makes this common,
// not an edge case. Loosening only the entry side keeps the exit-side fix
// this same mechanism was built for (see below) while eliminating the
// loop; a slot that's only ever used as a destination gets the loose
// constraint, one that's ever used as a source keeps the strict one, since
// a single shared pin (see below) can only hold one direction value.
// Corner ports and connections to a frame's boundary (frames have no
// ShapeRef to pin to) fall back to a bare fixed point.
//
// One pin per (element, side, t) slot, shared by every connection that
// lands on it, not one fresh pin per connection endpoint. `t` (src/ports.js's
// autoAnchor - a side-relative 0..1 offset, not always the midpoint: it
// slides toward whatever the connection is aiming at, to avoid a pointless
// dogleg down to a fixed midpoint) means two connections through the same
// side usually get distinct slots now, but can still coincide (aiming at
// roughly the same place). Found by testing against a real multi-connection
// diagram (examples/aws-reference.kaavando.json): when they do coincide,
// giving each its own ShapeConnectionPin at the identical position makes
// libavoid silently mishandle the second+ one - not a crash, but its
// connector gets routed as if unpinned, starting from the shape's
// bounding-box centre in a straight line through whatever obstacles happen
// to be in the way, which is exactly the "arrows cut through boxes" symptom
// this fixed. setExclusive(false) is what makes sharing one pin across
// several ConnRefs valid in the first place (ShapeConnectionPin defaults to
// exclusive - one connector only - which is what motivated the original,
// now-replaced "fresh pin every time" workaround).

import type { Point, Side } from "./router.ts";
import type { Rect } from "./layout.ts";

// libavoid-js's own shipped .d.ts is just `declare module "libavoid-js";`
// (an ambient "this module exists, type it as `any`" shim) - the
// interfaces/enums it also declares are disconnected globals, not actually
// wired to that module's real export shape. Rather than trust an
// incomplete/unverified upstream .d.ts, this is a small LOCAL shim typing
// only the exact embind surface this file calls (constructors, methods,
// property reads) - narrower than the real WASM binding's full API, but
// everything past this boundary is deliberately untyped (`AvoidNamespace`
// members return further `Avoid*` shapes, never bare `any`), so a typo
// against what's actually used here still gets caught.
interface AvoidPoint { x: number; y: number }
interface AvoidRectangle { readonly __avoidRectangle: unique symbol }
interface AvoidShapeRef { readonly __avoidShapeRef: unique symbol }
interface AvoidShapeConnectionPin { setExclusive(value: boolean): void }
interface AvoidConnEnd { readonly __avoidConnEnd: unique symbol }
interface AvoidPolyLine { size(): number; get(index: number): AvoidPoint }
interface AvoidDisplayRoute { ps: AvoidPolyLine }
interface AvoidConnRef { setRoutingCheckpoints(checkpoints: AvoidCheckpointVector): void; displayRoute(): AvoidDisplayRoute }
interface AvoidCheckpoint { readonly __avoidCheckpoint: unique symbol }
interface AvoidCheckpointVector { push_back(checkpoint: AvoidCheckpoint): void }
interface AvoidRouter {
  setRoutingParameter(parameter: number, value: number): void;
  setRoutingOption(option: number, value: boolean): void;
  processTransaction(): void;
  delete(): void;
}
interface AvoidNamespace {
  Router: new (flags: number) => AvoidRouter;
  RouterFlag: { OrthogonalRouting: { value: number } };
  RoutingParameter: { shapeBufferDistance: number; [key: string]: number };
  RoutingOption: {
    nudgeOrthogonalTouchingColinearSegments: number;
    nudgeOrthogonalSegmentsConnectedToShapes: number;
    nudgeSharedPathsWithCommonEndPoint: number;
    [key: string]: number;
  };
  Rectangle: new (topLeft: AvoidPoint, bottomRight: AvoidPoint) => AvoidRectangle;
  Point: new (x: number, y: number) => AvoidPoint;
  ShapeRef: new (router: AvoidRouter, polygon: AvoidRectangle) => AvoidShapeRef;
  ShapeConnectionPin: new (shape: AvoidShapeRef, classId: number, xOffset: number, yOffset: number, proportional: boolean, insideOffset: number, dir: number) => AvoidShapeConnectionPin;
  ConnEnd: { new (shape: AvoidShapeRef, classId: number): AvoidConnEnd; new (point: AvoidPoint): AvoidConnEnd };
  ConnRef: new (router: AvoidRouter, src: AvoidConnEnd, dst: AvoidConnEnd) => AvoidConnRef;
  Checkpoint: new (point: AvoidPoint) => AvoidCheckpoint;
  CheckpointVector: new () => AvoidCheckpointVector;
}
interface AvoidLibModule { AvoidLib: { load(): Promise<void>; getInstance(): AvoidNamespace } }

const SIDE_DIR: Record<Side, number> = { top: 1, right: 8, bottom: 2, left: 4 }; // Avoid::ConnDirFlag: Up=1 Down=2 Left=4 Right=8 (Y grows downward, like SVG)
const CONN_DIR_ALL = 15;

// Outward-facing unit normal for each side - same idea as src/router.js's
// `SIDE_DIRECTION`, kept as its own copy here since the two modules have no
// other reason to share code and a routing-direction vector is a tiny,
// stable thing to duplicate.
const SIDE_NORMAL: Record<Side, Point> = { top: { x: 0, y: -1 }, right: { x: 1, y: 0 }, bottom: { x: 0, y: 1 }, left: { x: -1, y: 0 } };
const DESTINATION_STUB_DISTANCE = 8; // px - matches src/router.js's STUB order of magnitude

export interface ConnectionEnd { element: string; port?: Side; point?: Point; t?: number }

// A forced waypoint just outside `ref`'s box, straight out from its pin
// along its side's own normal - see the ConnRef construction below for why
// every destination needs this. `null` for a bare fixed point (corners,
// frame boundaries) which has no meaningful "outward" direction.
function destinationStub(ref: ConnectionEnd): Point | null {
  const normal = ref.port ? SIDE_NORMAL[ref.port] : undefined;
  if (!normal || !ref.point) return null;
  return { x: ref.point.x + normal.x * DESTINATION_STUB_DISTANCE, y: ref.point.y + normal.y * DESTINATION_STUB_DISTANCE };
}

let avoidPromise: Promise<AvoidNamespace> | undefined;
function loadAvoid(): Promise<AvoidNamespace> {
  if (!avoidPromise) {
    avoidPromise = import("libavoid-js").then(mod => {
      const { AvoidLib } = mod as unknown as AvoidLibModule;
      return AvoidLib.load().then(() => AvoidLib.getInstance());
    });
  }
  return avoidPromise;
}

function proportionalOffset(side: Side, t: number): Point {
  switch (side) {
    case "top": return { x: t, y: 0 };
    case "bottom": return { x: t, y: 1 };
    case "left": return { x: 0, y: t };
    case "right": return { x: 1, y: t };
  }
}

// connections: [{ key, from: {element, port, point, t}, to: {...},
//   checkpoints? }] - `port` is the side src/ports.js auto-picked for this
//   endpoint, `point` its canvas-px position on that side and `t` that same
//   position as a 0..1 side-relative offset (or a bare fixed point with no
//   `t` for corners/frame boundaries, which have no ShapeRef to pin to).
//   `checkpoints`, if present, is `[{x, y}, ...]` canvas-px points the route
//   is forced through in order (src/corridors.js's assignCorridorTracks).
// boxes: Map(id -> {x,y,width,height}) for every element/frame/overlay box
// obstacleIds: Set(id) of the subset of `boxes` that should block routing
// Returns Map(key -> [{x,y}, ...]) or throws if libavoid can't be loaded.
// libavoid's shapeBufferDistance defaults to 0: a route hugging a shape's
// boundary exactly (not entering it) is a perfectly valid, sometimes even
// shortest, path - found via a real diagram where several connections ran
// flush along an unrelated box's edge instead of visibly clearing it. A
// larger value makes tightly-packed real corridors geometrically infeasible
// for orthogonal routing - libavoid then fails *silently*, falling back to
// a straight as-the-crow-flies line through every obstacle in between,
// which is worse than the hugging this is meant to fix - see
// src/corridors.js's `widenCorridors`, which is told this exact value
// (`BUFFER_RESERVE` there) so a widened corridor always reserves enough
// room for it up front, instead of the two settings silently fighting each
// other. Exported so renderer.js can pass the same number to both.
//
// 3.5, not a rounder/larger number: even with corridors reserving room for
// it, examples/aws-reference.kaavando.json has a few tight spots
// (unrelated to any corridor - found to fail even with corridor widening
// disabled entirely) where libavoid's own routing becomes infeasible
// somewhere between 3.9 and 4 and it silently falls back to the same
// straight-through-everything failure mode. Swept in 0.1 steps against
// that real example to find the highest value that still produces zero
// obstacle crossings, then kept a small margin below it.
export const SHAPE_BUFFER_DISTANCE = 3.5;

export interface RouteConnection { key: string; from: ConnectionEnd; to: ConnectionEnd; checkpoints?: Point[] }
export interface RouteConnectionsArgs { connections: RouteConnection[]; boxes: Map<string, Rect>; obstacleIds: Iterable<string> }

export async function routeConnections({ connections, boxes, obstacleIds }: RouteConnectionsArgs): Promise<Map<string, Point[]>> {
  const Avoid = await loadAvoid();
  const router = new Avoid.Router(Avoid.RouterFlag.OrthogonalRouting.value);
  router.setRoutingParameter(Avoid.RoutingParameter.shapeBufferDistance, SHAPE_BUFFER_DISTANCE);
  // Two unrelated connections can legitimately want the exact same
  // straight-line path for a stretch (e.g. two adjacent sources both
  // heading into the same shared corridor - src/corridors.js's
  // assignCorridorTracks only pins each one's position *at* the corridor,
  // not along their whole route) - without nudging they render as one
  // indistinguishable overlapping line, and a reader can no longer tell
  // which end belongs to which. These options ask libavoid to separate
  // touching/shared colinear segments between *different* connectors
  // instead of leaving them exactly overlapping - off by default in
  // libavoid-js, found by testing a real diagram where two connections
  // leaving adjacent boxes shared one visually-merged horizontal run.
  router.setRoutingOption(Avoid.RoutingOption.nudgeOrthogonalTouchingColinearSegments, true);
  router.setRoutingOption(Avoid.RoutingOption.nudgeOrthogonalSegmentsConnectedToShapes, true);
  router.setRoutingOption(Avoid.RoutingOption.nudgeSharedPathsWithCommonEndPoint, true);

  const shapes = new Map<string, AvoidShapeRef>();
  for (const id of obstacleIds) {
    const box = boxes.get(id);
    if (!box) continue;
    const poly = new Avoid.Rectangle(new Avoid.Point(box.x, box.y), new Avoid.Point(box.x + box.width, box.y + box.height));
    shapes.set(id, new Avoid.ShapeRef(router, poly));
  }

  // `t` (side-relative 0..1 offset, see src/ports.js's autoAnchor) is part
  // of the slot key, not just element+side: two connections through the
  // same side no longer necessarily share one midpoint slot, since each
  // endpoint now slides toward whatever it's aiming at. Rounded so two
  // connections that land on (near enough) the same spot still share one
  // pin rather than creating separate coincident-position pins - the exact
  // bug already found and fixed once for the old always-0.5 case.
  const slotKeyFor = (ref: ConnectionEnd): string => `${ref.element}|${ref.port}|${(ref.t ?? 0.5).toFixed(3)}`;
  const sourceSlotKeys = new Set(connections.map(c => slotKeyFor(c.from)));

  // embind wrapper objects can be garbage-collected once nothing in JS
  // references them, which (per real-world testing against this exact
  // library) silently drops the pin's registration on the C++ side before
  // routing runs. Keeping every created pin referenced here until the
  // router is done avoids that.
  const keepAlivePins: AvoidShapeConnectionPin[] = [];
  const pinClassIdBySlot = new Map<string, number>(); // "element|side|t" -> classId
  let nextClassId = 1;

  function connEndFor(ref: ConnectionEnd): AvoidConnEnd {
    const shape = shapes.get(ref.element);
    const dir = ref.port ? SIDE_DIR[ref.port] : undefined;
    if (shape && dir) {
      const slotKey = slotKeyFor(ref);
      let classId = pinClassIdBySlot.get(slotKey);
      if (classId == null) {
        classId = nextClassId++;
        const { x, y } = proportionalOffset(ref.port!, ref.t ?? 0.5);
        const pinDir = sourceSlotKeys.has(slotKey) ? dir : CONN_DIR_ALL;
        const pin = new Avoid.ShapeConnectionPin(shape, classId, x, y, true, 0, pinDir);
        pin.setExclusive(false); // several connections may share this exact port slot
        keepAlivePins.push(pin);
        pinClassIdBySlot.set(slotKey, classId);
      }
      return new Avoid.ConnEnd(shape, classId);
    }
    return new Avoid.ConnEnd(new Avoid.Point(ref.point!.x, ref.point!.y));
  }

  const connRefs = connections.map(c => {
    const connRef = new Avoid.ConnRef(router, connEndFor(c.from), connEndFor(c.to));
    // Forces the route through specific points instead of leaving the whole
    // path to libavoid's own visibility-graph search. Two independent
    // sources, applied together in path order (corridor track first, since
    // it's roughly mid-route, destination stub last, right before the pin):
    // - src/corridors.js's assignCorridorTracks, to spread several
    //   connections sharing one corridor across distinct tracks instead of
    //   each independently finding its own locally-valid but jointly messy
    //   path.
    // - `destinationStub` (below), on every connection: the destination
    //   pin has no direction constraint (see `pinDir` above - only a
    //   source's is ever strict), so without this libavoid is free to
    //   approach it running flush along the shape's own boundary for a
    //   real stretch instead of turning perpendicular right before the pin
    //   - found by rendering a real diagram and measuring a route that
    //   slid down a box's entire right edge before terminating, instead of
    //   arriving from the side like every source already reliably does.
    //   Mirrors this project's own pre-libavoid stub router (`src/
    //   router.js`'s `STUB`) at the library level, the same way the
    //   source's strict direction already does.
    const stub = destinationStub(c.to);
    const checkpoints = [...(c.checkpoints || []), ...(stub ? [stub] : [])];
    if (checkpoints.length) {
      const vector = new Avoid.CheckpointVector();
      for (const point of checkpoints) vector.push_back(new Avoid.Checkpoint(new Avoid.Point(point.x, point.y)));
      connRef.setRoutingCheckpoints(vector);
    }
    return { key: c.key, connRef };
  });
  router.processTransaction();

  const routes = new Map<string, Point[]>();
  for (const { key, connRef } of connRefs) {
    const route = connRef.displayRoute();
    const points: Point[] = [];
    for (let i = 0; i < route.ps.size(); i++) { const p = route.ps.get(i); points.push({ x: p.x, y: p.y }); }
    routes.set(key, points);
  }
  router.delete();
  return routes;
}
