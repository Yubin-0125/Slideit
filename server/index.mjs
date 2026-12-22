import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { once } from "node:events";
import { detect } from "./codex.mjs";
import { Jobs } from "./jobs.mjs";
import { ProjectStore } from "./store.mjs";
import { localServer } from "./http.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const port = Number(process.env.PORT || 4317);
if (!Number.isInteger(port) || port < 1024 || port > 65535)
  throw Error("PORT는 1024~65535 사이의 정수여야 합니다.");
const origin = "http://127.0.0.1:" + port;
const engine = await detect();
const store = new ProjectStore(join(root, ".slideit", "projects"));
const jobs = new Jobs(store, origin);
const server = localServer({ store, jobs, engine, dist: join(root, "dist") });

async function isRunningSlideit() {
  const options = { signal: AbortSignal.timeout(2000), redirect: "error" };
  try {
    const status = await fetch(origin + "/api/engine", options);
    if (!status.ok || !["auto", "manual"].includes((await status.json()).mode))
      return false;
    const page = await fetch(origin + "/", options);
    return page.ok && (await page.text()).includes("<title>Slideit");
  } catch {
    return false;
  }
}

// Claim the port before touching Vite's cache or recovering project state.
try {
  server.listen(port, "127.0.0.1");
  await once(server, "listening");
} catch (error) {
  if (error.code !== "EADDRINUSE") throw error;
  if (await isRunningSlideit()) {
    console.log(`Slideit이 이미 실행 중입니다.\n${origin}/`);
    process.exit(0);
  }
  console.error(
    `${port}번 포트가 사용 중이며 Slideit을 확인할 수 없습니다. 포트를 사용하는 프로그램을 확인해 주세요.`,
  );
  process.exit(1);
}

async function initialize() {
  if (process.argv.includes("--dev")) {
    const { createServer } = await import("vite");
    server.vite = await createServer({
      root,
      server: { middlewareMode: true, ws: { server } },
    });
  }
  await store.recover();
}
server.recovering = initialize();
await server.recovering;
server.recovering = null;
console.log("Slideit  " + origin + "   " + engine.message);
async function shutdown() {
  jobs.controller.abort();
  await server.vite?.close();
  server.close();
  await jobs.tail;
  process.exit(0);
}
process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
