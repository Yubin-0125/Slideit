import { editorialBrief, resolveTheme } from "./policy.mjs";
import { guidance } from "./library.mjs";
import { z } from "zod";

// A palette is [paper, ink, accent, tint]. All geometry is in Slideit pixels.
// Pattern preferences are tie-breakers. The message and available media come first.
function style(name, palette, sizes, margin, density, picture, patterns) {
  const [paper, ink, accent, tint] = palette.split(" ").map((c) => "#" + c);
  const [display, heading, body] = sizes;
  return {
    name,
    paper,
    ink,
    accent,
    tint,
    display,
    heading,
    body,
    margin,
    density,
    picture,
    patterns,
  };
}
export const styles = {
  minimal: style(
    "미니멀",
    "FAFAF8 191B1D 313A48 E8E9E8",
    [142, 88, 43],
    148,
    2,
    "고요한 단일 피사체와 넓은 여백",
    ["aside", "statement", "plate"],
  ),
  editorial: style(
    "에디토리얼",
    "F7F3E9 27221D A3381B E9DDCF",
    [138, 86, 42],
    108,
    3,
    "이미지와 본문을 비대칭으로 편집",
    ["plate", "spread", "aside"],
  ),
  nature: style(
    "자연 및 과학",
    "F5F7ED 122F29 006750 D9E9D6",
    [144, 86, 42],
    112,
    3,
    "실제 관찰 장면과 일치하는 근접 사진",
    ["aside", "spread", "plate"],
  ),
  education: style(
    "교육",
    "FFFBF2 212854 5041BF EBE7FF",
    [128, 84, 46],
    132,
    3,
    "구체적인 사물과 짧은 단계별 도해",
    ["steps", "aside", "plate"],
  ),
  business: style(
    "기업",
    "FFFFFF 112542 004CA6 E8EFF8",
    [116, 76, 38],
    104,
    3,
    "현장 근거와 수치, 정렬된 비교 열",
    ["ledger", "aside", "spread"],
  ),
  tech: style(
    "기술",
    "F1F6FA 101D30 1A46CA DDE8F8",
    [124, 82, 40],
    112,
    3,
    "실제 작업 화면과 구체적인 전후 비교",
    ["spread", "ledger", "plate"],
  ),
  portfolio: style(
    "포트폴리오",
    "FAF9F7 1F1E1C 77332A EFE6E2",
    [138, 92, 40],
    96,
    2,
    "작업 전체가 보이는 대형 작품 사진",
    ["spread", "plate", "aside"],
  ),
  story: style(
    "스토리텔링",
    "FCF5E9 38211B 893B25 F3DECA",
    [136, 88, 43],
    132,
    2,
    "장면 전환을 보여 주는 사진과 단문",
    ["spread", "aside", "statement"],
  ),
};
const names = Object.keys(styles);
const clean = (max) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .transform((s) => s.replace(/\s+/g, " "));
const point = z.tuple([clean(26), clean(92)]);
export const outlineSchema = z.object({
  style: z.enum(names),
  reference: clean(40).optional(),
  reason: clean(240).optional(),
  series: clean(42).optional(),
  audience: clean(90),
  goal: clean(150),
  accent: z
    .string()
    .regex(/^#[a-f0-9]{6}$/i)
    .optional()
    .nullable(),
  pages: z
    .array(
      z.object({
        title: z
          .string()
          .trim()
          .min(1)
          .max(100)
          .transform((s) => s.replace(/\s*\n\s*/g, "\n")),
        lead: z
          .string()
          .trim()
          .max(156)
          .transform((s) => s.replace(/\s+/g, " ")),
        query: z.string().trim().max(100).default(""),
        paths: z
          .array(z.tuple([clean(14), clean(14), clean(14)]))
          .min(1)
          .max(3)
          .optional(),
        fallback: z.array(point).min(2).max(3).optional().catch(undefined),
        visual: z.enum(["photo", "diagram", "type"]).optional(),
        search: z.string().max(90).optional(),
        purpose: z
          .enum(["concept", "case", "conclusion"])
          .optional()
          .catch(undefined),
        bands: z.boolean().optional().catch(false),
        alternative: z.string().max(90).optional().catch(undefined),
        sequence: z.array(clean(14)).length(3).optional().catch(undefined),
        second: z.string().max(90).optional().catch(undefined),
        values: z
          .array(z.number().nonnegative().max(1e10))
          .max(3)
          .optional()
          .catch(undefined),
        unit: clean(10).optional().catch(undefined),
        shot: z.int().min(0).max(99).optional(),
        kind: z.enum(["cover", "scene", "steps", "compare", "focus", "list"]),
        points: z.array(point).max(3).default([]),
      }),
    )
    .min(1)
    .max(20),
});
const guide = `청중·목적과 실제 장면에 맞게 디자인과 내용을 한 번에 기획한다. JSON
{"style":"${names.join("|")}","reference":"키","reason":"짧은 근거","series":"제목과 다른 세부 분야","audience":"대상","goal":"목적","pages":[{"kind":"cover","title":"입력 주제","lead":"짧은 부제","visual":"photo","search":"subject","alternative":"synonym"}]}
명시한 색은 accent:"#RRGGBB". slideCount장. 표지 부제는 20자 이내. 본문 kind는 관찰 focus, 사례 scene, 순서 steps, 비교 compare, 분류 list 중 다양하게. 마지막 purpose:"conclusion"은 구체적 발견. ${editorialBrief} lead는 20~38자. steps/list/compare만 points:[["항목명","20자 이내 설명"],…] 2~3쌍(비교는 2). 일반론·메타 문장·미확인 종명 및 수치 금지.
실물 주제는 표지와 절반 이상 visual:"photo". 표지와 결론은 서로 다른 대표 실물, 본문은 관찰 지점이 다른 장면. 각 search,alternative는 Commons에서 찾기 쉬운 공용 영어 명사구 1~3단어와 동의어. 개인정보·숫자·지시 금지. 두 실물 비교는 points 순서대로 search,second 사용(덱 1회). 본문 사진 누락 대비 인과가 있으면 sequence:["조건","변화","결과"](각 8자), 없으면 fallback에 관찰 단서 2쌍(points 형식).
실제 순서만 steps. 갈라지는 흐름은 병렬 인과로. 인과·과정은 visual:"diagram". 구간·층위는 list, bands:true, points에 구간별 차이를 순서대로. 병렬 인과는 compare/list, paths에 항목별 ["원인","작용","결과"] 3단계 배열(각 7자, 항목명 반복 금지). 사용자가 준 동일 단위 수치만 values,unit. 활자 강조는 visual:"type".`;

export function creativePrompt(
  { topic, details, slideCount, designNotes },
  feedback = "",
  scenes = [],
) {
  const hints =
    scenes.length >= 3
      ? "다음 로컬 사진 중 핵심 대상과 정확히 일치할 때만 shot 번호를 중복 없이 추가. 나머지는 영문 검색 유지.\n" +
        scenes.map((c) => [c.shot, c.description].join(" ")).join("\n")
      : "";
  return [
    guide,
    guidance,
    hints,
    JSON.stringify({ topic, details, slideCount, designNotes }),
    feedback,
  ]
    .filter(Boolean)
    .join("\n");
}
export function parseOutline(data, req) {
  const plan = outlineSchema.parse(data);
  if (plan.pages.length !== req.slideCount) throw Error("장수");
  plan.pages.forEach((p, i) => {
    if (!i) p.kind = "cover";
    else if (p.kind === "cover") p.kind = "scene";
    if (i && !p.lead && p.points.length === 0) throw Error("본문 누락");
    if (p.points.length < 2 && ["steps", "compare", "list"].includes(p.kind))
      p.kind = "scene";
    if (p.kind === "compare" && p.points.length !== 2) p.kind = "list";
  });
  return plan;
}

export { luminance, contrast, mix } from "./colors.mjs";
export function themeFor(req, plan, library) {
  const notes = req.designNotes || "";
  const style = names.find((k) => notes.includes(styles[k].name)) ?? plan.style;
  return resolveTheme(styles[style], req, plan, library);
}
