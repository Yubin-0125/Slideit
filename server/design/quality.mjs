import { checkPolicy } from "./policy.mjs";
import { contrast, mix, styles } from "./brief.mjs";
import { noPhotos } from "./assets.mjs";
import { imageSize } from "image-size";

const dimensions = [
  "주제 적합성",
  "시각 자료",
  "배치 다양성",
  "타이포그래피",
  "공간 활용",
  "내용 전달",
  "일관성",
  "장식 과다",
];
const area = 1920 * 1080;
const features = (text) =>
  text
    .toLowerCase()
    .match(/[a-z0-9]{2,}|[가-힣]{2,}/g)
    ?.map((w) => w.slice(0, 2)) ?? [];
const covers = (a, b) =>
  a.x <= b.x &&
  a.y <= b.y &&
  a.x + a.width >= b.x + b.width &&
  a.y + a.height >= b.y + b.height;
// Intersect the transformed center line with the interior of an unrotated text box.
function crosses(e, t) {
  if (e.type !== "line" || t.rotation) return false;
  const a = (e.rotation * Math.PI) / 180;
  const dx = Math.cos(a) * e.width,
    dy = Math.sin(a) * e.width;
  const x = e.x + (e.width - dx) / 2,
    y = e.y + (e.height - dy) / 2;
  let lo = 0,
    hi = 1;
  for (const [p, d, min, max] of [
    [x, dx, t.x + 5, t.x + t.width - 5],
    [y, dy, t.y + 5, t.y + t.height - 5],
  ]) {
    if (Math.abs(d) < 1e-6) {
      if (p < min || p > max) return false;
      continue;
    }
    const u = (min - p) / d,
      v = (max - p) / d;
    lo = Math.max(lo, Math.min(u, v));
    hi = Math.min(hi, Math.max(u, v));
  }
  return (hi - lo) * e.width > 12;
}
function backdrop(s, items, t) {
  let bg = s.background.image ? null : s.background.color;
  for (const e of items.slice(0, items.indexOf(t))) {
    // Line boxes may extend slightly beyond the ink on a contrasting panel.
    const inset = Math.min(10, t.width * 0.04, t.height * 0.1);
    if (
      !covers(e, {
        x: t.x + inset,
        y: t.y + inset,
        width: t.width - 2 * inset,
        height: t.height - 2 * inset,
      })
    )
      continue;
    if (e.type === "image" || e.opacity < 0.99) bg = null;
    else if (e.type === "shape") bg = e.fill;
  }
  return bg;
}
const ratio = (t) => (t.fontSize >= 40 && t.fontSize < 75 ? 3 : 4.5);
export function repairDesign(deck, report) {
  const changed = [];
  for (const page of report.revise) {
    const slide = deck.slides[page];
    const texts = slide.elements.filter(
      (e) => e.type === "text" && e.opacity > 0.1,
    );
    const count = slide.elements.length;
    slide.elements = slide.elements.filter(
      (e) => !e.decorative || !texts.some((t) => crosses(e, t)),
    );
    if (slide.elements.length < count)
      changed.push({ page, action: "장식선 정리" });
    for (const t of texts) {
      const bg = backdrop(slide, slide.elements, t);
      if (!bg || contrast(t.color, bg) >= ratio(t)) continue;
      const target =
        contrast("#FFFFFF", bg) > contrast("#000000", bg)
          ? "#FFFFFF"
          : "#000000";
      for (let step = t.fontSize >= 75 ? 16 : 1; step <= 16; step++) {
        const c = mix(t.color, target, step / 16);
        if (contrast(c, bg) >= ratio(t)) {
          t.color = c;
          changed.push({ page, action: "글자 대비 조정" });
          break;
        }
      }
    }
  }
  return changed;
}
function signature(title, images, all) {
  const anchor = (e) =>
    [
      Math.round(e.x / 300),
      Math.round(e.y / 200),
      Math.round(e.width / 480),
    ].join(".");
  return [
    title ? anchor(title) : "empty",
    images.map(anchor).join("/"),
    all.filter((e) => e.type === "arrow").length,
    all.filter((e) => e.type === "text").length,
  ].join(":");
}
export function assess(
  deck,
  req,
  {
    preset,
    photosAvailable = false,
    decisions = [],
    intents = [],
    expectedStyle,
    rules,
  } = {},
) {
  const mode = req.references.length ? "reference" : "creative";
  const issues = [],
    seen = new Map(),
    pages = [];
  const fonts = new Map();
  for (const e of deck.slides.flatMap((s) => s.elements))
    if (e.type === "text")
      fonts.set(e.fontFamily, (fonts.get(e.fontFamily) || 0) + 1);
  const mainFont = [...fonts].sort((a, b) => b[1] - a[1])[0]?.[0];
  const words = features(req.topic);
  expectedStyle ??=
    mode === "creative"
      ? Object.values(styles).find((t) => req.designNotes?.includes(t.name))
          ?.name
      : null;
  const slides = deck.slides;
  for (const [page, s] of slides.entries()) {
    const add = (k, message) =>
      issues.push({ page, category: dimensions[k], message });
    checkPolicy(s, rules, page, add);
    const all = s.elements.filter((e) => e.opacity > 0.1);
    const texts = all
      .filter((e) => e.type === "text")
      .sort((a, b) => b.fontSize - a.fontSize);
    const title = texts.find((e) => e.name === "Title") || texts[0];
    const images = all.filter((e) => e.type === "image");
    const hasPhoto = !!s.background.image || images.length > 0;
    const shapes = all.filter((e) => e.type === "shape");
    const shapeCount = shapes.filter(
      (e) => e.width * e.height < area * 0.18,
    ).length;
    const diagram =
      all.some((e) => e.type === "arrow") ||
      shapes.filter(
        (e) =>
          e.width * e.height < area * 0.18 && texts.some((t) => covers(e, t)),
      ).length >= 2 ||
      texts.filter((e) => e.name === "항목").length >= 2;
    const content = texts
      .map((e) => e.text)
      .join(" ")
      .toLowerCase()
      .replace(/\s+/g, "");
    if (!page && words.length && !words.some((w) => content.includes(w)))
      add(0, "표지에서 입력한 주제를 알아보기 어렵습니다.");
    if (!page && expectedStyle && preset !== expectedStyle)
      add(0, "명시한 스타일과 선택한 프리셋을 대조해 주세요.");
    if (
      !noPhotos(req) &&
      photosAvailable &&
      !hasPhoto &&
      !diagram &&
      (page === 0 || shapeCount >= 3)
    )
      add(
        1,
        "관찰할 수 있는 주제입니다. 관련 자료를 배치하거나 관계를 보여 주는 도식으로 바꿔 주세요.",
      );
    if (mode === "creative" && !noPhotos(req)) {
      if (images.some((i) => i.name?.startsWith("Fluent Emoji /")))
        add(1, "일반 이모지를 주제를 보여 주는 자료로 교체해 주세요.");
      if (
        intents[page] === "photo" &&
        !hasPhoto &&
        !diagram &&
        !issues.some((i) => i.page === page && i.category === dimensions[1])
      )
        add(
          1,
          "관찰할 사진이 없습니다. 더 널리 쓰이는 영어 검색어나 구체적 설명 도식을 제안해 주세요.",
        );
      if (intents[page] === "diagram" && !diagram)
        add(1, "과정이나 비교를 설명할 구체적인 항목과 관계가 필요합니다.");
    }
    if (hasPhoto && noPhotos(req))
      add(1, "시각 자료를 제외해 달라는 요청을 확인해 주세요.");
    if (
      images.some((i) => {
        try {
          const { width, height } = imageSize(
            Buffer.from(i.src.split(",")[1], "base64"),
          );
          return (
            width < i.width - 0.01 ||
            height < i.height - 0.01 ||
            Math.abs((i.width * height) / i.height / width - 1) > 0.01
          );
        } catch {
          return true;
        }
      })
    )
      add(1, "이미지가 늘어나거나 원본보다 크게 표시됩니다.");
    const primary = decisions.find((d) => d.page === page);
    for (const decision of [primary, primary?.pair]) {
      if (
        decision?.choice &&
        (!decision.candidates?.some(
          (c) =>
            c.id === decision.choice &&
            c.licenseUrl &&
            c.author &&
            c.quality >= 3,
        ) ||
          decision.candidates.length < 3)
      )
        add(1, "이미지의 적합성, 이용 조건과 후보 비교를 확인해 주세요.");
    }
    const form = signature(title, images, all);
    if (page && seen.get(form) === page - 1 && slides.length >= 3)
      add(2, "연속된 두 장의 제목과 시각 자료 배치가 같습니다.");
    seen.set(form, page);
    if (
      !title ||
      title.fontSize < 48 ||
      texts.some((e) => e.fontSize < 25 && e.text.length >= 8) ||
      (texts.length > 2 &&
        texts.every((e) => e.fontSize > title.fontSize * 0.82))
    )
      add(3, "제목과 본문의 크기 차이 또는 최소 글자 크기를 조정해 주세요.");
    const low = texts.some((t) => {
      const bg = backdrop(s, all, t);
      return bg && contrast(bg, t.color) < ratio(t);
    });
    if (low) add(3, "단색 배경 위 글자의 명암 대비가 낮습니다.");
    const main = all.filter((e) => !e.decorative && e.name !== "쪽 번호");
    const span = (axis) =>
      Math.max(
        ...main.map((e) => e[axis] + e[axis === "x" ? "width" : "height"]),
      ) - Math.min(...main.map((e) => e[axis]));
    const coverage = main.length
      ? Math.min(1, (span("x") * span("y")) / area)
      : 0;
    if (
      !s.background.image &&
      (coverage < 0.105 || (page > 0 && coverage < 0.18))
    )
      add(
        4,
        "내용이 작은 영역에 몰렸습니다. 주제에 맞게 확대하거나 재배치해 주세요.",
      );
    if (
      !texts.length ||
      content.length > 330 ||
      /loremipsum|placeholder|여기에입력|제목을입력|클릭하여/i.test(content) ||
      (page > 0 && content.length < 14 && !hasPhoto)
    )
      add(
        5,
        "설명이 부족하거나 과밀합니다. 청중에게 전할 내용을 확인해 주세요.",
      );
    if (
      page > 0 &&
      title &&
      slides.slice(0, page).some((sl) => sl.title === s.title)
    )
      add(
        5,
        "앞 장과 제목이 같습니다. 이 장에서 새로 전할 내용을 제목으로 써 주세요.",
      );
    if (
      texts.length &&
      (!texts.some((t) => t.fontFamily === mainFont) ||
        new Set(texts.map((t) => t.fontFamily)).size > 2)
    )
      add(6, "다른 장과 글꼴 체계가 일치하는지 확인해 주세요.");
    if (
      shapeCount >= 6 ||
      (shapeCount >= 3 && shapeCount > texts.length && !diagram)
    )
      add(7, "작은 도형이 내용을 압도합니다. 불필요한 장식을 덜어 주세요.");
    if (all.some((e) => texts.some((t) => crosses(e, t))))
      add(7, "장식선이 글자 영역을 가로지릅니다.");
    pages.push({
      page,
      form,
      coverage: +coverage.toFixed(2),
      characters: content.length,
      images: images.length + Number(!!s.background.image),
      shapes: shapes.length,
      checks: Object.fromEntries(
        dimensions.map((k) => [
          k,
          !issues.some((i) => i.page === page && i.category === k),
        ]),
      ),
    });
  }
  return {
    mode,
    preset: preset ?? (mode === "reference" ? "첨부 레퍼런스" : "자율 디자인"),
    issues,
    pages,
    revise: [...new Set(issues.map((i) => i.page))],
  };
}
