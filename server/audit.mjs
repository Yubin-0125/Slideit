import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { review } from "../src/review.ts";
import { H, W } from "../src/schema.ts";

export async function launchBrowser() {
  const bundled = join(
    homedir(),
    ".cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs",
  );
  const optionalPackage = "playwright";
  const { chromium } = await import(optionalPackage).catch(
    () => import(pathToFileURL(bundled).href),
  );
  const shell = join(
    homedir(),
    "Library/Caches/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-mac-arm64/chrome-headless-shell",
  );
  const executablePath = [chromium.executablePath(), shell].find(existsSync);
  return chromium.launch({ headless: true, executablePath, timeout: 10000 });
}

// Shrink unused text-box padding only. Keep glyph anchors, size and line breaks fixed.
export function tighten(slide, sizes) {
  for (const e of slide.elements) {
    if (e.type !== "text" || e.rotation || !sizes.has(e.id)) continue;
    const [w, h] = sizes.get(e.id);
    if (!w || !h || w > e.width || h > e.height) continue;
    const width = Math.min(e.width, Math.ceil(w * 1.04) + 5);
    const height = Math.min(e.height, h + 4);
    e.x += (e.width - width) * { left: 0, center: 0.5, right: 1 }[e.align];
    e.y += (e.height - height) / 2;
    Object.assign(e, { width, height });
  }
}

async function render(deck, folder, origin, timed, affected, targets) {
  const url = new URL("/#internal-review", origin);
  if (
    !["http:", "https:"].includes(url.protocol) ||
    !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) ||
    url.username ||
    url.password
  )
    throw Error("로컬 검수 주소가 필요합니다.");

  const { browser, page } = await timed("browserStart", async () => {
    const browser = await launchBrowser();
    try {
      const page = await browser.newPage({
        viewport: { width: W, height: H },
        serviceWorkers: "block",
      });
      page.setDefaultTimeout(10000);
      await page.routeWebSocket("**/*", () => {});
      await page.route("**/*", async (route) => {
        if (new URL(route.request().url()).origin !== url.origin)
          return route.abort();
        const response = await route.fetch({ maxRedirects: 0 });
        return route.fulfill({ response });
      });
      await page.goto(url.href);
      await page.waitForFunction(() => typeof window.auditSlide === "function");
      return { browser, page };
    } catch (e) {
      await browser.close();
      throw e;
    }
  });
  try {
    const overflow = new Set();
    await timed("render", async () => {
      for (const [index, slide] of deck.slides.entries()) {
        if (targets && !targets.has(index)) continue;
        const paint = () =>
          page.evaluate((data) => window.auditSlide(data), slide);
        let ids = await paint();
        if (affected.has(index)) {
          const sizes = await page
            .locator("[data-measure]")
            .evaluateAll((elements) =>
              elements.map((el) => [
                el.dataset.measure,
                [el.offsetWidth, el.offsetHeight],
              ]),
            );
          tighten(slide, new Map(sizes));
          ids = await paint();
        }
        for (const id of ids) overflow.add(id);
        // Canvas starts at scale(0) until its ResizeObserver runs.
        await page.locator(".canvas > div").waitFor({ state: "visible" });
        const name = String(index + 1).padStart(2, "0") + ".png";
        await page.screenshot({ path: join(folder, name) });
      }
    });
    return timed("technicalReview", () =>
      review(deck, (item) => overflow.has(item.id)),
    );
  } finally {
    await browser.close();
  }
}

export async function auditDeck(
  deck,
  directory,
  origin,
  timed = (_, work) => work(),
  targets,
) {
  const folder = join(directory, "assets", "review");
  await mkdir(folder, { recursive: true });
  const result = {
    issues: await timed("geometry", () => review(deck, () => false)),
    rendered: false,
  };
  try {
    const affected = new Set(
      result.issues
        .filter((i) => i.message.includes("겹침"))
        .map((i) => i.page),
    );
    result.issues = await render(
      deck,
      folder,
      origin,
      timed,
      affected,
      targets,
    );
    if (affected.size) result.tightenedPages = [...affected];
    result.rendered = true;
  } catch {
    // A missing browser or failed capture leaves the geometry checks intact.
  }
  await writeFile(join(folder, "report.json"), JSON.stringify(result, null, 2));
  return result;
}
