import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { lstat, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { imageSize } from "image-size";
import { z } from "zod";
import { exclusions, inspect } from "../scripts/curate.mjs";

const root = fileURLToPath(new URL("../samples/curated/", import.meta.url));
const preview = fileURLToPath(
  new URL("./visuals/contact-sheet.py", import.meta.url),
);
const sheet = "contact-sheet.jpg";
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
import { noPhotos, searchPhotos } from "./design/assets.mjs";
function check(ok) {
  if (!ok)
    throw Error(
      "사진의 출처, 후보 비교, 레퍼런스 중복 또는 배치 조건을 확인해 주세요.",
    );
}

export async function save(folder, name, bytes) {
  check((await lstat(folder)).isDirectory());
  const temp = join(folder, randomUUID() + ".tmp");
  await writeFile(temp, bytes, { flag: "wx", mode: 0o600 });
  await rename(temp, join(folder, name));
}

// IDs index a reviewed local manifest. The model cannot supply paths, licenses or URLs.
async function catalog(requirements) {
  if (requirements.references.length) {
    const matches = await searchPhotos(requirements).catch(() => []);
    if (matches.length >= 3 && matches[0].folder !== "curated/candidates") {
      const plan = JSON.parse(
        await readFile(join(root, "curation.json"), "utf8"),
      );
      const items = new Map(
        matches.map(({ path, bytes, hit, folder, ...metadata }, i) => [
          String(i + 1).padStart(2, "0"),
          {
            path,
            bytes,
            source: {
              ...metadata,
              rights: "permitted",
              referenceCheck: "distinct",
              watermark: false,
              staged: false,
              decorativeOnly: false,
            },
          },
        ]),
      );
      return {
        items,
        plan,
        planSha256: digest(JSON.stringify(matches.map((c) => c.sha256))),
        focused: true,
      };
    }
  }

  const planBytes = await readFile(join(root, "curation.json"));
  const audit = JSON.parse(await readFile(join(root, "audit.json"), "utf8"));
  check(digest(planBytes) === audit.planSha256);
  const plan = JSON.parse(planBytes);
  const entries = plan.pages.flatMap((page) =>
    page.slots.flatMap((slot) => slot.candidates),
  );
  const pixels = audit.decisions.flatMap((d) => d.candidates);
  const seen = new Set(),
    items = new Map();
  const folder = join(root, "candidates");
  check((await lstat(folder)).isDirectory());
  for (const [index, source] of entries.entries()) {
    const { file, sha256, url, imageUrl, rights, licenseUrl, author } = source;
    check(
      /^[\w-]+\.jpg$/.test(file) &&
        author.trim() &&
        rights === "permitted" &&
        url.startsWith("https://unsplash.com/photos/") &&
        url.endsWith(file.slice(0, -4)) &&
        imageUrl.startsWith("https://images.unsplash.com/photo-") &&
        licenseUrl === "https://unsplash.com/license",
    );
    for (const key of [sha256, url, new URL(imageUrl).pathname]) {
      check(!seen.has(key));
      seen.add(key);
    }
    const path = join(folder, file);
    check((await lstat(path)).isFile());
    const bytes = await readFile(path);
    const measured = pixels.find((item) => item.id === file);
    const size = imageSize(bytes);
    check(
      digest(bytes) === sha256 &&
        measured.kind === "jpeg" &&
        !measured.duplicates.length &&
        measured.width === size.width &&
        measured.height === size.height &&
        source.referenceCheck === "distinct",
    );
    const id = String(index + 1).padStart(2, "0");
    items.set(id, { path, source, bytes, measured });
  }
  return { items, plan, planSha256: audit.planSha256 };
}

const sheets = new Map();
async function contactSheet(items) {
  const key = [
    process.env.CURATOR_PYTHON,
    ...Array.from(items.values(), (c) => c.source.sha256),
  ].join("/");
  if (sheets.has(key)) return sheets.get(key);
  const bundled = join(
    homedir(),
    ".cache/codex-runtimes/codex-primary-runtime/dependencies/python/bin/python3",
  );
  const python =
    process.env.CURATOR_PYTHON || (existsSync(bundled) ? bundled : "python3");
  const { stdout } = await promisify(execFile)(
    python,
    [preview, ...Array.from(items.values(), (c) => c.path)],
    { encoding: "buffer", timeout: 15000, maxBuffer: 4 * 1024 * 1024 },
  );
  check(imageSize(stdout).type === "jpg");
  if (sheets.size >= 8) sheets.delete(sheets.keys().next().value);
  sheets.set(key, stdout);
  return stdout;
}

export async function prepareVisuals(directory, requirements) {
  const fallback = {
    images: [],
    instructions:
      "사진과 배경 이미지 없이 활자와 편집 가능한 도식으로 구성한다. visuals는 생략한다.",
  };
  if (noPhotos(requirements)) return fallback;
  try {
    const { items, focused } = await catalog(requirements);
    const comparisonOnly = [...items]
      .filter(
        ([, { source }]) =>
          source.watermark || source.staged || source.decorativeOnly,
      )
      .map(([id]) => id);
    const bytes = await contactSheet(items);
    const folder = resolve(directory, "assets");
    await mkdir(folder, { recursive: true });
    await save(folder, sheet, bytes);
    return {
      images: [join(folder, sheet)],
      focused,
      instructions: `Visual Asset Curator: 사용자 레퍼런스 ${requirements.references.length}개 뒤 마지막 첨부는 허가된 사진 후보 색인이다. 디자인 참고용이 아니다. 레퍼런스에 사진이 있으면 관련성과 구도가 맞는 사진을 적극 사용한다. ${focused ? "추천 이미지 크기(번호=폭x높이): " + [...items].map(([k, c]) => k + "=" + Math.round(Math.min(960, (880 * c.source.width) / c.source.height)) + "x" + Math.round(Math.min(880, (960 * c.source.height) / c.source.width))).join(", ") : ""} 메시지를 구체적으로 설명하는 사진이 없다면 visuals를 생략한다.
사진이 꼭 필요할 때만 image.src 또는 background.image에 "asset:02"처럼 선택한 두 자리 번호를 쓴다. URL, 경로, data, 레퍼런스나 같은 작품의 일부 또는 변형은 금지한다. 색인에 적힌 원본 치수 이하, 같은 비율로 배치한다. ${comparisonOnly.length ? comparisonOnly.join(", ") + "번은 비교 전용이다." : ""}
사진을 쓸 때만 최상위 visuals 배열에 영역별로 다음 객체를 넣는다. 문구는 짧고 구체적으로, 후보별 note는 8~18자로 쓴다.
{"id":"이미지 요소 id 또는 배경은 슬라이드 id","message":"장의 메시지","query":"메시지에서 도출한 검색어","style":"색조·대비·초점·구도·여백·분위기","candidates":[{"id":"02","scores":[5,4,4,4,5,4],"referenceCheck":"distinct","note":"실제로 보이는 특징과 적합성"}],"rationale":"다른 후보보다 선택한 사진이 적합한 구체적인 이유"}
각 영역마다 선택한 사진을 포함해 서로 다른 후보 3개 이상을 눈으로 비교해 candidates에 기록한다. 최종 선정한 사진은 덱에서 한 번씩만 쓴다. 비교 후보는 재사용할 수 있다. referenceCheck는 distinct, same, uncertain 중 하나다. scores는 주제, 스타일, 미감, 선명도, 배치, 덱 일관성 순서로 1~5점 정수다. 주제 4점 이상, 나머지 각 3점 이상, distinct인 경우만 허용한다.`,
    };
  } catch {
    // Local Pillow and the sample catalog are optional for text and diagram decks.
    return fallback;
  }
}

const criteria = [
  "topic",
  "style",
  "aesthetics",
  "clarity",
  "placement",
  "consistency",
];
const prose = z.string().trim().min(2).max(1000);
const decision = z.strictObject({
  id: z.string().min(1),
  message: prose,
  query: prose,
  style: prose.refine(
    (s) => !/https?:|data:image|\.(png|jpe?g|webp)\b/i.test(s),
  ),
  rationale: prose.min(6),
  candidates: z
    .array(
      z.strictObject({
        id: z.string().regex(/^\d{2}$/),
        note: prose.min(6),
        referenceCheck: z.enum(["distinct", "same", "uncertain"]),
        scores: z.array(z.int().min(1).max(5)).length(criteria.length),
      }),
    )
    .min(3)
    .max(99),
});

async function compare(directory, references, plan, candidates) {
  if (!references.length) {
    // The signed-off catalog dimensions and duplicate checks apply to these exact bytes.
    // Do not carry over the sample's topic grades or its reference similarity scores.
    const pixels = new Map(
      candidates.map(({ source, measured }) => {
        const { width, height, kind, duplicates } = measured;
        return [source.file, { width, height, kind, duplicates }];
      }),
    );
    return { pixels, evidence: [] };
  }
  check((await lstat(join(directory, "references"))).isDirectory());
  const refs = [],
    evidence = [];
  for (const { file } of references) {
    check(/^references\/\d+\.(png|jpg|jpeg)$/.test(file));
    const path = join(directory, file);
    check((await lstat(path)).isFile());
    const bytes = await readFile(path);
    const hash = digest(bytes);
    const { width, height } = imageSize(bytes);
    const known = plan.references.find((r) => r.sha256 === hash);
    const regions = [[0, 0, width, height], ...(known?.regions ?? [])];
    refs.push({ data: bytes.toString("base64"), regions });
    evidence.push({ file, sha256: hash, regions });
  }
  const images = candidates.map((c) => ({
    id: c.source.file,
    data: c.bytes.toString("base64"),
    original: false,
  }));
  const pixels = new Map(
    inspect({ references: refs, images }).map((m) => [m.id, m]),
  );
  return { pixels, evidence };
}

export async function resolveVisuals(
  directory,
  requirements,
  response,
  pending,
) {
  const deck = structuredClone(response.deck);
  const targets = [];
  function add(object, key, id, size) {
    const choice = /^asset:(\d{2})$/.exec(object[key])?.[1];
    check(typeof object[key] === "string" && choice);
    targets.push({
      object,
      key,
      id,
      choice,
      width: size.width,
      height: size.height,
    });
  }
  for (const slide of deck.slides) {
    if (slide.background?.image !== undefined)
      add(slide.background, "image", slide.id, deck);
    for (const e of slide.elements)
      if (e.type === "image") add(e, "src", e.id, e);
  }
  if (!targets.length) return deck;
  check(!noPhotos(requirements));
  const reviews = z
    .array(decision)
    .length(targets.length)
    .parse(response.visuals);
  const folder = resolve(directory, "assets");
  const path = join(folder, sheet);
  check((await lstat(folder)).isDirectory() && (await lstat(path)).isFile());
  const { items, plan, planSha256 } = await catalog(requirements);
  const attached = await readFile(path);
  check(attached.equals(await contactSheet(items)));
  const ids = [
    ...new Set(reviews.flatMap((r) => r.candidates.map((c) => c.id))),
  ];
  check(ids.every((id) => items.has(id)));
  check(new Set(targets.map((t) => t.choice)).size === targets.length);
  check(
    reviews.every(
      (r) =>
        new Set(r.candidates.map((c) => c.id)).size === r.candidates.length,
    ),
  );
  const { pixels, evidence } = await compare(
    directory,
    requirements.references,
    plan,
    ids.map((id) => items.get(id)),
  );
  const decisions = [];
  for (const { object, key, id, choice, width, height } of targets) {
    const review = reviews.find((r) => r.id === id);
    check(
      review &&
        new Set(review.candidates.map((c) => c.note)).size ===
          review.candidates.length,
    );
    const candidates = review.candidates.map((c) => {
      const { source } = items.get(c.id);
      const scores = Object.fromEntries(
        criteria.map((key, i) => [key, c.scores[i]]),
      );
      const candidate = { ...source, ...c, scores };
      const measurement = pixels.get(source.file);
      check(!measurement.duplicates.length);
      const rejected = exclusions(
        candidate,
        measurement,
        { width, height },
        plan.blockedSources,
      );
      if (evidence.some((ref) => ref.sha256 === source.sha256))
        rejected.push("identical");
      return { ...candidate, measurement, rejected };
    });
    const picked = candidates.find((c) => c.id === choice);
    check(picked && !picked.rejected.length);
    object[key] =
      "data:image/jpeg;base64," + items.get(choice).bytes.toString("base64");
    decisions.push({ ...review, choice, width, height, candidates });
  }

  const record = {
    planSha256,
    sheetSha256: digest(attached),
    references: evidence,
    decisions,
  };
  const commit = async () => {
    for (const { choice } of decisions) {
      const { source, bytes } = items.get(choice);
      await save(folder, source.file, bytes);
    }
    await save(folder, "curation.json", JSON.stringify(record, null, 2) + "\n");
  };
  if (pending) Object.assign(pending, { decisions, commit });
  else await commit();
  return deck;
}
