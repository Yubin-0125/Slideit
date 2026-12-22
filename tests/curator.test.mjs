import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { curate, exclusions } from "../scripts/curate.mjs";
import { deckSchema } from "../src/schema.ts";
import base from "../samples/slides.json" with { type: "json" };
import plan from "../samples/curated/curation.json" with { type: "json" };
import styles from "../samples/curated/style-profile.json" with { type: "json" };
import audit from "../samples/curated/audit.json" with { type: "json" };

const dir = resolve("samples/curated");
const output = readFileSync(join(dir, "slides.json"));
const sample = deckSchema.parse(JSON.parse(output));
const original = deckSchema.parse(base);
const slots = plan.pages.flatMap((p) => p.slots);
const winner = slots[0].candidates.find((c) => c.file === slots[0].choice);
const pixels = audit.decisions[0].candidates.find((c) => c.id === winner.file);
const target = original.slides[0].elements[0];

// Replay actual pixel measurements to keep npm test independent of the optional Python runtime.
const replay = () => [
  ...audit.history,
  ...audit.decisions.flatMap((d) => d.candidates),
];
test("Reviewed choices reproduce the curated deck, preserving every text string", () => {
  assert.deepEqual(curate(base, dir, replay).output, sample);
  assert.equal(
    createHash("sha256").update(output).digest("hex"),
    audit.deckSha256,
  );
  const copy = (deck) =>
    deck.slides.map((s) =>
      s.elements.filter((e) => e.type === "text").map((e) => e.text),
    );
  assert.deepEqual(copy(sample), copy(original));
  assert.equal(audit.history.filter((x) => x.flagged).length, 1);
  assert.equal(audit.history.find((x) => x.flagged).id, "s2-1");
  for (const slot of slots) {
    const element = sample.slides
      .flatMap((s) => s.elements)
      .find((e) => e.id === slot.id);
    if (!slot.choice) {
      assert.equal(slot.fallback.mode, "typography");
      assert.equal(element, undefined);
    } else {
      const expected = readFileSync(join(dir, "candidates", slot.choice));
      assert.deepEqual(
        Buffer.from(element.src.split(",")[1], "base64"),
        expected,
      );
    }
  }
});

test("A high score cannot compensate for licensing, similarity or quality failures", () => {
  const reasons = (c = {}, m = {}, blocked = []) =>
    exclusions({ ...winner, ...c }, { ...pixels, ...m }, target, blocked);
  assert.deepEqual(reasons(), []);
  for (const [name, c, m, blocked] of [
    ["license", { rights: "unclear" }],
    ["reference", { referenceCheck: "uncertain" }],
    ["reference", {}, { reference: 0.98 }],
    ["reference", {}, {}, [winner.url.slice(-11)]],
    ["previous", {}, { previous: 0.98 }],
    ["watermark", { watermark: true }],
    ["staged", { staged: true }],
    ["decorative", { decorativeOnly: true }],
    ["resolution", {}, { width: 960, height: 540 }],
    ["ratio", {}, { width: 2200 }],
    ["clarity", { scores: { ...winner.scores, clarity: 2 } }],
  ])
    assert.ok(reasons(c, m, blocked).includes(name), name);
});

test("Missing reviews, repeated sources, altered files and style image paths fail closed", (t) => {
  const folder = mkdtempSync(join(tmpdir(), "slideit-curator-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  cpSync(join(dir, "candidates"), join(folder, "candidates"), {
    recursive: true,
  });
  function attempt(edit) {
    const brief = structuredClone(plan);
    const profile = structuredClone(styles);
    brief.references.forEach((r) => (r.file = resolve(dir, r.file)));
    edit(brief.pages[0].slots[0], profile, brief);
    writeFileSync(join(folder, "curation.json"), JSON.stringify(brief));
    writeFileSync(join(folder, "style-profile.json"), JSON.stringify(profile));
    return curate(base, folder, replay);
  }
  assert.throws(() => attempt((s) => s.candidates.pop()), /too_small/);
  assert.throws(
    () => attempt((s) => (s.candidates[0].url = s.candidates[1].url)),
    /Duplicate/,
  );
  assert.throws(
    () => attempt((s) => (s.candidates[0].sha256 = "0".repeat(64))),
    /File changed/,
  );
  assert.throws(
    () => attempt((s, p) => (p[s.id].medium = "ref.png")),
    /assets/,
  );
  assert.throws(
    () => attempt((s, p, b) => (b.pages[0].slots = [])),
    /Unreviewed/,
  );
  assert.throws(
    () =>
      attempt(
        (s) => (s.candidates.find((c) => c.file === s.choice).staged = true),
      ),
    /Ineligible/,
  );
  assert.throws(() => attempt((s) => (s.choice = null)), /fallback/);
  const extra = structuredClone(base);
  extra.slides[0].background.image = target.src;
  assert.throws(() => curate(extra, dir, replay), /Unreviewed/);
  const duplicate = structuredClone(replay());
  duplicate.at(-1).duplicates = [winner.file];
  assert.throws(() => curate(base, dir, () => duplicate), /Near-duplicate/);
});

test("A changed screenshot or an unapproved slide invalidates the final report", (t) => {
  const folder = mkdtempSync(join(tmpdir(), "slideit-review-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  for (const item of [
    "screenshots",
    "candidates",
    "slides.json",
    "style-profile.json",
    "audit.json",
    "curation.json",
  ]) {
    cpSync(join(dir, item), join(folder, item), { recursive: true });
  }
  const notes = JSON.parse(readFileSync(join(dir, "review.json")));
  notes.before = resolve(dir, notes.before);
  const run = () => {
    writeFileSync(join(folder, "review.json"), JSON.stringify(notes));
    return spawnSync(
      process.execPath,
      ["scripts/curation-report.mjs", folder],
      { encoding: "utf8" },
    );
  };
  assert.equal(run().status, 0);
  notes.pages[0].approved = false;
  assert.match(run().stderr, /Review slide 1/);
  notes.pages[0].approved = true;
  cpSync(
    join(folder, "screenshots/browser/2.png"),
    join(folder, "screenshots/browser/1.png"),
  );
  assert.match(run().stderr, /Repeat the visual review/);
});
