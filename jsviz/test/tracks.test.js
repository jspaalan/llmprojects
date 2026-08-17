import { test } from "node:test";
import assert from "node:assert/strict";
import { parseTrack, resolveTracks } from "../src/tracks.ts";

const fail = message => { throw new Error(message); };

test("parses px numbers, numeric strings and fr strings", () => {
  assert.deepEqual(parseTrack(230, "t"), { px: 230 });
  assert.deepEqual(parseTrack("230", "t"), { px: 230 });
  assert.deepEqual(parseTrack("2fr", "t"), { fr: 2 });
  assert.deepEqual(parseTrack("1.5fr", "t"), { fr: 1.5 });
  assert.throws(() => parseTrack("2em", "t"), /invalid track/);
  assert.throws(() => parseTrack("-3", "t"), /invalid track/);
});

test("distributes remaining space by fr weights after fixed tracks and gaps", () => {
  const cells = resolveTracks(["100", "1fr", "3fr"], 520, 10, "cols", fail);
  // available 520 - 2 gaps (20) - fixed 100 = 400 → 1fr = 100
  assert.deepEqual(cells.map(c => c.size), [100, 100, 300]);
  assert.deepEqual(cells.map(c => c.start), [0, 110, 220]);
});

test("all-fr tracks split the full space", () => {
  const cells = resolveTracks(["1fr", "1fr"], 200, 0, "cols", fail);
  assert.deepEqual(cells.map(c => c.size), [100, 100]);
});

test("overflow reports through the handler", () => {
  assert.throws(() => resolveTracks(["300", "1fr"], 200, 0, "cols", fail), /overflows/);
  const warnings = [];
  const cells = resolveTracks(["300", "1fr"], 200, 0, "cols", m => warnings.push(m));
  assert.equal(warnings.length, 2); // overflow + no space for fr
  assert.equal(cells[1].size, 0);
});
