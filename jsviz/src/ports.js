// Port model (Kaavandinho v1 phase 3, see SPEC §6). Every element side may
// declare an arbitrary, explicit number of ports (never inferred from usage,
// so adding a 16th connection never re-spaces the existing 15 — stability
// applies to ports exactly as it applies to areas). Corners are single
// fixed anchors, unaffected by declared side counts.
export const SIDES = ["top", "right", "bottom", "left"];
export const CORNERS = ["top-left", "top-right", "bottom-left", "bottom-right"];

export function validatePortsDeclaration(ports, label) {
  if (ports == null) return;
  if (typeof ports !== "object" || Array.isArray(ports)) throw new Error(`${label}.ports must be an object`);
  for (const [side, count] of Object.entries(ports)) {
    if (!SIDES.includes(side)) throw new Error(`${label}.ports has unknown side "${side}"`);
    if (!Number.isInteger(count) || count < 1) throw new Error(`${label}.ports.${side} must be a positive integer`);
  }
}

export function validatePortRef(ref, declaredPorts, label) {
  if (!SIDES.includes(ref.port) && !CORNERS.includes(ref.port)) throw new Error(`${label} has invalid port "${ref.port}"`);
  if (CORNERS.includes(ref.port)) {
    if (ref.index != null) throw new Error(`${label}: corner port "${ref.port}" does not take an index`);
    return;
  }
  const count = declaredPorts?.[ref.port] ?? 1;
  if (count > 1) {
    if (!Number.isInteger(ref.index) || ref.index < 1 || ref.index > count) {
      throw new Error(`${label}: side "${ref.port}" declares ${count} ports; index must be an integer 1..${count}`);
    }
  } else if (ref.index != null && ref.index !== 1) {
    throw new Error(`${label}: side "${ref.port}" has only 1 port; index must be 1 or omitted`);
  }
}

// Evenly distributes N ports along a side by splitting it into N equal
// slots and anchoring each port at its slot's center — e.g. for N=15,
// index 8 sits at 7.5/15 of the side length. N=1 (the default) resolves to
// the exact midpoint, so untouched v1 connections keep their old geometry.
// Exported separately from portPoint() because the obstacle-avoiding router
// (src/avoidRouting.js) needs this same fraction to place a proportional
// connection pin on a side, not just the absolute pixel point.
export function portFraction(ref, declaredPorts = {}) {
  const count = declaredPorts[ref.port] ?? 1;
  const index = ref.index ?? 1;
  return (index - 0.5) / count;
}

export function portPoint(box, ref, declaredPorts = {}) {
  if (CORNERS.includes(ref.port)) {
    return {
      "top-left": { x: box.x, y: box.y },
      "top-right": { x: box.x + box.width, y: box.y },
      "bottom-left": { x: box.x, y: box.y + box.height },
      "bottom-right": { x: box.x + box.width, y: box.y + box.height }
    }[ref.port];
  }
  const t = portFraction(ref, declaredPorts);
  switch (ref.port) {
    case "top": return { x: box.x + t * box.width, y: box.y };
    case "bottom": return { x: box.x + t * box.width, y: box.y + box.height };
    case "left": return { x: box.x, y: box.y + t * box.height };
    case "right": return { x: box.x + box.width, y: box.y + t * box.height };
  }
}
