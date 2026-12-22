// Explicit, opt-in benchmark. Each run consumes local Codex subscription usage.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { resolve, join } from "node:path";
import { once } from "node:events";
import { pathToFileURL } from "node:url";
const [phase, ...only] = process.argv.slice(2);
if (!["before", "after", "recovery", "final"].includes(phase))
  throw Error("Specify before, after, recovery or final");
const base = phase === "before" ? ".verify/speed/base" : ".";
const from = (file) => import(pathToFileURL(resolve(base, "server", file)));
const { Jobs, manualRequest } = await from("jobs.mjs");
const { ProjectStore } = await from("store.mjs");
const { localServer } = await from("http.mjs");
const engine = await (await from("codex.mjs")).detect();
if (engine.mode !== "auto") throw Error("Local Codex unavailable");
const dir = resolve(".verify/speed", phase);
await mkdir(dir, { recursive: true });
await mkdir("docs/speed/raw", { recursive: true });
const store = new ProjectStore(join(dir, "projects"));
const server = localServer({ store, engine, dist: resolve(base, "dist") });
server.listen(0, "127.0.0.1");
await once(server, "listening");
const origin = "http://127.0.0.1:" + server.address().port;
const inputs = JSON.parse(await readFile("docs/speed/inputs.json"));
const keys = Object.keys(inputs);
const tasks = [...keys.map((k) => k + "1"), ...keys.map((k) => k + "2")].filter(
  (k) => !only.length || only.includes(k),
);
async function worker() {
  while (tasks.length) {
    const key = tasks.shift();
    const { id } = await store.create(inputs[key.slice(0, -1)], "auto");
    await manualRequest(store.dir(id));
    await writeFile(join(dir, key + ".id"), id, { flag: "wx" });
    const jobs = new Jobs(store, origin);
    console.log("start", key, id);
    jobs.enqueue(id);
    await jobs.tail;
    const status = await store.get(id);
    const metrics = await readFile(join(store.dir(id), "metrics.json"), "utf8");
    const m = JSON.parse(metrics);
    await writeFile("docs/speed/raw/" + phase + "-" + key + ".json", metrics);
    console.log(
      key,
      status.state,
      (m.totalMs / 1000).toFixed(1),
      m.callCount,
      m.usage.input_tokens + m.usage.output_tokens,
      status.message,
    );
  }
}
try {
  await Promise.all([worker(), worker(), worker()]);
} finally {
  server.close();
}
