import { test } from "node:test";
import assert from "node:assert/strict";
import { h, text, serialize } from "../src/vdom.js";

test("serializes attributes, skipping null/undefined", () => {
  const node = h("g", { x: 1, y: 2, width: 10, fill: null, opacity: undefined });
  assert.equal(serialize(node), `<g x="1" y="2" width="10"></g>`);
});

test("void tags without children self-close", () => {
  assert.equal(serialize(h("line", { x1: 0, y1: 0, x2: 1, y2: 1 })), `<line x1="0" y1="0" x2="1" y2="1"/>`);
});

test("nests children and text nodes", () => {
  const node = h("text", { x: 5 }, [h("tspan", { dy: "1.2em" }, [text("Hello")])]);
  assert.equal(serialize(node), `<text x="5"><tspan dy="1.2em">Hello</tspan></text>`);
});

test("escapes text and attribute values", () => {
  assert.equal(serialize(text("A & B < C > D")), "A &amp; B &lt; C &gt; D");
  assert.equal(serialize(h("g", { "data-label": `"quoted" & <tag>` })), `<g data-label="&quot;quoted&quot; &amp; &lt;tag>"></g>`);
});

test("h() drops falsy children so conditional rendering is safe", () => {
  const node = h("g", {}, [h("rect", {}), false, null, undefined]);
  assert.equal(node.children.length, 1);
});
