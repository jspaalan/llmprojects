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
async function loadElk() {
  if (typeof window !== "undefined" && window.ELK) return new window.ELK();
  const mod = await import("elkjs");
  const ELK = mod.default || mod;
  return new ELK();
}

// elements: [{ id, box: {width, height} }] - only size matters, position is
//   entirely ELK's to decide.
// connections: [{ key, from, to }] - element ids only; ELK picks its own
//   attachment sides.
// Returns { boxes: Map(id -> {x,y,width,height}), routes: Map(key -> points),
// canvas: {width, height} }.
export async function layoutWithElk({ elements, connections }) {
  const elk = await loadElk();
  const idSet = new Set(elements.map(el => el.id));

  const graph = {
    id: "root",
    layoutOptions: { "elk.algorithm": "layered", "elk.edgeRouting": "ORTHOGONAL", "elk.direction": "DOWN" },
    children: elements.map(el => ({ id: el.id, width: el.box.width, height: el.box.height })),
    edges: connections
      .filter(c => idSet.has(c.from) && idSet.has(c.to))
      .map(c => ({ id: String(c.key), sources: [c.from], targets: [c.to] }))
  };

  const result = await elk.layout(graph);

  const boxes = new Map((result.children || []).map(c => [c.id, { x: c.x, y: c.y, width: c.width, height: c.height }]));
  const routes = new Map();
  for (const edge of result.edges || []) {
    const points = [];
    for (const section of edge.sections || []) {
      points.push(section.startPoint);
      points.push(...(section.bendPoints || []));
      points.push(section.endPoint);
    }
    routes.set(edge.id, points);
  }

  const margin = 40;
  const maxX = [...boxes.values()].reduce((m, b) => Math.max(m, b.x + b.width), result.width || 0);
  const maxY = [...boxes.values()].reduce((m, b) => Math.max(m, b.y + b.height), result.height || 0);
  return { boxes, routes, canvas: { width: maxX + margin, height: maxY + margin } };
}
