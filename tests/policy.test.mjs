import test from "node:test";
import assert from "node:assert/strict";
import { crc32, deflateSync } from "node:zlib";
import {
  designPolicy,
  requestedColors,
  compactPage,
  resolveTheme,
  checkPolicy,
  applyReferenceColors,
  independent,
} from "../server/design/policy.mjs";
import { design, titleSize, wrap } from "../server/design/layout.mjs";
import { stylePictures } from "../server/design/pictures.mjs";
import { req, plan } from "./design-fixture.mjs";

test("user colour roles take precedence over planned and library colours", () => {
  const t = resolveTheme(
    { paper: "#172554" },
    {
      ...req,
      designNotes: "배경은 하얀색, 색감있는 텍스트 메인 색감은 파란색으로",
    },
    { accent: "#AAAABB" },
    { paper: "#121833", accent: "#FF0000" },
  );
  assert.deepEqual(
    [t.paper, t.ink, t.secondary, t.accent],
    ["#FFFFFF", "#000000", "#575757", "#085ADD"],
  );
  assert.deepEqual(
    requestedColors({
      designNotes:
        "검은 배경, 메인 색상 #f6aa40, 본문 흰색, 보조 회색, 제목 블루",
    }),
    {
      paper: "#000000",
      accent: "#F6AA40",
      ink: "#FFFFFF",
      secondary: "#707070",
      title: "#085ADD",
    },
  );
  assert.deepEqual(
    requestedColors({
      designNotes: "남색은 쓰지 말고 블루, 흰색 사진, shared content",
    }),
    { accent: "#085ADD" },
  );
  assert.equal(
    designPolicy({ designNotes: "강조선 제거, 구분선 없이" }).bars,
    false,
  );
  assert.equal(designPolicy({ designNotes: "구분선 추가" }).dividers, true);
});

test("keep a legible heading, remove forced breaks and exact duplicate copy", () => {
  const policy = designPolicy(req);
  const p = compactPage({
    title: "관찰\n기록",
    lead: "계절마다 다르다.",
    points: [["특징", "계절마다 다르다"]],
  });
  assert.equal(p.title, "관찰 기록");
  assert.equal(p.lead, "");
  for (const [title, w, n] of [
    ["이동하는 별", 475, 1],
    ["기록으로 알아보는 별의 이동", 600, 2],
  ]) {
    const size = titleSize(title, w, 90, policy);
    assert.ok(size >= 56);
    assert.equal(wrap(title, w, size).split("\n").length, n);
  }
});

test("creative layout and review enforce whitespace, typography and neutral text", async () => {
  const { deck, rules } = await design(
    { ...req, designNotes: "white background, blue accent" },
    plan,
    [],
  );
  assert.ok(
    deck.slides.every(
      (s) =>
        s.background.color === "#FFFFFF" &&
        s.elements.every(
          (e) =>
            e.type !== "line" &&
            (e.type !== "text" ||
              ["#000000", "#575757", "#085ADD", "#FFFFFF"].includes(e.color)),
        ),
    ),
  );
  const slide = deck.slides[0];
  const bad = slide.elements.find((e) => e.name === "Title");
  bad.color = "#172554";
  bad.text = "A\nB\nC";
  slide.elements.push({ type: "line", name: "강조선" });
  const hits = [];
  checkPolicy(slide, rules, 0, (k) => hits.push(k));
  assert.deepEqual(hits.sort(), [3, 6, 7]);
});

test("reference remains unchanged unless a matching role is explicitly set", () => {
  const slide = {
    background: { color: "#F1F1F1" },
    elements: [
      { type: "text", fontSize: 70, color: "#B44040" },
      { type: "image", src: "photo" },
    ],
  };
  const deck = { slides: [slide] },
    copy = structuredClone(deck),
    user = { references: ["one.png"] };
  applyReferenceColors(deck, designPolicy(user));
  assert.deepEqual(deck, copy);
  applyReferenceColors(
    deck,
    designPolicy({ ...user, designNotes: "메인 블루" }),
  );
  assert.equal(slide.elements[0].color, "#085ADD");
  assert.equal(slide.elements[1].src, "photo");
  assert.equal(slide.background.color, "#F1F1F1");
});

// A real opaque PNG with a uniform edge, no external image service or files.
function fixture(rgb) {
  const int = (n) => {
    const b = Buffer.alloc(4);
    b.writeUInt32BE(n);
    return b;
  };
  const chunk = (k, v) => {
    const data = Buffer.concat([Buffer.from(k), v]);
    return Buffer.concat([int(v.length), data, int(crc32(data))]);
  };
  const row = Buffer.alloc(1 + 3 * 128, rgb);
  row[0] = 0;
  return (
    "data:image/png;base64," +
    Buffer.concat([
      Buffer.from("89504e470d0a1a0a", "hex"),
      chunk(
        "IHDR",
        Buffer.concat([int(128), int(90), Buffer.from([8, 2, 0, 0, 0])]),
      ),
      chunk("IDAT", deflateSync(Buffer.concat(Array(90).fill(row)))),
      chunk("IEND", Buffer.alloc(0)),
    ]).toString("base64")
  );
}
test("only inset images get corners and only ambiguous edges get a contrasting stroke", async () => {
  for (const [value, bg, stroke, notes = ""] of [
    [255, "#FFFFFF", "#000000"],
    [0, "#000000", "#FFFFFF"],
    [0, "#FFFFFF", null],
    [255, "#FFFFFF", null, "직각, 테두리 없이"],
  ]) {
    const pic = {
        type: "image",
        id: "pic",
        x: 96,
        y: 90,
        width: 128,
        height: 90,
        src: fixture(value),
      },
      edge = { ...pic, x: 0 },
      hero = { ...pic, x: 0, y: 0, width: 1920, height: 1080 };
    const slide = { background: { color: bg }, elements: [pic, edge, hero] },
      dir = {};
    assert.equal(independent(edge), false);
    await stylePictures(slide, designPolicy({ designNotes: notes }), dir);
    assert.deepEqual(dir.pictures, [
      { id: "pic", radius: notes ? 0 : 20, outline: stroke ? 1 : 0, stroke },
    ]);
    assert.notEqual(pic.src, edge.src);
    assert.equal(edge.src, hero.src);
    assert.equal(Buffer.from(pic.src.split(",")[1], "base64")[25], 6);
  }
});
test("comparison clauses stay under the corresponding labels without losing distinct facts", () => {
  const p = {
    kind: "compare",
    title: "도시별 전력 생산",
    lead: "서울에서는 태양광으로 발전하고, 제주에서는 바람으로 전기를 만든다.",
    points: [
      ["서울", "태양광으로 발전"],
      ["제주", "바람으로 만든다"],
    ],
  };
  const compact = compactPage(p);
  assert.equal(compact.lead, "");
  assert.equal(compact.points[1][1], "바람으로 전기를 만든다");
  for (const extra of [" 30% 증가", "하지 않는다", "가 크게 늘었다"]) {
    const lead = p.lead + extra;
    assert.equal(compactPage({ ...p, lead }).lead, lead);
  }
  assert.equal(
    compactPage({ ...p, title: "A\nB" }, { allowBreaks: true }).title,
    "A\nB",
  );
});
