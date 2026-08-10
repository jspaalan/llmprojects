// Obstacle-avoiding connection routing via libavoid-js (WASM port of
// Adaptagrams' libavoid - https://www.adaptagrams.org, algorithm published
// in Wybrow/Marriott/Stuckey "Orthogonal Connector Routing", Graph Drawing
// 2009). See docs/ROUTING.md for why this library and not ELK: libavoid's
// whole purpose is routing connectors between FIXED shapes, unlike ELK
// (or any real layout engine), which decides shape positions itself - a
// non-starter given Kaavandinho's stability contract (areas/elements are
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
// One pin per (element, side, index) slot, shared by every connection that
// uses it, not one fresh pin per connection endpoint. Found by testing
// against a real multi-connection diagram (examples/aws-reference.
// kaavandinho.json): several connections legitimately share one slot
// whenever a side has no declared port count (defaults to a single
// midpoint slot), which used to mean two or more ShapeConnectionPins sat
// at the exact same coincident position on one shape. libavoid silently
// mishandles that - not a crash, but the second+ pin's connector gets
// routed as if unpinned, starting from the shape's bounding-box centre in
// a straight line through whatever obstacles happen to be in the way,
// which is exactly the "arrows cut through boxes" symptom this fixed.
// setExclusive(false) is what makes sharing one pin across several
// ConnRefs valid in the first place (ShapeConnectionPin defaults to
// exclusive - one connector only - which is what motivated the original,
// now-replaced "fresh pin every time" workaround).
import { portFraction } from "./ports.js";

const SIDE_DIR = { top: 1, right: 8, bottom: 2, left: 4 }; // Avoid::ConnDirFlag: Up=1 Down=2 Left=4 Right=8 (Y grows downward, like SVG)
const CONN_DIR_ALL = 15;

let avoidPromise;
function loadAvoid() {
  if (!avoidPromise) {
    avoidPromise = import("libavoid-js").then(({ AvoidLib }) => AvoidLib.load().then(() => AvoidLib.getInstance()));
  }
  return avoidPromise;
}

function proportionalOffset(side, t) {
  switch (side) {
    case "top": return { x: t, y: 0 };
    case "bottom": return { x: t, y: 1 };
    case "left": return { x: 0, y: t };
    case "right": return { x: 1, y: t };
  }
}

// connections: [{ key, from: {element, port, index?, point}, to: {...} }]
// boxes: Map(id -> {x,y,width,height}) for every element/frame/overlay box
// obstacleIds: Set(id) of the subset of `boxes` that should block routing
// ports: Map(elementId -> declared ports object, as produced by resolveDocument)
// Returns Map(key -> [{x,y}, ...]) or throws if libavoid can't be loaded.
export async function routeConnections({ connections, boxes, obstacleIds, ports }) {
  const Avoid = await loadAvoid();
  const router = new Avoid.Router(Avoid.RouterFlag.OrthogonalRouting.value);

  const shapes = new Map();
  for (const id of obstacleIds) {
    const box = boxes.get(id);
    if (!box) continue;
    const poly = new Avoid.Rectangle(new Avoid.Point(box.x, box.y), new Avoid.Point(box.x + box.width, box.y + box.height));
    shapes.set(id, new Avoid.ShapeRef(router, poly));
  }

  const sourceSlotKeys = new Set(connections.map(c => `${c.from.element}|${c.from.port}|${c.from.index ?? 1}`));

  // embind wrapper objects can be garbage-collected once nothing in JS
  // references them, which (per real-world testing against this exact
  // library) silently drops the pin's registration on the C++ side before
  // routing runs. Keeping every created pin referenced here until the
  // router is done avoids that.
  const keepAlivePins = [];
  const pinClassIdBySlot = new Map(); // "element|side|index" -> classId
  let nextClassId = 1;

  function connEndFor(ref) {
    const shape = shapes.get(ref.element);
    const dir = SIDE_DIR[ref.port];
    if (shape && dir) {
      const slotKey = `${ref.element}|${ref.port}|${ref.index ?? 1}`;
      let classId = pinClassIdBySlot.get(slotKey);
      if (classId == null) {
        classId = nextClassId++;
        const t = portFraction(ref, ports.get(ref.element));
        const { x, y } = proportionalOffset(ref.port, t);
        const pinDir = sourceSlotKeys.has(slotKey) ? dir : CONN_DIR_ALL;
        const pin = new Avoid.ShapeConnectionPin(shape, classId, x, y, true, 0, pinDir);
        pin.setExclusive(false); // several connections may share this exact port slot
        keepAlivePins.push(pin);
        pinClassIdBySlot.set(slotKey, classId);
      }
      return new Avoid.ConnEnd(shape, classId);
    }
    return new Avoid.ConnEnd(new Avoid.Point(ref.point.x, ref.point.y));
  }

  const connRefs = connections.map(c => ({ key: c.key, connRef: new Avoid.ConnRef(router, connEndFor(c.from), connEndFor(c.to)) }));
  router.processTransaction();

  const routes = new Map();
  for (const { key, connRef } of connRefs) {
    const route = connRef.displayRoute();
    const points = [];
    for (let i = 0; i < route.ps.size(); i++) { const p = route.ps.get(i); points.push({ x: p.x, y: p.y }); }
    routes.set(key, points);
  }
  router.delete();
  return routes;
}
