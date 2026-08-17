// GENERATED FILE - do not edit by hand.
// Regenerate with `npm run build:bundle` (tools/build-bundle.js) after changing app.js or src/**.
(function () {
  const __modules = {};
  const __cache = {};
  function __define(id, factory) { __modules[id] = factory; }
  function __require(id) {
    if (!__cache[id]) { const module = { exports: {} }; __cache[id] = module; __modules[id](module); }
    return __cache[id].exports;
  }
  console.log("[Kaavando] bundle fingerprint 03fb5f0691");
  __define("app.js", function (module) {
const { validateModel } = __require("src/model.ts");
const { resolveDocument } = __require("src/areas.ts");
const { renderDiagram, renderResolvedDiagram, renderElkComparisonDiagram, renderElkHierarchyComparisonDiagram, renderElkPartitionedComparisonDiagram } = __require("src/renderer.ts");
const { toDom } = __require("src/vdom.ts");
const { parseDrawio } = __require("src/importers/drawio.ts");
const { convertToKaavandinho } = __require("src/importers/toKaavandinho.ts");
const { SHAPE_BUFFER_DISTANCE } = __require("src/avoidRouting.ts");
const { CORNER_MARGIN } = __require("src/ports.ts");
// Read directly from the actual live modules, never hand-copied, so this
// can never itself be the stale thing when diagnosing "is my fix actually
// loaded" (a real recurring problem testing the standalone file:// build,
// which browsers can cache surprisingly aggressively - see docs/STANDALONE.
// md). tools/build-bundle.js additionally logs a git commit stamp right
// before this, since that's genuinely build-specific and not something a
// runtime import can see.
console.log(`[Kaavando] routing constants: SHAPE_BUFFER_DISTANCE=${SHAPE_BUFFER_DISTANCE} CORNER_MARGIN=${CORNER_MARGIN}`);

// Logs whatever a loaded document's own `_debug` field says (an ad-hoc,
// author-set marker - see e.g. examples/aws-reference.kaavandinho.json -
// not a real Kaavandinho schema field, just a convention for telling loaded
// example fixtures apart during manual testing) plus the File object's own
// size/mtime, which needs no cooperation from the file's content at all and
// so can't itself go stale - both printed after every "Browse…" import so
// it's obvious which exact file version actually got loaded.
function logLoadedFile(file, data) {
  const stamp = file ? `${file.name} (${file.size}B, mtime ${new Date(file.lastModified).toISOString()})` : "(no file)";
  const debug = data && typeof data === "object" ? data._debug : undefined;
  console.log(`[Kaavando] loaded ${stamp}${debug ? ` _debug=${JSON.stringify(debug)}` : ""}`);
}

const host = document.querySelector("#diagram");
const error = document.querySelector("#error");
const toggle = document.querySelector("#grid-toggle");
const importFile = document.querySelector("#import-file");
const loadFile = document.querySelector("#load-file");
const importStatus = document.querySelector("#import-status");
const importDownload = document.querySelector("#import-download");
const tabLibavoid = document.querySelector("#tab-libavoid");
const tabElkFlat = document.querySelector("#tab-elk-flat");
const tabElkHierarchy = document.querySelector("#tab-elk-hierarchy");
const tabElkPartitioned = document.querySelector("#tab-elk-partitioned");
const elkTabs = [tabElkFlat, tabElkHierarchy, tabElkPartitioned].filter(Boolean);

const SOURCES = ["./diagram.kaavandinho.json", "./diagram.json"];

let currentData = null;
let engine = "libavoid"; // or "elk-flat" | "elk-hierarchy" | "elk-partitioned" - see docs/ROUTING.md
let renderGeneration = 0;

async function load() {
  for (const source of SOURCES) {
    const response = await fetch(source, { cache: "no-cache" });
    if (response.ok) {
      try { return await response.json(); } catch (cause) { throw new Error(`${source} is not valid JSON: ${cause.message}`); }
    }
  }
  throw new Error(`Could not load any of: ${SOURCES.join(", ")}`);
}

// The ELK comparison (src/elkLayout.js) only makes sense for a Kaavandinho
// v1 document - it re-lays-out the same elements/connections flat, ignoring
// areas, which the legacy v0 model doesn't have anyway.
async function renderData(data, engineChoice) {
  const isKaavandinho = data.language === "kaavandinho" || data.area != null;
  if (!isKaavandinho) {
    return { vnode: await renderDiagram(validateModel(data)), warnings: [], supportsElk: false };
  }
  const resolved = resolveDocument(data);
  if (engineChoice === "elk-flat") {
    return { vnode: await renderElkComparisonDiagram(resolved), warnings: resolved.warnings, supportsElk: true };
  }
  if (engineChoice === "elk-hierarchy") {
    return { vnode: await renderElkHierarchyComparisonDiagram(resolved), warnings: resolved.warnings, supportsElk: true };
  }
  if (engineChoice === "elk-partitioned") {
    return { vnode: await renderElkPartitionedComparisonDiagram(resolved), warnings: resolved.warnings, supportsElk: true };
  }
  return { vnode: await renderResolvedDiagram(resolved), warnings: resolved.warnings, supportsElk: true };
}

function show(vnode, warnings) {
  warnings.forEach(warning => console.warn(`Kaavandinho: ${warning}`));
  const svg = toDom(vnode);
  host.replaceChildren(svg);
  error.hidden = true;
  toggle.onchange = () => svg.classList.toggle("show-grid", toggle.checked);
  svg.classList.toggle("show-grid", toggle.checked);
}

function fail(message) {
  host.replaceChildren(); error.hidden = false;
  error.textContent = message;
}

function updateTabs(supportsElk) {
  if (!tabLibavoid) return;
  tabLibavoid.classList.toggle("active", engine === "libavoid");
  tabLibavoid.setAttribute("aria-selected", String(engine === "libavoid"));
  for (const tab of elkTabs) {
    const isThis = tab === tabElkFlat ? engine === "elk-flat" : tab === tabElkHierarchy ? engine === "elk-hierarchy" : engine === "elk-partitioned";
    tab.classList.toggle("active", isThis);
    tab.setAttribute("aria-selected", String(isThis));
    tab.disabled = !supportsElk;
  }
}

// Every render (initial load, a tab switch, a fresh import/file load) goes
// through here, tagged with a generation number. Two renders can be in
// flight at once - e.g. the initial demo fetch racing a file the user loads
// immediately after - and without this guard, whichever happens to finish
// last (often the libavoid path on its first, WASM-cold-start call) would
// silently clobber a newer result purely by timing, regardless of which the
// user actually asked to see last. Returns the render result so callers can
// build their own status message, or null if it was superseded or failed.
async function applyRender(data, engineChoice) {
  const myGeneration = ++renderGeneration;
  try {
    const result = await renderData(data, engineChoice);
    if (myGeneration !== renderGeneration) return null;
    show(result.vnode, result.warnings);
    updateTabs(result.supportsElk);
    return result;
  } catch (cause) {
    if (myGeneration !== renderGeneration) return null;
    fail(`Unable to render (engine: ${engineChoice}).\n${cause.message}`);
    return null;
  }
}

async function renderCurrent() {
  if (!currentData) return;
  await applyRender(currentData, engine);
}

tabLibavoid?.addEventListener("click", () => { engine = "libavoid"; renderCurrent(); });
tabElkFlat?.addEventListener("click", () => { if (!tabElkFlat.disabled) { engine = "elk-flat"; renderCurrent(); } });
tabElkHierarchy?.addEventListener("click", () => { if (!tabElkHierarchy.disabled) { engine = "elk-hierarchy"; renderCurrent(); } });
tabElkPartitioned?.addEventListener("click", () => { if (!tabElkPartitioned.disabled) { engine = "elk-partitioned"; renderCurrent(); } });

async function start() {
  // Opened via file:// (the standalone bundle's usual mode): fetch() of a
  // local file is blocked by the browser's CORS policy before it even
  // reaches our code, so skip straight to "use Import" instead of showing a
  // confusing network error for a load nothing actually asked for.
  if (location.protocol === "file:") {
    host.replaceChildren();
    host.innerHTML = '<p class="loading">Use "Import a draw.io / LeanIX export" above to load a diagram.</p>';
    return;
  }
  try {
    currentData = await load();
    await renderCurrent();
  } catch (cause) {
    fail(`Unable to render the architecture diagram.\n${cause.message}\n\nCheck diagram.json and reload the page.`);
  }
}

importFile?.addEventListener("change", async () => {
  const file = importFile.files?.[0];
  if (!file) return;
  importStatus.hidden = false;
  importStatus.className = "import-status";
  importStatus.textContent = `Parsing ${file.name}…`;
  importDownload.hidden = true;
  try {
    const xml = await file.text();
    const parsed = parseDrawio(xml, file.name);
    const { document: doc, warnings: importWarnings } = convertToKaavandinho(parsed, { title: file.name });
    currentData = doc;
    logLoadedFile(file, doc);
    engine = "libavoid";
    const result = await applyRender(currentData, engine);
    if (!result) return;

    const allWarnings = [...importWarnings, ...result.warnings];
    importStatus.textContent = `${parsed.counts.nodes} nodes, ${parsed.counts.edges} edges imported from ${file.name}.` +
      (allWarnings.length ? `\n${allWarnings.length} warning(s):\n- ${allWarnings.join("\n- ")}` : " No warnings.");
    if (allWarnings.length) importStatus.classList.add("warn");

    const blob = new Blob([JSON.stringify(doc, null, 2)], { type: "application/json" });
    importDownload.href = URL.createObjectURL(blob);
    importDownload.download = file.name.replace(/\.[^.]+$/, "") + ".kaavandinho.json";
    importDownload.hidden = false;
  } catch (cause) {
    importStatus.classList.add("error");
    importStatus.textContent = `Could not import ${file.name}: ${cause.message}`;
    fail(`Unable to render the imported diagram.\n${cause.message}`);
  }
});

loadFile?.addEventListener("change", async () => {
  const file = loadFile.files?.[0];
  if (!file) return;
  importStatus.hidden = false;
  importStatus.className = "import-status";
  importStatus.textContent = `Loading ${file.name}…`;
  importDownload.hidden = true;
  try {
    const text = await file.text();
    currentData = JSON.parse(text);
    logLoadedFile(file, currentData);
    engine = "libavoid";
    const result = await applyRender(currentData, engine);
    if (!result) return;
    importStatus.textContent = `Loaded ${file.name}.` + (result.warnings.length ? `\n${result.warnings.length} warning(s):\n- ${result.warnings.join("\n- ")}` : " No warnings.");
    if (result.warnings.length) importStatus.classList.add("warn");
  } catch (cause) {
    importStatus.classList.add("error");
    importStatus.textContent = `Could not load ${file.name}: ${cause.message}`;
    fail(`Unable to render ${file.name}.\n${cause.message}`);
  }
});

start();

  });
  __define("src/ports.ts", function (module) {
// Automatic connection anchoring (v1, replacing the earlier author-declared
// port model - see docs/SPEC.md's note on anchors and docs/ROADMAP.md's
// "Partitioned ELK experiment"). Kaavandinho no longer lets a document
// declare which side of a box, or which of several slots on a side, a
// connection attaches to - a connection just names two element/frame ids,
// and the renderer/router always picks a sensible attachment point on its
// own, deliberately mirroring how ELK's own edge model has no per-edge
// declared side either: `{ sources: [id], targets: [id] }` is all ELK ever
// takes, and it decides the rest.
//
// The chosen side is whichever of the box's four sides most directly faces
// the other endpoint (compare the vector between box centers against its
// dominant axis) - the same simple heuristic a person sketching an
// architecture diagram by hand would use without thinking about it.
                                        
                                               

function pickSide(fromBox      , toBox      )       {
  const dx = (toBox.x + toBox.width / 2) - (fromBox.x + fromBox.width / 2);
  const dy = (toBox.y + toBox.height / 2) - (fromBox.y + fromBox.height / 2);
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? "right" : "left";
  return dy >= 0 ? "bottom" : "top";
}

// How far a slid anchor is kept from a side's own corners, so it's never
// mistaken for a corner attachment - capped at a third of the side's length
// for small boxes, where a fixed px margin would otherwise leave no room to
// slide at all. Bigger than the renderer's actual corner radius (12px for
// `node`s, the largest kind uses - src/renderer.js's `drawElement`), not
// equal to it: libavoid's nudging (src/avoidRouting.js, enabled so unrelated
// overlapping connections stay visually distinguishable) can shift a
// connector's final attachment point by a couple of px from the exact pin
// position to make room for a neighbour, and a margin sized to only just
// clear the corner left nothing to absorb that - found by rendering a real
// diagram and measuring an arrow landing 10px from a corner whose radius is
// 12px, visibly clipping the curve instead of hitting the flat edge.
const CORNER_MARGIN = 20;

// Where along a box's given side (0 = its start corner, 1 = its end corner)
// a connection heading toward `otherBox` should attach - not always the
// midpoint (t=0.5): sliding the point toward whichever end faces `otherBox`
// removes the dogleg a fixed midpoint forces whenever the other endpoint
// sits well off to one side, the same shortcut a person sketching this by
// hand would take by eye. Falls back to the exact midpoint when there's no
// `otherBox` to aim at (e.g. a bare fixed point with nothing to align to).
function slideFraction(sideLength        , ownStart        , otherCenter        )         {
  const margin = Math.min(CORNER_MARGIN, sideLength / 3);
  const target = Math.min(Math.max(otherCenter, ownStart + margin), ownStart + sideLength - margin);
  return (target - ownStart) / sideLength;
}

// The point on a box's given side, `t` (0..1) of the way along it - t=0.5 is
// the midpoint `sidePoint` used to return unconditionally; see `autoAnchor`.
function sidePointAt(box      , side      , t        )        {
  switch (side) {
    case "top": return { x: box.x + box.width * t, y: box.y };
    case "bottom": return { x: box.x + box.width * t, y: box.y + box.height };
    case "left": return { x: box.x, y: box.y + box.height * t };
    case "right": return { x: box.x + box.width, y: box.y + box.height * t };
  }
}

// The midpoint of a box's given side, in absolute canvas px.
function sidePoint(box      , side      )        {
  return sidePointAt(box, side, 0.5);
}

                                                               

// The side, point and side-relative offset (`t`, 0..1) a connection should
// leave `fromBox` at, heading toward `toBox` - see `slideFraction` for why
// this isn't always the side's exact midpoint. `t` is exposed alongside
// `point` because avoidRouting.js's libavoid pins are addressed
// proportionally, not by absolute px.
function autoAnchor(fromBox      , toBox      )         {
  const side = pickSide(fromBox, toBox);
  const horizontal = side === "top" || side === "bottom";
  const t = horizontal
    ? slideFraction(fromBox.width, fromBox.x, toBox.x + toBox.width / 2)
    : slideFraction(fromBox.height, fromBox.y, toBox.y + toBox.height / 2);
  return { side, point: sidePointAt(fromBox, side, t), t };
}

    Object.assign(module.exports, { pickSide, sidePoint, autoAnchor, CORNER_MARGIN });
  });
  __define("src/avoidRouting.ts", function (module) {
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
// One pin per (element, side, t) slot, shared by every connection that
// lands on it, not one fresh pin per connection endpoint. `t` (src/ports.js's
// autoAnchor - a side-relative 0..1 offset, not always the midpoint: it
// slides toward whatever the connection is aiming at, to avoid a pointless
// dogleg down to a fixed midpoint) means two connections through the same
// side usually get distinct slots now, but can still coincide (aiming at
// roughly the same place). Found by testing against a real multi-connection
// diagram (examples/aws-reference.kaavandinho.json): when they do coincide,
// giving each its own ShapeConnectionPin at the identical position makes
// libavoid silently mishandle the second+ one - not a crash, but its
// connector gets routed as if unpinned, starting from the shape's
// bounding-box centre in a straight line through whatever obstacles happen
// to be in the way, which is exactly the "arrows cut through boxes" symptom
// this fixed. setExclusive(false) is what makes sharing one pin across
// several ConnRefs valid in the first place (ShapeConnectionPin defaults to
// exclusive - one connector only - which is what motivated the original,
// now-replaced "fresh pin every time" workaround).

                                               
                                        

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
                                             
                                                                     
                                                                   
                                                                        
                                                                 
                                                                          
                                                 
                                                                                                                             
                                                                       
                                                                                
                       
                                                              
                                                         
                             
                 
 
                          
                                             
                                                       
                                                                           
                  
                                                    
                                                     
                                               
                          
    
                                                                                  
                                                  
                                                                                
                                                                                                                                                                                         
                                                                                                                
                                                                                           
                                                         
                                                    
 
                                                                                               

const SIDE_DIR                       = { top: 1, right: 8, bottom: 2, left: 4 }; // Avoid::ConnDirFlag: Up=1 Down=2 Left=4 Right=8 (Y grows downward, like SVG)
const CONN_DIR_ALL = 15;

// Outward-facing unit normal for each side - same idea as src/router.js's
// `SIDE_DIRECTION`, kept as its own copy here since the two modules have no
// other reason to share code and a routing-direction vector is a tiny,
// stable thing to duplicate.
const SIDE_NORMAL                      = { top: { x: 0, y: -1 }, right: { x: 1, y: 0 }, bottom: { x: 0, y: 1 }, left: { x: -1, y: 0 } };
const DESTINATION_STUB_DISTANCE = 8; // px - matches src/router.js's STUB order of magnitude

                                                                                          

// A forced waypoint just outside `ref`'s box, straight out from its pin
// along its side's own normal - see the ConnRef construction below for why
// every destination needs this. `null` for a bare fixed point (corners,
// frame boundaries) which has no meaningful "outward" direction.
function destinationStub(ref               )               {
  const normal = ref.port ? SIDE_NORMAL[ref.port] : undefined;
  if (!normal || !ref.point) return null;
  return { x: ref.point.x + normal.x * DESTINATION_STUB_DISTANCE, y: ref.point.y + normal.y * DESTINATION_STUB_DISTANCE };
}

let avoidPromise                                     ;
function loadAvoid()                          {
  if (!avoidPromise) {
    avoidPromise = import("libavoid-js").then(mod => {
      const { AvoidLib } = mod                             ;
      return AvoidLib.load().then(() => AvoidLib.getInstance());
    });
  }
  return avoidPromise;
}

function proportionalOffset(side      , t        )        {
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
// it, examples/aws-reference.kaavandinho.json has a few tight spots
// (unrelated to any corridor - found to fail even with corridor widening
// disabled entirely) where libavoid's own routing becomes infeasible
// somewhere between 3.9 and 4 and it silently falls back to the same
// straight-through-everything failure mode. Swept in 0.1 steps against
// that real example to find the highest value that still produces zero
// obstacle crossings, then kept a small margin below it.
const SHAPE_BUFFER_DISTANCE = 3.5;

                                                                                                               
                                                                                                                                 

async function routeConnections({ connections, boxes, obstacleIds }                      )                                {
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

  const shapes = new Map                       ();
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
  const slotKeyFor = (ref               )         => `${ref.element}|${ref.port}|${(ref.t ?? 0.5).toFixed(3)}`;
  const sourceSlotKeys = new Set(connections.map(c => slotKeyFor(c.from)));

  // embind wrapper objects can be garbage-collected once nothing in JS
  // references them, which (per real-world testing against this exact
  // library) silently drops the pin's registration on the C++ side before
  // routing runs. Keeping every created pin referenced here until the
  // router is done avoids that.
  const keepAlivePins                            = [];
  const pinClassIdBySlot = new Map                (); // "element|side|t" -> classId
  let nextClassId = 1;

  function connEndFor(ref               )               {
    const shape = shapes.get(ref.element);
    const dir = ref.port ? SIDE_DIR[ref.port] : undefined;
    if (shape && dir) {
      const slotKey = slotKeyFor(ref);
      let classId = pinClassIdBySlot.get(slotKey);
      if (classId == null) {
        classId = nextClassId++;
        const { x, y } = proportionalOffset(ref.port , ref.t ?? 0.5);
        const pinDir = sourceSlotKeys.has(slotKey) ? dir : CONN_DIR_ALL;
        const pin = new Avoid.ShapeConnectionPin(shape, classId, x, y, true, 0, pinDir);
        pin.setExclusive(false); // several connections may share this exact port slot
        keepAlivePins.push(pin);
        pinClassIdBySlot.set(slotKey, classId);
      }
      return new Avoid.ConnEnd(shape, classId);
    }
    return new Avoid.ConnEnd(new Avoid.Point(ref.point .x, ref.point .y));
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

  const routes = new Map                 ();
  for (const { key, connRef } of connRefs) {
    const route = connRef.displayRoute();
    const points          = [];
    for (let i = 0; i < route.ps.size(); i++) { const p = route.ps.get(i); points.push({ x: p.x, y: p.y }); }
    routes.set(key, points);
  }
  router.delete();
  return routes;
}

    Object.assign(module.exports, { routeConnections, SHAPE_BUFFER_DISTANCE });
  });
  __define("src/importers/toKaavandinho.ts", function (module) {
// Converts the plain-data schema produced by parseDrawio() (src/importers/
// drawio.ts) into a Kaavandinho v1 document (see docs/SPEC.md, docs/IMPORT.md
// for the mapping rationale).
//
// The core problem: draw.io boxes have free pixel coordinates, but
// Kaavandinho areas require an explicit, non-overlapping grid (map + tracks)
// per SPEC's stability contract. This is solved level-by-level with
// coordinate compression: at each containment level, the direct children's
// edges are collected into column/row boundaries, and each child is snapped
// to the resulting grid cell span. A child whose bounds don't align to a
// clean rectangular span (overlap, or off-grid placement) is NOT forced into
// a lossy/broken area - it is demoted, together with all its own descendants,
// into a free-floating overlay layer positioned by absolute canvas
// coordinates (an extension of the badge-overlay mechanism to full elements).
// This guarantees every drawio node ends up somewhere in the output: either
// in the stable nested-area tree, or in the overlay layer, never dropped.
//
// This is explicitly NOT meant to reproduce the source diagram pixel-for-
// pixel - Kaavandinho's grid-based expressiveness trades a little visual
// fidelity for structural stability. See docs/IMPORT.md for known
// limitations (ports are single-slot per side, no width growth yet, etc).
//
// Row heights (not column widths - see docs/IMPORT.md) are grown to fit
// wrapped label text where the original pixel geometry would be too short:
// draw.io/LeanIX boxes are sized around *their own* word-wrapped rendering,
// which the source XML never records as explicit line breaks, so a label
// that took 3 lines in the original can otherwise need far more height than
// the original box had. `convertNode` therefore measures bottom-up (using
// the same wrap estimate the renderer itself will use, from
// ../textMetrics.ts, so the two never disagree) and returns each area's
// actual {width, height} alongside its definition; a parent grows the whole
// row a tall child sits in (never just that one cell, which would overlap
// the row below) and that growth cascades up through every ancestor, to the
// canvas itself if needed. Nothing here is a fixed, author-declared size to
// begin with (unlike a hand-authored diagram), so there is no stability
// contract being violated by growing it.
const { wrapLines } = __require("src/textMetrics.ts");
const MARGIN = 32;
const SNAP = 2; // px tolerance when merging near-equal edges / matching spans
const FONT_SIZE = 14; // matches renderer.js's default node label size
const LINE_HEIGHT = FONT_SIZE * 1.3;
const LABEL_H_PADDING = 16; // matches renderer.js's `b.width - 16` wrap width
const LABEL_V_PADDING = 16;

function round2(v        )         { return Math.round(v * 100) / 100; }

                                                                 
                                                

function bboxOf(nodes              )              {
  const withBounds = nodes.filter(n => n.bounds);
  if (!withBounds.length) return null;
  return {
    x0: Math.min(...withBounds.map(n => n.bounds .x)),
    y0: Math.min(...withBounds.map(n => n.bounds .y)),
    x1: Math.max(...withBounds.map(n => n.bounds .x + n.bounds .width)),
    y1: Math.max(...withBounds.map(n => n.bounds .y + n.bounds .height))
  };
}

                                                                                                           

function visualStyle(node            )                 {
  const v = node.visual || {};
  const style                 = {};
  if (v.fillColor && v.fillColor !== "none") style.fill = v.fillColor;
  if (v.strokeColor && v.strokeColor !== "none") style.stroke = v.strokeColor;
  if (v.fontColor && v.fontColor !== "none") style.labelColor = v.fontColor;
  if (v.dashed === "1" || v.dashed === true) style.dash = "6 4";
  return style;
}

function isDashed(node            )          {
  const d = node.style?.dashed;
  return d === "1" || d === true;
}

// draw.io's "text" cells (style contains `text` with no shape) are free
// annotation labels, drawn with no border or fill - classifyNode() in
// drawio.js already tells them apart from ordinary boxes/fact sheets.
// Kaavandinho's native `text` kind (see SPEC.md §4) models exactly this: a
// caption with no box at all, left-aligned by default.
function isAnnotationText(node            )          {
  return node.kind === "text";
}

function elementStyleFor(node            )                 {
  return visualStyle(node);
}

function elementKindFor(node            )                  {
  return isAnnotationText(node) ? "text" : "node";
}

// How tall a leaf box needs to be for its (possibly multi-line) label to
// fit at the width the renderer will actually wrap it to - see the
// module-level comment. Never shrinks below the original geometry.
function measureLeafHeight(node            )         {
  const bounds = node.bounds ;
  if (!node.label) return bounds.height;
  // Must match renderer.js's own maxWidth calc per kind, or the importer
  // could under- or over-estimate how many lines the render will wrap to.
  const hPadding = isAnnotationText(node) ? 4 : LABEL_H_PADDING;
  const availableWidth = Math.max(20, bounds.width - hPadding);
  const lines = wrapLines(node.label, FONT_SIZE, availableWidth);
  const needed = Math.ceil(lines.length * LINE_HEIGHT + LABEL_V_PADDING);
  return Math.max(bounds.height, needed);
}

                                                                 
                      
                    
                 
                  
                                             
                        
                                             
 

// Snaps a container's direct children onto a coordinate-compressed grid.
// Returns null when fewer than 2x2 distinct boundaries exist (nothing to
// grid at all). Children that don't align to a clean, non-overlapping
// rectangular span are returned in `demoted`, not placed in the map.
function buildGrid(origin       , children              )                    {
  const withBounds = children.filter(c => c.bounds);
  const demoted = children.filter(c => !c.bounds);
  if (withBounds.length < 1) return null;

  const local = (c            ) => ({
    x0: round2(c.bounds .x - origin.x), x1: round2(c.bounds .x + c.bounds .width - origin.x),
    y0: round2(c.bounds .y - origin.y), y1: round2(c.bounds .y + c.bounds .height - origin.y)
  });

  const dedupeMerge = (values          ) => {
    const sorted = [...new Set(values)].sort((a, b) => a - b);
    const out           = [];
    for (const v of sorted) if (!out.length || v - out[out.length - 1]  > SNAP) out.push(v);
    return out;
  };
  // Always include the container's own top-left corner (local 0) as a
  // boundary. Without this, a natural leading gap between a container's
  // edge and its first child - typically exactly the space a real diagram
  // reserves for the container's own title - collapses to zero, because
  // track layout always starts its cursor at the content origin.
  const xb = dedupeMerge([0, ...withBounds.flatMap(c => [local(c).x0, local(c).x1])]);
  const yb = dedupeMerge([0, ...withBounds.flatMap(c => [local(c).y0, local(c).y1])]);
  if (xb.length < 2 || yb.length < 2) return null;

  const findIdx = (arr          , v        ) => {
    let best = -1, bestDist = Infinity;
    arr.forEach((a, i) => { const d = Math.abs(a - v); if (d < bestDist) { bestDist = d; best = i; } });
    return bestDist <= SNAP ? best : -1;
  };

  const cols = xb.length - 1, rows = yb.length - 1;
  const occupied = Array.from({ length: rows }, () => new Array(cols).fill(false));
  const map             = Array.from({ length: rows }, () => new Array(cols).fill("."));
  const placed                                     = [];

  for (const c of withBounds) {
    const l = local(c);
    const c0 = findIdx(xb, l.x0), c1i = findIdx(xb, l.x1);
    const r0 = findIdx(yb, l.y0), r1i = findIdx(yb, l.y1);
    if (c0 === -1 || c1i === -1 || r0 === -1 || r1i === -1 || c1i <= c0 || r1i <= r0) { demoted.push(c); continue; }
    const c1 = c1i - 1, r1 = r1i - 1;
    let conflict = false;
    for (let r = r0; r <= r1 && !conflict; r++) for (let cc = c0; cc <= c1; cc++) if (occupied[r] [cc]) { conflict = true; break; }
    if (conflict) { demoted.push(c); continue; }
    for (let r = r0; r <= r1; r++) for (let cc = c0; cc <= c1; cc++) occupied[r] [cc] = true;
    placed.push({ node: c, span: { r0, r1, c0, c1 } });
  }

  const columns           = []; for (let i = 0; i < cols; i++) columns.push(Math.max(1, Math.round(xb[i + 1]  - xb[i] )));
  const rowsPx           = []; for (let i = 0; i < rows; i++) rowsPx.push(Math.max(1, Math.round(yb[i + 1]  - yb[i] )));

  return {
    columns, rows: rowsPx, map, placed, demoted,
    setMapName(span      , name        ) { for (let r = span.r0; r <= span.r1; r++) for (let cc = span.c0; cc <= span.c1; cc++) map[r] [cc] = name; }
  };
}

                                                  
                                                                                                   
                                                                                    

                                                          
                                 

function convertToKaavandinho(parsed              , options                 = {})                {
  const title = options.title || "Imported diagram";
  const nodesById = new Map(parsed.nodes.map(n => [n.id, n]));
  const childrenOf = (id               ) => parsed.nodes.filter(n => n.container === id);

  const warnings           = [];
  const usedIds = new Set        ();
  const idFor = new Map                ();
  const freeElements                   = [];

  function kIdFor(rawId        )         {
    const existing = idFor.get(rawId);
    if (existing != null) return existing;
    let candidate = String(rawId), i = 2;
    while (usedIds.has(candidate)) candidate = `${rawId}_${i++}`;
    usedIds.add(candidate);
    idFor.set(rawId, candidate);
    return candidate;
  }

  const roots = childrenOf(null);
  const rootBox = bboxOf(roots) || { x0: 0, y0: 0, x1: 800, y1: 600 };
  const toCanvas = (pt       )        => ({ x: pt.x - rootBox.x0 + MARGIN, y: pt.y - rootBox.y0 + MARGIN });

  function overlayElementFor(node            )                 {
    const abs = toCanvas({ x: node.bounds .x, y: node.bounds .y });
    return {
      id: kIdFor(node.id), kind: elementKindFor(node), label: node.label || undefined,
      box: { x: abs.x, y: abs.y, width: node.bounds .width, height: measureLeafHeight(node) },
      style: elementStyleFor(node)
    };
  }

  function demote(node            , reason        )       {
    if (!node.bounds) { warnings.push(`Node "${node.label || node.id}" (${node.id}) has no geometry and was skipped entirely`); return; }
    warnings.push(`Node "${node.label || node.id}" (${node.id}) placed as a free-floating overlay element: ${reason}`);
    freeElements.push(overlayElementFor(node));
    for (const child of childrenOf(node.id)) demote(child, "its parent was demoted");
  }

  function leafArea(node            )           {
    return {
      content: {
        layout: "grid", grid: { columns: 1, rows: 1, gap: 0, padding: 0 },
        elements: [{ id: kIdFor(node.id), kind: elementKindFor(node), label: node.label || undefined, position: { c: 0, r: 0, w: 1, h: 1 }, style: elementStyleFor(node) }]
      }
    };
  }

  function frameFor(node            )            {
    return {
      id: kIdFor(node.id), kind: isDashed(node) ? "outline" : "container", label: node.label || undefined,
      style: { titleBarHeight: 0, ...visualStyle(node) }
    };
  }

  // Returns { area, size: {width, height} }. `size` is this node's actual
  // footprint after any row growth below it - what a parent must reserve
  // for it, which may exceed the original drawio geometry.
  // node = {id, bounds} (bounds required for non-root); isRoot skips the
  // frame (the root area itself has no addressable frame of its own).
  function convertNode(node                           , isRoot = false)                    {
    const children = childrenOf(node.id);
    const emptyArea           = { content: { layout: "grid", grid: { columns: 1, rows: 1 } } };
    const rootSize       = { width: rootBox.x1 - rootBox.x0, height: rootBox.y1 - rootBox.y0 };

    if (!children.length) {
      if (isRoot) return { area: emptyArea, size: rootSize };
      const dnode = node              ;
      const height = measureLeafHeight(dnode);
      return { area: leafArea(dnode), size: { width: dnode.bounds .width, height } };
    }

    const dnode = node              ;
    const origin        = isRoot ? { x: rootBox.x0, y: rootBox.y0 } : { x: dnode.bounds .x, y: dnode.bounds .y };
    const grid = buildGrid(origin, children);
    if (!grid) {
      for (const c of children) demote(c, "siblings do not form a rectangular grid");
      if (isRoot) return { area: emptyArea, size: rootSize };
      const height = measureLeafHeight(dnode);
      return { area: leafArea(dnode), size: { width: dnode.bounds .width, height } };
    }

    const results = grid.placed.map(({ node: child, span }) => ({ child, span, converted: convertNode(child) }));
    for (const child of grid.demoted) demote(child, "overlaps a sibling or is off the compressed grid");

    const rowHeights = [...grid.rows];
    for (const { span, converted } of results) {
      if (span.r0 === span.r1) {
        rowHeights[span.r0] = Math.max(rowHeights[span.r0] , converted.size.height);
      } else {
        const currentSum = rowHeights.slice(span.r0, span.r1 + 1).reduce((a, b) => a + b, 0);
        if (converted.size.height > currentSum) rowHeights[span.r1] = rowHeights[span.r1]  + (converted.size.height - currentSum);
      }
    }

    const areas                           = {};
    for (const { child, span, converted } of results) {
      const name = kIdFor(child.id);
      areas[name] = converted.area;
      grid.setMapName(span, name);
    }

    return {
      area: {
        ...(isRoot ? {} : { frame: frameFor(dnode) }),
        padding: isRoot ? MARGIN : 0, gap: 0,
        columns: grid.columns, rows: rowHeights, map: grid.map, areas
      },
      size: {
        width: grid.columns.reduce((a, b) => a + b, 0),
        height: rowHeights.reduce((a, b) => a + b, 0)
      }
    };
  }

                                                                      

  function buildConnections()                  {
    const out                  = [];
    for (const edge of parsed.edges) {
      const fromId = edge.source.nodeId, toId = edge.target.nodeId;
      if (!fromId || !toId) { warnings.push(`Edge "${edge.id}" has a free-floating endpoint and was skipped`); continue; }
      if (!idFor.has(fromId) || !idFor.has(toId)) { warnings.push(`Edge "${edge.id}" references a node that was not converted and was skipped`); continue; }
      let from = nodesById.get(fromId) , to = nodesById.get(toId) ;
      const style                  = {};
      if (edge.direction === "backward") [from, to] = [to, from];
      if (edge.direction === "bidirectional") style.arrow = "both";
      if (edge.direction === "undirected" || edge.direction === "association") style.arrow = "none";
      if (edge.lineStyle === "dashed") style.dash = "6 4";
      const connection                = {
        id: `${edge.id}_conn`,
        from: { element: idFor.get(from.id)  },
        to: { element: idFor.get(to.id)  }
      };
      if (Object.keys(style).length) connection.style = style;
      if (edge.labels.length) connection.label = edge.labels.join(" / ");
      out.push(connection);
    }
    return out;
  }

  const { area, size } = convertNode({ id: null }, true);
  const connections = buildConnections();

  const canvas = {
    width: Math.max(1, Math.ceil(rootBox.x1 - rootBox.x0), Math.ceil(size.width)) + MARGIN * 2,
    height: Math.max(1, Math.ceil(rootBox.y1 - rootBox.y0), Math.ceil(size.height)) + MARGIN * 2
  };

  const document                      = {
    language: "kaavandinho", version: 1, title,
    canvas, overflow: "warn", area, connections,
    overlays: freeElements.length ? [{ id: "imported-overlay", elements: freeElements }] : []
  };

  return { document, warnings };
}

    Object.assign(module.exports, { convertToKaavandinho });
  });
  __define("src/textMetrics.ts", function (module) {
// Shared between renderer.js (which wraps a label to a box's width when
// drawing) and importers/toKaavandinho.js (which needs to know, ahead of
// rendering, how many lines a label will wrap to in order to size a box
// tall enough for them). The two must agree, or the importer would size
// boxes for a wrap the renderer doesn't actually produce.
//
// There are no real font metrics available here - this runs in Node (CLI)
// as well as the browser, with no canvas/DOM to measure text width against.
// This average-glyph-width approximation is only precise enough to decide
// where to wrap/how many lines result, not to lay out pixel-perfect lines.
const AVG_CHAR_WIDTH = 0.58;

function wrapLines(label                   , fontSize        , maxWidth                           )           {
  const paragraphs = Array.isArray(label) ? label : String(label).split("\n");
  if (!maxWidth || maxWidth <= 0) return paragraphs;
  const maxChars = Math.max(1, Math.floor(maxWidth / (fontSize * AVG_CHAR_WIDTH)));
  const out = [];
  for (const paragraph of paragraphs) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    if (!words.length) { out.push(""); continue; }
    let line = "";
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (candidate.length > maxChars && line) { out.push(line); line = word; }
      else line = candidate;
    }
    out.push(line);
  }
  return out;
}

    Object.assign(module.exports, { wrapLines, AVG_CHAR_WIDTH });
  });
  __define("src/importers/drawio.ts", function (module) {
// Parser for draw.io / mxGraph XML exports (and LeanIX's free-draw export,
// which is the same format plus <object factSheetType=...> wrappers). Ported
// from the standalone Python tool at VR-Suunta/leanix-parser/leanix_parser.py
// - see that tool's README for the rationale behind each heuristic. Only
// uncompressed XML is supported (an <mxfile><diagram> whose body is a
// base64+deflate blob is not decoded).
const { parseXml, findAll, findChild, decodeEntities } = __require("src/importers/xml.ts");
const _BLOCK_BREAK = /<\s*br\s*\/?\s*>|<\/\s*(?:div|p|li|tr)\s*>/gi;
const _TAGS = /<[^>]+>/g;
const _WS = /[ \t ]+/g;

function htmlToText(value                    )         {
  if (!value) return "";
  let text = value.replace(_BLOCK_BREAK, "\n");
  text = text.replace(_TAGS, "");
  text = decodeEntities(text);
  text = text.replace(_WS, " ");
  return text.split("\n").map(s => s.trim()).filter(Boolean).join("\n");
}

                                       
                                                  

function parseStyle(style                    )           {
  const result           = {};
  for (const token of String(style || "").split(";")) {
    const t = token.trim();
    if (!t) continue;
    const idx = t.indexOf("=");
    if (idx === -1) result[t] = true;
    else result[t.slice(0, idx)] = t.slice(idx + 1);
  }
  return result;
}

const _NO_ARROW = new Set            (["none", ""]);
const _ER_CARDINALITY                         = {
  ERone: "1", ERmandOne: "1", ERzeroToOne: "0..1",
  ERmany: "N", ERoneToMany: "1..N", ERzeroToMany: "0..N"
};

                                                                                                    

function edgeDirection(startArrow                        , endArrow                        )                {
  const kind = (name                        , fallback                  )                          => {
    if (name == null) return fallback;
    if (_NO_ARROW.has(name)) return "none";
    if (typeof name === "string" && _ER_CARDINALITY[name]) return "er";
    return "arrow";
  };
  const start = kind(startArrow, "none");
  const end = kind(endArrow, "arrow");
  if ((start === "er" || end === "er") && start !== "arrow" && end !== "arrow") return "association";
  if (start === "arrow" && end === "arrow") return "bidirectional";
  if (end === "arrow") return "forward";
  if (start === "arrow") return "backward";
  return "undirected";
}

const ROOT_IDS = new Set(["0", "1"]);

function iterCells(root            )                                    {
  const wrapped = new Set            ();
  const out                                    = [];
  for (const tag of ["object", "UserObject"]) {
    for (const el of findAll(root, tag)) {
      const cell = findChild(el, "mxCell");
      if (cell) { wrapped.add(cell); out.push([cell, el]); }
    }
  }
  for (const cell of findAll(root, "mxCell")) {
    if (!wrapped.has(cell)) out.push([cell, null]);
  }
  return out;
}

function num(v                    , fallback = 0)         {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

                                               
                                                                       

                                                                                                                                            

function geometryOf(cell            )            {
  const g = findChild(cell, "mxGeometry");
  if (!g) return { geometry: null, relative: false, waypoints: [], sourcePoint: null, targetPoint: null };
  const geometry = { x: num(g.attrs.x), y: num(g.attrs.y), width: num(g.attrs.width), height: num(g.attrs.height) };
  const relative = g.attrs.relative === "1";
  const waypoints          = [];
  let sourcePoint               = null, targetPoint               = null;
  for (const child of g.children || []) {
    if ("tag" in child && child.tag === "Array" && child.attrs.as === "points") {
      for (const pt of child.children || []) {
        if ("tag" in pt && pt.tag === "mxPoint") waypoints.push({ x: num(pt.attrs.x), y: num(pt.attrs.y) });
      }
    } else if ("tag" in child && child.tag === "mxPoint") {
      const p = { x: num(child.attrs.x), y: num(child.attrs.y) };
      if (child.attrs.as === "sourcePoint") sourcePoint = p;
      else if (child.attrs.as === "targetPoint") targetPoint = p;
    }
  }
  return { geometry, relative, waypoints, sourcePoint, targetPoint };
}

                      
             
                             
                    
                  
                
                  
                          
                    
                     
                            
                            
                             
                             
                                         
                         
                            
 

                         
                                 
                                 
                                          
 

function parseDiagram(xmlText        )                {
  const root = parseXml(xmlText);
  const model = root.tag === "mxGraphModel" ? root : findAll(root, "mxGraphModel")[0];
  if (!model) throw new Error("No mxGraphModel element found");

  const raw = new Map                    ();
  for (const [cell, wrapper] of iterCells(model)) {
    const cid = cell.attrs.id || wrapper?.attrs.id;
    if (!cid || ROOT_IDS.has(cid)) continue;
    const { geometry, relative, waypoints, sourcePoint, targetPoint } = geometryOf(cell);
    let value = cell.attrs.value;
    if (!value && wrapper) value = wrapper.attrs.label;
    raw.set(cid, {
      id: cid,
      parent: cell.attrs.parent,
      isVertex: cell.attrs.vertex === "1",
      isEdge: cell.attrs.edge === "1",
      label: htmlToText(value),
      style: parseStyle(cell.attrs.style),
      geometry, relative, waypoints, sourcePoint, targetPoint,
      source: cell.attrs.source,
      target: cell.attrs.target,
      wrapper: wrapper ? wrapper.attrs : null
    });
  }

  function absoluteBounds(rec            )                {
    if (!rec.geometry || rec.relative) return null;
    let x = rec.geometry.x, y = rec.geometry.y;
    let pid = rec.parent;
    const seen = new Set        ();
    while (pid && !ROOT_IDS.has(pid) && !seen.has(pid)) {
      seen.add(pid);
      const parent = raw.get(pid);
      if (!parent || !parent.geometry) break;
      x += parent.geometry.x; y += parent.geometry.y;
      pid = parent.parent;
    }
    return { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100, width: rec.geometry.width, height: rec.geometry.height };
  }
  for (const rec of raw.values()) rec.bounds = absoluteBounds(rec);

  const nodes = new Map                    (), edges = new Map                    (), edgeChildren = new Map                      ();
  for (const [cid, rec] of raw) {
    if (rec.isEdge) edges.set(cid, rec);
    else if (rec.isVertex) {
      const parent = rec.parent;
      const parentRec = parent ? raw.get(parent) : undefined;
      if (parent && parentRec && parentRec.isEdge) {
        if (!edgeChildren.has(parent)) edgeChildren.set(parent, []);
        edgeChildren.get(parent) .push(rec);
      } else nodes.set(cid, rec);
    }
  }

  function contains(outer        , inner        , margin = 1)          {
    return outer.x - margin <= inner.x && outer.y - margin <= inner.y &&
      outer.x + outer.width + margin >= inner.x + inner.width &&
      outer.y + outer.height + margin >= inner.y + inner.height;
  }
  for (const [cid, rec] of nodes) {
    if (rec.parent && !ROOT_IDS.has(rec.parent) && nodes.has(rec.parent)) { rec.container = rec.parent; continue; }
    rec.container = null;
    const b = rec.bounds;
    if (!b) continue;
    let best                = null, bestArea                = null;
    for (const [oid, other] of nodes) {
      if (oid === cid || !other.bounds) continue;
      const ob = other.bounds;
      const area = ob.width * ob.height;
      if (area <= b.width * b.height) continue;
      if (contains(ob, b) && (bestArea == null || area < bestArea)) { best = oid; bestArea = area; }
    }
    rec.container = best;
  }

  return { nodes, edges, edgeChildren };
}

function classifyNode(rec            )         {
  const wrapper = rec.wrapper || {};
  if (wrapper.type === "factSheet") return "factSheet";
  if (rec.style.shape) return String(rec.style.shape);
  if (rec.style.text) return "text";
  return "box";
}

const idSortKey = (cid        )                            => /^\d+$/.test(cid) ? [0, Number(cid)] : [1, cid];

                                                                           
                                                                                                                              

                             
             
               
                
                        
                           
                     
                  
                           
                
                       
 

function nodeToJson(rec            , childrenIds                  )             {
  const wrapper = rec.wrapper || {};
  const out             = {
    id: rec.id,
    kind: classifyNode(rec),
    label: rec.label,
    bounds: rec.bounds ?? null,
    container: rec.container ?? null,
    children: [...childrenIds].sort((a, b) => a < b ? -1 : a > b ? 1 : 0),
    style: rec.style
  };
  if (wrapper.factSheetType) out.factSheet = { type: wrapper.factSheetType, id: wrapper.factSheetId, label: wrapper.label };
  if (wrapper.link) out.link = wrapper.link;
  const visual              = {};
  for (const key of ["fillColor", "strokeColor", "fontColor", "dashed"]         ) {
    const v = rec.style[key];
    if (v != null) visual[key] = v;
  }
  if (Object.keys(visual).length) out.visual = visual;
  return out;
}

                                                                 

function arrowInfo(name                        )                   {
  if (name == null) return null;
  if (_NO_ARROW.has(name)) return { type: "none" };
  const info            = { type: typeof name === "string" ? name : String(name) };
  if (typeof name === "string" && _ER_CARDINALITY[name]) info.cardinality = _ER_CARDINALITY[name];
  return info;
}

                                                                                             

                             
             
                       
                       
                           
                   
                                               
                                                     
                       
                      
 

function edgeToJson(rec            , labels              , nodes                         )             {
  const style = rec.style;
  const startArrow = style.startArrow, endArrow = style.endArrow;
  const direction = edgeDirection(startArrow, endArrow);

  const endpoint = (nodeId                    , freePoint              )               => {
    if (nodeId && nodes.has(nodeId)) return { nodeId, label: nodes.get(nodeId) .label };
    if (nodeId) return { nodeId, label: null };
    if (freePoint) return { nodeId: null, point: freePoint };
    return { nodeId: null };
  };

  const labelTexts = [rec.label, ...labels.map(l => l.label)].filter(Boolean);
  const startInfo = arrowInfo(startArrow);
  const endInfo = arrowInfo(endArrow) || { type: "classic(default)" };
  const out             = {
    id: rec.id,
    source: endpoint(rec.source, rec.sourcePoint),
    target: endpoint(rec.target, rec.targetPoint),
    direction,
    labels: labelTexts,
    arrows: { start: startInfo || { type: "none" }, end: endInfo }
  };
  if (startInfo?.cardinality || endInfo.cardinality) {
    out.cardinality = { source: startInfo?.cardinality, target: endInfo.cardinality };
  }
  if (style.dashed === "1" || style.dashed === true) out.lineStyle = "dashed";
  if (rec.waypoints.length) out.waypoints = rec.waypoints;
  return out;
}

                                                                                          

                               
                 
                 
                                           
                      
                      
                              
 

// Parses a draw.io / mxGraph XML document (string) into a plain-data schema:
// nodes[] (boxes with absolute bounds + containment), edges[] (source/target,
// direction, labels), hierarchy (nested id/label tree). See README for the
// full schema description.
function parseDrawio(xmlText        , source = "")               {
  const { nodes, edges, edgeChildren } = parseDiagram(xmlText);

  const nodeChildren = new Map                  ();
  for (const [cid, rec] of nodes) if (rec.container) {
    if (!nodeChildren.has(rec.container)) nodeChildren.set(rec.container, []);
    nodeChildren.get(rec.container) .push(cid);
  }

  const nodeList = [...nodes.entries()].sort((a, b) => {
    const ka = idSortKey(a[0]), kb = idSortKey(b[0]);
    return ka[0] - kb[0] || (ka[1] < kb[1] ? -1 : ka[1] > kb[1] ? 1 : 0);
  }).map(([cid, rec]) => nodeToJson(rec, nodeChildren.get(cid) || []));

  const edgeList = [...edges.entries()].sort((a, b) => {
    const ka = idSortKey(a[0]), kb = idSortKey(b[0]);
    return ka[0] - kb[0] || (ka[1] < kb[1] ? -1 : ka[1] > kb[1] ? 1 : 0);
  }).map(([cid, rec]) => edgeToJson(rec, edgeChildren.get(cid) || [], nodes));

  const roots = nodeList.filter(n => !n.container).map(n => n.id);
  const byId = new Map(nodeList.map(n => [n.id, n]));
  const tree = (cid        )                 => {
    const rec = byId.get(cid) ;
    const entry                 = { id: cid, label: rec.label };
    const kids = (nodeChildren.get(cid) || []).slice().sort();
    if (kids.length) entry.children = kids.map(tree);
    return entry;
  };

  return {
    source,
    format: "drawio/mxGraphModel",
    counts: { nodes: nodeList.length, edges: edgeList.length },
    nodes: nodeList,
    edges: edgeList,
    hierarchy: roots.map(tree)
  };
}

    Object.assign(module.exports, { htmlToText, parseStyle, edgeDirection, parseDrawio });
  });
  __define("src/importers/xml.ts", function (module) {
// Minimal, dependency-free, isomorphic XML parser. Sufficient for
// uncompressed mxGraph/draw.io documents (elements, attributes, text
// content, self-closing tags, comments, CDATA, the XML declaration). Not a
// general XML parser: no DTD, no namespaces, no external entities.
const ENTITIES                         = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

                                         
                                                                                               
                                           

function decodeEntities(s        )         {
  return String(s).replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (m, body        ) => {
    if (body[0] === "#") {
      const code = body[1] === "x" || body[1] === "X" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[body] ?? m;
  });
}

function parseXml(source        )             {
  let i = 0;
  const n = source.length;
  const ws = (c                    ) => c === " " || c === "\t" || c === "\n" || c === "\r";

  function skipMisc()       {
    for (;;) {
      while (i < n && ws(source[i])) i++;
      if (source.startsWith("<?", i)) { i = source.indexOf("?>", i) + 2; continue; }
      if (source.startsWith("<!--", i)) { i = source.indexOf("-->", i) + 3; continue; }
      if (source.startsWith("<!DOCTYPE", i)) { i = source.indexOf(">", i) + 1; continue; }
      break;
    }
  }

  function parseAttrs()                         {
    const attrs                         = {};
    for (;;) {
      while (i < n && ws(source[i])) i++;
      if (source[i] === ">" || source.startsWith("/>", i) || i >= n) break;
      const m = /^[^\s=/>]+/.exec(source.slice(i));
      if (!m) break;
      const name = m[0];
      i += name.length;
      while (i < n && ws(source[i])) i++;
      let value = "";
      if (source[i] === "=") {
        i++;
        while (i < n && ws(source[i])) i++;
        const quote = source[i];
        if (quote === '"' || quote === "'") {
          i++;
          const end = source.indexOf(quote, i);
          value = decodeEntities(source.slice(i, end));
          i = end + 1;
        }
      }
      attrs[name] = value;
    }
    return attrs;
  }

  function parseElement()             {
    i++; // consume "<"
    const m = /^[^\s/>]+/.exec(source.slice(i));
    const tag = m [0];
    i += tag.length;
    const attrs = parseAttrs();
    if (source.startsWith("/>", i)) {
      i += 2;
      return { tag, attrs, children: [] };
    }
    if (source[i] !== ">") throw new Error(`Malformed tag <${tag}> at offset ${i}`);
    i++;
    const children            = [];
    for (;;) {
      if (i >= n) throw new Error(`Unclosed tag <${tag}>`);
      if (source.startsWith("</", i)) { i = source.indexOf(">", i) + 1; break; }
      if (source.startsWith("<!--", i)) { i = source.indexOf("-->", i) + 3; continue; }
      if (source.startsWith("<![CDATA[", i)) {
        const end = source.indexOf("]]>", i);
        children.push({ text: source.slice(i + 9, end) });
        i = end + 3;
        continue;
      }
      if (source[i] === "<") { children.push(parseElement()); continue; }
      const end = source.indexOf("<", i);
      const raw = end === -1 ? source.slice(i) : source.slice(i, end);
      i = end === -1 ? n : end;
      if (raw.trim()) children.push({ text: decodeEntities(raw) });
    }
    return { tag, attrs, children };
  }

  skipMisc();
  if (source[i] !== "<") throw new Error("No root element found");
  return parseElement();
}

function findAll(node            , tag        )               {
  const out               = [];
  (function walk(el            ) {
    for (const c of el.children || []) {
      if ("tag" in c && c.tag === tag) out.push(c);
      if ("tag" in c) walk(c);
    }
  })(node);
  return out;
}

function findChild(node            , tag        )                    {
  return (node.children || []).find((c)                  => "tag" in c && c.tag === tag) || null;
}

    Object.assign(module.exports, { decodeEntities, parseXml, findAll, findChild });
  });
  __define("src/vdom.ts", function (module) {
// Minimal isomorphic SVG vnode tree: the display-list layer described in
// docs/SPEC.md §9. The renderer builds plain {tag, attrs, children} objects
// here; serialize() turns them into an XML string (Node/CLI), toDom() turns
// them into real SVG DOM nodes (browser). Neither the renderer nor this
// module touches `document` directly except inside toDom's own recursion.
//
// `MinimalDocument`/`MinimalNode` are a deliberately small duck-typed
// shape, not the real DOM lib.Document/Node/Element types - this module
// runs in Node (CLI, no DOM at all) as well as the browser, and adding
// "dom" to tsconfig.json's `lib` just for this one file's toDom() would
// pull real DOM globals into every other file in the project too.
                                                                                           
                                       
                                   

                                                                           
                                                                                                                                       
                           
                                            
                                                           
 

const NS = "http://www.w3.org/2000/svg";
const VOID_TAGS = new Set(["path", "line", "rect", "use", "circle"]);

function h(tag        , attrs                          = {}, children                                                 = [])        {
  const list = Array.isArray(children) ? children : [children];
  return { tag, attrs, children: list.filter((c)              => Boolean(c)) };
}

function text(value         )        {
  return { text: String(value) };
}

function isText(node        )                {
  return (node         ).text != null;
}

function serialize(node        )         {
  if (isText(node)) return escapeText(node.text);
  const attrs = Object.entries(node.attrs || {})
    .filter(([, value]) => value != null)
    .map(([key, value]) => ` ${key}="${escapeAttr(value)}"`)
    .join("");
  const children = (node.children || []).map(serialize).join("");
  if (!children && VOID_TAGS.has(node.tag)) return `<${node.tag}${attrs}/>`;
  return `<${node.tag}${attrs}>${children}</${node.tag}>`;
}

function toDom(node        , doc                  = (globalThis                                            ).document)              {
  if (isText(node)) return doc.createTextNode(node.text);
  const el = doc.createElementNS(NS, node.tag);
  Object.entries(node.attrs || {}).forEach(([key, value]) => { if (value != null) el.setAttribute(key, String(value)); });
  (node.children || []).forEach(child => el.appendChild(toDom(child, doc)));
  return el;
}

const escapeAttr = (value         )         => String(value).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const escapeText = (value         )         => String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

    Object.assign(module.exports, { h, text, serialize, toDom });
  });
  __define("src/renderer.ts", function (module) {
const { createLayout } = __require("src/layout.ts");
const { orthogonalPath, round } = __require("src/router.ts");
const { autoAnchor } = __require("src/ports.ts");
const { h, text } = __require("src/vdom.ts");
const { wrapLines } = __require("src/textMetrics.ts");
const { routeConnections } = __require("src/avoidRouting.ts");
const { layoutWithElk, layoutWithElkHierarchy, layoutWithElkPartitions } = __require("src/elkLayout.ts");
const { computeBridges, pathWithBridges } = __require("src/crossings.ts");
const { widenCorridors, assignCorridorTracks } = __require("src/corridors.ts");
const BRIDGE_RADIUS = 6;

                                     

const style = (value         , fallback         )          => value == null ? fallback : value;

// Picks a readable label color against an arbitrary box fill (e.g. a custom
// color carried over from an imported diagram) when the author hasn't set
// style.labelColor explicitly. The built-in default colors are light,
// tuned for this app's dark card fills; a light custom fill needs a dark
// label instead, or the two blend together. Unparseable/keyword fills
// (`"none"`, a CSS name) fall back to the light default, matching prior
// behavior for every fill this renderer set itself before this existed.
                                                 

function parseHexColor(value         )             {
  const m = typeof value === "string" && /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.exec(value.trim());
  if (!m) return null;
  const hex = m[1] .length === 3 ? m[1] .split("").map(c => c + c).join("") : m[1] ;
  const n = parseInt(hex, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function contrastingLabelColor(fill         , lightDefault        , darkOnLight        )         {
  const rgb = parseHexColor(fill);
  if (!rgb) return lightDefault;
  const luminance = (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255;
  return luminance > 0.6 ? darkOnLight : lightDefault;
}

// refX/refY MUST equal the triangle's own tip coordinates (not "close to
// the tip"). orient="auto" rotates the marker around (refX, refY), so
// pinning that point to the tip guarantees the visible tip lands exactly on
// the path's anchor coordinate regardless of stroke-width or rotation —
// arrow-end's tip is (9, 4.5); arrow-start's tip is (0, 4.5). An earlier
// version used refX=8/refX=1 (1 unit off), which — combined with
// markerUnits="strokeWidth" — visibly sank the tip by 1×stroke-width past
// the anchor, growing with any per-connection strokeWidth override.
const MARKERS = h("defs", {}, [
  h("marker", { id: "arrow-end", markerWidth: 9, markerHeight: 9, refX: 9, refY: 4.5, orient: "auto", markerUnits: "strokeWidth" }, [
    h("path", { d: "M0,0 L9,4.5 L0,9 z", fill: "context-stroke" })
  ]),
  h("marker", { id: "arrow-start", markerWidth: 9, markerHeight: 9, refX: 0, refY: 4.5, orient: "auto-start-reverse", markerUnits: "strokeWidth" }, [
    h("path", { d: "M9,0 L0,4.5 L9,9 z", fill: "context-stroke" })
  ])
]);

// Any of model.ts's Connection or areas.ts's DocConnection - both are
// "author-declared, permissive-index-signature" document shapes, and this
// module only ever reads `.from`/`.to`/`.style`/`.label`/`.waypoints` off
// either, never anything kind-specific.
                                                                                                                                                                

// model.ts's RawLayer only declares `elements` (permissive fields like id/
// opacity/zIndex aren't part of its validated shape, but this renderer
// still reads them from the author-provided document).
                                                                       

                                
                       
                               
                        
                           
                         
                     
 

async function renderDiagram(model       )                 {
  const layout = createLayout(model);
  const { boxes } = layout.resolveBoxes(model.elements, model.elementMap);

  const layers = [...model.layers ].sort((a, b) => ((a             ).zIndex || 0) - ((b             ).zIndex || 0)).map(layer =>
    h("g", { "data-layer": (layer             ).id || "", opacity: (layer             ).opacity }, (layer.elements || []).map(element => drawElement(element                              , boxes, layout)))
  );

  const descriptors                         = model.connections.map((connection, index) => {
    const fromBox = boxes.get(connection.from.element) , toBox = boxes.get(connection.to.element) ;
    const from = autoAnchor(fromBox, toBox), to = autoAnchor(toBox, fromBox);
    const cellWaypoints = ((connection                    ).waypoints                                                     ) || [];
    return {
      key: (connection                    ).id                    ?? index, connection: connection                    ,
      from: { element: connection.from.element, port: from.side, point: from.point, t: from.t },
      to: { element: connection.to.element, port: to.side, point: to.point, t: to.t },
      waypoints: cellWaypoints.map(layout.point)
    };
  });
  const routes = await tryRouteConnections(descriptors, boxes, new Set(boxes.keys()));

  const connections = h("g", { "data-layer": "connections" }, drawRoutedConnections(descriptors.map(d => ({
    connection: d.connection, key: d.key, start: d.from.point , end: d.to.point , waypoints: d.waypoints,
    routedPoints: routes?.get(String(d.key)), fromSide: d.from.port, toSide: d.to.port
  }))));

  return h("svg", { viewBox: `0 0 ${model.canvas.width} ${model.canvas.height}`, role: "img", "aria-label": model.title || "Architecture diagram" }, [
    MARKERS,
    drawGrid(model, layout),
    ...layers,
    connections
  ]);
}

// Renders a Kaavandinho v1 document resolved by areas.js. Overlay badge
// offsets and connection waypoints are canvas px in v1 (see SPEC §6).
async function renderResolvedDiagram(rawResolved                  )                 {
  // Widens the gap between two sibling areas when several connections need
  // to share it as a corridor - see src/corridors.ts and docs/ROUTING.md's
  // "Corridor widening". A no-op (same object back) for the common case of
  // no crowded corridors, so most diagrams are entirely unaffected; canvas
  // size only ever grows, and only when it actually needs to.
  const resolved = widenCorridors(rawResolved);
  const boxes = new Map(resolved.boxes);
  const frameIds = new Set(resolved.frames.map(f => f.id));
  const areas = h("g", { "data-layer": "areas" }, resolved.frames.map(frame => {
    boxes.set(frame.id, frame.box);
    return drawElement(frame                              , boxes, null);
  }));

  const content = h("g", { "data-layer": "content" }, resolved.elements.map(element => drawElement(element                              , boxes, null)));

  const badgeIds = new Set(resolved.overlays.flatMap(o => o.elements || []).filter(el => el.kind === "badge").map(el => el.id ));
  // Frames are visual boundaries, never routing obstacles (see
  // src/avoidRouting.ts); badges are small reference tags that often sit
  // deliberately on top of their target, so they're excluded too.
  const obstacleIds = new Set([...boxes.keys()].filter(id => !frameIds.has(id) && !badgeIds.has(id)));

  // Spreads connections that share one (already widened) corridor across
  // distinct tracks within it - see src/corridors.ts's assignCorridorTracks.
  const trackCheckpoints = assignCorridorTracks(resolved);
  const descriptors                         = resolved.connections.map((connection, index) => {
    const fromBox = boxes.get(connection.from .element) , toBox = boxes.get(connection.to .element) ;
    const from = autoAnchor(fromBox, toBox), to = autoAnchor(toBox, fromBox);
    const key = connection.id ?? index;
    const checkpoint = trackCheckpoints.get(key);
    return {
      key, connection, checkpoints: checkpoint ? [checkpoint] : undefined,
      from: { element: connection.from .element, port: from.side, point: from.point, t: from.t },
      to: { element: connection.to .element, port: to.side, point: to.point, t: to.t },
      waypoints: connection.waypoints || []
    };
  });
  const routes = await tryRouteConnections(descriptors, boxes, obstacleIds);

  const connections = h("g", { "data-layer": "connections" }, drawRoutedConnections(descriptors.map(d => ({
    connection: d.connection, key: d.key, start: d.from.point , end: d.to.point , waypoints: d.waypoints,
    routedPoints: routes?.get(String(d.key)), fromSide: d.from.port, toSide: d.to.port
  }))));

  const overlays = resolved.overlays.map(overlay =>
    h("g", { "data-layer": overlay.id || "overlay", opacity: (overlay                         ).opacity }, (overlay.elements || []).map(el => drawElement(el                              , boxes, null)))
  );

  return h("svg", { viewBox: `0 0 ${resolved.canvas.width} ${resolved.canvas.height}`, role: "img", "aria-label": resolved.title || "Architecture diagram" }, [
    MARKERS, areas, content, connections, ...overlays
  ]);
}

// A full alternative rendering of a resolved Kaavandinho document using
// elkjs for BOTH node placement and edge routing (see src/elkLayout.js),
// ignoring the areas/frames entirely - a flat auto-layout comparison, not a
// "same layout, different router" one. Exists purely so the tradeoff
// documented in docs/ROUTING.md (why libavoid, not ELK) can be seen
// directly, side by side with renderResolvedDiagram's output, in the
// browser demo's comparison tab.
async function renderElkComparisonDiagram(resolved                  )                 {
  const realElements                                       = [
    ...resolved.elements,
    ...resolved.overlays.flatMap(o => o.elements || []).filter(el => el.kind !== "badge")
  ];
  const elementDefs = new Map(realElements.map(el => [el.id , el]));
  const elements                 = realElements.map(el => ({ id: el.id , box: resolved.boxes.get(el.id )  }));
  const connectionDefs = resolved.connections.map((connection, index) => ({ key: connection.id ?? index, connection }));
  const connections = connectionDefs.map(d => ({ key: d.key, from: d.connection.from .element, to: d.connection.to .element }));

  const { boxes, routes, canvas } = await layoutWithElk({ elements, connections });

  const content = h("g", { "data-layer": "content" }, [...boxes.keys()].map(id => drawElement(elementDefs.get(id)                              , boxes, null)));
  const connectionsGroup = h("g", { "data-layer": "connections" }, drawRoutedConnections(
    connectionDefs
      .map(d => ({ d, points: routes.get(String(d.key)) || [] }))
      .filter(({ points }) => points.length >= 2)
      .map(({ d, points }) => ({ connection: d.connection                    , key: d.key, start: points[0] , end: points.at(-1) , routedPoints: points }))
  ));

  return h("svg", { viewBox: `0 0 ${canvas.width} ${canvas.height}`, role: "img", "aria-label": (resolved.title || "Diagram") + " — ELK comparison" }, [
    MARKERS, content, connectionsGroup
  ]);
}

                                                            

// Reconstructs Kaavandinho's own area containment tree from a resolved
// document's flat maps, for feeding to ELK as nested compound nodes
// (layoutWithElkHierarchy). areaBoxes keys are "/"-joined paths ("/" itself
// for the root, "dm", "dm/modulith", ...) - exactly a parent/child tree
// already, no geometric guessing needed (contrast with the drawio importer,
// which has to infer containment from bounding boxes because it has no
// structural source of truth). Frames are matched to their area by box
// object identity: areas.js always registers a frame's box as the same
// object reference it stores in areaBoxes for that path.
function buildAreaHierarchy(resolved                  )                                                                             {
  const parentPathOf = (raw        )                => { const idx = raw.lastIndexOf("/"); return idx === -1 ? null : raw.slice(0, idx); };

  const frameByPath = new Map                       ();
  for (const frame of resolved.frames) {
    for (const [path, box] of resolved.areaBoxes) {
      if (path !== "/" && box === frame.box) frameByPath.set(path, { label: frame.label, dashed: frame.kind === "outline" });
    }
  }

  // A coordinate-compression importer (toKaavandinho.js) produces many
  // purely structural, single-child "pass-through" areas with no frame of
  // their own - real drawio containers rarely nest to exactly one grid cell
  // per level, but our compression does. Modeling every one of those as its
  // own ELK compound node produced a deep stack of near-empty padded boxes
  // instead of a few meaningful groups (found by testing against real,
  // complex import data - the hand-authored demo's shallow, fully-framed
  // area tree hid this entirely). Only areas with a real frame - exactly
  // the ones libavoid's own rendering draws a border around - become ELK
  // compound nodes; everything else is flattened onto its nearest framed
  // ancestor (or the root).
  const climbToFramedAncestor = (path               )                => {
    for (let p = path && parentPathOf(path); p !== null; p = parentPathOf(p)) {
      if (frameByPath.has(p)) return p;
    }
    return null;
  };

  const areaTree           = new Map(); // framed path -> { parent: framed-path|null, frame }
  for (const path of frameByPath.keys()) {
    areaTree.set(path, { parent: climbToFramedAncestor(path), frame: frameByPath.get(path)  });
  }

  const elementsByArea = new Map                               ();
  for (const element of resolved.elements) {
    const area = element.area || null;
    const key = area !== null && frameByPath.has(area) ? area : climbToFramedAncestor(area);
    if (!elementsByArea.has(key)) elementsByArea.set(key, []);
    elementsByArea.get(key) .push({ id: element.id , box: resolved.boxes.get(element.id )  });
  }
  return { areaTree, elementsByArea };
}

// Like renderElkComparisonDiagram, but gives ELK the real area containment
// tree as nested compound nodes (elk.hierarchyHandling=INCLUDE_CHILDREN),
// instead of flattening everything - see docs/ROADMAP.md's "ELK fork
// evaluation" for why this native mechanism, not a fork, was the answer to
// "can ELK be made area-aware". Area *sizes* are still ELK's own to decide
// here (grown to fit content); this answers "does ELK's hierarchy support
// arrange our areas sensibly", not "can it fit our exact geometry".
async function renderElkHierarchyComparisonDiagram(resolved                  )                 {
  const { areaTree, elementsByArea } = buildAreaHierarchy(resolved);
  const realElements                                       = [
    ...resolved.elements,
    ...resolved.overlays.flatMap(o => o.elements || []).filter(el => el.kind !== "badge")
  ];
  const elementDefs = new Map(realElements.map(el => [el.id , el]));
  const connectionDefs = resolved.connections.map((connection, index) => ({ key: connection.id ?? index, connection }));
  const connections = connectionDefs.map(d => ({ key: d.key, from: d.connection.from .element, to: d.connection.to .element }));

  const { boxes, areaIds, routes, canvas } = await layoutWithElkHierarchy({ areaTree, elementsByArea, connections });

  const areaFrameOf = new Map([...areaTree].map(([path, info]) => [`__area__${path}`, info.frame]));
  const content = h("g", { "data-layer": "content" }, [...boxes.keys()].map(id => {
    if (areaIds.has(id)) {
      const frame = areaFrameOf.get(id);
      return drawElement({ id, kind: frame?.dashed ? "outline" : "container", label: frame?.label, style: { titleBarHeight: 0 } }, boxes, null);
    }
    return drawElement(elementDefs.get(id)                              , boxes, null);
  }));

  const connectionsGroup = h("g", { "data-layer": "connections" }, drawRoutedConnections(
    connectionDefs
      .map(d => ({ d, points: routes.get(String(d.key)) || [] }))
      .filter(({ points }) => points.length >= 2)
      .map(({ d, points }) => ({ connection: d.connection                    , key: d.key, start: points[0] , end: points.at(-1) , routedPoints: points }))
  ));

  return h("svg", { viewBox: `0 0 ${canvas.width} ${canvas.height}`, role: "img", "aria-label": (resolved.title || "Diagram") + " — ELK hierarchy comparison" }, [
    MARKERS, content, connectionsGroup
  ]);
}

// A third comparison mode, testing the relaxation in docs/SPEC.md §12
// ("Partitions") and docs/ROADMAP.md's "Partitioned ELK experiment": ELK
// freely arranges the elements tagged with each flat, non-overlapping
// `doc.partitions` rectangle (see layoutWithElkPartitions for the
// mechanism), untagged elements keep their normal Kaavandinho position,
// and libavoid - not ELK - routes every connection over the result. Falls
// back to plain layoutWithElk-style behavior when the document declares no
// partitions at all (every element is "unassigned", so this just re-draws
// Kaavandinho's own resolved positions with libavoid routing - the
// degenerate case is intentionally identical to renderResolvedDiagram
// minus the area frames, not an error).
async function renderElkPartitionedComparisonDiagram(rawResolved                  )                 {
  // Same corridor-widening as renderResolvedDiagram (src/corridors.ts) -
  // untagged elements keep their normal Kaavandinho position in this mode,
  // so the same cross-area-corridor crowding applies to them identically;
  // partition-tagged elements get overwritten by ELK below regardless, so
  // widening never fights with that separate, incompatible non-overlapping-
  // region mechanism.
  const resolved = widenCorridors(rawResolved);
  const realElements                                       = [
    ...resolved.elements,
    ...resolved.overlays.flatMap(o => o.elements || []).filter(el => el.kind !== "badge")
  ];
  const elementDefs = new Map(realElements.map(el => [el.id , el]));

  const elementsByPartition = new Map                        ();
  const unassignedElements                              = [];
  for (const el of realElements) {
    const box = resolved.boxes.get(el.id ) ;
    const partition = (el                          ).partition;
    if (partition != null) {
      if (!elementsByPartition.has(partition)) elementsByPartition.set(partition, []);
      elementsByPartition.get(partition) .push({ id: el.id , box });
    } else {
      unassignedElements.push({ id: el.id , box });
    }
  }

  const { boxes: elkBoxes } = await layoutWithElkPartitions({ partitions: resolved.partitions                                                                     , elementsByPartition, unassignedElements });
  // Baseline includes area frame boxes too (unaffected by this experiment,
  // but still needed so a connection referencing a frame id per SPEC.md
  // §6b can resolve its point), then ELK's decided positions overwrite the
  // real elements on top.
  const boxes = new Map(resolved.boxes);
  for (const [id, box] of elkBoxes) boxes.set(id, box);

  const partitionFrames = h("g", { "data-layer": "partitions" }, [...resolved.partitions.values()].map((p           ) =>
    drawElement({ id: `__partition__${p.id}`, kind: "outline", label: p.label, style: { titleBarHeight: 0, dash: "6 5" } }, new Map([[`__partition__${p.id}`, p.box]]), null)
  ));
  const content = h("g", { "data-layer": "content" }, realElements.map(el => drawElement(el                              , boxes, null)));

  // Only the real (tagged or unassigned) elements are routing obstacles -
  // area frames (still present in `boxes` for §6b connections) and
  // partition outlines are visual only, exactly like renderResolvedDiagram.
  const obstacleIds = new Set(realElements.map(el => el.id ));
  const trackCheckpoints = assignCorridorTracks(resolved);
  const descriptors                         = resolved.connections.map((connection, index) => {
    const fromBox = boxes.get(connection.from .element) , toBox = boxes.get(connection.to .element) ;
    const from = autoAnchor(fromBox, toBox), to = autoAnchor(toBox, fromBox);
    const key = connection.id ?? index;
    const checkpoint = trackCheckpoints.get(key);
    return {
      key, connection, checkpoints: checkpoint ? [checkpoint] : undefined,
      from: { element: connection.from .element, port: from.side, point: from.point, t: from.t },
      to: { element: connection.to .element, port: to.side, point: to.point, t: to.t },
      waypoints: []
    };
  });
  const routes = await tryRouteConnections(descriptors, boxes, obstacleIds);
  const connectionsGroup = h("g", { "data-layer": "connections" }, drawRoutedConnections(descriptors.map(d => ({
    connection: d.connection, key: d.key, start: d.from.point , end: d.to.point ,
    routedPoints: routes?.get(String(d.key)), fromSide: d.from.port, toSide: d.to.port
  }))));

  return h("svg", { viewBox: `0 0 ${resolved.canvas.width} ${resolved.canvas.height}`, role: "img", "aria-label": (resolved.title || "Diagram") + " — ELK partitioned comparison" }, [
    MARKERS, partitionFrames, content, connectionsGroup
  ]);
}

// Tries the obstacle-avoiding libavoid router (see avoidRouting.ts) for
// every connection at once (one Router transaction, not one per
// connection). Returns null - never a partial Map - on any failure (e.g.
// WASM unavailable in this environment, or bundled without it - see
// docs/STANDALONE.md), so callers fall back to the plain per-connection
// stub-based router uniformly rather than mixing routing styles in one
// diagram.
async function tryRouteConnections(descriptors                        , boxes                   , obstacleIds                  )                                       {
  if (!descriptors.length) return new Map();
  try {
    return await routeConnections({
      connections: descriptors.map(d => ({ key: String(d.key), from: d.from, to: d.to, checkpoints: d.checkpoints })),
      boxes, obstacleIds
    });
  } catch (cause) {
    console.warn(`avoidRouting unavailable, falling back to the stub-based router for all connections: ${(cause         ).message}`);
    return null;
  }
}

function pathFromPoints(points         )         {
  return points.map((p, i) => `${i ? "L" : "M"} ${round(p.x)} ${round(p.y)}`).join(" ");
}

                                
                               
                       
               
             
                      
                                
                  
                
 

// Shared by every render*Diagram function: computes crossing bridges once
// across the whole set of routed connections (document/z-order - later
// entries are drawn on top and bridge over earlier ones, see
// src/crossings.ts), then draws every connection. `items[].routedPoints`
// may be absent/empty (falls back to orthogonalPath, no bridges - the stub
// router's paths aren't real polylines to cross-check against).
function drawRoutedConnections(items                        )          {
  const polylines = items.filter((it)                                                         => Boolean(it.routedPoints && it.routedPoints.length >= 2)).map(it => ({ key: String(it.key), points: it.routedPoints }));
  const bridges = computeBridges(polylines);
  return items.map(it => drawConnection(it.connection, it.key, it.start, it.end, it.waypoints || [], it.routedPoints ?? undefined, it.fromSide, it.toSide, bridges.get(String(it.key))));
}

function drawConnection(connection                  , key                 , start       , end       , waypoints         , routedPoints                     , fromSide                  , toSide                  , bridgePoints                                                      )        {
  const s        = connection.style || {};
  const d = routedPoints && routedPoints.length
    ? (bridgePoints && bridgePoints.length ? pathWithBridges(routedPoints, bridgePoints, BRIDGE_RADIUS, round) : pathFromPoints(routedPoints))
    : orthogonalPath(start, end, waypoints, { fromSide, toSide });
  const path = h("path", {
    d, class: "connection",
    fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round",
    stroke: style(s.stroke, "#7dd3fc"), "stroke-width": style(s.strokeWidth, 2.5),
    "stroke-dasharray": s.dash, opacity: s.opacity,
    "marker-end": s.arrow === "none" ? null : "url(#arrow-end)",
    "marker-start": s.arrow === "both" ? "url(#arrow-start)" : null,
    "data-connection": key
  });
  if (!connection.label) return path;
  const midSource = routedPoints && routedPoints.length ? routedPoints : (waypoints.length ? waypoints : null);
  const mid = midSource ? midSource[Math.floor(midSource.length / 2)]  : { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
  const width = Math.max(24, String(connection.label).length * 6.2 + 12), height = 18;
  return h("g", { "data-connection-label": key }, [
    path,
    h("rect", { x: mid.x - width / 2, y: mid.y - height / 2, width, height, rx: height / 2, fill: "#0b1626", stroke: "#385879", "stroke-width": 1 }),
    h("text", { x: mid.x, y: mid.y, fill: "#dce8f7", "font-size": 11, "font-weight": 600, "text-anchor": "middle", "dominant-baseline": "middle" }, [text(connection.label)])
  ]);
}

function drawGrid(model       , layout        )        {
  const columns          = [];
  for (let c = 0; c <= model.grid.columns; c++) {
    const x = c === model.grid.columns ? model.canvas.width - layout.padding : layout.point({ c, r: 0 }).x;
    columns.push(h("line", { x1: x, y1: layout.padding, x2: x, y2: model.canvas.height - layout.padding }));
  }
  const rows          = [];
  for (let r = 0; r <= model.grid.rows; r++) {
    const y = r === model.grid.rows ? model.canvas.height - layout.padding : layout.point({ c: 0, r }).y;
    rows.push(h("line", { x1: layout.padding, y1: y, x2: model.canvas.width - layout.padding, y2: y }));
  }
  return h("g", { class: "grid-lines", stroke: "#5f7898", "stroke-width": 1, opacity: 0 }, [...columns, ...rows]);
}

                                                                        
                           
             
               
                 
                 
                
                                                                                 
                  
                       
                 
                  
                         
 

function drawElement(element                 , boxes                   , layout               )        {
  if (element.kind === "badge") return drawBadge(element, boxes, layout);
  const b = boxes.get(element.id) , s        = element.style || {};
  const isNode = element.kind === "node";
  const isOutline = element.kind === "outline";
  const isShape = element.kind === "shape";
  const isText = element.kind === "text";
  const children          = [];
  const fillColor = style(s.fill, isNode ? "#172b46" : isShape ? "#10243a" : "#0f2034");

  // `text` is a plain caption: no box, no fill, no stroke, ever - unlike the
  // other kinds, there is no style override that draws one, because the
  // point of this kind is not needing to know fill:none/stroke:none exists.
  if (!isText) {
    children.push(h("rect", {
      x: b.x, y: b.y, width: b.width, height: b.height,
      rx: style(s.radius, isNode ? 12 : 10),
      fill: fillColor,
      stroke: style(s.stroke, isNode ? "#4f89bd" : "#385879"),
      "stroke-width": style(s.strokeWidth, 2),
      "stroke-dasharray": style(s.dash, isOutline ? "8 6" : null)
    }));

    if (s.titleBar) {
      const titleHeight = style(s.titleBarHeight, 28);
      children.push(h("rect", {
        x: b.x, y: b.y, width: b.width, height: titleHeight,
        rx: style(s.radius, 10), fill: style(s.titleBarFill, s.stroke || "#385879"), opacity: style(s.titleBarOpacity, .22)
      }));
    }
  }

  if (isNode && element.icon) {
    const size = Math.min(style(s.iconSize, 42)          , b.height * .34), cx = b.x + b.width / 2, cy = b.y + b.height * .34;
    const accent = style(s.accent, "#67e8f9");
    children.push(h("rect", {
      x: cx - size / 2, y: cy - size / 2, width: size, height: size, rx: style(s.iconRadius, 9), class: "icon-placeholder",
      fill: "#0c1828", stroke: accent, "stroke-width": 1.5, color: accent
    }));
    children.push(h("text", {
      x: cx, y: cy + 1, class: "icon-text", "font-size": Math.max(8, size * .26),
      fill: accent, "font-weight": 800, "text-anchor": "middle", "dominant-baseline": "middle"
    }, [text(String(element.icon).slice(0, 6).toUpperCase())]));
  }

  if (element.label) {
    const titleAtTop = element.kind === "container" || isOutline || isShape || isText;
    // `text` defaults to left-aligned, flush against the box's top-left
    // corner (a caption, not a card title) - the other title-at-top kinds
    // keep their existing centered default unless labelAlign opts in.
    const leftAlign = isText ? s.labelAlign !== "center" : s.labelAlign === "left";
    const labelY = isNode && element.icon ? b.y + b.height * .72 : titleAtTop ? b.y + (style(s.labelOffsetY, isText ? 2 : 20)          ) : b.y + b.height / 2;
    const labelX = titleAtTop && leftAlign ? b.x + (style(s.labelOffsetX, isText ? 0 : 14)          ) : b.x + b.width / 2;
    const maxWidth = Math.max(20, b.width - (isText ? 4 : 16));
    children.push(buildLabel(element.label, labelX, labelY, element.kind, s, maxWidth, isText ? null : fillColor));
  }

  if (s.watermark && !isText) {
    children.push(h("text", {
      x: b.x + b.width / 2, y: b.y + b.height / 2,
      fill: style(s.watermarkColor, s.stroke || "#7aa2c8"),
      opacity: style(s.watermarkOpacity, .12),
      "font-size": style(s.watermarkSize, Math.min(46, b.width / 6)),
      "font-weight": 800, "text-anchor": "middle", "dominant-baseline": "middle"
    }, [text(s.watermark)]));
  }

  return h("g", { "data-element-id": element.id, "data-kind": element.kind, opacity: s.opacity }, children);
}

function buildLabel(label        , x        , y        , kind        , s       , maxWidth        , fillColor         )        {
  const isNode = kind === "node";
  const isText = kind === "text";
  const fontSize = style(s.fontSize, isNode ? 14 : 13)          ;
  const lines = wrapLines(label, fontSize, maxWidth);
  const anchor = isText ? (s.labelAlign === "center" ? "middle" : "start") : (s.labelAlign === "left" ? "start" : "middle");
  const tspans = lines.map((line, i) => h("tspan", { x, dy: i ? "1.2em" : 0 }, [text(line)]));
  const defaultColor = isNode
    ? contrastingLabelColor(fillColor, "#edf5ff", "#0f2034")
    : isText ? "#c7d5e6" : contrastingLabelColor(fillColor, "#a9bdd5", "#243040");
  return h("text", {
    x, y: y - (isText ? 0 : (lines.length - 1) * 8),
    class: isNode ? "element-label" : `${kind}-label`,
    "font-size": fontSize,
    fill: style(s.labelColor, defaultColor),
    "font-weight": isNode ? 650 : isText ? 500 : 700,
    "letter-spacing": isNode || isText ? null : ".06em",
    "dominant-baseline": isNode ? "middle" : null,
    "text-anchor": anchor
  }, tspans);
}

function drawBadge(element                 , boxes                   , layout               )        {
  const target = typeof element.target === "string" ? { id: element.target } : element.target ;
  const b = boxes.get(target.id) , corner = target.corner || element.corner || "top-right", offset = element.offset || target.offset || { c: 0, r: 0 };
  const anchors                                   = { "top-left": [b.x, b.y], "top-right": [b.x + b.width, b.y], "bottom-left": [b.x, b.y + b.height], "bottom-right": [b.x + b.width, b.y + b.height] };
  const [ax, ay] = anchors[corner] || anchors["top-right"] ;
  const [dx, dy] = layout ? [layout.cellWidth + layout.gap, layout.cellHeight + layout.gap] : [1, 1];
  const x = ax + (offset.c || offset.x || 0) * dx;
  const y = ay + (offset.r || offset.y || 0) * dy;
  const width = element.width || Math.max(28, String(element.label || "").length * 7 + 16), height = element.height || 24;
  const s = element.style                     ;
  return h("g", { "data-element-id": element.id, "data-kind": "badge" }, [
    h("rect", { x: x - width / 2, y: y - height / 2, width, height, rx: height / 2, fill: style(s?.fill, "#e11d48"), stroke: style(s?.stroke, "#fecdd3"), "stroke-width": style(s?.strokeWidth, 1.5) }),
    h("text", { x, y, class: "badge-text", fill: "white", "font-size": 11, "font-weight": 800, "text-anchor": "middle", "dominant-baseline": "middle" }, [text(element.label || "")])
  ]);
}

    Object.assign(module.exports, { renderDiagram, renderResolvedDiagram, renderElkComparisonDiagram, renderElkHierarchyComparisonDiagram, renderElkPartitionedComparisonDiagram });
  });
  __define("src/corridors.ts", function (module) {
// Corridor widening (v1, direct-sibling-only - see docs/ROADMAP.md's
// "Routing quality, round 2"). Leans entirely on an already-true structural
// fact instead of inventing new machinery: because Kaavandinho's areas are
// always non-overlapping, the gap between two sibling areas is *already* a
// guaranteed node-free corridor. This module just widens that gap when
// several connections need to share it, and never touches any area's own
// declared size - only its position, via a "spreadsheet insert a column/
// row" transform over already-resolved geometry (resolveDocument's output),
// not a change to the recursive area-layout algorithm itself.
//
// v1 deliberately only handles two AREAS that are direct siblings and
// geometrically adjacent along one axis with nothing else between them
// (found by checking every other area's box against the gap rectangle, not
// by inspecting the original split/map declaration - keeps this decoupled
// from src/areas.js entirely). Deeper/multi-hop corridors, and layers'
// "global" corridor (the union of every layer's own corridors), are
// explicitly deferred - see the roadmap entry.
//
// This makes `canvas.width`/`height` a MINIMUM size, not an exact final
// one, whenever widening actually happens (nothing to widen -> identical
// output, byte-for-byte).

const { SHAPE_BUFFER_DISTANCE } = __require("src/avoidRouting.ts");
const { autoAnchor } = __require("src/ports.ts");
const isRelated = (a        , b        )          => a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`);

function commonAncestorSplit(pathA        , pathB        )                                     {
  const segA = pathA.split("/"), segB = pathB.split("/");
  let common = 0;
  while (common < segA.length - 1 && common < segB.length - 1 && segA[common] === segB[common]) common++;
  return { childA: segA.slice(0, common + 1).join("/"), childB: segB.slice(0, common + 1).join("/") };
}

                                                                                        

// Is the strip of space between `a` and `b` (assuming they sit side by side
// along `axis`) clear of every other area? `areaBoxes` is checked
// exhaustively (not just declared siblings) so this stays correct
// regardless of how deep `a`/`b` are nested; ancestors/descendants of
// either are excluded since they geometrically enclose them by definition
// and would otherwise always spuriously "sit in the gap".
function clearGapBetween(axis      , a      , b      , areaBoxes                   , excludePaths             )             {
  const [near, far] = a[axis] <= b[axis] ? [a, b] : [b, a];
  const size = axis === "x" ? "width" : "height";
  const gapStart = near[axis] + near[size], gapEnd = far[axis];
  if (gapEnd <= gapStart) return null; // touching or overlapping - no gap to widen

  const otherAxis = axis === "x" ? "y" : "x";
  const otherSize = axis === "x" ? "height" : "width";
  const crossStart = Math.max(a[otherAxis], b[otherAxis]);
  const crossEnd = Math.min(a[otherAxis] + a[otherSize], b[otherAxis] + b[otherSize]);
  if (crossEnd <= crossStart) return null; // don't actually run alongside each other on the other axis

  for (const [path, box] of areaBoxes) {
    if (path === "/" || excludePaths.has(path)) continue;
    const overlapsGapAxis = box[axis] < gapEnd && box[axis] + box[size] > gapStart;
    const overlapsCrossAxis = box[otherAxis] < crossEnd && box[otherAxis] + box[otherSize] > crossStart;
    if (overlapsGapAxis && overlapsCrossAxis) return null; // something else sits between them - multi-hop, v1 skips
  }
  // `crossStart`/`crossEnd` (the corridor's LENGTH, along the other axis) is
  // exposed alongside `gapStart`/`gapEnd` (its WIDTH) for assignCorridorTracks
  // below - a connection's assigned "track" is a position along the length,
  // not the width.
  return { gapStart, gapEnd, crossStart, crossEnd };
}

                                                                                            
                                                                                                                              

// One entry per (sibling pair) boundary that at least one connection
// crosses: { axis, gapStart, gapEnd, crossStart, crossEnd, demand,
// connections }. `connections` is `[{ key, connection }]` - the same `key`
// convention renderer.js uses (`connection.id ?? index`) - for
// assignCorridorTracks to hand each one a distinct track. Boundaries with
// no clear, single-axis adjacency (multi-hop, diagonal placement, or one
// endpoint with no `.area` - e.g. an overlay free element, or a connection
// to a frame/whole area) are silently skipped, per v1's scope.
function findCorridors(resolved                  )             {
  const areaOf = new Map(resolved.elements.map(el => [el.id, el.area]));
  const byBoundary = new Map                                                    (); // "childA|childB" (sorted) -> { connections }

  resolved.connections.forEach((connection, index) => {
    const pathA = connection.from ? areaOf.get(connection.from.element) : undefined;
    const pathB = connection.to ? areaOf.get(connection.to.element) : undefined;
    if (!pathA || !pathB || pathA === pathB) return;
    const { childA, childB } = commonAncestorSplit(pathA, pathB);
    if (childA === childB) return; // one endpoint's area is an ancestor of the other's - not a sibling crossing
    const boundary = [childA, childB].sort().join("|");
    if (!byBoundary.has(boundary)) byBoundary.set(boundary, { connections: [] });
    byBoundary.get(boundary) .connections.push({ key: connection.id ?? index, connection });
  });

  const corridors             = [];
  for (const [boundary, { connections }] of byBoundary) {
    const [pathA, pathB] = boundary.split("|")                    ;
    const boxA = resolved.areaBoxes.get(pathA), boxB = resolved.areaBoxes.get(pathB);
    if (!boxA || !boxB) continue;
    const exclude = new Set([...resolved.areaBoxes.keys()].filter(p => isRelated(p, pathA) || isRelated(p, pathB)));
    const horizontal = clearGapBetween("x", boxA, boxB, resolved.areaBoxes, exclude);
    const vertical = horizontal ? null : clearGapBetween("y", boxA, boxB, resolved.areaBoxes, exclude);
    const found                                = horizontal ? { axis: "x", ...horizontal } : vertical ? { axis: "y", ...vertical } : null;
    if (found) corridors.push({ ...found, demand: connections.length, connections, boundary });
  }
  return corridors;
}

const EPS = 1e-6;

                                          

// How one insertion (an extra `delta` px at position `cut`, relevant only
// across `crossStart`..`crossEnd` on the OTHER axis - see below) affects a
// box's extent along one axis, `[start, start+size)` - as a `{dx, dw}`
// OFFSET to add, not a new absolute extent, and always judged against the
// box's ORIGINAL (pre-any-insertion) position. That distinction matters
// once two insertions land on the same axis: applying them one after
// another to an already-shifted box let an earlier translation push a
// box's far edge past a *later* insertion's cut, misclassifying a box that
// never actually spanned that second gap as one that does, and growing it
// instead of translating it - found via a real example with two widened
// corridors on the same axis (an ELB between two widened AZ↔ELB gaps),
// where the ELB column itself came out wrongly stretched. Judging every
// insertion against the same original extent and summing the (independent)
// results avoids that entirely.
// - entirely before the cut, or outside crossStart..crossEnd on the other
//   axis (not actually part of this corridor - see `adjustBox`): no effect.
// - straddles it (an ancestor area containing the widened corridor, e.g.
//   the AWS Cloud frame around a widened AZ↔ELB gap): its OWN start must
//   stay exactly where the author put it (the whole point of this being a
//   translate, not a resize, everywhere else) but its size has to grow, or
//   its far edge would stop short of its own now-more-spread-out children -
//   found by rendering a real nested example and seeing the outer frame's
//   border end up drawn *inside* its child's, instead of around it.
// - entirely at or after the cut: translate.
function insertionEffect(originalStart        , originalSize        , cut        , delta        )        {
  if (originalStart >= cut - EPS) return { dx: delta, dw: 0 };
  if (originalStart + originalSize > cut + EPS) return { dx: 0, dw: delta };
  return { dx: 0, dw: 0 };
}

                                                                                        
                                                       

function adjustBox(box      , insertions            )       {
  let dx = 0, dw = 0, dy = 0, dh = 0;
  // An insertion only applies to boxes that overlap its corridor's own
  // cross-range on the OTHER axis - not every box at-or-after its cut,
  // canvas-wide. Without this, two structurally unrelated corridors that
  // happen to land on the exact same coordinate (found via a real
  // mirrored layout: AZ1's app↔db gap and AZ2's app↔db gap sit at the
  // identical y, since the two AZs are symmetric) would each apply to
  // boxes that only the OTHER one actually concerns - AZ1's own insertion
  // leaking into AZ2's box and vice versa, double-shifting anything below
  // both. Scoping by cross-range keeps each insertion local to the boxes
  // actually on one side or the other of that specific corridor.
  for (const ins of insertions.x) {
    if (box.y >= ins.crossEnd - EPS || box.y + box.height <= ins.crossStart + EPS) continue;
    const e = insertionEffect(box.x, box.width, ins.cut, ins.delta);
    dx += e.dx; dw += e.dw;
  }
  for (const ins of insertions.y) {
    if (box.x >= ins.crossEnd - EPS || box.x + box.width <= ins.crossStart + EPS) continue;
    const e = insertionEffect(box.y, box.height, ins.cut, ins.delta);
    dy += e.dx; dh += e.dw;
  }
  return { ...box, x: box.x + dx, y: box.y + dy, width: box.width + dw, height: box.height + dh };
}

                                                                                              

// Widens every corridor whose demand needs more room than it currently has,
// by inserting extra space at the FAR side of its gap (pushing everything
// purely after it outward, and growing - never moving the near edge of -
// anything that contains the gap) rather than resizing any area the author
// actually declared a size for. `trackPitch` is how much width one more
// connection sharing a corridor is assumed to need; `margin` the clearance
// kept on each side of the busiest point. `bufferReserve` is *additional*
// width reserved purely for avoidRouting.ts's `shapeBufferDistance`
// clearance - both edges of the gap eat into the routable width by that
// same buffer amount, so without it a wider global buffer setting can
// silently shrink an exactly-sized corridor back below what its own
// connections need (found by testing: raising shapeBufferDistance without
// a matching corridor reserve made libavoid fail silently and fall back to
// straight lines through obstacles in the busiest corridor); defaults to
// matching whatever avoidRouting.ts actually uses, so the two settings
// don't have to be kept in sync by hand at every call site. Returns
// `resolved` unchanged (same object) if no corridor needed widening.
function widenCorridors(resolved                  , { trackPitch = 14, margin = 6, bufferReserve = SHAPE_BUFFER_DISTANCE * 2 }               = {})                   {
  const corridors = findCorridors(resolved);
  const insertions             = { x: [], y: [] };
  for (const c of corridors) {
    const needed = margin * 2 + c.demand * trackPitch + bufferReserve;
    const have = c.gapEnd - c.gapStart;
    if (needed > have) insertions[c.axis].push({ cut: c.gapEnd, delta: needed - have, crossStart: c.crossStart, crossEnd: c.crossEnd });
  }
  if (!insertions.x.length && !insertions.y.length) return resolved;

  // areas.js deliberately shares one box *object* between `boxes`,
  // `areaBoxes` and a frame's own `.box` for the same area (renderer.js's
  // buildAreaHierarchy matches a frame to its area by that object identity)
  // - adjusting each of the three maps independently would silently break
  // that sharing. A box is only ever adjusted once, keyed by the original
  // object, and every place that pointed at the same original box gets the
  // same new one back.
  const adjusted = new Map            ();
  const adjustOnce = (box      )       => {
    if (!adjusted.has(box)) adjusted.set(box, adjustBox(box, insertions));
    return adjusted.get(box) ;
  };

  const boxes = new Map([...resolved.boxes].map(([id, box]) => [id, adjustOnce(box)]));
  const areaBoxes = new Map([...resolved.areaBoxes].map(([path, box]) => [path, adjustOnce(box)]));
  const frames = resolved.frames.map(frame => ({ ...frame, box: adjustOnce(frame.box) }));
  const { width, height } = adjustBox({ x: 0, y: 0, width: resolved.canvas.width, height: resolved.canvas.height }, insertions);
  const canvas = { ...resolved.canvas, width, height };
  return { ...resolved, boxes, areaBoxes, frames, canvas };
}

                                                     

// For every corridor with more than one connection sharing it, spreads
// them across evenly spaced "tracks" and returns Map(connection key ->
// {x, y}), a single checkpoint per connection at its assigned track,
// centered on the corridor's width (gapStart..gapEnd's midpoint). Call this
// on the SAME (already widened) resolved geometry that will actually be
// rendered - track positions are only meaningful relative to the final gap
// size. Intended to be handed to avoidRouting.ts as each connection's
// `checkpoints` - libavoid still does the actual fine-grained obstacle
// avoidance and nudging around the assigned track, this only decides which
// track each connection should aim for.
function assignCorridorTracks(resolved                  , { trackPitch = 14 }               = {})                              {
  const checkpoints = new Map                        ();
  for (const corridor of findCorridors(resolved)) {
    if (corridor.connections.length < 2) continue; // nothing to separate
    const otherAxis       = corridor.axis === "x" ? "y" : "x";
    const center = (corridor.gapStart + corridor.gapEnd) / 2;

    // The connection's own DESTINATION pin position (not e.g. an average of
    // both endpoints' box centers) - avoidRouting.ts only ever gives the
    // destination end a forced perpendicular-approach stub (source already
    // gets a strict exit direction instead, which tolerates a mismatched
    // track gracefully since it's immediately after a clean exit, not
    // immediately before the one part of the route - arrival - this project
    // specifically promises reads as perpendicular). Anchoring on anything
    // else reintroduces exactly the mismatch this is meant to avoid: found
    // by rendering a real example where using both endpoints' box centers
    // placed a track ~12px from the one connection's actual destination pin
    // for no reason other than the average not caring where the pin was.
    const posOf = ({ connection }                         )         => {
      const fromBox = resolved.boxes.get(connection.from .element) ;
      const toBox = resolved.boxes.get(connection.to .element) ;
      return autoAnchor(toBox, fromBox).point[otherAxis];
    };
    const ordered = [...corridor.connections].sort((p, q) => posOf(p) - posOf(q));

    // Tracks stay at each connection's own natural position (its
    // destination pin) and are only pushed apart the minimum amount needed
    // to keep `trackPitch` between neighbours - NOT spread evenly across
    // the connections' full min-to-max span regardless of how close
    // together they already are, which would reintroduce the exact
    // mismatch `posOf` above was just changed to avoid.
    //
    // Standard 1D overlap-resolution heuristic: push forward for minimum
    // separation, then pull back from the far end for the same reason -
    // two passes distribute the necessary movement across every close
    // pair, instead of piling all of it onto whichever end the sweep
    // reaches last.
    const positions = ordered.map(posOf);
    for (let i = 1; i < positions.length; i++) positions[i] = Math.max(positions[i] , positions[i - 1]  + trackPitch);
    for (let i = positions.length - 2; i >= 0; i--) positions[i] = Math.min(positions[i] , positions[i + 1]  - trackPitch);

    ordered.forEach(({ key }, index) => {
      const track = Math.min(Math.max(positions[index] , corridor.crossStart), corridor.crossEnd);
      checkpoints.set(key, corridor.axis === "x" ? { x: center, y: track } : { x: track, y: center });
    });
  }
  return checkpoints;
}

    Object.assign(module.exports, { findCorridors, widenCorridors, assignCorridorTracks });
  });
  __define("src/crossings.ts", function (module) {
// Crossing "bridges" - a small hop drawn where two *different* connections'
// orthogonal routes cross, so a crossing never looks like a junction (the
// same convention circuit/schematic diagrams use for wires that cross
// without connecting). Only a proper interior crossing counts - two
// segments merely touching at a shared endpoint (e.g. several connections
// fanning into the same box corner) is a real junction, not a crossing, and
// never gets a bridge.
//
// Which of the two connections hops is decided by document/z-order: the
// one drawn later (on top) bridges over the one drawn earlier, exactly like
// a piece of paper laid over another - deterministic and stable under
// reordering only the connection that actually moved.
                                         

const EPS = 0.01;

// Both segments are axis-aligned (every router this project has only ever
// produces orthogonal polylines): treat one as vertical, the other as
// horizontal, and find where they'd cross - if that point lies strictly
// inside both segments (not at an end), that's a real crossing.
function segmentCrossing(a1       , a2       , b1       , b2       )               {
  const aVertical = Math.abs(a1.x - a2.x) < EPS;
  const bVertical = Math.abs(b1.x - b2.x) < EPS;
  if (aVertical === bVertical) return null; // parallel (or both degenerate) - never a crossing
  const v = aVertical ? { x: a1.x, y0: Math.min(a1.y, a2.y), y1: Math.max(a1.y, a2.y) } : { x: b1.x, y0: Math.min(b1.y, b2.y), y1: Math.max(b1.y, b2.y) };
  const h = aVertical ? { y: b1.y, x0: Math.min(b1.x, b2.x), x1: Math.max(b1.x, b2.x) } : { y: a1.y, x0: Math.min(a1.x, a2.x), x1: Math.max(a1.x, a2.x) };
  if (v.x > h.x0 + EPS && v.x < h.x1 - EPS && h.y > v.y0 + EPS && h.y < v.y1 - EPS) return { x: v.x, y: h.y };
  return null;
}

                                                          
                                                              

// polylines: [{ key, points }] in z-order (later entries drawn on top).
// Returns Map(key -> [{ segmentIndex, point }]) for connections that need
// at least one bridge - `segmentIndex` is the 1-based index into `points`
// (the segment from points[segmentIndex-1] to points[segmentIndex]), so
// callers can slot it straight into the same loop that builds the path.
function computeBridges(polylines            )                        {
  const bridges = new Map                  ();
  for (let i = 0; i < polylines.length; i++) {
    const onTop = polylines[i] ;
    for (let j = 0; j < i; j++) {
      const underneath = polylines[j] ;
      if (onTop.key === underneath.key) continue;
      for (let a = 1; a < onTop.points.length; a++) {
        for (let b = 1; b < underneath.points.length; b++) {
          const point = segmentCrossing(onTop.points[a - 1] , onTop.points[a] , underneath.points[b - 1] , underneath.points[b] );
          if (!point) continue;
          if (!bridges.has(onTop.key)) bridges.set(onTop.key, []);
          bridges.get(onTop.key) .push({ segmentIndex: a, point });
        }
      }
    }
  }
  return bridges;
}

// Builds an SVG path `d` for `points`, replacing a straight pass-through at
// each of `bridgePoints` with a small semicircular hop. Segments too short
// to fit a hop (rare - would need two crossings very close together, or one
// very close to a bend) just skip that particular hop and pass straight
// through, rather than emit a malformed arc.
function pathWithBridges(points         , bridgePoints          , radius        , round                       )         {
  const bySegment = new Map                 ();
  for (const b of bridgePoints) {
    if (!bySegment.has(b.segmentIndex)) bySegment.set(b.segmentIndex, []);
    bySegment.get(b.segmentIndex) .push(b.point);
  }

  const cmds = [`M ${round(points[0] .x)} ${round(points[0] .y)}`];
  for (let i = 1; i < points.length; i++) {
    const start = points[i - 1] , end = points[i] ;
    const dx = end.x - start.x, dy = end.y - start.y;
    const length = Math.hypot(dx, dy);
    const ux = dx / length, uy = dy / length;

    const hits = (bySegment.get(i) || [])
      .map(({ x, y }) => ({ x, y, along: (x - start.x) * ux + (y - start.y) * uy }))
      .filter(hit => hit.along > radius && hit.along < length - radius)
      .sort((a, b) => a.along - b.along);

    for (const hit of hits) {
      cmds.push(`L ${round(hit.x - ux * radius)} ${round(hit.y - uy * radius)}`);
      cmds.push(`A ${radius} ${radius} 0 0 1 ${round(hit.x + ux * radius)} ${round(hit.y + uy * radius)}`);
    }
    cmds.push(`L ${round(end.x)} ${round(end.y)}`);
  }
  return cmds.join(" ");
}

    Object.assign(module.exports, { computeBridges, pathWithBridges });
  });
  __define("src/elkLayout.ts", function (module) {
// Flat, no-hierarchy alternative layout+routing via elkjs, purely for
// side-by-side visual comparison against Kaavandinho's own area-based
// layout + libavoid routing (see docs/ROUTING.md). Unlike avoidRouting.js,
// this does NOT keep element positions fixed - ELK's layered algorithm
// decides them freely, exactly the behavior that ruled ELK out for our
// actual routing needs. This module exists so that tradeoff can be seen,
// not just read about: a genuine second full layout, not a routing-only
// substitute.
//
// Scope: flat graph only - area/frame nesting is not modeled (every real
// element becomes one top-level ELK node, connections reference elements
// only, not specific ports), so this is not a "same boxes, different
// router" comparison. It answers a different, related question: "what
// would a conventional auto-layout engine produce for this same node/edge
// data?"
//
// elkjs ships as CommonJS/UMD, not ESM, so it can't be loaded via the same
// dynamic `import("elkjs")` + browser import-map approach as libavoid-js
// (see docs/ROUTING.md). Instead, index.html/standalone.html load its
// browser bundle (`elkjs/lib/elk.bundled.js`) as a plain classic <script>,
// which sets a `window.ELK` global - classic scripts aren't subject to the
// file:// module-loading CORS restriction, so this works in the standalone
// build too, unlike libavoid.
// ELK's own defaults (node-node spacing ~20, disconnected-component spacing
// larger still) produce a canvas far bigger than Kaavandinho's own for the
// same content - found by measuring, not guessing: a real 133-node import
// came out ~4004x2059 from libavoid/Kaavandinho vs ~7036x4707 from ELK's
// hierarchical mode (roughly 4x the area). Combined with the demo page's
// `.diagram svg { width: 100% }` (so a diagram fills the viewport rather
// than showing at 1 unit = 1px), a 4x-larger canvas renders at roughly half
// the linear scale - text and small boxes become illegible without zooming
// in, even though the underlying grouping is correct. Tightening spacing
// doesn't reach parity (ELK still auto-arranges more generously than
// Kaavandinho's manually-authored geometry does), but narrows the gap
// enough to make the comparison usable at a glance.
                                                                                    

const COMPACT_SPACING                = {
  "elk.spacing.nodeNode": "12",
  "elk.spacing.componentComponent": "16",
  "elk.spacing.edgeNode": "8",
  "elk.spacing.edgeEdge": "6",
  "elk.layered.spacing.nodeNodeBetweenLayers": "24",
  "elk.layered.spacing.edgeNodeBetweenLayers": "12",
  "elk.layered.spacing.edgeEdgeBetweenLayers": "8"
};

                                                       
                                                                  
                                                       
                                                                                  
                                               
                                                         

                                               

async function loadElk()               {
  const win = (globalThis                                         ).window;
  if (win?.ELK) return new win.ELK();
  const mod = await import("elkjs");
  const modAsRecord = mod                                          ;
  const ElkConstructor = modAsRecord.default ?? (mod                            );
  return new ElkConstructor();
}

function collectRoutes(edges                               , containerOffset                                     )           {
  const routes           = new Map();
  for (const edge of edges || []) {
    const offset = containerOffset(edge);
    const points             = [];
    for (const section of edge.sections || []) {
      points.push(section.startPoint);
      points.push(...(section.bendPoints || []));
      points.push(section.endPoint);
    }
    routes.set(edge.id, points.map(p => ({ x: p.x + offset.x, y: p.y + offset.y })));
  }
  return routes;
}

                                                                                              
                                                                                                          

// elements: [{ id, box: {width, height} }] - only size matters, position is
//   entirely ELK's to decide.
// connections: [{ key, from, to }] - element ids only; ELK picks its own
//   attachment sides.
// Returns { boxes: Map(id -> {x,y,width,height}), routes: Map(key -> points),
// canvas: {width, height} }.
async function layoutWithElk({ elements, connections }                   )                               {
  const elk = await loadElk();
  const idSet = new Set(elements.map(el => el.id));

  const graph          = {
    id: "root",
    layoutOptions: { ...COMPACT_SPACING, "elk.algorithm": "layered", "elk.edgeRouting": "ORTHOGONAL", "elk.direction": "DOWN" },
    children: elements.map(el => ({ id: el.id, width: el.box.width, height: el.box.height })),
    edges: connections
      .filter(c => idSet.has(c.from) && idSet.has(c.to))
      .map(c => ({ id: String(c.key), sources: [c.from], targets: [c.to] }))
  };

  const result = await elk.layout(graph);

  const boxes = new Map                     ((result.children || []).map(c => [c.id, { x: c.x ?? 0, y: c.y ?? 0, width: c.width ?? 0, height: c.height ?? 0 }]));
  const routes = collectRoutes(result.edges, () => ({ x: 0, y: 0 }));

  const margin = 40;
  const maxX = [...boxes.values()].reduce((m, b) => Math.max(m, b.x + b.width), result.width || 0);
  const maxY = [...boxes.values()].reduce((m, b) => Math.max(m, b.y + b.height), result.height || 0);
  return { boxes, routes, canvas: { width: maxX + margin, height: maxY + margin } };
}

// A second comparison mode: gives ELK the *real* area containment structure
// as nested compound nodes (see docs/ROADMAP.md's "ELK fork evaluation" -
// this is the native, no-fork mechanism that investigation identified:
// HierarchyHandling, here requested as elk.hierarchyHandling=INCLUDE_CHILDREN
// so cross-area edges get routed in the same pass rather than silently
// losing their sections - confirmed necessary by direct experiment, not
// assumed). Unlike layoutWithElk, area *sizes* are still ELK's to decide
// (grown to fit their content), not fixed to Kaavandinho's own geometry -
// this answers "if ELK modeled our areas as compound nodes, would its own
// hierarchy support arrange them sensibly", not "can ELK fit our exact
// boxes".
                                                               
                                                                                 
                                                  
                                             
                     
                                                     
                                
 
                                               
                                  
                       
                   
                 
 

// areaTree: { path -> { parent: path|null, frame: {label,dashed}|null } }
// elementsByArea: Map(path -> [{id, box:{width,height}}])
// connections: [{ key, from, to }]
// Returns { boxes: Map(id -> {x,y,width,height}), areaIds: Set(id) - the
// subset of `boxes` that are synthetic area containers, not real elements -
// routes, canvas }.
async function layoutWithElkHierarchy({ areaTree, elementsByArea, connections }                            )                                        {
  const elk = await loadElk();
  const areaElkId = (path        ) => `__area__${path}`;
  const areaIds = new Set        ();

  function buildNode(path               )          {
    const childAreas = [...areaTree.keys()].filter(p => areaTree.get(p) .parent === path);
    const ownElements = elementsByArea.get(path) || [];
    const children            = [
      ...childAreas.map(buildNode),
      ...ownElements.map(el => ({ id: el.id, width: el.box.width, height: el.box.height }))
    ];
    if (path === null) return { id: "root", children };
    const id = areaElkId(path);
    areaIds.add(id);
    const frame = areaTree.get(path) .frame;
    return {
      id, children,
      labels: frame?.label ? [{ text: frame.label }] : [],
      layoutOptions: { ...COMPACT_SPACING, "elk.padding": "[top=24,left=10,bottom=10,right=10]" }
    };
  }

  const rootNode = buildNode(null);
  const idSet = new Set([...areaIds, ...[...elementsByArea.values()].flat().map(el => el.id)]);

  const graph          = {
    ...rootNode,
    layoutOptions: {
      ...COMPACT_SPACING,
      "elk.algorithm": "layered",
      "elk.hierarchyHandling": "INCLUDE_CHILDREN",
      "elk.edgeRouting": "ORTHOGONAL",
      "elk.direction": "DOWN"
    },
    edges: connections
      .filter(c => idSet.has(c.from) && idSet.has(c.to))
      .map(c => ({ id: String(c.key), sources: [c.from], targets: [c.to] }))
  };

  const result = await elk.layout(graph);

  // Every node's own x/y is relative to its immediate parent; accumulate
  // absolute (root-relative) positions top-down. Edge points, per direct
  // experiment against elkjs, are relative to whichever node the edge's
  // `container` field names (its lowest common ancestor) - not always the
  // root - so the same accumulated offsets are reused to place them.
  const boxes = new Map                     ();
  const absoluteOrigin = new Map                  ([["root", { x: 0, y: 0 }]]);
  (function walk(node         , parentOrigin          ) {
    for (const child of node.children || []) {
      const origin = { x: parentOrigin.x + (child.x ?? 0), y: parentOrigin.y + (child.y ?? 0) };
      absoluteOrigin.set(child.id, origin);
      boxes.set(child.id, { x: origin.x, y: origin.y, width: child.width ?? 0, height: child.height ?? 0 });
      walk(child, origin);
    }
  })(result, { x: 0, y: 0 });

  const routes           = new Map();
  (function collectEdges(node         ) {
    for (const [id, points] of collectRoutes(node.edges, edge => absoluteOrigin.get(edge.container ?? "root") || { x: 0, y: 0 })) {
      routes.set(id, points);
    }
    for (const child of node.children || []) collectEdges(child);
  })(result);

  const margin = 40;
  const maxX = [...boxes.values()].reduce((m, b) => Math.max(m, b.x + b.width), 0);
  const maxY = [...boxes.values()].reduce((m, b) => Math.max(m, b.y + b.height), 0);
  return { boxes, areaIds, routes, canvas: { width: maxX + margin, height: maxY + margin } };
}

// A third comparison mode, testing a deliberately different relaxation of
// the stability contract (see docs/SPEC.md §12 "Partitions" and docs/
// ROADMAP.md's "Partitioned ELK experiment"): instead of asking ELK to
// respect Kaavandinho's exact node positions (which it can't - see
// layoutWithElk/layoutWithElkHierarchy), or asking it to respect area
// *nesting* and sibling *order* (which its hierarchy support doesn't carry
// a signal for either - see the "sibling order" finding in docs/
// ROADMAP.md), this gives up on node position stability AND area
// nesting/order entirely. What's left, and the only thing ELK is
// constrained by here: `doc.partitions` is a flat, non-overlapping set of
// rectangles (language-level, validated by src/areas.js - see
// resolvePartitions), and an element tagged with a given partition id must
// end up somewhere inside that partition's box - nowhere else. There is no
// parent/child relationship between partitions, unlike the area tree; the
// degenerate case of a single partition covering the whole canvas is
// exactly plain flat layoutWithElk.
//
// Mechanism: run one independent, ordinary (non-hierarchical) elk.layout()
// per partition, over only the elements tagged with it - identical in
// spirit to layoutWithElk, just scoped to one partition's node subset.
// ELK's natural result is then fitted (scaled, not cropped or distorted in
// aspect - see below) into the partition's actual fixed box, so "the node
// ends up inside its partition" is true by construction, not a constraint
// ELK itself has to solve - sidesteps the "hard 2D placement constraint"
// problem entirely (a real ELK fork, per docs/ROADMAP.md's fork
// evaluation, would be needed to make ELK enforce this itself).
// Untagged elements are left at their Kaavandinho-resolved position
// unchanged, since there is no partition to give ELK freedom within.
// Connections are NOT routed by ELK at all here - every connection, intra-
// or cross-partition, goes through the same avoidRouting.js/libavoid pass
// used by the main renderer, now that all node positions are fixed. This
// is a genuine hybrid, not a pure-ELK mode: ELK only ever answers "how
// should these nodes be arranged inside this one rectangle", the question
// it's actually good at without areas fighting its own algorithm.
                                                                               
                                                                   
                                              
                                         
                                                   
                                          
 
                                                                                  

// partitions: Map(id -> {id, box: {x,y,width,height}, label?})
// elementsByPartition: Map(id -> [{id, box:{width,height}}])
// unassignedElements: [{id, box:{x,y,width,height}}] - kept at their given
//   (already-absolute) position unchanged
// Returns { boxes: Map(id -> {x,y,width,height}) } - absolute, canvas px.
async function layoutWithElkPartitions({ partitions, elementsByPartition, unassignedElements }                             )                                         {
  const elk = await loadElk();
  const boxes = new Map                     ();

  for (const el of unassignedElements) boxes.set(el.id, el.box);

  for (const { id: partitionId, box: partitionBox } of partitions.values()) {
    const elements = elementsByPartition.get(partitionId) || [];
    if (!elements.length) continue;

    const graph          = {
      id: partitionId,
      layoutOptions: { ...COMPACT_SPACING, "elk.algorithm": "layered", "elk.direction": "DOWN" },
      children: elements.map(el => ({ id: el.id, width: el.box.width, height: el.box.height })),
      edges: []
    };
    const result = await elk.layout(graph);
    const children = result.children || [];

    const naturalWidth = Math.max(result.width || 0, ...children.map(c => (c.x ?? 0) + (c.width ?? 0)));
    const naturalHeight = Math.max(result.height || 0, ...children.map(c => (c.y ?? 0) + (c.height ?? 0)));
    // Fit, don't crop: ELK's natural layout for a handful of small nodes is
    // usually far smaller than the partition's authored box (built for
    // Kaavandinho's own, more spacious grid arithmetic), so scaling UP
    // uniformly (never down, never distorting aspect ratio - stretching
    // would make node rectangles look wrong) centres the result inside the
    // available space instead of leaving it stranded in a corner. Genuine
    // overflow (ELK's result bigger than the partition) is left as-is,
    // offset only - matches the overflow philosophy layoutWithElkHierarchy's
    // own sibling code already documents, rather than silently distorting
    // node shapes to force a fit.
    const scale = naturalWidth > 0 && naturalHeight > 0
      ? Math.min(partitionBox.width / naturalWidth, partitionBox.height / naturalHeight, 1)
      : 1;
    const offsetX = partitionBox.x + (partitionBox.width - naturalWidth * scale) / 2;
    const offsetY = partitionBox.y + (partitionBox.height - naturalHeight * scale) / 2;

    for (const child of children) {
      boxes.set(child.id, {
        x: offsetX + (child.x ?? 0) * scale,
        y: offsetY + (child.y ?? 0) * scale,
        width: (child.width ?? 0) * scale,
        height: (child.height ?? 0) * scale
      });
    }
  }

  return { boxes };
}

    Object.assign(module.exports, { layoutWithElk, layoutWithElkHierarchy, layoutWithElkPartitions });
  });
  __define("src/router.ts", function (module) {
// The auto-picked side (src/ports.js) is the direction a connection is
// supposed to leave/arrive from - a "bottom" side means the line must exit
// heading straight down, not immediately jog sideways along the box's edge,
// which is what a naive point-to-point orthogonal router does (and what made
// side-hugging connections look broken - see docs/ROUTING.md). Corners have
// no single exit direction and get no forced stub, falling back to the
// plain point-to-point behavior.
                                                       
                                               
                                                         

const SIDE_DIRECTION                      = { top: { x: 0, y: -1 }, right: { x: 1, y: 0 }, bottom: { x: 0, y: 1 }, left: { x: -1, y: 0 } };
const STUB = 18;

const offset = (point       , dir       )        => ({ x: point.x + dir.x * STUB, y: point.y + dir.y * STUB });

function orthogonalPath(start       , end       , waypoints          = [], ports        = {})         {
  const points          = [start];
  const fromDir = ports.fromSide ? SIDE_DIRECTION[ports.fromSide] : undefined;
  if (fromDir) points.push(offset(start, fromDir));
  points.push(...waypoints);
  const toDir = ports.toSide ? SIDE_DIRECTION[ports.toSide] : undefined;
  if (toDir) points.push(offset(end, toDir));
  points.push(end);

  const routed          = [points[0] ];
  for (let i = 1; i < points.length; i++) {
    const previous = routed.at(-1) , next = points[i] ;
    if (previous.x !== next.x && previous.y !== next.y) routed.push({ x: next.x, y: previous.y });
    routed.push(next);
  }
  return routed.map((point, index) => `${index ? "L" : "M"} ${round(point.x)} ${round(point.y)}`).join(" ");
}
const round = (number        )         => Math.round(number * 100) / 100;

    Object.assign(module.exports, { orthogonalPath, round });
  });
  __define("src/layout.ts", function (module) {
                                                                 
                                               

                                                                             
                            
                                                                                               
                                                   
                                
 
                                           
                                                                                                                                               
                                          
 

function createLayout(model       )         {
  const root = createGridSpace({ x: 0, y: 0, width: model.canvas.width, height: model.canvas.height }, model.grid);

  function resolveBoxes(elements           , elementMap                      )                                                                      {
    const boxes = new Map              ();
    const spaces = new Map                          ([[null, root]]);
    const unresolved = [...elements].filter(element => element.kind !== "badge");

    while (unresolved.length) {
      let progress = false;
      for (let i = unresolved.length - 1; i >= 0; i--) {
        const element = unresolved[i] ;
        const parentId = element.parent || null;
        const parentSpace = spaces.get(parentId);
        if (!parentSpace) continue;

        const rect = parentSpace.box(element.position );
        boxes.set(element.id, rect);
        if (element.grid) spaces.set(element.id, createGridSpace(rect, element.grid));
        unresolved.splice(i, 1);
        progress = true;
      }
      if (!progress) {
        throw new Error(`Could not resolve nested layout for: ${unresolved.map(element => element.id).join(", ")}`);
      }
    }
    return { boxes, spaces };
  }

  return {
    ...root,
    resolveBoxes,
    port: (rect      , side      )        => ({
      top: { x: rect.x + rect.width / 2, y: rect.y },
      right: { x: rect.x + rect.width, y: rect.y + rect.height / 2 },
      bottom: { x: rect.x + rect.width / 2, y: rect.y + rect.height },
      left: { x: rect.x, y: rect.y + rect.height / 2 }
    })[side]
  };
}

function createGridSpace(frame      , grid      )            {
  const padding = Number(grid.padding || 0);
  const gap = Number(grid.gap || 0);
  const innerX = frame.x + padding;
  const innerY = frame.y + padding;
  const innerWidth = frame.width - padding * 2;
  const innerHeight = frame.height - padding * 2;
  const cellWidth = (innerWidth - gap * (grid.columns - 1)) / grid.columns;
  const cellHeight = (innerHeight - gap * (grid.rows - 1)) / grid.rows;
  if (cellWidth <= 0 || cellHeight <= 0) throw new Error("Grid padding and gaps do not fit inside the available frame");

  const point = ({ c, r }                          )        => ({
    x: innerX + c * (cellWidth + gap),
    y: innerY + r * (cellHeight + gap)
  });
  const box = ({ c, r, w, h }          )       => ({
    ...point({ c, r }),
    width: w * cellWidth + (w - 1) * gap,
    height: h * cellHeight + (h - 1) * gap
  });

  return { frame, grid, padding, gap, cellWidth, cellHeight, point, box };
}

    Object.assign(module.exports, { createLayout, createGridSpace });
  });
  __define("src/areas.ts", function (module) {
const { KINDS } = __require("src/model.ts");
const { createGridSpace } = __require("src/layout.ts");
const { resolveTracks } = __require("src/tracks.ts");
// The "authored area document" shape (docs/SPEC.md's area-tree format) -
// deliberately a SEPARATE document shape from model.ts's Model/Element:
// this is the higher-level, human-authored input areas.ts itself compiles
// DOWN INTO a Model-shaped { frames, elements, boxes, ... } result (see
// ResolvedDocument below) that renderer.js and elkLayout.js actually
// consume. `Raw*` types are the untrusted input, permissive with index
// signatures for the same reason model.ts's own Raw* types are.
                                                         
                                                                                                                                 
                                                                                                                                                                      
                                                                                                      
                           
                   
                    
                   
                                   
               
                    
                 
                            
 
                                                                                                                                    
                                                                     
                                                                          
                                                  
                                                                                                                                                 
                                                                          
                                 
                                                                              
                                                                                    
 

                                                                  
                                                                        
                                                                    
                                   
                                 
                                               
                                                         
                                                    
                                                         
 

                                        
                                                                                                                                          

const DEFAULT_TITLE_BAR = 28;

function resolveDocument(doc                )                   {
  if (!doc || typeof doc !== "object") throw new Error("Document must be an object");
  const canvas = doc.canvas                                      ;
  for (const key of ["width", "height"]) if (!((canvas?.[key]          ) > 0)) throw new Error(`canvas.${key} must be a positive number`);
  if (!doc.area || typeof doc.area !== "object") throw new Error("Document needs a root area");

  const warnings           = [];
  const overflowMode = doc.overflow ?? "error";
  const report         = message => {
    if (overflowMode === "warn") warnings.push(message); else throw new Error(message);
  };

  const frames          = [];
  const elements                    = [];
  const boxes = new Map              ();
  const areaBoxes = new Map              ();

  walkArea(doc.area, { x: 0, y: 0, width: doc.canvas.width, height: doc.canvas.height }, "", { frames, elements, boxes, areaBoxes, report });

  // Overlays are z-ordered free-form layers, painted after the area tree, for
  // content that doesn't need (or doesn't fit) the grid's stability
  // guarantees: badges (small target-relative tags) and free elements
  // (any KIND positioned by an absolute canvas-px box, bypassing the grid
  // entirely - e.g. content demoted by an importer because it didn't align
  // to a clean grid cell).
  const overlays = doc.overlays || [];
  for (const overlay of overlays) {
    for (const el of overlay.elements || []) {
      if (el.kind === "badge") {
        const target = typeof el.target === "string" ? el.target : el.target?.id;
        if (!target || !boxes.has(target)) throw new Error(`Badge "${el.id}" references missing target "${target}"`);
        continue;
      }
      if (!KINDS.has(el.kind        ) || el.kind === "badge") throw new Error(`Overlay element "${el.id}" has unsupported kind "${el.kind}"`);
      if (!el.id || boxes.has(el.id)) throw new Error(`Overlay element ids must be present and unique (found "${el.id || ""}")`);
      const box = el.box                                      ;
      for (const key of ["x", "y", "width", "height"]) {
        if (typeof box?.[key] !== "number") throw new Error(`Overlay element "${el.id}".box.${key} must be a number (absolute canvas px)`);
      }
      boxes.set(el.id, el.box );
    }
  }

  // A connection just names two element/frame ids - there is no declared
  // port/side/index to validate any more (see docs/SPEC.md's note on
  // anchors): the renderer always picks the attachment point itself,
  // automatically, from the two boxes' geometry (src/ports.js).
  const connections = doc.connections || [];
  connections.forEach((connection, index) => {
    for (const end of ["from", "to"]         ) {
      const ref = connection[end];
      if (!ref || !boxes.has(ref.element)) throw new Error(`Connection ${index + 1} references missing element "${ref?.element}"`);
      for (const waypoint of connection.waypoints || []) {
        if (typeof waypoint.x !== "number" || typeof waypoint.y !== "number") {
          throw new Error(`Connection ${index + 1} waypoints must be {x, y} in canvas px`);
        }
      }
    }
  });

  const partitions = resolvePartitions(doc, elements);

  return { canvas: doc.canvas, title: doc.title, frames, elements, boxes, areaBoxes, overlays, connections, partitions, warnings };
}

function walkArea(area          , box      , path        , ctx         )       {
  const label = path || "root area";
  ctx.areaBoxes.set(path || "/", box);

  let content = inset(box, Number(area.padding || 0));
  if (area.frame) {
    if (!["container", "outline", "shape"].includes(area.frame.kind)) throw new Error(`${label} frame kind must be container, outline or shape`);
    const frameId = area.frame.id || `area:${path || "/"}`;
    if (ctx.boxes.has(frameId)) throw new Error(`Frame id "${frameId}" is not unique`);
    ctx.boxes.set(frameId, box);
    ctx.frames.push({ ...area.frame, id: frameId, box });
    if (area.frame.label) {
      const titleBar = Number((area.frame.style?.titleBarHeight                      ) ?? DEFAULT_TITLE_BAR);
      content = { ...content, y: content.y + titleBar, height: content.height - titleBar };
    }
  }
  if (content.width <= 0 || content.height <= 0) ctx.report(`${label} has no room left inside padding/title`);

  const isSplit = area.map != null || area.areas != null;
  if (isSplit && area.content) throw new Error(`${label} cannot be both a split (map/areas) and a leaf (content)`);
  if (isSplit) return walkSplit(area, content, path, ctx, label);
  if (area.content) return walkLeaf(area.content, content, path, ctx, label);
  throw new Error(`${label} must define either map+areas or content`);
}

                                                                                        

function walkSplit(area          , content      , path        , ctx         , label        )       {
  if (!area.map || !area.areas) throw new Error(`${label} split needs both map and areas`);
  const gap = Number(area.gap || 0);
  const columns = resolveTracks(area.columns, content.width, gap, `${label}.columns`, ctx.report);
  const rows = resolveTracks(area.rows, content.height, gap, `${label}.rows`, ctx.report);

  if (!Array.isArray(area.map) || area.map.length !== rows.length) throw new Error(`${label}.map must have ${rows.length} rows`);
  area.map.forEach((row, r) => {
    if (!Array.isArray(row) || row.length !== columns.length) throw new Error(`${label}.map[${r}] must have ${columns.length} cells`);
  });

  const spans = new Map              ();
  area.map.forEach((row, r) => row.forEach((name, c) => {
    if (name === ".") return;
    const span = spans.get(name) || { minC: c, maxC: c, minR: r, maxR: r, cells: 0 };
    span.minC = Math.min(span.minC, c); span.maxC = Math.max(span.maxC, c);
    span.minR = Math.min(span.minR, r); span.maxR = Math.max(span.maxR, r);
    span.cells++;
    spans.set(name, span);
  }));

  const defined = new Set(Object.keys(area.areas));
  for (const [name, span] of spans) {
    if (!defined.has(name)) throw new Error(`${label}.map names undefined area "${name}"`);
    if (span.cells !== (span.maxC - span.minC + 1) * (span.maxR - span.minR + 1)) {
      throw new Error(`${label}.map cells for "${name}" must form a contiguous rectangle`);
    }
  }
  for (const name of defined) if (!spans.has(name)) throw new Error(`${label}.areas["${name}"] does not appear in the map`);

  for (const [name, span] of spans) {
    const x = content.x + columns[span.minC] .start;
    const y = content.y + rows[span.minR] .start;
    const childBox       = {
      x, y,
      width: columns[span.maxC] .start + columns[span.maxC] .size - columns[span.minC] .start,
      height: rows[span.maxR] .start + rows[span.maxR] .size - rows[span.minR] .start
    };
    walkArea(area.areas[name] , childBox, path ? `${path}/${name}` : name, ctx);
  }
}

function walkLeaf(content                 , box      , path        , ctx         , label        )       {
  if (content.layout !== "grid") throw new Error(`${label} content.layout must be "grid" (v1)`);
  const grid = { gap: 0, padding: 0, ...content.grid }        ;
  let space           ;
  try {
    space = createGridSpace(box, grid);
  } catch (cause) {
    ctx.report(`${label}: ${(cause         ).message}`);
    // warn mode: keep rendering with a minimum frame large enough for 1px cells
    const minWidth = (grid.padding ?? 0) * 2 + (grid.gap ?? 0) * (grid.columns - 1) + grid.columns;
    const minHeight = (grid.padding ?? 0) * 2 + (grid.gap ?? 0) * (grid.rows - 1) + grid.rows;
    space = createGridSpace({ ...box, width: Math.max(box.width, minWidth), height: Math.max(box.height, minHeight) }, grid);
  }
  const list = content.elements || [];
  const spaces = new Map                          ([[null, space]]);
  const unresolved = [...list];

  while (unresolved.length) {
    let progress = false;
    for (let i = unresolved.length - 1; i >= 0; i--) {
      const element = unresolved[i] ;
      validateLeafElement(element, ctx, label);
      const parentSpace = spaces.get(element.parent || null);
      if (!parentSpace) continue;
      const rect = parentSpace.box(element.position );
      ctx.boxes.set(element.id , rect);
      ctx.elements.push({ ...element, area: path });
      if (element.grid) spaces.set(element.id , createGridSpace(rect, { gap: 0, padding: 0, ...element.grid }        ));
      unresolved.splice(i, 1);
      progress = true;
    }
    if (!progress) throw new Error(`${label}: could not resolve elements ${unresolved.map(e => e.id).join(", ")} (missing/cyclic parent?)`);
  }
}

function validateLeafElement(element                , ctx         , label        )       {
  if (!element.id) throw new Error(`${label} has an element without id`);
  if (ctx.boxes.has(element.id)) throw new Error(`Element id "${element.id}" is not unique`);
  if (!KINDS.has(element.kind        ) || element.kind === "badge") throw new Error(`Element "${element.id}" has unsupported kind "${element.kind}" for leaf content`);
  const pos = element.position                                      ;
  for (const key of ["c", "r", "w", "h"]) {
    if (typeof pos?.[key] !== "number") throw new Error(`position.${key} for "${element.id}" must be a number`);
  }
}

// Partitions (v1, experimental - see docs/SPEC.md §12 and docs/ROADMAP.md's
// "Partitioned ELK experiment"): a FLAT, non-overlapping set of named
// rectangles, entirely separate from the area tree above. Unlike an area,
// a partition carries no layout arithmetic of its own and positions
// nothing - it is pure metadata an element may opt into via its own
// `partition` field (already passed through unchanged by `{...element}` in
// walkLeaf, since it's just another key on the author's element object).
// The only consumer today is layoutWithElkPartitions (src/elkLayout.js):
// every element tagged with a given partition id must end up somewhere
// inside that partition's box, nowhere else - deliberately weaker than the
// area tree's stability contract (§3), on purpose, as a separate
// experiment in what ELK can be trusted to decide on its own.
function resolvePartitions(doc                , elements                   )                         {
  const list = doc.partitions || [];
  const partitions = new Map                   ();
  for (const p of list) {
    if (!p.id || partitions.has(p.id)) throw new Error(`Partition ids must be present and unique (found "${p.id || ""}")`);
    const box = p.box                                      ;
    for (const key of ["x", "y", "width", "height"]) {
      if (typeof box?.[key] !== "number") throw new Error(`Partition "${p.id}".box.${key} must be a number (absolute canvas px)`);
    }
    if (p.box .x < 0 || p.box .y < 0 || p.box .x + p.box .width > doc.canvas.width || p.box .y + p.box .height > doc.canvas.height) {
      throw new Error(`Partition "${p.id}" box must lie within the canvas`);
    }
    partitions.set(p.id, { id: p.id, box: p.box , label: p.label });
  }
  const ids = [...partitions.values()];
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      if (boxesOverlap(ids[i] .box, ids[j] .box)) throw new Error(`Partitions "${ids[i] .id}" and "${ids[j] .id}" overlap - partitions must never overlap`);
    }
  }
  for (const element of elements) {
    if (element.partition != null && !partitions.has(element.partition)) {
      throw new Error(`Element "${element.id}" references undeclared partition "${element.partition}"`);
    }
  }
  return partitions;
}

function boxesOverlap(a      , b      )          {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

function inset(box      , padding        )       {
  return { x: box.x + padding, y: box.y + padding, width: box.width - padding * 2, height: box.height - padding * 2 };
}

    Object.assign(module.exports, { resolveDocument });
  });
  __define("src/tracks.ts", function (module) {
                                                   
                                                     
                                               

function parseTrack(value         , name        )        {
  if (typeof value === "number" && value > 0) return { px: value };
  if (typeof value === "string") {
    const fr = value.match(/^(\d*\.?\d+)fr$/);
    if (fr && Number(fr[1]) > 0) return { fr: Number(fr[1]) };
    const px = value.match(/^\d*\.?\d+$/);
    if (px && Number(value) > 0) return { px: Number(value) };
  }
  throw new Error(`${name} has invalid track "${value}" (use a px number or "Nfr")`);
}

function resolveTracks(tracks         , available        , gap        , name        , report        )         {
  if (!Array.isArray(tracks) || !tracks.length) throw new Error(`${name} must be a non-empty track array`);
  const parsed = tracks.map((track, index) => parseTrack(track, `${name}[${index}]`));
  const fixed = parsed.reduce((sum, track) => sum + (track.px || 0), 0);
  const frTotal = parsed.reduce((sum, track) => sum + (track.fr || 0), 0);
  const remaining = available - gap * (parsed.length - 1) - fixed;
  if (remaining < 0) report(`${name} overflows its area by ${-remaining}px`);
  const frUnit = frTotal ? Math.max(remaining, 0) / frTotal : 0;
  if (frTotal && frUnit === 0) report(`${name} leaves no space for fr tracks`);

  let cursor = 0;
  return parsed.map(track => {
    const size = track.px ?? track.fr  * frUnit;
    const cell = { start: cursor, size };
    cursor += size + gap;
    return cell;
  });
}

    Object.assign(module.exports, { parseTrack, resolveTracks });
  });
  __define("src/model.ts", function (module) {
// The Kaavandinho document shape (docs/SPEC.md) - this file both validates
// an untrusted, JSON.parse()'d document AND is the source of truth for its
// types. `Raw*` types describe the AUTHORED (untrusted) input, permissive
// with index signatures since a document may carry extra fields (label,
// style, ...) this validator doesn't care about; the non-`Raw` `Element`/
// `Model` types describe what validateModel() guarantees on its way OUT -
// every downstream module (layout.ts, renderer.js, ports.js, ...) builds
// on those, not the raw shape.
                                                                                 
const KINDS            = new Set(["container", "outline", "shape", "node", "badge", "text"]);

                                                                                       
                                                                        

                             
              
                
                  
              
                      
                                   
                         
 
                                                                      

                                                                          
                                                                                              
                                                         
                                                     
                           
                  
              
                      
                             
                         
 

                                         
                 
             
                            
                      
                                   
 

function object(value         , name        )       {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${name} must be an object`);
}

function validateGrid(grid         , name        )                       {
  object(grid, name);
  const g = grid                           ;
  for (const key of ["columns", "rows"]) {
    if (!Number.isInteger(g[key]) || (g[key]          ) < 1) throw new Error(`${name}.${key} must be a positive integer`);
  }
  for (const key of ["gap", "padding"]) {
    if (g[key] != null && (!((g[key]          ) >= 0) || typeof g[key] !== "number")) throw new Error(`${name}.${key} must be a non-negative number`);
  }
}

function validateModel(model          )        {
  object(model, "Diagram"); object(model.canvas, "canvas"); validateGrid(model.grid, "grid");
  const canvas = model.canvas                                      ;
  for (const key of ["width", "height"]) if (!((canvas[key]          ) > 0)) throw new Error(`canvas.${key} must be a positive number`);
  if (!Array.isArray(model.layers)) throw new Error("layers must be an array");

  const elements               = model.layers.flatMap((layer, li) => {
    object(layer, `layers[${li}]`);
    if (!Array.isArray(layer.elements)) throw new Error(`layers[${li}].elements must be an array`);
    return layer.elements;
  });
  const ids = new Set        ();
  elements.forEach((element, index) => {
    object(element, `element ${index}`);
    if (!element.id || ids.has(element.id)) throw new Error(`Element IDs must be present and unique (found "${element.id || ""}")`);
    ids.add(element.id);
    if (!KINDS.has(element.kind        )) throw new Error(`Element "${element.id}" has unsupported kind "${element.kind}"`);
    if (element.kind === "badge") {
      if (!element.target) throw new Error(`Badge "${element.id}" needs a target`);
    } else {
      object(element.position, `position for "${element.id}"`);
      const pos = element.position                                      ;
      for (const key of ["c", "r", "w", "h"]) if (typeof pos[key] !== "number") throw new Error(`position.${key} for "${element.id}" must be a number`);
      if (element.grid) validateGrid(element.grid, `grid for "${element.id}"`);
    }
  });
  const typedElements = elements             ;

  const elementMap = new Map                 (typedElements.map(e => [e.id, e]));
  typedElements.forEach(element => {
    if (element.parent) {
      const parent = elementMap.get(element.parent);
      if (!parent) throw new Error(`Element "${element.id}" references missing parent "${element.parent}"`);
      if (!parent.grid) throw new Error(`Parent "${element.parent}" needs a grid for child "${element.id}"`);
      let cursor                      = parent;
      while (cursor?.parent) {
        if (cursor.parent === element.id) throw new Error(`Parent cycle detected at "${element.id}"`);
        cursor = elementMap.get(cursor.parent);
      }
    }
  });

  typedElements.filter(e => e.kind === "badge").forEach(e => {
    const target = typeof e.target === "string" ? e.target : e.target .id;
    if (!ids.has(target)) throw new Error(`Badge "${e.id}" references missing target "${target}"`);
  });

  // A connection just names two element ids - there is no declared
  // port/side to validate any more (see docs/SPEC.md's note on anchors):
  // the renderer always picks the attachment point itself, automatically,
  // from the two elements' geometry (src/ports.js).
  const connections = model.connections || [];
  if (!Array.isArray(connections)) throw new Error("connections must be an array");
  connections.forEach((connection, index) => {
    for (const end of ["from", "to"]         ) {
      object(connection[end], `connections[${index}].${end}`);
      if (!ids.has(connection[end].element)) throw new Error(`Connection ${index + 1} references missing element "${connection[end].element}"`);
    }
  });
  return { ...model, canvas: model.canvas          , grid: model.grid        , connections, elements: typedElements, elementMap };
}

    Object.assign(module.exports, { validateModel, KINDS });
  });
  __require("app.js");
})();
