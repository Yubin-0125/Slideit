import test from "node:test";
import assert from "node:assert/strict";
import { families, pickRule } from "../server/design/library.mjs";
import { queryFor, candidate, retrieve } from "../server/design/commons.mjs";
import { plan, req } from "./design-fixture.mjs";
import { design } from "../server/design/layout.mjs";
import { review } from "../src/review.ts";
test("Every cached reference has traceable individual page evidence and affects composition", async () => {
  const hashes = new Set();
  for (const family of families.values()) {
    assert.match(
      family.source,
      /^https:\/\/www.slidescarnival.com\/template\//,
    );
    for (const r of family.slides) {
      assert.ok(r.composition && r.preview && r.sha256.length === 64);
      assert.ok(!hashes.has(r.sha256));
      hashes.add(r.sha256);
    }
    const { deck, rules, attribution } = await design(
      req,
      { ...plan, reference: family.key },
      [],
    );
    assert.equal(rules.autoReference.title, family.title);
    assert.equal(
      rules.autoReference.pages[0].id,
      pickRule(family, plan.pages[0], 0, []).id,
    );
    assert.match(attribution, /CC BY 4.0/);
    assert.deepEqual(
      review(deck, () => false),
      [],
    );
  }
  assert.ok(hashes.size >= 30);
});
test("Network search excludes opt-outs, private strings, redirects and disallowed licenses", async () => {
  assert.equal(queryFor({ visual: "photo", search: "user@example.org" }), null);
  assert.equal(
    queryFor({ visual: "photo", search: "private/path?secret" }),
    null,
  );
  assert.equal(queryFor({ visual: "type", search: "object" }), null);
  assert.equal(
    queryFor({ visual: "photo", search: "Common raven" }),
    "Common raven",
  );
  for (const r of [
    req,
    { ...req, webImages: true, designNotes: "사진 없이" },
  ]) {
    assert.deepEqual(
      (
        await retrieve(
          r,
          { pages: [{ visual: "photo", search: "aerial view" }] },
          [],
          new AbortController().signal,
        )
      ).queries,
      [],
    );
  }
  const i = {
    width: 1920,
    height: 1200,
    mime: "image/jpeg",
    url: "https://upload.wikimedia.org/wikipedia/commons/a/b/x.jpg",
    extmetadata: {
      Artist: { value: "<a>Photographer</a>" },
      LicenseShortName: { value: "CC BY 4.0" },
      LicenseUrl: { value: "https://creativecommons.org/licenses/by/4.0/" },
    },
  };
  const row = { title: "File:Sample.jpg", pageid: 8, imageinfo: [i] };
  assert.equal(candidate(row).author, "Photographer");
  i.thumburl = "https://evil.invalid/example";
  assert.equal(candidate(row), undefined);
  delete i.thumburl;
  i.extmetadata.LicenseShortName.value = "CC BY-NC-ND 4.0";
  assert.equal(candidate(row), undefined);
});
import { assess, repairDesign } from "../server/design/quality.mjs";
import { deckSchema } from "../src/schema.ts";
import { revisionRequest } from "../server/design/revision.mjs";
test("A title with slight right padding beyond a dark panel retains white contrast", () => {
  const deck = deckSchema.parse({
    version: 1,
    width: 1920,
    height: 1080,
    title: "contrast",
    slides: [
      {
        id: "s",
        title: "Title",
        background: { color: "#FFFFFF" },
        elements: [
          {
            id: "band",
            type: "shape",
            x: 0,
            y: 0,
            width: 670,
            height: 1080,
            shape: "rect",
            fill: "#173C55",
            decorative: true,
          },
          {
            id: "title",
            type: "text",
            text: "Title",
            x: 115,
            y: 365,
            width: 560,
            height: 150,
            color: "#808080",
            fontFamily: "Arial",
            fontSize: 90,
          },
        ],
      },
    ],
  });
  repairDesign(deck, assess(deck, req));
  assert.equal(deck.slides[0].elements[1].color, "#FFFFFF");
});
test("A full reply to a partial revision preserves unrelated slides", () => {
  const patch = revisionRequest(JSON.stringify(plan), false, [
    { page: 2, message: "edit" },
  ]);
  const pages = plan.pages.map((p) => ({ ...p, title: "revised" }));
  const next = patch.merge({ pages });
  assert.equal(next.pages[2].title, "revised");
  assert.deepEqual(next.pages[0], plan.pages[0]);
});
