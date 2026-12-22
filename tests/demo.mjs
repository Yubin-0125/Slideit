// Local-only integration test. The fixture is manually saved and never sent to Codex.
import { once } from "node:events";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import assert from "node:assert/strict";
import { launchBrowser } from "../server/audit.mjs";
import { localServer } from "../server/http.mjs";
import { ProjectStore } from "../server/store.mjs";

import { req, plan } from "./design-fixture.mjs";
import { styles } from "../server/design/brief.mjs";
import { design } from "../server/design/layout.mjs";
import { searchPhotos } from "../server/design/assets.mjs";
import { review } from "../src/review.ts";

const folder = await mkdtemp(join(tmpdir(), "slideit-browser-"));
const store = new ProjectStore(folder);
const engine = { mode: "manual", message: "수동 작업 모드입니다." };
const server = localServer({ store, engine, dist: resolve("dist") });
let browser;
try {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  for (const headers of [{ origin: "https://example.org" }, { origin }]) {
    const r = await fetch(origin + "/api/projects", {
      method: "POST",
      headers,
      body: "{}",
    });
    assert.equal(r.status, 403);
  }
  assert.equal(
    (await fetch(origin + "/.slideit/projects/x/status.json")).status,
    404,
  );
  browser = await launchBrowser();
  const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e));
  p.setDefaultTimeout(7500);
  await p.goto(origin);
  await p.getByText("Creative Mode", { exact: true }).waitFor();
  await p.locator("#topic").fill("수동 저장 확인");
  await p.locator("#count").fill("1");
  await p.locator("#references").setInputFiles("samples/references/simple.png");
  await p.locator(".ref-image").waitFor();
  await p.getByText("Reference Mode", { exact: true }).waitFor();
  await p.locator(".ref-image button").click();
  await p.getByText("Creative Mode", { exact: true }).waitFor();
  await p.locator("#references").setInputFiles("samples/references/simple.png");
  await p.locator(".ref-image").waitFor();
  assert.equal(
    await p.evaluate(() => document.documentElement.scrollWidth),
    390,
  );
  await p.locator(".generate").click();
  await p.locator(".state.waiting").waitFor();
  const [project] = await store.list();
  const dir = store.dir(project.id);
  assert.equal(project.mode, "manual");
  assert.deepEqual(
    await readFile(join(dir, "references/01.png")),
    await readFile("samples/references/simple.png"),
  );
  assert.equal(await p.locator(".frame").count(), 0);
  assert.equal(
    (await fetch(origin + "/api/projects/" + project.id + "/slides")).status,
    404,
  );
  const url = p.url();
  await store.setStatus(project.id, "generating", "검수 준비 중");
  await p.locator(".state.generating").waitFor();
  await writeFile(join(dir, "slides.json"), "{");
  await p.locator(".state.failed").waitFor();
  const deck = {
    title: project.requirements.topic,
    version: 1,
    width: 1920,
    height: 1080,
    slides: [
      {
        id: "page",
        title: "수동 입력",
        background: { color: "#FEFEFE" },
        elements: [
          {
            id: "title",
            type: "text",
            text: "수동 입력 테스트",
            x: 100,
            y: 100,
            width: 1520,
            height: 230,
            fontFamily: "Apple SD Gothic Neo",
            fontSize: 96,
            color: "#171721",
          },
        ],
      },
    ],
  };
  const publish = () =>
    writeFile(join(dir, "slides.json"), JSON.stringify(deck));
  await writeFile(
    join(dir, "design-rules.json"),
    JSON.stringify({ layout: "수동 테스트" }),
  );
  await publish();
  await p.locator(".frame").getByText("수동 입력 테스트").waitFor();
  deck.slides[0].elements[0].text = "외부 변경 확인";
  await publish();
  await p.locator(".frame").getByText("외부 변경 확인").waitFor();
  assert.equal(p.url(), url);
  assert.equal(
    await p.evaluate(() => document.documentElement.scrollWidth),
    390,
  );
  await p.reload();
  await p.locator(".frame").getByText("외부 변경 확인").waitFor();
  await p.setViewportSize({ width: 1360, height: 850 });
  const download = p.waitForEvent("download");
  await p.getByText("PPTX 내보내기").click();
  const artifact = await download;
  assert.equal(await artifact.failure(), null);
  assert.match(artifact.suggestedFilename(), /\.pptx$/);
  const file = p.locator('input[accept*="json"]');
  await file.setInputFiles({
    name: "invalid.json",
    mimeType: "application/json",
    buffer: Buffer.from("{}"),
  });
  await p.getByRole("alert").waitFor();
  await p.locator(".frame").getByText("외부 변경 확인").waitFor();
  await file.setInputFiles("samples/curated/slides.json");
  await p.locator(".thumbs button").nth(4).waitFor();
  assert.equal(await p.locator(".thumbs button").count(), 5);
  const audit = await browser.newPage({
    viewport: { width: 1920, height: 1080 },
  });
  audit.on("pageerror", (e) => errors.push(e.message));
  await audit.goto(origin + "/#internal-review");
  await audit.waitForFunction(() => typeof window.auditSlide === "function");
  const photos = await searchPhotos(req);
  let rendered = 0;
  for (const style of Object.keys(styles)) {
    for (const withPhotos of [true, false]) {
      const { deck: variant } = await design(
        withPhotos ? req : { ...req, designNotes: "이미지 제외" },
        { ...plan, style },
        withPhotos ? photos : [],
      );
      assert.deepEqual(
        review(variant, () => false),
        [],
      );
      for (const slide of variant.slides) {
        assert.deepEqual(
          await audit.evaluate((data) => window.auditSlide(data), slide),
          [],
          style + " " + slide.title,
        );
        rendered++;
      }
    }
  }
  console.log("PASS style variants rendered", rendered);
  assert.deepEqual(errors, []);
  console.log(
    "PASS manual mode · upload · progress · invalid file recovery · external edit · reload · PPTX · JSON import",
  );
} finally {
  await browser?.close();
  server.close();
  await rm(folder, { recursive: true, force: true });
}
