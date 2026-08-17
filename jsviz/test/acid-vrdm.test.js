// The acid test: a realistic VR/DM-style diagram, edited by adding actors,
// a Compensation service block and external systems — the exact scenario
// from the project's founding motivation (comparing the two reference
// images). Every box that existed before the edit must render pixel
// identically after it; only new elements may appear.
import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveDocument } from "../src/areas.ts";
import { buildBefore, buildAfter, COMMON_ELEMENT_IDS } from "../fixtures/vr-dm.js";

const AREA_PATHS = ["/", "actors", "dm", "dm/modulith", "dm/integrations", "external"];

test("acid test: adding actors, a compensation service and external systems disturbs nothing pre-existing", () => {
  const before = resolveDocument(buildBefore());
  const after = resolveDocument(buildAfter());

  for (const path of AREA_PATHS) {
    assert.deepEqual(after.areaBoxes.get(path), before.areaBoxes.get(path), `area "${path}" box must be unchanged`);
  }
  for (const id of COMMON_ELEMENT_IDS) {
    assert.deepEqual(after.boxes.get(id), before.boxes.get(id), `element "${id}" box must be unchanged`);
  }

  const added = ["vrAzureAd", "matkalla", "vrfi", "akseli", "forteActor", "apim2",
    "compensationService", "trainApiLambda", "channelHandler", "inventory", "forteSystem"];
  for (const id of added) assert.ok(after.boxes.get(id), `new element "${id}" should have resolved a box`);

  assert.equal(before.elements.length + added.length, after.elements.length);
  assert.equal(before.connections.length, after.connections.length, "shared connections are untouched by the edit");
});

test("acid test: connections common to both versions still resolve to the same endpoints", () => {
  const before = resolveDocument(buildBefore());
  const after = resolveDocument(buildAfter());
  for (let i = 0; i < before.connections.length; i++) {
    assert.deepEqual(after.connections[i], before.connections[i]);
  }
});
