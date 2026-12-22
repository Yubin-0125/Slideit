import test from "node:test";
import assert from "node:assert/strict";
import { measure } from "../server/timing.mjs";
import { prefilter } from "../server/design/commons.mjs";
import { corrections } from "../server/design/corrections.mjs";
import { parseOutline } from "../server/design/brief.mjs";
import { design } from "../server/design/layout.mjs";
import { plan, req } from "./design-fixture.mjs";

test("Metadata filtering respects rights, pixels, locked files and independent subjects", () => {
  const base = {
    author: "A",
    url: "source",
    license: "CC BY",
    licenseUrl: "rights",
    width: 1600,
    height: 940,
    quality: 4,
    query: "sky",
  };
  const row = (id, other = {}) => ({
    ...base,
    sha256: String(id),
    description: "sky " + id + ".jpg",
    ...other,
  });
  const kept = prefilter(
    [
      row(1),
      row(2),
      row(3),
      row(4),
      row(4),
      row(5, { description: "sky cloud.jpg" }),
      row(6, { licenseUrl: "" }),
      row(7, { width: 300 }),
      row(8, { author: "" }),
      row(9, { quality: 2 }),
    ],
    plan,
    new Set(["1"]),
  );
  assert.deepEqual(
    kept.map((p) => p.sha256),
    ["2", "5", "3"],
  );
  assert.equal(prefilter([row(1), row(2), row(3)], plan).length, 3);
});

test("A title and a pin change alone are valid. Ignore unflagged pages, new media, and writes to the original", async () => {
  const parsed = parseOutline(plan, req);
  const draft = await design(req, parsed, []);
  const pin = [0.3, 0.2, "기존 주석"];
  draft.media.slots[1] = { pin };
  draft.media.decisions[1].framing = { pin };
  const best = { draft, plan: parsed };
  const screen = {
    issues: [{ page: 1 }, { page: 2 }],
    fixes: [
      { page: 1, title: "표지 교체" },
      { page: 2, title: "새로운 관찰", dropPin: true },
      { page: 3, lead: "교체 시도", src: "remote" },
      { page: 4, lead: "요청하지 않은 변경" },
    ],
  };
  const change = corrections(best, screen);
  assert.deepEqual([...change.targets], [1]);
  assert.equal(change.plan.pages[1].title, "새로운 관찰");
  assert.equal(change.selection.slots[1].pin, null);
  assert.equal(change.selection.decisions[1].framing.pin, null);
  assert.equal(best.draft.media.slots[1].pin, pin);
  assert.equal(best.draft.media.decisions[1].framing.pin, pin);
  assert.equal(best.plan.pages[1].title, plan.pages[1].title);
  assert.equal(
    corrections(best, { ...screen, fixes: [{ page: 2, title: "다른 제목" }] })
      .targets.size,
    1,
  );
  assert.equal(
    corrections(best, { ...screen, fixes: [{ page: 2, points: [] }] }).targets
      .size,
    0,
  );
});

test("Recomposition keeps measured slide objects, rule IDs and directions outside the flagged range", async () => {
  const parsed = parseOutline(plan, req);
  const draft = await design(req, parsed, []);
  draft.deck.slides[2].elements[0].x += 0.125;
  const change = corrections(
    { draft, plan: parsed },
    {
      issues: [{ page: 1 }],
      fixes: [
        {
          page: 2,
          bands: true,
          points: [
            ["상층", "구름 위"],
            ["하층", "구름 아래"],
          ],
        },
      ],
    },
  );
  const revised = await design(req, change.plan, [], change.selection, {
    draft,
    targets: change.targets,
  });
  assert.equal(revised.rules.layout[1], "bands");
  assert.notDeepEqual(revised.deck.slides[1], draft.deck.slides[1]);
  for (const i of [0, 2, 3, 4]) {
    assert.deepEqual(revised.deck.slides[i], draft.deck.slides[i]);
    assert.deepEqual(
      revised.rules.autoReference.pages[i],
      draft.rules.autoReference.pages[i],
    );
    assert.deepEqual(revised.rules.directions[i], draft.rules.directions[i]);
  }
});

test("Only Creative gets the task profile. Metrics include cached input once and never store prompts", async () => {
  for (const mode of ["creative", "reference"]) {
    const clock = measure(mode);
    await clock.invoke(
      async (_, prompt, images, opts) => {
        assert.equal(opts.creative, mode === "creative");
        opts.stats.usage = {
          input_tokens: 15,
          cached_input_tokens: 10,
          output_tokens: 3,
        };
        return "{}";
      },
      ".",
      "sensitive topic",
      [],
      undefined,
      false,
      "review",
    );
    const report = clock.summary();
    assert.equal(report.calls[0].role, "review");
    assert.equal(report.usage.input_tokens, 15);
    assert.ok(!JSON.stringify(report).includes("sensitive topic"));
  }
});

import { recoveryPlan } from "../server/design/recovery.mjs";
test("Reopen only missing photo slots and avoid repeated successful searches", () => {
  const plan = {
    pages: [
      { visual: "photo", search: "eagle", alternative: "golden eagle" },
      { visual: "diagram" },
      { visual: "photo", search: "wing", alternative: "bird wing" },
      { visual: "photo", search: "talon", alternative: "claw" },
    ],
  };
  const queries = [
    { q: "eagle" },
    { q: "wing" },
    { q: "talon", failed: true },
    { q: "claw" },
  ];
  assert.equal(recoveryPlan(plan, [{}, null, null, {}], queries), undefined);
  const cover = recoveryPlan(plan, [null, null, {}, {}], queries);
  assert.deepEqual(cover.missing, [0]);
  assert.deepEqual(
    cover.lookups.pages.map((p) => p.search),
    ["golden eagle"],
  );
  const many = recoveryPlan(plan, [{}, null, null, null], queries);
  assert.deepEqual(many.missing, [2, 3]);
  assert.deepEqual(
    many.lookups.pages.map((p) => p.search),
    ["bird wing", "talon"],
  );
  assert.equal(many.review.pages[0].visual, "type");
  assert.equal(plan.pages[0].visual, "photo");
  assert.equal(
    recoveryPlan(
      plan,
      [],
      [...queries, { q: "golden eagle" }, { q: "bird wing" }, { q: "talon" }],
    ),
    undefined,
  );
});
