import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import plan from "../samples/curated/curation.json" with { type: "json" };
import { prepareVisuals, resolveVisuals } from "../server/visuals.mjs";
import { deckSchema } from "../src/schema.ts";

const requirements = { topic: "코드 검토", references: [] };
const input = {
  version: 1,
  title: requirements.topic,
  width: 1920,
  height: 1080,
  slides: [
    {
      id: "cover",
      title: "시작",
      background: { color: "#ffffff" },
      elements: [],
    },
  ],
};
const slot = plan.pages[0].slots[0];
const photo = join("samples/curated/candidates", slot.choice);

function draft() {
  const deck = structuredClone(input);
  deck.slides[0].elements.push({
    type: "image",
    id: "hero",
    x: 0,
    y: 0,
    width: 960,
    height: 540,
    src: "asset:02",
  });
  const candidates = slot.candidates.map(
    ({ note, referenceCheck, scores }, index) => ({
      id: "0" + (index + 1),
      note,
      referenceCheck,
      scores: Object.values(scores),
    }),
  );
  return {
    deck,
    visuals: [
      {
        id: "hero",
        message: plan.pages[0].message,
        query: slot.queries[0],
        style: "흑백의 낮은 밝기와 왼쪽의 어두운 여백",
        rationale: slot.rationale,
        candidates,
      },
    ],
  };
}

async function project(t) {
  const dir = await mkdtemp(join(tmpdir(), "slideit-visuals-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test("Text and diagram output works without Python, photos or visual evidence", async (t) => {
  const dir = await project(t);
  const previous = process.env.CURATOR_PYTHON;
  process.env.CURATOR_PYTHON = join(dir, "missing");
  t.after(() => {
    if (previous === undefined) delete process.env.CURATOR_PYTHON;
    else process.env.CURATOR_PYTHON = previous;
  });
  assert.deepEqual((await prepareVisuals(dir, requirements)).images, []);
  assert.deepEqual(
    await resolveVisuals(dir, requirements, { deck: input }),
    input,
  );
  assert.deepEqual(await readdir(dir), []);
});

test("Image elements and backgrounds never accept paths, inline data or network sources", async (t) => {
  const dir = await project(t);
  for (const src of [
    "references/01.jpg",
    "../test",
    "file:///etc/hosts",
    "https://example.org/image.jpg",
    "data:image/jpeg;base64,AAAA",
    "asset:01.jpg",
    "asset:02/../03",
  ]) {
    const { deck } = draft();
    deck.slides[0].elements[0].src = src;
    await assert.rejects(resolveVisuals(dir, requirements, { deck }), /사진/);
    deck.slides[0].elements = [];
    deck.slides[0].background.image = src;
    await assert.rejects(resolveVisuals(dir, requirements, { deck }), /사진/);
  }
  for (const details of [
    "사진 없이",
    "이미지 제외",
    "No photos",
    "without images",
  ]) {
    const req = { ...requirements, details };
    assert.deepEqual((await prepareVisuals(dir, req)).images, []);
    await assert.rejects(resolveVisuals(dir, req, draft()), /사진/);
  }
});

const bundled = join(
  homedir(),
  ".cache/codex-runtimes/codex-primary-runtime/dependencies/python/bin/python3",
);
const python =
  process.env.CURATOR_PYTHON || (existsSync(bundled) ? bundled : "python3");
const available =
  spawnSync(python, [
    "-c",
    "from PIL import ImageFont; import numpy; ImageFont.load_default(size=24)",
  ]).status === 0;

test(
  "Reviewed local bytes are embedded, with the real contact sheet and current source evidence",
  { skip: !available },
  async (t) => {
    const dir = await project(t);
    const folder = join(dir, "assets");
    const { images, instructions } = await prepareVisuals(dir, requirements);
    assert.deepEqual(images, [join(folder, "contact-sheet.jpg")]);
    assert.ok(instructions.length < 1500);
    const pending = {};
    const result = deckSchema.parse(
      await resolveVisuals(dir, requirements, draft(), pending),
    );
    // Jobs compares two drafts before publishing the winning evidence.
    assert.equal(pending.decisions[0].choice, "02");
    assert.equal(existsSync(join(folder, "curation.json")), false);
    assert.equal(existsSync(join(folder, slot.choice)), false);
    await pending.commit();
    const bytes = await readFile(photo);
    assert.equal(
      result.slides[0].elements[0].src,
      "data:image/jpeg;base64," + bytes.toString("base64"),
    );
    assert.deepEqual(await readFile(join(folder, slot.choice)), bytes);
    const {
      decisions: [decision],
    } = JSON.parse(await readFile(join(folder, "curation.json")));
    assert.equal(decision.choice, "02");
    assert.equal(decision.candidates.length, 3);
    assert.equal(
      decision.candidates[1].licenseUrl,
      "https://unsplash.com/license",
    );
    assert.equal(decision.candidates[1].author, slot.candidates[1].author);
    assert.equal(decision.candidates[1].scores.topic, 5);
    const response = draft();
    response.deck.slides[0].elements = [];
    response.deck.slides[0].background.image = "asset:02";
    response.visuals[0].id = "cover";
    const bg = await resolveVisuals(dir, requirements, response);
    assert.equal(
      bg.slides[0].background.image,
      result.slides[0].elements[0].src,
    );
  },
);

test(
  "Incomplete or duplicated reviews, low scores, stretch, enlargement, and reference reuse are blocked",
  { skip: !available },
  async (t) => {
    const dir = await project(t);
    const { images } = await prepareVisuals(dir, requirements);
    assert.equal(images.length, 1);
    for (const edit of [
      (r) => delete r.visuals,
      (r) => (r.visuals[0].rationale = ""),
      (r) => r.visuals[0].candidates.pop(),
      (r) => (r.visuals[0].candidates[0].id = "02"),
      (r) => (r.visuals[0].candidates[1].scores[0] = 3),
      (r) => (r.visuals[0].candidates[1].referenceCheck = "uncertain"),
      (r) => (r.deck.slides[0].elements[0].width = 840),
      (r) =>
        Object.assign(r.deck.slides[0].elements[0], {
          width: 3840,
          height: 2160,
        }),
      (r) => (r.deck.slides[0].elements[0].src = "asset:04"),
    ]) {
      const r = draft();
      edit(r);
      await assert.rejects(resolveVisuals(dir, requirements, r));
    }
    const file = "references/01.jpg";
    await mkdir(join(dir, "references"));
    await copyFile(photo, join(dir, file));
    await assert.rejects(
      resolveVisuals(
        dir,
        { ...requirements, references: [{ file, name: "style.jpg" }] },
        draft(),
      ),
      /사진/,
    );
    await writeFile(images[0], "changed");
    await assert.rejects(resolveVisuals(dir, requirements, draft()), /사진/);
    assert.deepEqual(await readdir(join(dir, "assets")), ["contact-sheet.jpg"]);
  },
);
