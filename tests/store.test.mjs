import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  mkdtemp,
  readFile,
  readdir,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import sample from "../samples/slides.json" with { type: "json" };
import { ProjectStore } from "../server/store.mjs";
import { deckSchema } from "../src/schema.ts";

const input = { topic: "숲에서 보낸 하루", slideCount: 1 };
const deck = {
  version: 1,
  title: input.topic,
  width: 1920,
  height: 1080,
  slides: [
    {
      id: "cover",
      title: "표지",
      background: { color: "#FFFFFF" },
      elements: [
        {
          id: "heading",
          type: "text",
          x: 80,
          y: 120,
          width: 1200,
          height: 200,
          text: input.topic,
          fontFamily: "Arial",
          fontSize: 80,
          color: "#223344",
        },
      ],
    },
  ],
};
const png =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=";
const jpeg = sample.slides[0].elements.find((e) => e.type === "image").src;
const badRequest = { status: 400, message: /[가-힣]/ };
const missing = { status: 404, message: /[가-힣]/ };
const readJSON = async (path) => JSON.parse(await readFile(path, "utf8"));

async function setup(t) {
  const dir = await mkdtemp(join(tmpdir(), "slideit-store-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return new ProjectStore(join(dir, "projects"));
}

test("Projects keep requirements and uploads separate from ungenerated results", async (t) => {
  const store = await setup(t);
  const references = [
    { name: "../../slides.json", data: png },
    { name: "style.png", data: jpeg },
  ];
  const project = await store.create({ ...input, references }, "manual");
  const { id, requirements } = project;
  const dir = store.dir(id);
  assert.equal(project.state, "waiting");
  assert.equal(project.revision, null);
  assert.deepEqual(await readdir(dir).then((files) => files.sort()), [
    "assets",
    "references",
    "requirements.json",
    "status.json",
  ]);
  assert.deepEqual(
    await readJSON(join(dir, "requirements.json")),
    requirements,
  );
  assert.deepEqual(requirements.references, [
    { name: "../../slides.json", file: "references/01.png" },
    { name: "style.png", file: "references/02.jpg" },
  ]);
  for (const [i, { file }] of requirements.references.entries())
    assert.deepEqual(
      await readFile(join(dir, file)),
      Buffer.from(references[i].data.split(",")[1], "base64"),
    );
  assert.deepEqual(await store.get(id), project);
  assert.deepEqual(await store.list(), [project]);
  await assert.rejects(store.deck(id), missing);
  await assert.rejects(store.setStatus(id, "completed", "완료"), missing);
});

test("Invalid requests are rejected before creating any project", async (t) => {
  const store = await setup(t);
  for (const fields of [
    { topic: "   " },
    { topic: "가".repeat(101) },
    { slideCount: 0 },
    { slideCount: 21 },
    { slideCount: 1.1 },
    { slideCount: "1" },
    { details: "a".repeat(4001) },
    { designNotes: "b".repeat(4001) },
    { references: Array(6).fill({ name: "x.png", data: png }) },
  ])
    await assert.rejects(
      store.create({ ...input, ...fields }, "auto"),
      badRequest,
    );

  for (const data of [
    "file:///tmp/image.png",
    "data:image/png;base64,ZmFrZQ==",
    png + " ",
    png.slice(0, -16),
    png.replace("png", "jpeg"),
    jpeg.replace("jpeg", "png"),
    jpeg.slice(0, -20),
    "data:image/png;base64," +
      Buffer.alloc(5 * 1024 ** 2 + 1).toString("base64"),
  ])
    await assert.rejects(
      store.create({ ...input, references: [{ name: "x", data }] }),
      badRequest,
    );

  // A JPEG with 64 application-specific metadata segments is just over 4 MiB.
  const photo = Buffer.from(jpeg.split(",")[1], "base64");
  const block = Buffer.alloc(65536);
  block.set([0xff, 0xef, 0xff, 0xfe]);
  const large = Buffer.concat([
    photo.subarray(0, 2),
    ...Array(64).fill(block),
    photo.subarray(2),
  ]);
  const references = Array(4).fill({
    name: "photo",
    data: "data:image/jpeg;base64," + large.toString("base64"),
  });
  await assert.rejects(store.create({ ...input, references }), {
    status: 400,
    message: /15MiB/,
  });
  assert.deepEqual(await store.list(), []);
});

test("Manual status changes, edits, invalid partial writes and corrections survive restart", async (t) => {
  const store = await setup(t);
  const { id } = await store.create(input, "manual");
  const status = join(store.dir(id), "status.json");
  const file = join(store.dir(id), "slides.json");
  const started = {
    ...(await readJSON(status)),
    state: "generating",
    message: "제작 중",
  };
  await writeFile(status, JSON.stringify(started));
  assert.equal((await store.get(id)).state, "generating");
  await writeFile(file, JSON.stringify(deck));
  const [ready] = await store.list();
  assert.equal(ready.state, "completed");
  assert.ok(ready.revision);
  assert.deepEqual(await store.deck(id), deckSchema.parse(deck));
  assert.deepEqual(await new ProjectStore(store.root).get(id), ready);
  await writeFile(file, JSON.stringify({ ...deck, title: "산에서 보낸 하루" }));
  const changed = await store.get(id);
  assert.notEqual(changed.revision, ready.revision);
  assert.equal((await store.deck(id)).title, "산에서 보낸 하루");
  for (const text of [
    "{",
    JSON.stringify({ ...deck, width: 120 }),
    JSON.stringify({
      ...deck,
      slides: [...deck.slides, { ...deck.slides[0], id: "two", elements: [] }],
    }),
  ]) {
    await writeFile(file, text);
    const failed = await store.get(id);
    assert.equal(failed.state, "failed");
    assert.notEqual(failed.revision, changed.revision);
    await assert.rejects(store.deck(id), badRequest);
    const retry = await store.setStatus(
      id,
      "waiting",
      "다시 생성합니다.",
      "auto",
    );
    assert.deepEqual(await store.get(id), retry);
    assert.equal(await readFile(file, "utf8"), text);
  }
  await writeFile(file, JSON.stringify(deck));
  assert.equal((await store.get(id)).state, "completed");
  await rm(file);
  assert.equal((await store.get(id)).state, "failed");
});

test("Auto results validate before publication and interrupted auto jobs recover separately", async (t) => {
  const store = await setup(t);
  const { id } = await store.create(input, "auto");
  const rules = { colors: ["#223344"] };
  await store.setStatus(id, "generating", "생성 중");
  await assert.rejects(
    store.saveResult(id, rules, { ...deck, version: 2 }),
    badRequest,
  );
  await assert.rejects(store.saveResult(id, null, deck), badRequest);
  assert.deepEqual(await readdir(store.dir(id)).then((files) => files.sort()), [
    "assets",
    "references",
    "requirements.json",
    "status.json",
  ]);
  const saved = await store.saveResult(id, rules, deck);
  assert.equal(saved.state, "completed");
  assert.deepEqual(await store.get(id), saved);
  assert.deepEqual(
    await readJSON(join(store.dir(id), "design-rules.json")),
    rules,
  );
  const waiting = await store.create(input, "auto");
  const active = await store.create(input, "auto");
  const manual = await store.create(input, "manual");
  await store.setStatus(active.id, "generating", "생성 중");
  await store.setStatus(manual.id, "generating", "생성 중");
  await new ProjectStore(store.root).recover();
  assert.equal((await store.get(active.id)).state, "failed");
  assert.equal((await store.get(waiting.id)).state, "failed");
  assert.equal((await store.get(manual.id)).state, "generating");
  assert.deepEqual(await store.get(id), saved);
  await store.setStatus(active.id, "waiting", "수동 전환", "manual");
  await store.recover();
  assert.equal((await store.get(active.id)).mode, "manual");
  assert.equal((await store.get(active.id)).state, "waiting");
  const times = (await store.list()).map((item) => item.createdAt);
  assert.deepEqual(times, times.toSorted().reverse());
});

test("Project IDs and symlinks cannot redirect reads or writes", async (t) => {
  const store = await setup(t);
  const { id } = await store.create(input, "manual");
  await assert.rejects(store.get("../" + id), badRequest);
  await assert.rejects(store.get(randomUUID()), missing);
  const linkedId = randomUUID();
  await symlink(store.dir(id), store.dir(linkedId));
  await assert.rejects(store.get(linkedId), badRequest);
  const redirected = new ProjectStore(join(store.root, linkedId, "projects"));
  await assert.rejects(redirected.create(input), badRequest);
  const external = join(store.root, "other.json");
  await writeFile(external, JSON.stringify(deck));
  await symlink(external, join(store.dir(id), "slides.json"));
  await assert.rejects(store.deck(id), badRequest);
  await assert.rejects(
    store.saveResult(id, {}, { ...deck, title: "변경" }),
    badRequest,
  );
  assert.deepEqual(await readJSON(external), deck);
  assert.deepEqual(await readdir(store.dir(id)).then((files) => files.sort()), [
    "assets",
    "references",
    "requirements.json",
    "slides.json",
    "status.json",
  ]);
  assert.equal((await store.get(id)).state, "failed");
});
