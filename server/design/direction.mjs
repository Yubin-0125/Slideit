import { denseCopy } from "./policy.mjs";
// Coordinates in this file are fractions of the oriented source, never pixels on a contact sheet.
export function cropFor(item, w, h, anchor = 0.5) {
  const { width: W, height: H, box } = item;
  if (w > W || h > H) return null;
  const scale = Math.min(W / w, H / h),
    dw = (w * scale) / W,
    dh = (h * scale) / H;
  const [l, t, r, b] = box || [0, 0, 1, 1];
  const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
  const axis = (a, b, d, p) => {
    if (d >= 0.99999) return 0;
    const margin = Math.min(0.025, Math.max(0, (d - (b - a)) / 2));
    if (box && b - a > d + 1e-9) return null;
    if (!box)
      return (
        (item.focus === "left" ? 0.2 : item.focus === "right" ? 0.8 : 0.5) *
        (1 - d)
      );
    const ideal = (a + b) / 2 - p * d;
    return clamp(
      ideal,
      Math.max(0, b + Math.min(1 - b, margin) - d),
      Math.min(1 - d, Math.max(0, a - margin)),
    );
  };
  if (!box && dw * dh < 0.76) return null;
  const x = axis(l, r, dw, anchor),
    y = axis(t, b, dh, 0.5);
  return x == null || y == null ? null : [x, y, x + dw, y + dh];
}

export function purpose(p, i, n) {
  if (!i) return "cover";
  if (
    p.values?.length === p.points.length &&
    p.points.length >= 2 &&
    p.unit &&
    Math.max(...p.values) > 0
  )
    return "data";
  if (p.kind === "steps" || p.kind === "compare") return p.kind;
  return (
    (p.purpose === "conclusion" && i !== n - 1 ? "case" : p.purpose) ||
    (i === n - 1 ? "conclusion" : p.kind === "scene" ? "case" : "concept")
  );
}

// Scores constrain repetition only after establishing editorial feasibility.
export function direct(p, role, item, theme, rule, history) {
  const options = [];
  const add = (key, value, why) =>
    options.push({
      key,
      why,
      score:
        value -
        history.filter((l) => l === key).length * 12 -
        (history.at(-1) === key ? 35 : 0),
    });
  const hero = role === "cover" || role === "conclusion",
    dense = p.points.length > 0;
  const len = p.title.length + p.lead.length;
  const w = item.width,
    h = item.height,
    aspect = w / h;
  const cx = item.box ? (item.box[0] + item.box[2]) / 2 : 0.5;
  const side = cx < 0.5 ? "left" : "right";
  const bleed = cropFor(item, 1920, 1080, side === "left" ? 0.25 : 0.75);
  if (item.pair && p.points.length === 2) {
    add(
      role === "compare" ? "editorial-grid" : "collage",
      180,
      "두 대상의 실제 모습과 설명을 같은 순서로 연결",
    );
  }
  if (!dense && len < 95) {
    if (item.matte)
      add(
        "cutout",
        hero ? 115 : 90,
        "단색 외곽에서 분리한 피사체의 윤곽을 보존",
      );
    if (item.pin && !hero && Math.min(w, h) >= 700)
      add(
        "annotated",
        96 + (role === "concept" ? 12 : 0),
        "관찰 지점을 원본에서 확대해 구조와 설명을 연결",
      );
    if (
      theme.policy?.allowBleed !== false &&
      !bleed &&
      item.scene &&
      hero &&
      h >= 1080 &&
      aspect >= 1.12 &&
      aspect < 1.777
    ) {
      add(
        "full-bleed",
        hero ? 126 : 80,
        "세로로 긴 장면을 자르지 않고 글 쪽에만 명암 그라데이션 적용",
      );
    }
    if (theme.policy?.allowBleed !== false && bleed && !item.matte) {
      const center = (cx - bleed[0]) / (bleed[2] - bleed[0]);
      const safe = side === "left" ? center <= 0.42 : center >= 0.58;
      if (safe || (item.scene && hero))
        add(
          "full-bleed",
          (hero ? 126 : 72) +
            (["cinema", "signal", "studio"].includes(theme.key) ? 12 : 0),
          "장면의 반대쪽에 명암을 낮춘 글 영역을 확보",
        );
    }
    add(
      "asymmetric",
      (aspect >= 1.25 ? 76 : 50) +
        (rule === "offset" || rule === "banner" ? 10 : 0),
      "가로 사진과 짧은 문장을 서로 다른 축으로 배치",
    );
  }
  if (dense)
    add(
      "editorial-grid",
      denseCopy(p) ? 146 : 88,
      "본문과 항목을 사진 옆의 공통 열에 정렬",
    );
  const canSplit = !!cropFor(item, 984, 1080);
  if (canSplit && !denseCopy(p))
    add(
      "split",
      (aspect < 1.3 ? 89 : 65) + (rule === side ? 7 : 0),
      "화면 한쪽을 채워도 주 피사체가 온전히 남음",
    );
  add(
    "framed",
    (canSplit ? 46 : 72) +
      (theme.key === "archive" || rule === "window" ? 9 : 0),
    "자료의 원래 비율과 가장자리 보존",
  );
  const choice = options.sort((a, b) => b.score - a.score)[0];
  return { ...choice, side };
}
