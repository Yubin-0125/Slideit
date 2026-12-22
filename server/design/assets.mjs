import { createHash } from "node:crypto";
import { readFile, lstat } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { imageSize } from "image-size";

import bank from "../../samples/photo-bank/catalog.json" with { type: "json" };
import more from "../../samples/photo-extra/catalog.json" with { type: "json" };
import legacy from "../../samples/curated/curation.json" with { type: "json" };
import evidence from "../../samples/curated/audit.json" with { type: "json" };
const samples = fileURLToPath(new URL("../../samples/", import.meta.url));
const sha = (b) => createHash("sha256").update(b).digest("hex");
const cache = new Map();
const sets = [
  [
    "development",
    "코드 프로그래밍 개발자 코딩 소프트웨어 디버깅 노트북 코드리뷰 programmer software programming coding",
  ],
  ["classroom", "컴퓨터실 실습실 강의실 좌석 실습 computerlab"],
  [
    "development",
    "코드 코딩 프로그래밍 디버깅 편집기 코드리뷰 소프트웨어 테스트 개발자 code programming",
  ],
  null,
  [
    "planning",
    "프로토타입 기획 스케치 설계도 와이어프레임 UX 시안 메모 스토리보드 prototype wireframe",
  ],
];
const measurements = evidence.decisions.flatMap((d) => d.candidates);
const oldPhotos = legacy.pages
  .flatMap((p) => p.slots)
  .flatMap((slot, index) => {
    if (!sets[index]) return [];
    const [topic, tags] = sets[index];
    return slot.candidates
      .filter(
        (c) =>
          !c.staged &&
          !c.watermark &&
          !c.decorativeOnly &&
          c.rights === "permitted" &&
          c.referenceCheck === "distinct",
      )
      .map((c) => {
        const { width, height } = measurements.find((m) => m.id === c.file);
        return {
          id: c.file.slice(0, -4),
          file: c.file,
          topic,
          keywords: tags.split(" "),
          description: c.note.split("다.")[0] + "다.",
          author: c.author,
          url: c.url,
          imageUrl: c.imageUrl,
          licenseUrl: c.licenseUrl,
          license: "Unsplash License",
          sha256: c.sha256,
          width,
          height,
          quality: c.scores.aesthetics,
          focus: index === 0 ? "right" : "center",
          tone: topic === "development" ? "dark" : "light",
          folder: "curated/candidates",
        };
      });
  });
const extra = {
  insects: ["ant", "ants", "개미집"],
  architecture: ["건축물", "architecture", "urban"],
  coffee: ["coffee", "espresso", "커피콩"],
};
const catalog = [
  ...[bank, more].flatMap((list, n) =>
    list.map((c) => ({
      ...c,
      folder: n ? "photo-extra" : "photo-bank",
      keywords: [...c.keywords, ...(extra[c.topic] ?? [])],
    })),
  ),
  ...oldPhotos,
].filter(
  (c) =>
    c.licenseUrl === "https://unsplash.com/license" &&
    c.license === "Unsplash License" &&
    c.url.startsWith("https://unsplash.com/photos/") &&
    c.url.endsWith(c.id) &&
    c.imageUrl.startsWith("https://images.unsplash.com/photo-") &&
    c.author &&
    c.file === c.id + ".jpg" &&
    c.quality >= 3,
);
async function verified(item) {
  if (!/^[\w-]+\.(jpg|png)$/.test(item.file)) throw Error("asset name");
  const path = join(samples, item.folder, item.file);
  const stat = await lstat(path);
  if (!stat.isFile() || stat.size > 6 * 1024 * 1024) throw Error("asset file");
  const key = [stat.ctimeMs, stat.size, stat.ino, item.sha256].join("/");
  if (cache.get(path)?.key === key)
    return { ...item, ...cache.get(path).value, hit: true };
  const bytes = await readFile(path);
  const { width, height, type } = imageSize(bytes);
  if (
    sha(bytes) !== item.sha256 ||
    width !== item.width ||
    height !== item.height ||
    type !== (item.kind ? "png" : "jpg")
  )
    throw Error("asset changed");
  const value = { path, bytes };
  if (cache.size >= 48) cache.delete(cache.keys().next().value);
  cache.set(path, { key, value });
  return { ...item, ...value, hit: false };
}
function matches(item, query) {
  const normalized = query.toLowerCase().replaceAll(" ", "");
  return item.keywords.filter((k) =>
    /^[a-z]+$/i.test(k)
      ? query
          .toLowerCase()
          .split(/[^a-z]/)
          .includes(k.toLowerCase())
      : k.length === 1
        ? query.split(/\s+/).includes(k)
        : normalized.includes(k.toLowerCase()),
  );
}
export const noPhotos = ({ topic, details, designNotes }) =>
  /(?:사진|이미지|삽화|시각\s*자료)(?:을|를|은|는)?\s*(?:사용\s*)?(?:없|제외|금지|하지\s*(?:마|말)|넣지\s*(?:마|말))|(?:텍스트|타이포그래피|글자)(?:로)?만|(?:no|without)\s+(?:photos?|images?|pictures?|illustrations?)\b/i.test(
    [topic, details, designNotes].join("\n"),
  );
export function shortlist(req) {
  if (noPhotos(req)) return [];
  const groups = new Map();
  for (const item of catalog) {
    const group = groups.get(item.topic) || { items: [], score: 0, hits: 0 };
    const keys = matches(item, req.topic).filter((k) => k.length > 1);
    if (keys.length) {
      group.score += keys.length;
      group.hits++;
    }
    group.items.push(item);
    groups.set(item.topic, group);
  }
  // Discard incidental matches (e.g. '순서' or '사람' in a single caption).
  const best = [...groups.values()]
    .filter((g) => g.hits >= 3)
    .sort((a, b) => b.score - a.score)[0];
  if (!best) return [];
  return best.items.map((item, n) => ({ ...item, shot: n + 1 }));
}
export async function searchPhotos(req, choices = shortlist(req)) {
  const items = await Promise.all(
    choices.map((i) => verified(i).catch(() => null)),
  );
  return items.filter(Boolean);
}

function rate(item, page, idx, theme, previous) {
  const matchesQuery = matches(item, page.query);
  const matchesClaim = matches(
    item,
    [page.title, page.lead, ...page.points.flat()].join(" "),
  );
  const ratio = item.width / item.height;
  const target = page.kind === "cover" ? 1.42 : page.points.length ? 1 : 1.5;
  const scores = {
    relevance: matchesQuery.length * 3 + matchesClaim.length,
    composition:
      5 -
      Math.min(4, Math.round(3 * Math.abs(ratio - target))) +
      (item.focus === (idx % 2 ? "left" : "right") ? 1 : 0),
    clarity: item.width >= 1500 ? 5 : 4,
    aesthetics: item.quality,
    tone:
      item.tone === previous?.tone ||
      (theme.name === "기술" && item.tone === "dark")
        ? 5
        : 4,
  };
  // The planner sees indexed scene descriptions, never local paths. Its preference
  // is a bonus only for a verified candidate with supporting subject tags.
  const preferred =
    page.shot === item.shot && item.shot > 0 && (scores.relevance || !idx);
  const score =
    (preferred ? 40 : 0) +
    scores.relevance * 3 +
    scores.composition +
    scores.clarity +
    scores.aesthetics * 2 +
    scores.tone;
  return {
    item,
    score,
    scores,
    tags: [...new Set([...matchesQuery, ...matchesClaim])],
  };
}
function evidenceOf({ item, score, scores, tags }) {
  const { path, bytes, folder, hit, ...metadata } = item;
  return { ...metadata, score, scores, tags };
}
export async function chooseMedia(plan, photos, req, theme) {
  const used = new Set(),
    decisions = [];
  const slots = [];
  for (const [index, page] of plan.pages.entries()) {
    const order = (items) =>
      items
        .map((c) => rate(c, page, index, theme, slots.at(-1)))
        .sort(
          (a, b) => b.score - a.score || a.item.id.localeCompare(b.item.id),
        );
    let candidates = order(photos);
    const eligible = (c) =>
      !used.has(c.item.sha256) && (index === 0 || c.scores.relevance > 0);
    // Reserve the ordered space for the relationships in a multi-step diagram.
    let best =
      noPhotos(req) ||
      ["diagram", "type"].includes(page.visual) ||
      page.kind === "steps" ||
      candidates.length < 3 ||
      page.shot === 0
        ? null
        : candidates.find(eligible);
    if (best) {
      used.add(best.item.sha256);
      const compared = [
        best,
        ...candidates.filter((c) => c !== best).slice(0, 3),
      ];
      decisions.push({
        page: index,
        query: page.query,
        message: page.title,
        choice: best.item.id,
        rationale: [
          best.item.description,
          best.tags.length
            ? "일치하는 시각 단서 " + best.tags.join(", ")
            : "표지 주제 " + req.topic,
          theme.picture,
        ].join(" "),
        candidates: compared.map(evidenceOf),
      });
    } else
      decisions.push({
        page: index,
        message: page.title,
        query: page.query,
        choice: null,
        fallback:
          page.kind === "steps"
            ? "단계 도식"
            : page.kind === "compare"
              ? "항목 비교"
              : "타이포그래피",
        reason: noPhotos(req)
          ? "이미지 제외 요청"
          : page.kind === "steps"
            ? "순서 관계를 직접 표시"
            : "충분한 관련 후보 없음",
      });
    slots.push(best?.item);
  }
  return { slots, decisions };
}
