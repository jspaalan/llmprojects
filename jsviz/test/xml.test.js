import { test } from "node:test";
import assert from "node:assert/strict";
import { parseXml, findAll, findChild, decodeEntities } from "../src/importers/xml.ts";

test("parses nested elements, attributes and text", () => {
  const doc = parseXml('<a x="1"><b y="2">hi</b><c/></a>');
  assert.equal(doc.tag, "a");
  assert.equal(doc.attrs.x, "1");
  assert.equal(doc.children.length, 2);
  assert.equal(doc.children[0].tag, "b");
  assert.equal(doc.children[0].attrs.y, "2");
  assert.equal(doc.children[0].children[0].text, "hi");
  assert.equal(doc.children[1].tag, "c");
  assert.deepEqual(doc.children[1].children, []);
});

test("skips the XML declaration, comments and DOCTYPE", () => {
  const doc = parseXml('<?xml version="1.0"?><!DOCTYPE x><!-- hi --><root><!-- inner --><a/></root>');
  assert.equal(doc.tag, "root");
  assert.equal(doc.children.length, 1);
  assert.equal(doc.children[0].tag, "a");
});

test("decodes entities in attributes and text", () => {
  const doc = parseXml('<a t="&lt;b&gt; &amp; &#65;">line1&lt;br/&gt;</a>');
  assert.equal(doc.attrs.t, "<b> & A");
  assert.equal(doc.children[0].text, "line1<br/>");
});

test("handles CDATA sections", () => {
  const doc = parseXml("<a><![CDATA[<raw> & stuff]]></a>");
  assert.equal(doc.children[0].text, "<raw> & stuff");
});

test("findAll / findChild search descendants in document order", () => {
  const doc = parseXml("<root><g><a id='1'/></g><a id='2'/></root>");
  const all = findAll(doc, "a");
  assert.equal(all.length, 2);
  assert.equal(all[0].attrs.id, "1");
  assert.equal(all[1].attrs.id, "2");
  assert.equal(findChild(doc, "g").tag, "g");
  assert.equal(findChild(doc, "missing"), null);
});

test("decodeEntities leaves unknown entities untouched", () => {
  assert.equal(decodeEntities("a &unknown; b"), "a &unknown; b");
});
