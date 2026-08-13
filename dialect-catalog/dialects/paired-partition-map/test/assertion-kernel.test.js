// Milestone 7: unit tests for the dialect-agnostic box-relation kernel -
// deliberately generic (small hand-picked numeric boxes, no
// paired-partition-map fixtures involved) to prove the kernel itself is a
// reusable piece, not something implicitly coupled to this one dialect.
import { test } from "node:test";
import assert from "node:assert/strict";
import { inside, contains, intersects, disjoint, touches, clearance, leftOf, rightOf, above, below, alignedX, alignedY } from "../src/assertion-kernel.js";

const box = (x, y, width, height) => ({ x, y, width, height });

test("inside/contains: a box fully within another", () => {
  const outer = box(0, 0, 100, 100);
  const inner = box(10, 10, 20, 20);
  assert.equal(inside(inner, outer), true);
  assert.equal(contains(outer, inner), true);
  assert.equal(inside(outer, inner), false);
});

test("inside: touching the outer boundary exactly still counts as inside (closed rectangles)", () => {
  const outer = box(0, 0, 100, 100);
  const flush = box(0, 0, 100, 100);
  assert.equal(inside(flush, outer), true);
});

test("inside: a box that pokes outside on one edge is not inside", () => {
  const outer = box(0, 0, 100, 100);
  const poking = box(90, 10, 20, 20);
  assert.equal(inside(poking, outer), false);
});

test("intersects/disjoint: overlapping boxes", () => {
  const a = box(0, 0, 10, 10);
  const b = box(5, 5, 10, 10);
  assert.equal(intersects(a, b), true);
  assert.equal(disjoint(a, b), false);
});

test("intersects/disjoint: separated boxes", () => {
  const a = box(0, 0, 10, 10);
  const b = box(50, 50, 10, 10);
  assert.equal(intersects(a, b), false);
  assert.equal(disjoint(a, b), true);
});

test("touches: boxes sharing exactly one edge are disjoint (no area overlap) but touching", () => {
  const a = box(0, 0, 10, 10);
  const b = box(10, 0, 10, 10); // flush against a's right edge
  assert.equal(intersects(a, b), false);
  assert.equal(disjoint(a, b), true);
  assert.equal(touches(a, b), true);
  assert.equal(clearance(a, b), 0);
});

test("touches: a genuine gap is disjoint but does NOT touch", () => {
  const a = box(0, 0, 10, 10);
  const b = box(20, 0, 10, 10);
  assert.equal(touches(a, b), false);
  assert.equal(clearance(a, b), 10);
});

test("clearance: diagonal gap uses Euclidean distance between nearest corners", () => {
  const a = box(0, 0, 10, 10);
  const b = box(13, 14, 10, 10); // 3px gap in x, 4px gap in y -> 3-4-5 triangle
  assert.equal(clearance(a, b), 5);
});

test("clearance: overlapping boxes report 0, not a negative depth (overlap severity is intersects's job)", () => {
  const a = box(0, 0, 10, 10);
  const b = box(5, 5, 10, 10);
  assert.equal(clearance(a, b), 0);
});

test("leftOf/rightOf/above/below", () => {
  const a = box(0, 0, 10, 10);
  const b = box(20, 0, 10, 10);
  const c = box(0, 20, 10, 10);
  assert.equal(leftOf(a, b), true);
  assert.equal(rightOf(b, a), true);
  assert.equal(above(a, c), true);
  assert.equal(below(c, a), true);
  assert.equal(leftOf(b, a), false);
});

test("alignedX/alignedY: exact match required by default, tolerance widens it", () => {
  const a = box(10, 5, 20, 20);
  const b = box(10, 5.4, 20, 30);
  assert.equal(alignedX(a, b), true); // x matches exactly
  assert.equal(alignedY(a, b), false); // y off by 0.4, default tolerance 0
  assert.equal(alignedY(a, b, 0.5), true);
});
