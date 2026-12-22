import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { promisify } from "node:util";

async function occupiedPort(t, slideit) {
  const html = await readFile(new URL("../index.html", import.meta.url));
  const server = createServer((req, res) => {
    if (!slideit) return res.end("Another local service");
    if (req.url === "/api/engine") {
      res.setHeader("Content-Type", "application/json");
      return res.end(JSON.stringify({ mode: "manual", message: "수동 작업 모드입니다." }));
    }
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.end(html);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  return String(server.address().port);
}

function start(port) {
  return promisify(execFile)(
    process.execPath,
    ["--experimental-strip-types", "server/index.mjs", "--dev"],
    {
      cwd: new URL("../", import.meta.url),
      env: { ...process.env, PORT: port, SLIDEIT_MODE: "manual" },
      timeout: 10000,
    },
  );
}

test("Repeated dev startup prints the running Slideit URL and exits cleanly", async (t) => {
  const port = await occupiedPort(t, true);
  const { stdout } = await start(port);
  assert.ok(stdout.includes("http://127.0.0.1:" + port));
});

test("Another service on the requested port fails startup without a stack trace", async (t) => {
  const port = await occupiedPort(t, false);
  await assert.rejects(start(port), (error) => {
    assert.ok(Number.isInteger(error.code) && error.code !== 0);
    const output = error.stdout + error.stderr;
    assert.ok(output.includes(port));
    assert.doesNotMatch(output, /^\s+at /m);
    return true;
  });
});
