import { createHash, randomUUID } from "node:crypto";
import { constants, lstatSync } from "node:fs";
import { mkdir, open, readdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { crc32 } from "node:zlib";
import { z } from "zod";
import { deckSchema } from "../src/schema.ts";

const MiB = 1024 * 1024;
const projectId = z.uuidv4();
const mode = z.enum(["auto", "manual"]);
const statusSchema = z.object({
  mode,
  state: z.enum(["waiting", "generating", "completed", "failed"]),
  message: z.string(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  revision: z.string().nullable(),
});
const name = z.string().trim().min(1).max(255);
const inputSchema = z.strictObject({
  webImages: z.boolean().optional(),
  topic: z.string().trim().min(1).max(100),
  details: z.string().max(4000).default(""),
  slideCount: z.int().min(1).max(20),
  designNotes: z.string().max(4000).default(""),
  references: z
    .array(z.strictObject({ name, data: z.string() }))
    .max(5)
    .default([]),
});
const requirementsSchema = inputSchema.extend({
  references: z
    .array(
      z.strictObject({
        name,
        file: z.string().regex(/^references\/0[1-5]\.(png|jpg)$/),
      }),
    )
    .max(5),
});

function error(message, status = 400) {
  return Object.assign(new Error(message), { status });
}

function validate(schema, value, message) {
  const result = schema.safeParse(value);
  if (!result.success) throw error(message);
  return result.data;
}

function validPng(b) {
  if (
    b.length < 58 ||
    b.toString("hex", 0, 16) !== "89504e470d0a1a0a0000000d49484452" ||
    !b.readUInt32BE(16) ||
    !b.readUInt32BE(20)
  )
    return false;
  let pixels = false;
  for (let pos = 8; pos + 12 <= b.length;) {
    const size = b.readUInt32BE(pos);
    const end = pos + 8 + size;
    if (
      end + 4 > b.length ||
      crc32(b.subarray(pos + 4, end)) !== b.readUInt32BE(end)
    )
      return false;
    const type = b.toString("latin1", pos + 4, pos + 8);
    if (type === "IDAT" && size) pixels = true;
    if (type === "IEND") return pixels && !size && end + 4 === b.length;
    pos = end + 4;
  }
  return false;
}

function validJpeg(b) {
  if (
    b.length < 4 ||
    b.readUInt16BE(0) !== 0xffd8 ||
    b.readUInt16BE(b.length - 2) !== 0xffd9
  )
    return false;
  let frame = false;
  for (let pos = 2; pos + 4 < b.length;) {
    if (b[pos++] !== 0xff) return false;
    if (b[pos] === 0xff) continue;
    const marker = b[pos++];
    const size = b.readUInt16BE(pos);
    if (size < 2 || pos + size >= b.length - 2) return false;
    if ([0xc0, 0xc1, 0xc2].includes(marker))
      frame =
        size >= 11 &&
        b.readUInt16BE(pos + 3) > 0 &&
        b.readUInt16BE(pos + 5) > 0;
    if (marker === 0xda) return frame && size >= 8;
    pos += size;
  }
  return false;
}

function attachments(references) {
  let total = 0;
  return references.map(({ name, data }, index) => {
    const format = /^data:image\/(png|jpeg);base64,/.exec(data);
    if (!format) throw error("참고 이미지는 PNG 또는 JPEG만 지원합니다.");
    const body = data.slice(format[0].length);
    if (Buffer.byteLength(body, "base64") > 5 * MiB)
      throw error("이미지 한 장은 5MiB 이하여야 합니다.");
    const bytes = Buffer.from(body, "base64");
    if ((total += bytes.length) > 15 * MiB)
      throw error("참고 이미지의 합계는 15MiB 이하여야 합니다.");
    const png = format[1] === "png";
    if (
      bytes.toString("base64") !== body ||
      !(png ? validPng(bytes) : validJpeg(bytes))
    )
      throw error(
        "참고 이미지의 내용이 PNG 또는 JPEG 형식과 일치하지 않습니다.",
      );
    const file = `references/0${index + 1}.${png ? "png" : "jpg"}`;
    return { reference: { name, file }, bytes };
  });
}

function checkPath(path, directory = false) {
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (stat && !(directory ? stat.isDirectory() : stat.isFile()))
    throw error("프로젝트의 파일 또는 폴더 경로가 올바르지 않습니다.");
}

async function read(path) {
  checkPath(path);
  try {
    const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
    try {
      return await handle.readFile("utf8");
    } finally {
      await handle.close();
    }
  } catch (err) {
    if (err.code === "ENOENT")
      throw error("프로젝트 또는 파일을 찾을 수 없습니다.", 404);
    if (err.code === "ELOOP")
      throw error("바로 가기 파일은 사용할 수 없습니다.");
    throw err;
  }
}

function parse(text, file) {
  try {
    return JSON.parse(text);
  } catch {
    throw error(`${file} 파일이 올바른 JSON인지 확인해 주세요.`);
  }
}

const json = (data) => JSON.stringify(data, null, 2) + "\n";
const digest = (text) => createHash("sha256").update(text).digest("hex");

// Stage every file first. Publish slides before the status that advertises them.
async function publish(dir, files) {
  const staged = [];
  try {
    for (const [name, data] of Object.entries(files)) {
      const target = join(dir, name);
      checkPath(target);
      const temp = join(dir, `.${randomUUID()}.tmp`);
      staged.push({ temp, target });
      await writeFile(temp, data, { flag: "wx", mode: 0o600 });
    }
    for (const { temp, target } of staged) await rename(temp, target);
  } catch (err) {
    for (const { temp } of staged) await rm(temp, { force: true });
    throw err;
  }
}

function validateDeck(data, count) {
  const result = deckSchema.safeParse(data);
  if (!result.success) {
    const path = result.error.issues[0].path.join(".") || "최상위 항목";
    throw error(`slides.json의 ${path} 형식이 슬라이드 스키마와 다릅니다.`);
  }
  if (result.data.slides.length !== count)
    throw error(
      `요청한 분량은 ${count}장이지만 slides.json에는 ${result.data.slides.length}장이 있습니다.`,
    );
  return result.data;
}

export class ProjectStore {
  constructor(root) {
    this.root = resolve(root);
  }

  #checkRoot() {
    checkPath(dirname(this.root), true);
    checkPath(this.root, true);
  }

  dir(id) {
    validate(projectId, id, "올바르지 않은 프로젝트 ID입니다.");
    this.#checkRoot();
    const dir = join(this.root, id);
    checkPath(dir, true);
    checkPath(join(dir, "assets"), true);
    checkPath(join(dir, "references"), true);
    return dir;
  }

  async create(input, projectMode = "manual") {
    validate(mode, projectMode, "프로젝트 생성 모드를 확인해 주세요.");
    const requirements = validate(
      inputSchema,
      input,
      "주제는 1~100자, 분량은 1~20장, 상세 설명과 디자인 요청은 각각 4000자 이내, 참고 이미지는 최대 5장입니다.",
    );
    const files = attachments(requirements.references);
    requirements.references = files.map(({ reference }) => reference);
    const id = randomUUID();
    const dir = this.dir(id);
    await mkdir(this.root, { recursive: true, mode: 0o700 });
    await mkdir(dir, { mode: 0o700 });
    try {
      await mkdir(join(dir, "references"));
      await mkdir(join(dir, "assets"));
      for (const { reference, bytes } of files)
        await writeFile(join(dir, reference.file), bytes, {
          flag: "wx",
          mode: 0o600,
        });
      const now = new Date().toISOString();
      const status = {
        mode: projectMode,
        state: "waiting",
        message:
          projectMode === "manual"
            ? "Codex에서 결과를 저장하면 화면에 표시됩니다."
            : "생성을 기다리고 있습니다.",
        createdAt: now,
        updatedAt: now,
        revision: null,
      };
      await publish(dir, {
        "requirements.json": json(requirements),
        "status.json": json(status),
      });
      return { id, requirements, ...status };
    } catch (err) {
      await rm(dir, { recursive: true, force: true });
      throw err;
    }
  }

  async #load(id) {
    const dir = this.dir(id);
    const load = async (name, schema) =>
      validate(
        schema,
        parse(await read(join(dir, name)), name),
        `${name} 형식을 확인해 주세요.`,
      );
    const requirements = await load("requirements.json", requirementsSchema);
    for (const { file } of requirements.references) checkPath(join(dir, file));
    const status = await load("status.json", statusSchema);
    return { id, requirements, ...status };
  }

  async #readResult({ id, requirements }) {
    const text = await read(join(this.dir(id), "slides.json"));
    const revision = digest(text);
    try {
      const deck = validateDeck(
        parse(text, "slides.json"),
        requirements.slideCount,
      );
      return { deck, revision };
    } catch (err) {
      // Retrying a failed job must not let the same broken file fail it again.
      err.revision = "invalid-" + revision;
      throw err;
    }
  }

  async #update(
    { id, requirements, ...status },
    state,
    message,
    revision = status.revision,
    files = {},
  ) {
    const next = validate(
      statusSchema,
      {
        ...status,
        state,
        message,
        revision,
        updatedAt: new Date().toISOString(),
      },
      "프로젝트 상태가 올바르지 않습니다.",
    );
    await publish(this.dir(id), { ...files, "status.json": json(next) });
    return { id, requirements, ...next };
  }

  async get(id) {
    const project = await this.#load(id);
    let revision;
    try {
      ({ revision } = await this.#readResult(project));
    } catch (err) {
      if (!err.status) throw err;
      if (project.state !== "completed") {
        if (err.status === 404)
          return project.revision
            ? this.#update(project, project.state, project.message, null)
            : project;
        if (err.revision && err.revision === project.revision) return project;
      }
      const message =
        err.status === 404
          ? "slides.json 파일을 찾을 수 없습니다."
          : err.message;
      if (
        project.state === "failed" &&
        !project.revision &&
        project.message === message
      )
        return project;
      return this.#update(project, "failed", message, err.revision ?? null);
    }
    if (project.revision === revision) return project;
    return this.#update(
      project,
      "completed",
      "슬라이드가 준비되었습니다.",
      revision,
    );
  }

  async list() {
    this.#checkRoot();
    await mkdir(this.root, { recursive: true, mode: 0o700 });
    const projects = [];
    for (const entry of await readdir(this.root, { withFileTypes: true })) {
      if (!entry.isDirectory() || !projectId.safeParse(entry.name).success)
        continue;
      try {
        projects.push(await this.get(entry.name));
      } catch (err) {
        // An incomplete project or a manual edit in progress must not hide the rest.
        if (!err.status) throw err;
      }
    }
    return projects.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async setStatus(id, state, message, projectMode) {
    const project = await this.#load(id);
    if (projectMode !== undefined) project.mode = projectMode;
    if (state === "completed") {
      const { revision } = await this.#readResult(project);
      return this.#update(project, state, message, revision);
    }
    return this.#update(project, state, message);
  }

  async deck(id) {
    return (await this.#readResult(await this.#load(id))).deck;
  }

  async quality(id) {
    const current = await this.get(id);
    const record = parse(
      await read(join(this.dir(id), "quality.json")),
      "quality.json",
    );
    if (current.state !== "completed" || record?.revision !== current.revision)
      throw error("현재 슬라이드의 품질 기록이 없습니다.", 404);
    return record;
  }

  async saveResult(id, designRules, deck, quality) {
    const project = await this.#load(id);
    const rules = validate(
      z.record(z.string(), z.json()),
      designRules,
      "디자인 규칙은 JSON 객체여야 합니다.",
    );
    const slides = json(validateDeck(deck, project.requirements.slideCount));
    return this.#update(
      project,
      "completed",
      "슬라이드가 준비되었습니다.",
      digest(slides),
      {
        "design-rules.json": json(rules),
        ...(quality
          ? { "quality.json": json({ ...quality, revision: digest(slides) }) }
          : {}),
        "slides.json": slides,
      },
    );
  }

  async recover() {
    for (const project of await this.list())
      if (
        project.mode === "auto" &&
        ["waiting", "generating"].includes(project.state)
      )
        await this.setStatus(
          project.id,
          "failed",
          "서버가 재시작되어 자동 생성이 중단되었습니다.",
        );
  }
}
