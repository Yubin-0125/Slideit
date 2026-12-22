import { contrast } from "./colors.mjs";

// Applied to generation only. Imported v1 files retain their original rendering.
export const defaults = Object.freeze({
  radius: 20,
  inset: 64,
  outline: 1,
  minTitle: 56,
  maxTitleLines: 2,
  bodyMin: 34,
});
export const editorialBrief =
  "제목은 한 줄에 맞는 8~14자 중심, 본문은 새 정보 한 문장. 항목과 같은 뜻의 문구를 반복하지 않는다. 사진 옆 항목은 보통 2개, 서로 다른 필수 정보만 3개. 실물로 시작하고 마칠 때는 글 여백이 있는 서로 다른 가로 전경과 짧은 문장을 우선한다.";
export const referenceBrief =
  "사용자 명시 요구를 먼저, 그 다음 첨부 지면의 규칙을 따른다. 근거 없는 강조선·받침 도형은 생략한다. 메인색은 기본적으로 강조에 쓰고 본문은 흑백, 보조 글은 회색을 쓴다.";
const colors = [
  ["#085ADD", "블루|파란색?|파랑색?|푸른색?|blue"],
  ["#FFFFFF", "하얀색?|흰색?|백색|화이트|white"],
  ["#000000", "검은색?|검정색?|블랙|black"],
  ["#172554", "네이비|남색|navy"],
  ["#D32F2F", "빨간색?|빨강|붉은색?|레드|red"],
  ["#008048", "초록색?|녹색|그린|green"],
  ["#7839B5", "보라색?|퍼플|purple"],
  ["#F57C00", "주황색?|오렌지색?|orange"],
  ["#FFCF00", "노란색?|노랑|옐로|yellow"],
  ["#707070", "회색|그레이|gr[ae]y"],
  ["#DB2777", "분홍색?|핑크|pink"],
  ["#00A3CE", "하늘색|스카이블루|sky blue"],
  ["#007E80", "청록색?|teal"],
];
const token = new RegExp(
  "#[a-f0-9]{6}(?![a-f0-9])|" +
    colors
      .map(([, s]) => s)
      .reverse()
      .join("|"),
  "gi",
);
const roles = [
  ["paper", /배경(?:색)?|바탕(?:색)?|background/i],
  ["accent", /메인|포인트|강조색?|주조색|대표색|accent|primary|main/i],
  ["secondary", /보조|부제|secondary/i],
  ["title", /제목|타이틀|title/i],
  ["ink", /본문|기본\s*(?:글자|텍스트)|글씨|body text/i],
];
function role(chunk) {
  return roles.find(([, pattern]) => pattern.test(chunk))?.[0];
}
export function requestedColors(req) {
  const result = {};
  for (const source of [req.details || "", req.designNotes || ""]) {
    for (const part of source.split(/[,，;\n。]|(?:그리고|대신)/)) {
      const matches = [...part.matchAll(token)];
      let consumed = 0;
      for (const [i, m] of matches.entries()) {
        if (
          /^[a-z]/i.test(m[0]) &&
          (/[a-z]/i.test(part[m.index - 1] || "") ||
            /[a-z]/i.test(part[m.index + m[0].length] || ""))
        )
          continue;
        const word = m[0],
          before = part.slice(consumed, m.index);
        const after = part.slice(m.index + word.length, matches[i + 1]?.index);
        consumed = m.index + word.length;
        if (
          /^\s*(?:은|는|을|를)?\s*(?:제외|금지|빼|쓰지|말고|사용하지|없이|넣지|아니|말아)/.test(
            after,
          )
        )
          continue;
        const color = word.startsWith("#")
          ? word.toUpperCase()
          : colors.find(([, s]) =>
              new RegExp("^(" + s + ")$", "i").test(word),
            )[0];
        const adj = after.match(/^\s*[^\s,]+/)?.[0] || "";
        const suffix = role(adj);
        const prefix = role(before);
        const key = prefix || suffix;
        if (!key && /^(?:색)?\s*(?:사진|이미지|피사체|동물|물체)/.test(after))
          continue;
        if (!prefix && suffix) consumed += adj.length;
        if (
          !key &&
          source !== req.designNotes &&
          !/색상|색감|컬러|디자인/.test(part)
        )
          continue;
        result[key || "accent"] = color;
      }
    }
  }
  return result;
}
export const foreground = (bg) =>
  contrast("#FFFFFF", bg) > contrast("#000000", bg) ? "#FFFFFF" : "#000000";
export function designPolicy(req) {
  const notes = [req.details, req.designNotes].filter(Boolean).join("\n"),
    specified = requestedColors(req);
  if (!specified.paper) {
    if (/다크\s*모드|어두운\s*배경|dark (mode|background)/i.test(notes))
      specified.paper = "#101010";
    else if (/밝은\s*배경|light background/i.test(notes))
      specified.paper = "#FFFFFF";
  }
  const radius = notes.match(
    /(?:radius|라운드|모서리|둥글기)\s*(?:를|는|은|:)?\s*(\d{1,3})\s*(?:px|픽셀)/i,
  );
  const square = /직각|각진|둥글게 하지|라운드\s*없이|square corners/i.test(
    notes,
  );
  const borderOff =
    /(?:테두리|외곽선)\s*(?:는|은)?\s*(?:없이|제외|금지|없음|빼)/.test(notes);
  const lineRequest = (type) =>
    new RegExp(
      type +
        "(?!\\s*(?:을|은|를|는)?\\s*(?:없|금지|제외|빼|제거|쓰지|넣지|사용하지|삭제|생략|지양))",
    ).test(notes);
  return {
    ...defaults,
    specified,
    reference: !!req.references?.length,
    radius: square ? 0 : radius ? Math.min(+radius[1], 256) : defaults.radius,
    customRadius: !!radius || square,
    outline: borderOff ? 0 : defaults.outline,
    forceOutline:
      !borderOff &&
      /(?:테두리|외곽선)\s*(?:을|를)?\s*(?:추가|넣|사용|적용|필수|1px)/i.test(
        notes,
      ),
    bars: lineRequest("강조선"),
    dividers: lineRequest("구분선"),
    allowBreaks: /여러 줄|세 줄|3줄|줄바꿈 유지/.test(notes),
    allowBleed:
      !/(?:전체|배경|전면)\s*(?:사진|이미지)\s*(?:금지|제외|없이)|모든\s*(?:장|페이지).*단색/.test(
        notes,
      ),
  };
}
export function resolveTheme(theme, req, plan, library = {}) {
  const policy = designPolicy(req),
    s = policy.specified;
  const paper =
    s.paper ?? (s.accent ? "#FFFFFF" : (library.paper ?? theme.paper));
  const ink = s.ink ?? foreground(paper);
  const secondary =
    s.secondary ?? (foreground(paper) === "#000000" ? "#575757" : "#CCCCCC");
  const accent = s.accent ?? plan.accent ?? library.accent ?? theme.accent;
  return {
    ...theme,
    paper,
    ink,
    secondary,
    accent,
    titleColor: s.title ?? ink,
    tint: paper,
    policy,
  };
}

const tidy = (s) => s.toLowerCase().replace(/[\s.,!?·…]/g, "");
// A side-by-side comparison can arrive twice, as parallel clauses and
// as compressed labels. Keep each fuller clause once, under its own label.
// Require matching subjects and ordered keywords. Do not infer synonyms.
function distributeComparison(lead, points, title) {
  const parts = lead.replace(/[.]$/, "").split(/,\s*/);
  if (
    parts.length !== 2 ||
    points.length !== 2 ||
    /[0-9]|않|없|아니|못|말고|반면/.test(lead)
  )
    return;
  const rows = parts.map((part, i) => {
    const [label, body] = points[i];
    const match = part.match(/^([가-힣]+?)(?:에서는|에는|은|는)\s+(.+)$/);
    if (!match || !(label === match[1] || label.startsWith(match[1] + " ")))
      return;
    const words = body.split(/\s+/);
    if (words.length < 2) return;
    const detail = match[2],
      a = words[0],
      b = words.at(-1);
    if (!detail.startsWith(a + " ") || !detail.includes(" " + b)) return;
    let cursor = 0;
    for (const word of words) {
      const found = detail.indexOf(word, cursor);
      if (found < 0) return;
      cursor = found + word.length;
    }
    const stop = detail.slice(cursor);
    if (!/^(?:하고|하며|한다)?$/.test(stop)) {
      const verb = stop.match(/^하며 ([가-힣]+)한다$/);
      if (!verb || !title.split(/\s+/).includes(verb[1])) return;
    }
    const text = detail.slice(0, cursor);
    return [label, text];
  });
  return rows.every(Boolean) ? rows : undefined;
}
export function compactPage(p, policy) {
  const title = p.title
    .replace(policy?.allowBreaks ? /[^\S\n]+/g : /\s+/g, " ")
    .trim();
  let lead = p.lead.replace(/\s+/g, " ").trim();
  const points = p.points.map(([a, b]) => [a.trim(), b.trim()]);
  if (
    points.length > 1 &&
    tidy(points.map(([, b]) => b).join("")) === tidy(lead)
  )
    lead = "";
  // Only remove literal restatements. Similar words can carry different facts.
  if (
    tidy(lead) === tidy(title) ||
    points.some(([, b]) => tidy(b) === tidy(lead))
  )
    lead = "";
  if (lead.startsWith(title + " — ") || lead.startsWith(title + " : "))
    lead = lead.slice(title.length + 3);
  const distributed =
    p.kind === "compare" &&
    !p.paths &&
    !p.values &&
    distributeComparison(lead, points, title);
  if (distributed) return { ...p, title, lead: "", points: distributed };
  return { ...p, title, lead, points };
}
export function denseCopy(p) {
  return (
    p.points.length >= 3 ||
    (p.points.length >= 2 &&
      (p.points.flat().join("").length + p.lead.length > 78 ||
        p.title.length > 15))
  );
}
export function independent(e) {
  return (
    e.type === "image" &&
    e.x > 0.01 &&
    e.y > 0.01 &&
    e.x + e.width < 1919.99 &&
    e.y + e.height < 1079.99
  );
}

// The numeric categories match the eight existing checks in quality.mjs.
export function checkPolicy(slide, rules, page, add) {
  const policy = rules?.policy;
  if (!policy) return;
  const all = slide.elements,
    dir = rules.directions?.[page];
  const s = policy.specified;
  const texts = all.filter((e) => e.type === "text");
  const bg = slide.background.color;
  const full = dir?.key === "full-bleed" || slide.background.image;
  if (s.paper && !full && s.paper !== bg.toUpperCase())
    add(0, "지정한 배경색과 실제 배경색이 다릅니다.");
  if (
    dir?.pictures?.some(
      (p) =>
        p.failed ||
        p.radius !== policy.radius ||
        p.outline > policy.outline ||
        (p.outline && p.stroke !== foreground(bg)),
    )
  )
    add(1, "사진 모서리나 외곽선을 적용하지 못했습니다.");
  if (policy.reference) return;
  const title = texts.find((e) => e.name === "Title");
  if (
    title &&
    (title.fontSize < policy.minTitle ||
      (!policy.allowBreaks &&
        title.text.split("\n").length > policy.maxTitleLines))
  )
    add(3, "제목은 크기를 유지하면서 핵심어 중심으로 줄여 주세요.");
  const body = texts.filter((e) => ["본문", "설명"].includes(e.name));
  if (
    body.some(
      (e) => e.fontSize < policy.bodyMin || e.text.split("\n").length > 4,
    ) ||
    body.map((e) => tidy(e.text)).join("").length > 112
  )
    add(5, "본문과 세부 항목을 더 간결하게 정리해 주세요.");
  if (title && body.some((e) => tidy(e.text) === tidy(title.text)))
    add(5, "제목과 본문의 중복을 줄여 주세요.");
  if (
    all.some(
      (e) =>
        e.type === "line" &&
        e.name !== "확대 연결선" &&
        !(policy.bars && e.name === "강조선") &&
        !(policy.dividers && e.name === "구분선"),
    )
  )
    add(7, "정보를 구분하지 않는 선을 제거해 주세요.");
  if (
    all.some(
      (e) =>
        e.type === "shape" &&
        !["구간 바탕", "관찰 지점", "수치 막대", "사진 여백"].includes(e.name),
    )
  )
    add(7, "내용과 무관한 장식 도형이 있습니다.");
  const allowed = new Set([
    ...Object.values(rules.colorRoles),
    "#FFFFFF",
    "#000000",
  ]);
  if (!full && texts.some((e) => !allowed.has(e.color.toUpperCase())))
    add(6, "사용자 지정 색과 기본 텍스트 색 외의 색상이 포함되어 있습니다.");
  if (
    !["full-bleed", "split", "cutout", "annotated"].includes(dir?.key) &&
    all.some((e) => e.type === "image" && !independent(e))
  )
    add(
      4,
      "화면 끝까지 확장할 이유가 없는 사진이 잘리지 않는지 확인해 주세요.",
    );
  if (
    dir?.pictures?.some((p) => {
      const e = all.find((v) => v.id === p.id);
      return (
        !e ||
        Math.min(e.x, e.y, 1920 - e.x - e.width, 1080 - e.y - e.height) <
          policy.inset - 1
      );
    })
  )
    add(4, "독립 사진과 화면 가장자리 사이의 여백을 확인해 주세요.");
}

// Keep the user's reference intact unless they assign a colour role.
// Never recolour photographs or flatten the contrast of text over another layer.
export function applyReferenceColors(deck, policy) {
  const s = policy.specified;
  if (!policy.reference || !Object.keys(s).length) return;
  for (const slide of deck.slides) {
    const bg = slide.background;
    if (s.paper && !bg.image) bg.color = s.paper;
    const texts = slide.elements.filter((e) => e.type === "text");
    const largest = Math.max(...texts.map((e) => e.fontSize));
    for (const [i, e] of slide.elements.entries()) {
      if (e.type === "image") continue;
      const field = e.type === "shape" ? "fill" : "color";
      if (!e[field]) continue;
      const rgb = e[field]
        .slice(1)
        .match(/../g)
        .map((c) => parseInt(c, 16));
      const colored = Math.max(...rgb) - Math.min(...rgb) > 30;
      if (e.type !== "text") {
        if (
          s.accent &&
          colored &&
          (e.type !== "shape" || e.width * e.height < 1920 * 1080 * 0.16)
        )
          e[field] = s.accent;
        continue;
      }
      const onLayer =
        bg.image ||
        slide.elements
          .slice(0, i)
          .some(
            (v) =>
              ["shape", "image"].includes(v.type) &&
              v.x <= e.x + e.width / 2 &&
              v.x + v.width >= e.x + e.width / 2 &&
              v.y <= e.y + e.height / 2 &&
              v.y + v.height >= e.y + e.height / 2,
          );
      const title = e.fontSize === largest;
      const desired =
        (title ? s.title : undefined) ??
        (colored ? s.accent : undefined) ??
        (e.fontSize < 32 ? s.secondary : undefined) ??
        s.ink;
      if (desired && (!onLayer || (title && s.title) || (colored && s.accent)))
        e.color = desired;
      else if (s.paper && !onLayer && contrast(e.color, bg.color) < 3)
        e.color = foreground(bg.color);
    }
  }
}
