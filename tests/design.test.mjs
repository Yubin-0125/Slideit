import test from "node:test";
import assert from "node:assert/strict";
import { readFile, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  creativePrompt,
  parseOutline,
  styles,
} from "../server/design/brief.mjs";
import { design, wrap } from "../server/design/layout.mjs";
import { expandReference } from "../server/design/reference.mjs";
import { searchPhotos, shortlist } from "../server/design/assets.mjs";
import { assess, repairDesign } from "../server/design/quality.mjs";
import { tighten } from "../server/audit.mjs";
import { ProjectStore } from "../server/store.mjs";
import { deckSchema } from "../src/schema.ts";
import { review } from "../src/review.ts";
import { presentation } from "../src/export.ts";
import { Jobs } from "../server/jobs.mjs";
import { measure } from "../server/timing.mjs";
import { req, plan, pages } from "./design-fixture.mjs";
test("Each creative style produces varied native layouts with legal geometry and no template text", async () => {
  assert.equal(Object.keys(styles).length, 8);
  const photos = await searchPhotos(req);
  assert.ok(photos.length >= 3);
  for (const style of Object.keys(styles)) {
    for (const include of [true, false]) {
      const brief = include ? req : { ...req, designNotes: "사진 없이" };
      const parsed = parseOutline({ ...plan, style }, brief);
      const { deck, rules } = await design(
        brief,
        parsed,
        include ? photos : [],
      );
      assert.equal(rules.preset, styles[style].name);
      assert.ok(new Set(rules.layout).size >= 4);
      assert.deepEqual(
        review(deck, () => false),
        [],
        style,
      );
      assert.equal(
        deck.slides[0].elements.some((e) => e.type === "image"),
        include,
      );
      assert.deepEqual(
        deck.slides.map((s) => s.title),
        pages.map((p) => p.title),
      );
      assert.equal(Object.keys(assess(deck, brief).pages[0].checks).length, 8);
    }
  }
});
test("Creative selection uses brief, color and verified topic-specific evidence, without repeats", async () => {
  const request = { ...req, designNotes: "미니멀 #1069BD" };
  const available = await searchPhotos(request);
  const { deck, media, rules } = await design(request, plan, available);
  assert.equal(rules.preset, "미니멀");
  assert.ok(rules.palette.includes("#1069BD"));
  const used = media.decisions.filter((c) => c.choice);
  assert.ok(used.length > 0);
  assert.equal(used.length, new Set(used.map((c) => c.choice)).size);
  assert.ok(
    used.every(
      (d) =>
        d.candidates.length >= 3 &&
        d.candidates.every((c) => c.author && c.licenseUrl),
    ),
  );
  assert.equal(
    (await searchPhotos(request)).filter((c) => c.hit).length,
    available.length,
  );
  assert.equal(
    deck.slides[2].elements.filter((e) => e.type === "arrow").length,
    2,
  );
  assert.ok(!creativePrompt(req).includes("src/schema"));
  assert.deepEqual(shortlist({ ...req, topic: "전혀 다른 고전 문법" }), []);
  assert.deepEqual(shortlist({ ...req, designNotes: "이미지 제외" }), []);
  assert.throws(() => parseOutline(plan, { ...req, slideCount: 2 }));
  assert.equal(wrap("긴".repeat(56), 180, 50).replaceAll("\n", "").length, 56);
});
test("Missing subjects never get emoji and legacy illustration attribution remains in old decks", async () => {
  const request = { ...req, topic: "농구", slideCount: 1 };
  const { deck } = await design(
    request,
    { ...plan, pages: [{ ...pages[0], title: "농구", query: "농구 경기 공" }] },
    [],
  );
  assert.equal(
    deck.slides[0].elements.some((e) => e.type === "image"),
    false,
  );
  assert.deepEqual(assess(deck, request, { intents: ["photo"] }).revise, [0]);
  const icon = await readFile("samples/illustrations/basketball.png");
  deck.slides[0].elements.push({
    name: "Fluent Emoji / 기존 이미지",
    type: "image",
    id: "legacy",
    opacity: 1,
    x: 12,
    y: 12,
    width: 100,
    height: 100,
    src: "data:image/png;base64," + icon.toString("base64"),
  });
  assert.match(assess(deck, request).issues[0].message, /이모지/);
  const bytes = await presentation(deck, ["그림 출처"]).write({
    outputType: "nodebuffer",
    compression: false,
  });
  assert.match(bytes.toString(), /Microsoft Corporation/);
  assert.match(bytes.toString(), /그림 출처/);
});
test("Reference coordinates expand into v1 and invalid transport data remains invalid", () => {
  const slide = {
    id: "s",
    title: "관찰",
    background: { color: "#FFFFFF" },
    elements: [
      ["t", "a", 100, 80, 1400, 120, 82, "#ABABAB", "관찰 기록", 700, "left"],
      [
        "line",
        "l",
        40,
        280,
        500,
        3,
        "#222222",
        { rotation: 90, decorative: true },
      ],
    ],
  };
  const { deck } = expandReference({
    deck: { title: "관찰", slides: [slide] },
  });
  const parsed = deckSchema.parse(deck);
  assert.deepEqual(
    review(parsed, () => false),
    [],
  );
  const report = assess(parsed, { ...req, topic: "관찰", references: [{}] });
  assert.equal(report.mode, "reference");
  assert.ok(report.issues.some((i) => i.category === "장식 과다"));
  assert.ok(report.issues.some((i) => i.category === "타이포그래피"));
  assert.ok(repairDesign(parsed, report).length >= 2);
  assert.equal(parsed.slides[0].elements.length, 1);
  assert.equal(parsed.slides[0].elements[0].text, "관찰 기록");
  deck.slides[0].elements[0].extra = true;
  assert.ok(!deckSchema.safeParse(deck).success);
});
test("Tightening a padded box preserves the glyph anchor and ignores rotated text", () => {
  const e = {
    type: "text",
    id: "t",
    x: 120,
    y: 110,
    width: 400,
    height: 96,
    align: "right",
  };
  const rotated = { ...e, rotation: 90 };
  tighten({ elements: [e, rotated] }, new Map([["t", [130, 60]]]));
  assert.equal(e.x + e.width, 520);
  assert.equal(e.y + e.height / 2, 158);
  assert.ok(e.width < 400);
  assert.equal(rotated.width, 400);
});
test("Quality reports follow the exact deck revision and measurements contain no CLI content", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "slideit-design-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const store = new ProjectStore(root);
  const { id } = await store.create({ ...req, slideCount: 1 }, "auto");
  const jobs = new Jobs(
    store,
    "https://example.invalid",
    async (_dir, prompt, images, { stats }) => {
      assert.match(prompt, /우주 탐사/);
      assert.equal(images.length, 0);
      stats.usage = {
        input_tokens: 12,
        output_tokens: 8,
        cached_input_tokens: 4,
      };
      return JSON.stringify({ ...plan, pages: pages.slice(0, 1) });
    },
  );
  jobs.enqueue(id);
  await jobs.tail;
  const m = JSON.parse(await readFile(join(store.dir(id), "metrics.json")));
  assert.equal(m.callCount, 1);
  assert.equal(m.usage.input_tokens, 12);
  assert.equal(m.mode, "creative");
  assert.ok(!JSON.stringify(m).includes("우주"));
  assert.equal(
    (await store.quality(id)).revision,
    (await store.get(id)).revision,
  );
  const deck = await store.deck(id);
  deck.title = "수정한 원고";
  await writeFile(join(store.dir(id), "slides.json"), JSON.stringify(deck));
  await assert.rejects(store.quality(id), { status: 404 });
  assert.equal(measure("creative").summary().usage.output_tokens, null);
});

test("A revision addresses just the flagged page and retains an earlier draft if the patch regresses", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "slideit-patch-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const store = new ProjectStore(root);
  const { id } = await store.create(
    { ...req, designNotes: "사진 없이" },
    "auto",
  );
  const response = structuredClone(plan);
  response.pages[1].title = "여기에 입력";
  const prompts = [];
  const jobs = new Jobs(store, "https://example.invalid", async (_, prompt) => {
    prompts.push(prompt);
    return JSON.stringify(
      prompts.length === 1
        ? response
        : {
            ...response,
            pages: [
              { ...pages[1], title: pages[0].title, lead: "placeholder" },
            ],
          },
    );
  });
  jobs.enqueue(id);
  await jobs.tail;
  assert.equal(prompts.length, 2);
  assert.match(prompts[1], /"slideCount":1/);
  assert.ok(!prompts[1].includes(pages[3].lead));
  const deck = await store.deck(id);
  assert.equal(deck.slides.length, 5);
  const metrics = JSON.parse(
    await readFile(join(store.dir(id), "metrics.json")),
  );
  assert.equal(metrics.selectedPass, 1);
  assert.equal(metrics.passes[0].requestedSlides, 1);
  assert.equal(deck.slides[1].title, response.pages[1].title);
  assert.ok((await store.quality(id)).issues.length > 0);
});
