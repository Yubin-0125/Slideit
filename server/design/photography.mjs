import { frame } from "./curator.mjs";
import { cropFor } from "./direction.mjs";
import { contrast } from "./brief.mjs";

// All type, images, rules and markers remain separate v1 objects. A mask changes
// the picture's alpha channel only. Source coordinates refer to the uncropped file.
export async function photograph(ctx) {
  const {
    add,
    page,
    item,
    t,
    header,
    heading,
    lead,
    text,
    ink,
    accent,
    rows,
    direction,
    role,
  } = ctx;
  const { key, side } = direction,
    m = t.margin,
    full = 1920 - 2 * m,
    right = side === "right";
  const hero = role === "cover",
    points = page.points;
  function place(img, x, y, w, h, overlay = false, name = img.description) {
    const scale = Math.min(w / img.width, h / img.height, 1);
    const width = img.width * scale,
      height = img.height * scale;
    const rect = {
      x: x + (w - width) / 2,
      y: y + (h - height) / 2,
      width,
      height,
    };
    add("image", name.slice(0, 90), rect.x, rect.y, width, height, {
      src:
        "data:image/" +
        (img.format || "jpeg") +
        ";base64," +
        img.bytes.toString("base64"),
      decorative: overlay,
    });
    return rect;
  }
  async function fit(img, x, y, w, h, mode = "plain", anchor = 0.5) {
    const crop = cropFor(img, w, h, anchor);
    if (!crop) return false;
    const out = await frame(img, w, h, crop, mode);
    if (!out) return false;
    place(out, x, y, w, h, mode !== "plain");
    if (img === item) direction.crop = crop;
    else direction.secondaryCrop = crop;
    return true;
  }
  const bar = (x, y, w = 86, color = accent()) =>
    t.policy.bars &&
    add("line", "강조선", x, y, w, 7, { color, decorative: true });
  function copy(
    x,
    w,
    y,
    limit,
    fg = ink(),
    size = hero ? t.display - 17 : t.heading + 6,
  ) {
    const space = limit - y;
    const th = heading(x, y, w, space * 0.58, size, fg);
    const h = lead(
      x,
      y + th + 38,
      w,
      space - th - 38,
      t.body + (hero ? 5 : 1),
      fg,
    );
    return y + th + 38 + h;
  }
  function caption(i, x, y, w) {
    const [a, b] = points[i];
    const head = text("항목", a, x, y, w, 80, 50, true, accent());
    text("설명", b, x, y + head + 12, w, 119, t.body - 4);
  }
  if (key === "full-bleed") {
    const preserve = !cropFor(item, 1920, 1080);
    const spread =
      preserve &&
      (await frame(
        item,
        Math.floor((1080 * item.width) / item.height),
        1080,
        [0, 0, 1, 1],
        right ? "left" : "right",
      ));
    if (spread) {
      ctx.ground("#000000");
      place(
        spread,
        right ? 1920 - spread.width : 0,
        0,
        spread.width,
        1080,
        true,
      );
    }
    const ok =
      spread ||
      (await fit(
        item,
        0,
        0,
        1920,
        1080,
        right ? "left" : "right",
        right ? 0.75 : 0.25,
      ));
    if (ok) {
      ctx.ground("#000000");
      const w = 860,
        x = right ? m : 1920 - m - w;
      const fg = "#FFFFFF";
      header(x, w, fg);
      bar(
        x,
        hero ? 261 : 394,
        94,
        contrast(t.accent, "#000000") > 3 ? t.accent : fg,
      );
      copy(
        x,
        w,
        hero ? 314 : 450,
        1010,
        fg,
        hero ? t.display - 10 : t.heading + 12,
      );
      return;
    }
  }
  if (key === "cutout") {
    const w = Math.min(
      1220,
      item.width,
      Math.floor((item.width * 1010) / item.height),
    );
    const h = Math.round((w * item.height) / item.width);
    const subject = await frame(item, w, h, [0, 0, 1, 1], "matte");
    if (subject) {
      const x = right ? m : 1190,
        wText = 730 - m;
      place(subject, right ? 741 : 15, 84, 1164, 940);
      header(x, wText);
      bar(x, 238);
      copy(x, wText, 300, 995);
      return;
    }
  }
  if (key === "annotated" && item.pin) {
    const [px, py, label] = item.pin;
    const size = Math.min(
      319,
      Math.floor(Math.min(item.width, item.height) * 0.44),
    );
    const start = (v, d) =>
      Math.max(0, Math.min(d - size, Math.round(v * d - size / 2)));
    const l = start(px, item.width),
      top = start(py, item.height);
    const box = [
      l / item.width,
      top / item.height,
      (l + size) / item.width,
      (top + size) / item.height,
    ];
    const detail = await frame(item, size, size, box, "loupe", [
      (px * item.width - l) / size,
      (py * item.height - top) / size,
    ]);
    if (!detail && item.matte) {
      direction.key = "cutout";
      direction.why = "확대 지점이 모호하여 윤곽과 전체 구조를 제시";
      return photograph(ctx);
    }
    if (
      !detail &&
      item.scene &&
      t.policy.allowBleed &&
      cropFor(item, 1920, 1080)
    ) {
      direction.key = "full-bleed";
      direction.why = "지정 위치의 세부가 불분명해 현장 전체를 제시";
      return photograph(ctx);
    }
    if (detail) {
      header();
      const matte =
        item.matte &&
        (await frame(
          item,
          Math.min(1440, item.width),
          Math.round((Math.min(1440, item.width) * item.height) / item.width),
          [0, 0, 1, 1],
          "matte",
        ));
      const rect = place(matte || item, m, 177, 1030, 811);
      const x = m + 1120,
        w = full - 1120;
      const cx = rect.x + rect.width * px,
        cy = rect.y + rect.height * py;
      const s = Math.min(306, size);
      const by = cy > 540 ? 932 - s : 173;
      const ey = by + s / 2;
      const tx = x + s / 2;
      const length = Math.hypot(tx - cx, ey - cy);
      const color = contrast(t.accent, t.paper) > 3 ? t.accent : ink();
      add(
        "line",
        "확대 연결선",
        (cx + tx - length) / 2,
        (ey + cy) / 2 - 2,
        length,
        4,
        {
          color,
          decorative: true,
          rotation: (Math.atan2(ey - cy, tx - cx) * 180) / Math.PI,
        },
      );
      const disk = (x, y, d, fill) =>
        add("shape", "관찰 지점", x - d / 2, y - d / 2, d, d, {
          shape: "ellipse",
          fill,
          decorative: true,
        });
      disk(cx, cy, 32, "#FFFFFF");
      disk(cx, cy, 22, color);
      disk(tx, ey, s + 12, color);
      place(detail, x, by, s, s, true, "관찰 부위 확대 · " + label);
      text("주석", label, x, by + s + 17, w, 74, 37, true, accent());
      const upper = cy > 540;
      copy(
        x,
        w,
        upper ? 169 : 614,
        upper ? by - 30 : 1030,
        ink(),
        t.heading - 5,
      );
      direction.detail = box;
      return;
    }
  }
  if (key === "split" && (await fit(item, right ? 936 : 0, 0, 984, 1080))) {
    const x = right ? m : 1064,
      w = 856 - m;
    header(x, w);
    bar(x, points.length ? 153 : 257);
    const bottom = copy(
      x,
      w,
      points.length ? 192 : 316,
      points.length ? 578 : 970,
    );
    if (points.length) rows(x, bottom + 26, w, 993 - bottom);
    return;
  }
  if (key === "editorial-grid" && item.pair) {
    header();
    const titleWidth = Math.floor(full * 0.55);
    heading(m, 145, titleWidth, 191, t.heading - 3);
    lead(m + titleWidth + 58, 155, full - titleWidth - 58, 180, t.body - 2);
    const width = full / 2 - 20;
    for (const [i, img] of [item, item.pair].entries()) {
      const x = m + i * (width + 40);
      const left = (await fit(img, x, 362, width, 442))
        ? x
        : place(img, x, 362, width, 442).x;
      caption(i, left, 838, width - (left - x));
    }
    return;
  }
  if (key === "collage" && item.pair) {
    const w = 660;
    header();
    copy(m, w, 180, 604);
    // First scene behind an inset second scene with a paper-colour keyline.
    const x = m + 722;
    if (!(await fit(item, x, 154, full - 722, 545)))
      place(item, x, 154, full - 722, 545);
    const y = 604;
    const pair = item.pair;
    const frameW = full - 1135;
    const inset = await frame(pair, frameW, 402, cropFor(pair, frameW, 402));
    const photo = inset || pair;
    const fittedWidth = Math.min(frameW, (402 * photo.width) / photo.height);
    const insetX = x + 413 + (frameW - fittedWidth) / 2;
    add("shape", "사진 여백", insetX - 15, y - 15, fittedWidth + 30, 432, {
      shape: "rect",
      fill: t.paper,
      decorative: true,
    });
    place(photo, x + 413, y, frameW, 402, true);
    caption(0, m, 650, w);
    caption(1, x, 734, 382);
    return;
  }
  if (key === "editorial-grid") {
    header();
    heading(m, 154, full, 150, t.heading + 4);
    const w = Math.floor(full * (points.length >= 3 ? 0.465 : 0.51));
    const matte =
      item.matte &&
      (await frame(
        item,
        w,
        Math.round((w * item.height) / item.width),
        [0, 0, 1, 1],
        "matte",
      ));
    if (matte) {
      place(matte, m, 343, w, 652);
    } else if (!(await fit(item, m, 343, w, 652))) place(item, m, 343, w, 652);
    const x = m + w + 68,
      d = full - w - 68;
    const h = lead(x, 345, d, 196, t.body);
    const start = h ? 345 + h + 32 : 345;
    rows(x, start, d, 1004 - start);
    return;
  }
  if (key === "asymmetric") {
    header();
    const w = Math.floor(full * 0.48);
    heading(m, 146, w, 241, hero ? t.display - 25 : t.heading);
    lead(m + w + 65, 174, full - w - 65, 201, t.body + 1);
    // sequence is a fallback when no photograph was selected.
    // Keep the subject whole. Start below the taller text block and center
    // a wide picture inside the shared margins, including the bottom edge.
    const bottom = Math.max(
      ...ctx.slide.elements
        .filter((e) => e.type === "text")
        .map((e) => e.y + e.height),
    );
    const y = Math.max(307, Math.ceil(bottom + 52));
    const h = 1080 - t.policy.inset - y;
    const width = Math.min(
      full,
      Math.floor(((h * item.width) / item.height) * 1.12),
    );
    const x = m + (full - width) / 2;
    if (!(await fit(item, x, y, width, h))) place(item, x, y, width, h);
    return;
  }
  if (key !== "framed") {
    direction.why += " · 안전한 자르기 또는 외곽 분리가 어려워 원본 비율 유지";
    direction.key = "framed";
  }
  header();
  const pw = Math.floor(
      full * (points.length || page.title.length >= 9 ? 0.524 : 0.582),
    ),
    w = full - pw - 72;
  const x = right ? m : m + pw + 72;
  const pictureX = right ? 1920 - m - pw : m;
  place(item, pictureX, 160, pw, 830);
  bar(x, points.length ? 166 : 249);
  const bottom = copy(
    x,
    w,
    points.length ? 210 : 303,
    points.length ? 575 : 988,
  );
  if (points.length) rows(x, bottom + 22, w, 988 - bottom);
}
