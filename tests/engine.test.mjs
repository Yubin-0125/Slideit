import { test } from "node:test";
import assert from "node:assert/strict";
import sample from "../samples/slides.json" with { type: "json" };
import { deckSchema } from "../src/schema.ts";
import { review } from "../src/review.ts";
import { presentation } from "../src/export.ts";
const base = {
  type: "shape",
  shape: "rect",
  fill: "#000000",
  x: 10,
  y: 20,
  width: 100,
  height: 60,
};
function fixture(...items) {
  return {
    ...sample,
    slides: [
      {
        ...sample.slides[0],
        elements: items.map((o, i) => ({ ...base, id: "item" + i, ...o })),
      },
    ],
  };
}
test("Reject invalid fields, duplicate IDs and missing properties", () => {
  for (const d of [
    fixture({ opacity: 2 }),
    fixture({ id: "s1" }),
    fixture({ width: undefined }),
    fixture({ height: -3 }),
    fixture({ fill: "red" }),
    fixture({ id: "x" }, { id: "x" }),
    fixture({ typo: 0 }),
    { ...sample, width: 100 },
  ])
    assert(!deckSchema.safeParse(d).success);
});
test("Layer ordering is stable for equal zIndex", () => {
  assert.deepEqual(
    deckSchema
      .parse(fixture({}, { zIndex: -1 }, {}))
      .slides[0].elements.map((e) => e.id),
    ["item1", "item0", "item2"],
  );
});
test("Ignore edges and decoration for overlap, check rotated bounds", () => {
  const check = (...items) =>
    review(deckSchema.parse(fixture(...items)), () => false).map(
      (i) => i.message,
    );
  assert.equal(check({}, {}).length, 1);
  assert.deepEqual(check({}, { x: 110 }, { decorative: true }), []);
  assert.deepEqual(check({ y: 0, rotation: 90, decorative: true }), [
    "슬라이드 영역 이탈",
  ]);
});
test("Sample exports editable OOXML with each object in order", async () => {
  const deck = deckSchema.parse(sample);
  assert.equal(deck.slides.length, 5);
  assert.deepEqual(
    review(deck, () => false),
    [],
  );
  const data = await presentation(deck).write({
    outputType: "nodebuffer",
    compression: false,
  });
  const xml = data.toString("utf8");
  const slides = xml.match(/<p:sld\b[\s\S]*?<\/p:sld>/g);
  assert.equal(slides.length, deck.slides.length);
  slides.forEach((s, i) => {
    const objs = s.match(/<p:(?:sp|pic)\b[\s\S]*?<\/p:(?:sp|pic)>/g) ?? [];
    assert.equal(objs.length, deck.slides[i].elements.length);
    objs.forEach((o, j) => {
      const e = deck.slides[i].elements[j];
      if (e.type === "text") assert.match(o, /<a:t>/);
      else if (e.type === "image") assert.match(o, /<p:pic>/);
      else if (e.type === "arrow")
        assert.match(o, /<a:tailEnd type="triangle"/);
      else assert(o.includes('prst="' + (e.shape ?? "line") + '"'));
    });
  });
});
