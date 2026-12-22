import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { join, extname } from "node:path";
import { manualRequest } from "./jobs.mjs";

function send(res, code, data) {
  res.writeHead(code, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(data));
}
async function payload(req) {
  const max = 22 * 1024 * 1024;
  let size = 0;
  const chunks = [];
  if (Number(req.headers["content-length"]) > max)
    throw Object.assign(Error("요청이 너무 큽니다."), { status: 413 });
  for await (const chunk of req) {
    if ((size += chunk.length) > max)
      throw Object.assign(Error("요청이 너무 큽니다."), { status: 413 });
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw Object.assign(Error("JSON 요청 형식을 확인해 주세요."), {
      status: 400,
    });
  }
}

const mime = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css",
  ".js": "text/javascript",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
};
async function serveBuild(path, dist, res) {
  const file =
    path === "/"
      ? "index.html"
      : /^\/assets\/[\w.-]+$/.test(path)
        ? path.slice(1)
        : "";
  const type = mime[extname(file)];
  if (!type) return send(res, 404, { error: "파일을 찾을 수 없습니다." });
  const contents = await readFile(join(dist, file)).catch(() => null);
  if (!contents)
    return send(res, 404, { error: "먼저 npm run build를 실행하세요." });
  res.writeHead(200, {
    "Content-Type": type,
    "Cache-Control":
      path === "/" ? "no-cache" : "public, max-age=31536000, immutable",
  });
  res.end(contents);
}

export function localServer({ store, jobs, engine, dist }) {
  const server = createServer(async (req, res) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "no-referrer");
    const { port } = server.address();
    const host = req.headers.host;
    if (!["localhost:" + port, "127.0.0.1:" + port].includes(host))
      return send(res, 403, { error: "로컬 주소로 접속해 주세요." });
    let url;
    try {
      url = new URL(req.url, "http://" + host);
    } catch {
      return send(res, 400, { error: "Invalid URL" });
    }
    const path = url.pathname;
    if (server.recovering) await server.recovering;
    try {
      if (path !== "/api" && !path.startsWith("/api/")) {
        if (server.vite) return server.vite.middlewares(req, res);
        if (req.method === "GET") return await serveBuild(path, dist, res);
        return send(res, 405, { error: "지원하지 않는 요청입니다." });
      }
      if (
        (req.headers.origin && req.headers.origin !== "http://" + host) ||
        (req.headers["sec-fetch-site"] &&
          !["same-origin", "none"].includes(req.headers["sec-fetch-site"]))
      )
        return send(res, 403, { error: "이 페이지에서 요청할 수 없습니다." });
      if (req.method === "POST") {
        if (
          req.headers.origin !== "http://" + host ||
          req.headers["x-slideit"] !== "1" ||
          req.headers["content-type"]?.split(";")[0] !== "application/json"
        )
          return send(res, 403, { error: "Slideit에서 다시 요청해 주세요." });
        if (path === "/api/projects") {
          const input = await payload(req);
          const project = await store.create(input, engine.mode);
          await manualRequest(store.dir(project.id));
          if (project.mode === "auto") jobs.enqueue(project.id);
          return send(res, 202, project);
        }
        const match = path.match(
          /^\/api\/projects\/([\da-f-]+)\/(retry|manual)$/,
        );
        if (match) {
          const [, id, action] = match;
          const project = await store.get(id);
          if (project.state !== "failed" || jobs.pending.has(id))
            return send(res, 409, {
              error: "실패한 작업만 다시 시작할 수 있습니다.",
            });
          const mode = action === "manual" ? "manual" : engine.mode;
          const next = await store.setStatus(
            id,
            "waiting",
            mode === "manual"
              ? "수동 작업을 기다리고 있습니다."
              : "생성을 기다리고 있습니다.",
            mode,
          );
          if (mode === "auto") jobs.enqueue(id);
          return send(res, 202, next);
        }
      } else if (req.method === "GET") {
        if (path === "/api/engine") return send(res, 200, engine);
        if (path === "/api/projects") return send(res, 200, await store.list());
        const match = path.match(
          /^\/api\/projects\/([\da-f-]+)(\/slides|\/cover|\/quality)?$/,
        );
        if (match) {
          const [, id, resource] = match;
          if (!resource) return send(res, 200, await store.get(id));
          if (resource === "/quality")
            return send(res, 200, await store.quality(id));
          const deck = await store.deck(id);
          return send(res, 200, resource === "/cover" ? deck.slides[0] : deck);
        }
      }
      return send(res, 404, {
        error: "요청한 프로젝트 또는 경로를 찾을 수 없습니다.",
      });
    } catch (e) {
      const code = [400, 404, 413].includes(e.status) ? e.status : 500;
      send(res, code, {
        error: code === 500 ? "로컬 파일 처리에 실패했습니다." : e.message,
      });
    }
  });
  return server;
}
