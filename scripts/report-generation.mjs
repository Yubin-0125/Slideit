// Offline comparison of the paired benchmark. No model calls or remote assets.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { resolve, join } from "node:path";
import { launchBrowser } from "../server/audit.mjs";
import { presentation } from "../src/export.ts";
const json = (f) => JSON.parse(readFileSync(f, "utf8"));
const inputs = json("docs/speed/inputs.json"),
  root = ".verify/speed";
const results = [];
const recovery = process.argv.includes("--recovery");
const finalRun = process.argv.includes("--final");
const rounds = finalRun
  ? ["before1", "before2", "final1", "final2"]
  : recovery
    ? ["after1", "after2", "recovery1", "recovery2"]
    : ["before1", "before2", "after1", "after2"];
const suffix = finalRun ? "-final" : recovery ? "-recovery" : "";
const output = join(root, "office" + suffix);
mkdirSync(output, { recursive: true });
const office = process.argv.includes("--office");
const browser = await launchBrowser();
try {
  const tab = await browser.newPage({ viewport: { width: 1600, height: 100 } });
  await tab.goto("file://" + resolve("index.html"));
  for (const [key, req] of Object.entries(inputs)) {
    if (recovery && !["deep", "bridge"].includes(key)) continue;
    const columns = [];
    for (const round of rounds) {
      const phase = round.slice(0, -1),
        run = key + round.slice(-1);
      const id = readFileSync(join(root, phase, run + ".id"), "utf8").trim();
      const path = join(root, phase, "projects", id);
      const read = (file) => json(join(path, file + ".json"));
      assert.deepEqual(read("requirements"), req);
      const deck = read("slides"),
        quality = read("quality"),
        rules = read("design-rules"),
        audit = read("assets/review/report"),
        m = read("metrics"),
        curation = read("assets/curation");
      assert.ok(audit.rendered && deck.slides.length === req.slideCount);
      for (const choice of curation.decisions
        .flatMap((d) => [d, d.pair])
        .filter((d) => d?.choice)) {
        assert.ok(new Set(choice.candidates.map((c) => c.sha256)).size >= 3);
        assert.ok(
          choice.candidates.every(
            (c) => c.author && c.url && c.license && c.licenseUrl,
          ),
        );
      }
      const seconds = (...keys) =>
        +(
          m.spans
            .filter((s) => keys.includes(s.stage))
            .reduce((n, s) => n + s.ms, 0) / 1000
        ).toFixed(2);
      const record = {
        phase,
        run,
        seconds: +(m.totalMs / 1000).toFixed(2),
        calls: m.callCount,
        input: m.usage.input_tokens,
        output: m.usage.output_tokens,
        tokens: m.usage.input_tokens + m.usage.output_tokens,
        cli: seconds("codex"),
        search: seconds("commons"),
        compose: seconds("layout", "patchLayout"),
        browser: seconds("render", "browserStart"),
        queries: curation.queries.length,
        failed: curation.queries.filter((q) => q.failed).length,
        cache: curation.queries.filter((q) => q.hit).length,
        photos: curation.decisions.filter((d) => d.choice).length,
        layouts: new Set(rules.layout).size,
        technical: audit.issues.length,
        flags: quality.issues.length,
        patches: m.passes[0].patched?.length ?? 0,
      };
      results.push(record);
      if (!office && phase === rounds[2].slice(0, -1))
        await presentation(deck, quality.credits).writeFile({
          fileName: resolve(output, run + ".pptx"),
        });
      if (office && phase === rounds[0].slice(0, -1)) continue;
      const files = deck.slides.map((_, i) =>
        join(path, "assets/review", String(i + 1).padStart(2, "0") + ".png"),
      );
      columns.push([phase + " " + round.slice(-1), files]);
      if (office)
        columns.push([
          "PPTX in LibreOffice " + round.slice(-1),
          deck.slides.map((_, i) => join(output, run + "-" + (i + 1) + ".png")),
        ]);
    }
    const markup = columns
      .map(
        ([label, files]) =>
          "<section>" +
          label +
          files.map((f) => '<img src="file://' + resolve(f) + '">').join("") +
          "</section>",
      )
      .join("");
    await tab.setContent(
      "<style>body{background:#d4d8dd;display:flex;margin:0;font: bold 18px/36px Arial;text-align:center}section{width:400px}img{display:block;width:396px;margin:0 2px 5px}</style>" +
        markup,
    );
    await tab.evaluate(() =>
      Promise.all([...document.images].map((x) => x.decode())),
    );
    await tab.screenshot({
      path: "docs/speed/" + key + suffix + (office ? "-office" : "") + ".jpg",
      quality: 92,
      fullPage: true,
    });
  }
  writeFileSync(
    "docs/speed/results" + suffix + ".json",
    JSON.stringify(results, null, 2) + "\n",
  );
  console.table(results);
} finally {
  await browser.close();
}
