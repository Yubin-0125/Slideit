import { themeFor } from "./brief.mjs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { homedir } from "node:os";
import { existsSync } from "node:fs";
import { z } from "zod";
import { save } from "../visuals.mjs";
import { artDirection } from "./library.mjs";
const bundled = join(
  homedir(),
  ".cache/codex-runtimes/codex-primary-runtime/dependencies/python/bin/python3",
);
const python =
  process.env.CURATOR_PYTHON || (existsSync(bundled) ? bundled : "python3");
const script = (name) =>
  fileURLToPath(new URL("../visuals/" + name + ".py", import.meta.url));
async function sheet(folder, paths, name) {
  const { stdout } = await promisify(execFile)(
    python,
    [script("contact-sheet"), ...paths],
    { encoding: "buffer", timeout: 18000, maxBuffer: 4500000 },
  );
  await save(folder, name, stdout);
  return join(folder, name);
}
export async function frame(
  item,
  w,
  h,
  crop = [0, 0, 1, 1],
  mode = "plain",
  point = null,
  panel = null,
) {
  if (!item || !crop) return null;
  try {
    const bytes = await new Promise((resolve, reject) => {
      const cmd = execFile(
        python,
        [
          script("frame"),
          JSON.stringify({
            size: [w, h],
            crop,
            mode,
            point,
            panel,
            matte: !!item.matte,
          }),
        ],
        { timeout: 8000, encoding: "buffer", maxBuffer: 9000000 },
        (error, out) => (error ? reject(error) : resolve(out)),
      );
      cmd.stdin.on("error", () => {});
      cmd.stdin.end(item.bytes);
    });
    const pixels = mode === "panel" ? bytes.subarray(1) : bytes;
    return {
      ...item,
      ...(mode === "panel" ? { outline: bytes[0] } : {}),
      bytes: pixels,
      width: w,
      height: h,
      format: pixels[0] === 137 ? "png" : "jpeg",
    };
  } catch {
    return null;
  }
}

const pct = z.number().min(0).max(100);
const stars = z.int().min(1).max(5);
const rating = z.object({
  id: z.int().positive(),
  accuracy: stars,
  beauty: stars,
  composition: stars,
  background: stars,
  tone: stars,
  fit: stars,
});
const selection = z.object({
  page: z.int().positive(),
  slot: z.int().min(1).max(2).default(1),
  why: z.string().trim().min(3).max(240),
  box: z.object({ left: pct, top: pct, right: pct, bottom: pct }),
  mode: z.enum(["matte", "scene", "object"]).catch("object"),
  pin: z
    .object({ x: pct, y: pct, label: z.string().trim().min(1).max(18) })
    .nullish()
    .catch(null),
  best: rating,
  alternate: rating,
  third: rating,
});
export function evaluatePick(raw, items, used) {
  const row = selection.safeParse(raw).data;
  if (!row) return;
  const [l, t, r, b] = [
    row.box.left,
    row.box.top,
    row.box.right,
    row.box.bottom,
  ].map((x) => x / 100);
  if (r - l < 0.02 || b - t < 0.02) return;
  const seen = new Set(),
    candidates = [];
  for (const {
    id,
    accuracy,
    beauty: aesthetics,
    composition,
    background,
    tone,
    fit,
  } of [row.best, row.alternate, row.third]) {
    const item = items[id - 1];
    if (!item || seen.has(item.sha256)) continue;
    seen.add(item.sha256);
    const { bytes, path, ...info } = item;
    const resolution = Math.min(
      5,
      Math.round(Math.min(item.width, item.height) / 200),
    );
    const license = Boolean(
      item.author && item.url && item.licenseUrl && item.license,
    );
    const scores = {
      accuracy,
      aesthetics,
      composition,
      background,
      tone,
      fit,
      resolution,
      license,
    };
    const score =
      accuracy * 3 +
      aesthetics * 2 +
      composition +
      background +
      tone +
      fit +
      resolution;
    candidates.push({ ...info, scores, score, rank: candidates.length + 1 });
  }
  const first = items[row.best.id - 1];
  if (!first || used.has(first.sha256) || candidates.length < 3) return;
  const { scores: s, score } = candidates[0];
  if (
    !s.license ||
    s.accuracy < 4 ||
    s.aesthetics < 4 ||
    Math.min(s.background, s.tone, s.composition, s.fit, s.resolution) < 3 ||
    score < 38 ||
    first.quality < 3
  )
    return;
  const box = [l, t, r, b],
    pin = row.pin && [row.pin.x / 100, row.pin.y / 100, row.pin.label];
  const framing = {
    box,
    scene: row.mode === "scene",
    matte: row.mode === "matte",
    pin:
      pin && pin[0] >= l && pin[0] <= r && pin[1] >= t && pin[1] <= b
        ? pin
        : null,
  };
  return {
    item: { ...first, ...framing },
    decision: { choice: first.id, rationale: row.why, candidates, framing },
  };
}
export async function curate(plan, items, folder, ask, pass, req = {}) {
  const { family, colors } = artDirection(plan);
  const theme = themeFor(req, plan, colors);
  const paths = await Promise.all(
    items.map(async (p) => {
      if (p.path) return p.path;
      await save(folder, p.file, p.bytes);
      return join(folder, p.file);
    }),
  );
  const board = await sheet(folder, paths, "candidates-" + pass + ".jpg");
  const prompt =
    `사진 감수. photo 장마다 slot 1, second가 있으면 points 순서로 slot 1,2를 각각 평가. 적합한 slot만 picks에 넣는다. 번호는 1부터. best,alternate,third는 서로 다른 후보를 직접 비교한 각각 7개 정수 [사진번호,사실일치,미감,구도,배경정돈,색조화,배치적합]. 점수 1~5. why는 비교 근거 30자. 오직 best만 채택, 중복·유사 구도 금지. 사실과 미감 각각 4점 이상이어야 한다. 종·부위·행동과 자료명을 대조. 주제와 무관한 지도·합성 이미지·워터마크·모형 대용·손에 든 표본·산만한 배경 제외. 표지와 마지막은 글 여백이 있는 1920×1080 이상 가로 현장 사진 우선. 실험대 위 표본은 제외. 표지와 본문에 같은 best 번호를 주지 않는다. 대상이 같은 경우에도 서로 다른 관찰 장면을 고른다.
여백 제외 원본 기준 0~100% 좌표로 보존할 피사체 box. 단색에 고립된 대상 matte, 환경이 중요하면 scene, 그 외 object. 본문에서 부위가 확실히 식별될 때만 정확한 중심 pin과 짧은 한글 label, 불확실하면 null.
[장,제목,설명,항목,search,second]와 [사진번호,자료명]` +
    JSON.stringify({
      style: [family.key, theme.paper, theme.ink, theme.accent],
      pages: plan.pages.flatMap((p, i) =>
        p.visual === "photo"
          ? [
              [
                i + 1,
                p.title,
                p.lead,
                p.points.map((v) => v[0]),
                p.search,
                p.second,
              ],
            ]
          : [],
      ),
      photos: items.map((p, i) => [i + 1, p.description]),
    });
  const { picks } = JSON.parse(await ask(prompt, [board], true));
  if (!Array.isArray(picks)) throw Error("selection");
  for (const pick of picks)
    for (const key of ["best", "alternate", "third"]) {
      if (Array.isArray(pick[key]))
        pick[key] = Object.fromEntries(
          Object.keys(rating.shape).map((k, i) => [k, pick[key][i]]),
        );
    }
  const slots = [],
    decisions = [],
    used = new Set();
  for (const [page, p] of plan.pages.entries()) {
    const d = {
      page,
      query: p.search || p.query,
      message: p.title,
      choice: null,
    };
    const read = (n) =>
      evaluatePick(
        picks.find((x) => x?.page === page + 1 && (x.slot ?? 1) === n),
        items,
        used,
      );
    const primary = p.visual === "photo" && read(1);
    const dual =
      p.visual === "photo" && p.second && p.points.length === 2 && page > 0;
    const pick = primary || (dual && read(2));
    if (pick && !primary) d.query = p.second;
    if (dual && pick) d.depicted = primary ? 0 : 1;
    if (pick) {
      Object.assign(d, pick.decision);
      used.add(pick.item.sha256);
      if (primary && dual) {
        const second = read(2);
        if (second) {
          used.add(second.item.sha256);
          d.pair = { ...second.decision, query: p.second };
          pick.item.pair = second.item;
        }
      }
    } else
      d.reason =
        p.visual === "photo"
          ? "사실성·미감·구도 또는 후보 수 기준 미달"
          : "도식 또는 활자";
    if (!pick && p.visual === "photo") {
      const rows = picks.filter((x) => x?.page === page + 1);
      d.declined = rows.map((x) => selection.safeParse(x).data).filter(Boolean);
      if (!rows.length)
        d.reason = "사진 검수에서 장면과 일치하는 고품질 후보를 찾지 못함";
      else if (!d.declined.length)
        d.reason = "평가 점수 또는 피사체 좌표 형식 오류";
    }
    decisions.push(d);
    slots.push(pick?.item ?? null);
  }
  return { decisions, slots };
}
export async function viewReview(folder, draft, ask, pass, issues = []) {
  const slides = draft.deck.slides;
  const board = await sheet(
    folder,
    slides.map((s, i) =>
      join(folder, "review", String(i + 1).padStart(2, "0") + ".png"),
    ),
    "rendered-" + pass + ".jpg",
  );
  const prompt =
    `실제 렌더링 순서로 검수. 제목은 1~2줄, 긴 본문은 핵심을 보존해 줄인다. 장식 추가 금지. 일관성·과도한 여백·반복·가독성·크롭·사진과 종명·주석 정확도·도식 전달력 확인. 의도된 여백 허용. 실제 문제만, 없으면 빈 배열. 원래 메시지와 사실 보존. 한국어 JSON
{"observation":"구도와 완성도 한 문장","issues":[[1,"관찰한 문제"]],"fixes":[{"page":1,"lead":"수정 문장"}]}
문제 장에 한해 가능한 수정까지 함께 제안. 번호 1부터, 장당 한 객체에 바꿀 필드만. title(14자 이내),lead(35자 이내), 확대 위치가 부정확하면 반드시 dropPin:true. 사진 자체가 다른 대상을 보여 오해를 부를 때만 최상위 wrongSubject에 해당 장 번호 배열 추가. 모호한 종명은 상위 명칭. 사진 없는 본문은 원리에 맞게 points:[["항목","설명"],…] 2~3개로 보강. 구간이면 bands:true, 병렬 인과면 항목별 paths:[["원인","작용","결과"],…](각 7자, 항목명 반복 금지). 숫자나 사실을 지어내지 않는다. 새 이미지 필요 등 해결할 수 없는 문제도 issues에 남긴다. [제목,자료명,두번째 자료,확대 주석]과 자동 경고 ` +
    JSON.stringify([
      draft.rules.messages.map((t, i) => {
        const img = draft.media.slots[i];
        return [
          t,
          img?.description,
          img?.pair?.description,
          draft.rules.layout[i] === "annotated" ? img?.pin?.[2] : null,
        ];
      }),
      issues.map((x) => [x.page + 1, x.message]),
    ]);
  const note = z
    .object({
      wrongSubject: z
        .array(z.int().min(1).max(slides.length))
        .max(slides.length)
        .catch([]),
      fixes: z.array(z.unknown()).max(slides.length).catch([]),
      observation: z.string().trim().min(5).max(400),
      issues: z
        .array(
          z.tuple([
            z.int().min(1).max(slides.length),
            z.string().min(2).max(300),
          ]),
        )
        .max(slides.length * 2),
    })
    .parse(JSON.parse(await ask(prompt, [board])));
  return {
    wrongSubject: note.wrongSubject.filter(
      (n) =>
        draft.media.slots[n - 1] && note.issues.some(([page]) => n === page),
    ),
    fixes: note.fixes,
    observation: note.observation,
    issues: note.issues.map(([n, message]) => ({
      page: n - 1,
      category: "화면 검수",
      message,
    })),
  };
}
