import { test } from "node:test";
import { strict as assert } from "node:assert";
import { cropFor, direct, purpose } from "../server/design/direction.mjs";
import { evaluatePick, frame } from "../server/design/curator.mjs";
import { searchPhotos } from "../server/design/assets.mjs";
import { design } from "../server/design/layout.mjs";
import { assess } from "../server/design/quality.mjs";
import { review } from "../src/review.ts";
import { plan, req } from "./design-fixture.mjs";
import { imageSize } from "image-size";

test("A crop must contain the reported subject, never enlarge or exceed source bounds", () => {
  for (const box of [
    [0, 0.1, 0.45, 0.9],
    [0.65, 0.21, 0.98, 0.76],
    [0.15, 0.22, 0.63, 0.61],
  ]) {
    const item = { width: 1920, height: 1350, box };
    for (const [w, h] of [
      [1000, 846],
      [1920, 1080],
      [870, 639],
      [620, 751],
    ]) {
      const c = cropFor(item, w, h, 0.75);
      if (!c) continue;
      assert.ok(c.every((n) => n >= 0 && n <= 1.000001));
      assert.ok(
        c[0] <= box[0] && c[1] <= box[1] && c[2] >= box[2] && c[3] >= box[3],
      );
    }
    assert.equal(cropFor(item, 1921, 1080), null);
  }
  assert.equal(
    cropFor({ width: 2200, height: 1300, box: [0, 0.1, 0.99, 0.9] }, 850, 1080),
    null,
  );
});
test("Reject poor aesthetics, factual mismatch, duplicate evidence, missing rights and reused photos", async () => {
  const items = await searchPhotos(req);
  const score = (id, v) => {
    const [accuracy, beauty, composition, background, tone, fit] = [...v].map(
      Number,
    );
    return { id, accuracy, beauty, composition, background, tone, fit };
  };
  const raw = {
    page: 1,
    box: { left: 20, top: 10, right: 80, bottom: 90 },
    pin: { x: 91, y: 95, label: "밖" },
    why: "확대 식별 가능",
    best: score(1, "554445"),
    alternate: score(2, "345431"),
    third: score(3, "452532"),
  };
  const pick = (r = raw, list = items, used = new Set()) =>
    evaluatePick(r, list, used);
  const selected = pick();
  assert.equal(selected.item.pin, null);
  assert.equal(selected.decision.candidates.length, 3);
  for (const bad of ["535555", "355555", "555255", "555552"]) {
    assert.equal(pick({ ...raw, best: score(1, bad) }), undefined);
  }
  assert.equal(
    pick(raw, [{ ...items[0], author: "" }, ...items.slice(1)]),
    undefined,
  );
  assert.equal(pick(raw, items, new Set([items[0].sha256])), undefined);
  assert.equal(pick(raw, [items[0], items[0], items[2]]), undefined);
});
test("Every art direction can be selected from its visual evidence", () => {
  const base = { width: 1920, height: 1300, box: [0.22, 0.26, 0.65, 0.72] };
  const run = (item, role = "concept", points = [], history = []) =>
    direct(
      { title: "제목", lead: "도입", points },
      role,
      { ...base, ...item },
      { key: "report" },
      "",
      history,
    ).key;
  assert.equal(run({ matte: true }), "cutout");
  assert.equal(run({ pin: [0.45, 0.35, "구조"] }), "annotated");
  assert.equal(run({ width: 1090 }), "split");
  assert.equal(run({ scene: true }, "cover"), "full-bleed");
  assert.equal(run({ width: 1700 }), "asymmetric");
  assert.equal(run({ box: [0, 0, 1, 1], height: 1000, width: 1160 }), "framed");
  assert.equal(run({ pair: base }, "case", [1, 2]), "collage");
  assert.equal(run({ pair: base }, "compare", [1, 2]), "editorial-grid");
  assert.notEqual(
    run({ width: 1700 }, "case", [], ["asymmetric"]),
    "asymmetric",
  );
});
test("Images, masked crops, two-image layouts and a numeric chart stay native and in bounds", async (t) => {
  const photos = await searchPhotos(req);
  const out = await frame(photos[3], 840, 630, [0, 0, 1, 1], "matte");
  if (!out && !(await frame(photos[1], 192, 128)))
    return t.skip("Requires Pillow");
  assert.equal(imageSize(out.bytes).type, "png");
  assert.equal(await frame(photos[1], 960, 640, [0, 0, 1, 1], "matte"), null);
  const cases = [
    { ...photos[1], scene: true, box: [0.34, 0.32, 0.61, 0.7] },
    { ...photos[0], pin: [0.48, 0.398, "우주복"] },
    { ...photos[1], pair: photos[2] },
    { ...photos[2], pair: photos[0] },
    { ...photos[3], matte: true },
    null,
  ];
  const points = [
    ["가", "사례를 관찰한다."],
    ["나", "두 번째 장면과 비교한다."],
  ];
  const pages = cases.map((_, i) => ({
    ...plan.pages[1],
    title: "관찰 사례 " + i,
    kind: ["cover", "focus", "compare", "list", "scene", "list"][i],
    points: [2, 3, 5].includes(i) ? points : [],
    ...(i === 5 ? { values: [2, 8], unit: "개" } : {}),
  }));
  const { deck, rules } = await design(req, { ...plan, pages }, [], {
    slots: cases,
    decisions: [],
  });
  assert.deepEqual(rules.layout, [
    "full-bleed",
    "annotated",
    "editorial-grid",
    "collage",
    "cutout",
    "data",
  ]);
  assert.equal(purpose({ ...pages[5], values: [0, 0] }, 5, 6), "conclusion");
  assert.deepEqual(
    review(deck, () => false),
    [],
  );
  assert.deepEqual(
    assess(deck, req).issues.filter((i) => i.message.includes("늘어")),
    [],
  );
  assert.equal(
    deck.slides[2].elements.filter((e) => e.type === "image").length,
    2,
  );
  const bars = deck.slides[5].elements.filter((e) => e.name === "수치 막대");
  assert.equal(bars[1].width / bars[0].width, 4);
});
test("Ordered bands, two alternate process arrangements and duplicate path headings", async () => {
  const seq = ["준비", "관찰", "기록"];
  const pair = [
    ["기준", "조건의 차이"],
    ["변화", "시각의 차이"],
  ];
  const pages = [
    plan.pages[0],
    { ...plan.pages[1], bands: true, points: pair },
    ...[1, 2].map((i) => ({
      ...plan.pages[1],
      title: "관찰 " + i,
      visual: "photo",
      sequence: seq,
    })),
    {
      ...plan.pages[1],
      points: pair,
      paths: [
        ["준비", "기준", "조건"],
        ["비교", "변화", "결과"],
      ],
    },
  ];
  const { deck, rules } = await design(req, { ...plan, pages }, []);
  assert.deepEqual(rules.layout.slice(1), [
    "bands",
    "progression",
    "cascade",
    "paths",
  ]);
  assert.deepEqual(
    review(deck, () => false),
    [],
  );
  assert.equal(
    deck.slides[4].elements.filter((e) => e.text === "기준").length,
    1,
  );
});
