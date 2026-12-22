import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Jobs, manualRequest } from "../server/jobs.mjs";
import { ProjectStore } from "../server/store.mjs";

async function session(t) {
  const root = await mkdtemp(join(tmpdir(), "slideit-run-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const store = new ProjectStore(root);
  const project = await store.create(
    { topic: "교실 속 작은 식물", slideCount: 1, designNotes: "사진 없이" },
    "auto",
  );
  return { root, store, project };
}
test("A rejected CLI call never becomes a deck, leaks secrets or blocks later work", async (t) => {
  const { store, project } = await session(t);
  const next = await store.create(
    {
      topic: "$(touch foo) 따옴표 ' \" && echo",
      slideCount: 1,
      designNotes: "사진 없이",
    },
    "auto",
  );
  const calls = [];
  const jobs = new Jobs(store, "http://127.0.0.1", async (dir, prompt) => {
    calls.push(dir);
    if (dir === store.dir(next.id)) assert.ok(prompt.includes("$(touch foo)"));
    assert.equal(
      (await store.get(project.id)).state,
      dir === store.dir(next.id) ? "failed" : "generating",
    );
    throw Error("private credential");
  });
  jobs.enqueue(project.id);
  jobs.enqueue(project.id);
  jobs.enqueue(next.id);
  await jobs.tail;
  assert.deepEqual(calls, [store.dir(project.id), store.dir(next.id)]);
  for (const p of [project, next]) {
    const status = await store.get(p.id);
    assert.equal(status.state, "failed");
    assert.ok(!status.message.includes("private"));
    await assert.rejects(store.deck(p.id), { status: 404 });
  }
});
test("Manual request does not start a child, invalid responses stay failed", async (t) => {
  const { store, project } = await session(t);
  const manual = await store.create(
    { topic: "프로젝트", slideCount: 1 },
    "manual",
  );
  await manualRequest(store.dir(manual.id));
  assert.match(
    await readFile(join(store.dir(manual.id), "request.md"), "utf8"),
    /requirements.json/,
  );
  let count = 0;
  const jobs = new Jobs(store, "http://127.0.0.1", async () => {
    count++;
    return '{"deck":{"slides":[]}}';
  });
  jobs.enqueue(manual.id);
  jobs.enqueue(project.id);
  await jobs.tail;
  assert.equal(count, 2);
  assert.equal((await store.get(manual.id)).state, "waiting");
  assert.equal((await store.get(project.id)).state, "failed");
  await assert.rejects(store.deck(project.id), { status: 404 });
});
