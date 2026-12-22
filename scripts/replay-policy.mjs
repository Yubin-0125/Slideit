// Recompose an existing Creative project without sending a prompt or a web request.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve, join } from "node:path";
import assert from "node:assert/strict";
import { once } from "node:events";
import { ProjectStore } from "../server/store.mjs";
import { localServer } from "../server/http.mjs";
import { auditDeck } from "../server/audit.mjs";
import { assess, repairDesign } from "../server/design/quality.mjs";
import { design } from "../server/design/layout.mjs";
import { parseOutline } from "../server/design/brief.mjs";
import { presentation } from "../src/export.ts";
const [source, dir] = process.argv.slice(2);
assert.ok(
  source && dir && resolve(source) !== resolve(dir),
  "source project and new output directory required",
);
const json = async (name) =>
  JSON.parse(await readFile(join(source, name + ".json")));
const req = await json("requirements"),
  raw = await json("assets/plan"),
  media = await json("assets/curation");
const plan = parseOutline(raw, req);
const decisions = media.decisions;
async function loadPhoto(d) {
  if (!d.choice) return null;
  const c = d.candidates.find((x) => x.id === d.choice);
  assert.ok(new Set(d.candidates.map((v) => v.sha256)).size >= 3);
  assert.ok(d.candidates.every((v) => v.licenseUrl && v.author && v.url));
  assert.match(c.file, /^[a-zA-Z0-9_-]+\.jpg$/);
  const bytes = await readFile(join(source, "assets", c.file));
  assert.equal(createHash("sha256").update(bytes).digest("hex"), c.sha256);
  return {
    ...c,
    ...d.framing,
    bytes,
    pair: d.pair ? await loadPhoto(d.pair) : undefined,
  };
}
const slots = await Promise.all(decisions.map(loadPhoto));
await mkdir(dir);
const start = performance.now();
const { deck, rules } = await design(req, plan, [], { slots, decisions });
const check = () =>
  assess(deck, req, {
    rules,
    preset: rules.preset,
    decisions,
    intents: plan.pages.map((p) => p.visual),
  });
const repairs = repairDesign(deck, check());
const store = new ProjectStore(resolve(dir, "scratch"));
const server = localServer({
  store,
  engine: { mode: "manual" },
  dist: resolve("dist"),
});
server.listen(0, "127.0.0.1");
await once(server, "listening");
try {
  const audit = await auditDeck(
    deck,
    dir,
    "http://127.0.0.1:" + server.address().port,
  );
  assert.ok(audit.rendered);
  const quality = check();
  const ms = performance.now() - start;
  quality.credits = (await json("quality")).credits;
  for (const [file, data] of Object.entries({
    slides: deck,
    "design-rules": rules,
    quality,
    replay: { ms, repairs, audit, issues: quality.issues },
  }))
    await writeFile(join(dir, file + ".json"), JSON.stringify(data, null, 2));
  await presentation(deck, quality.credits).writeFile({
    fileName: resolve(dir, "replay.pptx"),
  });
  console.log({
    ms,
    repairs,
    audit,
    issues: quality.issues,
    layout: rules.layout,
  });
} finally {
  server.close();
}
