import { compactPage, foreground } from "./policy.mjs";
import { stylePictures } from "./pictures.mjs";
import { artDirection, pickRule } from "./library.mjs";
import { photograph } from "./photography.mjs";
import { direct, purpose } from "./direction.mjs";
import { contrast, mix, themeFor } from "./brief.mjs";
import { chooseMedia } from "./assets.mjs";
import { deckSchema } from "../../src/schema.ts";

const W = 1920,
  H = 1080,
  font = "Apple SD Gothic Neo";
const pad = (n) => String(n).padStart(2, "0");
const units = (s) =>
  Array.from(s).reduce(
    (n, c) =>
      n +
      (/\s/.test(c)
        ? 0.3
        : /[iltjfr1.,'!]/.test(c)
          ? 0.36
          : /[MW@]/.test(c)
            ? 1
            : /[\x00-\x7F]/.test(c)
              ? 0.69
              : 1),
    0,
  );

// Balance lines at word boundaries. Split a word only when it cannot fit alone.
export function wrap(text, width, size) {
  const max = width / (size * 1.035),
    words = text.trim().split(/\s+/),
    lines = [];
  let row = "";
  for (const word of words) {
    const more = row ? row + " " + word : word;
    if (units(more) <= max) {
      row = more;
      continue;
    }
    if (row) lines.push(row);
    row = "";
    for (const ch of word) {
      if (row && units(row + ch) > max) {
        lines.push(row);
        row = "";
      }
      row += ch;
    }
  }
  if (row) lines.push(row);
  for (let i = lines.length - 1; i > 0; i--) {
    const prev = lines[i - 1].split(" ");
    while (prev.length > 1) {
      const test = prev.at(-1) + " " + lines[i];
      if (units(test) > max || units(test) >= units(prev.join(" "))) break;
      lines[i] = test;
      prev.pop();
      lines[i - 1] = prev.join(" ");
    }
  }
  return lines.join("\n");
}
const readable = (color, bg) =>
  contrast(color, bg) >= 4.5 ? color : foreground(bg);

export function titleSize(str, w, size, policy) {
  const fit = Math.floor(w / (units(str) * 1.035));
  const floor = Math.max(policy.minTitle, Math.ceil(size * 0.78));
  if (fit >= floor) return Math.min(fit, Math.round(size));
  // Keep a strong hierarchy even if the copy needs to be edited.
  let n = Math.round(size);
  while (
    n > policy.minTitle &&
    wrap(str, w, n).split("\n").length > policy.maxTitleLines
  )
    n--;
  return Math.max(n, policy.minTitle);
}

async function compose(page, index, item, layout, t, series, total, direction) {
  const id = "p" + (index + 1),
    m = t.margin,
    full = W - 2 * m;
  const slide = {
    id,
    title: page.title,
    background: { color: t.paper },
    elements: [],
  };
  const add = (type, name, x, y, width, height, rest) =>
    slide.elements.push({
      id: id + "-" + (slide.elements.length + 1),
      type,
      name,
      x,
      y,
      width,
      height,
      ...rest,
    });
  const ground = (c) => {
    slide.background.color = c;
  };
  const ink = () => readable(t.ink, slide.background.color);
  const accent = () =>
    contrast(t.accent, slide.background.color) >= 3 ? t.accent : ink();
  function text(
    name,
    str,
    x,
    y,
    width,
    height,
    size,
    bold = false,
    color = ink(),
    align = "left",
    valign = "top",
  ) {
    if (!str) return 0;
    const lineHeight = bold ? 1.14 : 1.36;
    let value, h;
    const isTitle = name === "Title";
    const min = isTitle
      ? t.policy.minTitle
      : ["본문", "설명"].includes(name)
        ? t.policy.bodyMin
        : 28;
    size = isTitle ? titleSize(str, width, size, t.policy) : Math.round(size);
    if (name === "설명" || name === "섹션") {
      if (color === ink() && slide.background.color === t.paper)
        color = readable(t.secondary, t.paper);
    }
    if (isTitle && color === ink() && slide.background.color === t.paper)
      color = readable(t.titleColor, t.paper);
    if (
      name === "쪽 번호" &&
      color === ink() &&
      slide.background.color === t.paper
    )
      color = readable(t.secondary, t.paper);
    if (name === "섹션" && slide.background.color === t.paper)
      color = readable(t.accent, t.paper);

    do {
      value =
        isTitle && t.policy.allowBreaks
          ? str
              .split("\n")
              .map((s) => wrap(s, width, size))
              .join("\n")
          : wrap(str, width, size);
      h = Math.ceil(value.split("\n").length * size * lineHeight) + 6;
      if (h <= height || size <= min) break;
      size--;
    } while (true);
    const offset =
      valign === "middle"
        ? (height - h) / 2
        : valign === "bottom"
          ? height - h
          : 0;
    add("text", name, x, y + Math.max(0, offset), width, h, {
      text: value,
      fontSize: size,
      fontFamily:
        name === "Title"
          ? t.headFont
          : name === "쪽 번호" && t.headFont === font
            ? "Menlo"
            : font,
      fontWeight: bold ? 700 : 400,
      color,
      align,
      lineHeight,
      letterSpacing: bold ? -size * 0.025 : 0,
    });
    return h;
  }
  const rule = (x, y, w) =>
    t.policy.dividers &&
    add("line", "구분선", x, y, w, 2, {
      color: mix(ink(), slide.background.color, 0.72),
      decorative: true,
    });
  const points = page.points;
  function rows(x, y, w, h) {
    const dh = h / points.length;
    const longest = Math.max(...points.map(([a]) => units(a)));
    const labelWidth = Math.round(
      Math.min(w * 0.42, Math.max(w * 0.18, longest * t.body * 1.11)),
    );

    points.forEach(([label, body], i) => {
      const top = y + dh * i;
      if (i) rule(x, top, w);

      text(
        "항목",
        label,
        x,
        top + 6,
        labelWidth,
        dh - 16,
        Math.round(t.body * 1.04),
        true,
        accent(),
        "left",
        "middle",
      );
      text(
        "설명",
        body,
        x + labelWidth + 24,
        top + 6,
        w - labelWidth - 24,
        dh - 16,
        t.body - 3,
        false,
        ink(),
        "left",
        "middle",
      );
    });
  }
  function columns(x, y, w, h, flow) {
    const count = points.length,
      gap = 80,
      col = (w - gap * (count - 1)) / count;
    points.forEach(([label, body], i) => {
      const left = x + i * (col + gap);
      if (flow) {
        text("단계", pad(i + 1), left, y, 165, 126, 100, true, accent());
        if (i < count - 1)
          add("arrow", "다음 단계", left + 178, y + 62, col - 145, 5, {
            color: accent(),
          });
      }
      const top = flow ? y + 154 : y;
      const th = text(
        "항목",
        label,
        left,
        top,
        col,
        130,
        flow ? 58 : 68,
        true,
        flow ? ink() : accent(),
      );
      text(
        "설명",
        body,
        left,
        top + th + 24,
        col,
        h - (top - y) - th - 24,
        t.body,
      );
    });
  }
  const pageLabel = pad(index + 1) + "  /  " + pad(total);
  const header = (x = m, w = full, color = ink()) => {
    text("섹션", series, x, 58, w - 186, 59, 30, true, color);
    text(
      "쪽 번호",
      pageLabel,
      x + w - 176,
      57,
      176,
      54,
      26,
      false,
      color,
      "right",
    );
  };
  const heading = (x, y, w, h, size = t.heading, c = ink(), align = "left") =>
    text("Title", page.title, x, y, w, h, size, true, c, align);
  const lead = (x, y, w, h, size = t.body, c = ink(), align = "left") =>
    text("본문", page.lead, x, y, w, h, size, false, c, align);
  if (item) {
    await photograph({
      add,
      slide,
      page,
      item,
      t,
      header,
      heading,
      lead,
      text,
      ink,
      accent,
      ground,
      rows,
      rule,
      direction,
      role: direction.role,
    });
    await stylePictures(slide, t.policy, direction);
  } else if (!index) {
    header();

    const th = heading(m, 260, full, 440, t.display + 16, ink());
    lead(m, 316 + th, full, 199, t.body + 6, accent());
  } else if (layout === "cascade" || layout === "progression") {
    header();
    if (layout === "cascade") {
      const w = Math.floor(full * 0.43);
      const th = heading(m, 215, w, 358);
      lead(m, 260 + th, w, 335);
      const x = m + w + 116;
      page.sequence.forEach((s, i) => {
        const y = 214 + i * 294;
        if (i) rule(x, y, full - w - 116);
        text("순번", pad(i + 1), x, y + 40, 125, 118, 70, true, accent());
        text("단계", s, x + 149, y + 44, full - w - 265, 151, 58, true);
        if (i < 2)
          add("arrow", "다음 단계", x + 7, y + 218, 80, 5, {
            rotation: 90,
            color: accent(),
          });
      });
    } else {
      const th = heading(m, 210, full, 222, t.heading + 14);
      lead(m, 246 + th, full * 0.83, 186, t.body + 4);
      const gap = 108,
        ww = (full - 2 * gap) / 3;
      page.sequence.forEach((s, i) => {
        const x = m + (ww + gap) * i;

        text("순번", pad(i + 1), x, 679, 158, 84, 48, true, accent());
        text("단계", s, x, 784, ww, 220, 62, true);
        if (i < 2)
          add("arrow", "다음 단계", x + ww + 7, 824, gap - 34, 5, {
            color: accent(),
          });
      });
    }
  } else if (layout === "bands") {
    const x = Math.floor(W * 0.475),
      w = W - x;
    header(m, x - m - 66);
    const th = heading(m, 244, x - m - 70, 339, t.heading + 12);
    lead(m, 291 + th, x - m - 85, 374);
    const step = H / points.length;
    points.forEach(([label, body], i) => {
      const y = i * step;
      const bg = mix(t.paper, t.ink, 0.38 - (0.32 * i) / (points.length - 1));
      add("shape", "구간 바탕", x, y, w, step, {
        shape: "rect",
        fill: bg,
        decorative: true,
      });
      const fg = readable(t.ink, bg);
      text(
        "항목",
        label,
        x + 83,
        y + 42,
        w - 163,
        step * 0.38,
        78,
        true,
        fg,
        "left",
        "middle",
      );
      text(
        "설명",
        body,
        x + 83,
        y + step * 0.55,
        w - 163,
        step * 0.36,
        41,
        false,
        fg,
      );
    });
  } else if (layout === "data") {
    header();
    heading(m, 156, full, 143);
    lead(m, 313, full, 132);
    const step = 510 / page.values.length;
    const max = Math.max(...page.values);
    page.values.forEach((value, i) => {
      const y = 484 + step * i;
      text(
        "항목",
        points[i][0],
        m,
        y,
        410,
        step - 18,
        49,
        true,
        ink(),
        "left",
        "middle",
      );
      if (value > 0)
        add(
          "shape",
          "수치 막대",
          m + 430,
          y + step / 2 - 40,
          ((full - 880) * value) / max,
          64,
          {
            shape: "rect",
            fill:
              value === max
                ? accent()
                : mix(ink(), slide.background.color, 0.41),
          },
        );
      text(
        "수치",
        String(value) + page.unit,
        1920 - m - 422,
        y,
        422,
        step - 18,
        60,
        true,
        ink(),
        "right",
        "middle",
      );
    });
  } else if (layout === "paths") {
    header();

    heading(m, 184, full, 154, t.heading + 4);
    lead(m, 359, full, 115);
    const redundant = page.paths.every((ns, j) => ns.includes(points[j][0]));
    const step = 528 / page.paths.length;
    page.paths.forEach((nodes, j) => {
      const y = 482 + step * j;
      if (j) rule(m, y, full);
      const w = redundant ? 0 : full * 0.205;
      if (!redundant)
        text(
          "항목",
          points[j][0],
          m,
          y + 8,
          w - 12,
          step - 16,
          t.body + 5,
          true,
          accent(),
          "left",
          "middle",
        );
      const span = (full - w) / 3;
      nodes.forEach((label, k) => {
        const x = m + w + k * span;
        text(
          "단계",
          label,
          x,
          y + 10,
          span - 98,
          step - 20,
          t.body + (redundant ? 10 : 3),
          true,
          redundant && label === points[j][0] ? accent() : ink(),
          "center",
          "middle",
        );
        if (k < 2)
          add("arrow", "인과 관계", x + span - 90, y + step / 2, 78, 5, {
            color: accent(),
          });
      });
    });
  } else if (layout === "timeline" || layout === "matrix") {
    header();

    heading(m, 193, full, 157, t.heading + 4);
    lead(m, 366, full, 128);
    const flow = layout === "timeline";
    if (!flow) rule(m, 570, full);
    columns(m, flow ? 546 : 640, full, flow ? 455 : 364, flow);
  } else if (layout === "index" || layout === "ladder") {
    header();

    const w = Math.floor(full * 0.425);
    const th = heading(m, 221, w, 377, t.heading + 4);
    lead(m, 255 + th, w, 342);
    const x = m + w + 85,
      d = full - w - 85,
      step = 770 / points.length;
    points.forEach(([label, body], i) => {
      const y = 212 + i * step;
      if (i) rule(x, y, d);
      text("순번", pad(i + 1), x, y + 35, 130, 110, 80, true, accent());
      text("항목", label, x + 157, y + 40, d - 157, 84, 54, true);
      text("설명", body, x + 157, y + 132, d - 157, step - 142, t.body - 5);
    });
  } else {
    header();

    const center = layout === "quote";
    const th = heading(
      m,
      277,
      full,
      330,
      t.display - 4,
      ink(),
      center ? "center" : "left",
    );
    lead(
      center ? m : m + Math.floor(full * 0.3),
      365 + th,
      center ? full : Math.floor(full * 0.7),
      265,
      t.body + 9,
      accent(),
      center ? "center" : "left",
    );
  }
  return slide;
}
export async function design(req, plan, photos, selection, reuse) {
  const { family, colors, attribution } = artDirection(plan);
  const theme = themeFor(req, plan, colors);
  theme.key = family.key;
  theme.headFont = ["folio", "report", "atlas"].includes(family.key)
    ? "AppleMyungjo"
    : font;
  const { slots, decisions } =
    selection ?? (await chooseMedia(plan, photos, req, theme));
  const pages = plan.pages
    .map((p) => compactPage(p, theme.policy))
    .map((p, i) => {
      if (
        slots[i] &&
        !slots[i].pair &&
        Number.isInteger(decisions[i]?.depicted)
      ) {
        const label = p.points[decisions[i].depicted]?.[0];
        if (label)
          return {
            ...p,
            points: p.points.map(([name, body], j) => [
              j === decisions[i].depicted ? name + " (사진)" : name,
              body,
            ]),
          };
      }
      if (
        i &&
        !slots[i] &&
        p.visual === "photo" &&
        p.sequence &&
        !p.points.length
      ) {
        decisions[i].fallback = "원인과 결과를 잇는 과정";
        return p;
      }
      if (
        i &&
        !slots[i] &&
        p.visual === "photo" &&
        !p.points.length &&
        p.fallback?.length
      ) {
        decisions[i].fallback = "사진 대신 주요 항목 비교";
        return { ...p, points: p.fallback, kind: "list" };
      }
      return p;
    });
  const directions = [],
    layouts = [],
    rules = [];
  for (const [i, p] of pages.entries()) {
    if (reuse && !reuse.targets.has(i)) {
      const prior = reuse.draft.rules;
      rules.push(prior.autoReference.pages[i]);
      directions.push(prior.directions[i]);
      layouts.push(prior.layout[i]);
      continue;
    }
    const r = pickRule(
      family,
      p,
      i,
      rules.map((r) => r.id),
    );
    rules.push(r);
    let layout = r.layout;
    const role = purpose(p, i, pages.length);
    const direction = slots[i]
      ? direct(p, role, slots[i], theme, r.layout, layouts)
      : {};
    if (slots[i]) layout = direction.key;
    else if (!i) layout = "type-cover";
    else if (role === "data") layout = "data";
    else if (p.bands && p.points.length >= 2) layout = "bands";
    else if (p.visual === "photo" && p.sequence && !p.points.length)
      layout = layouts.at(-1) === "progression" ? "cascade" : "progression";
    else {
      if (
        p.paths?.length === p.points.length &&
        p.points.length >= 2 &&
        p.kind !== "steps"
      )
        layout = "paths";
      else if (p.kind === "steps")
        layout = layouts.at(-1) === "timeline" ? "ladder" : "timeline";
      else if (p.kind === "compare" && p.points.length)
        layout = layouts.at(-1) === "matrix" ? "index" : "matrix";
      else if (p.points.length)
        layout =
          layouts.at(-1) === "index" || layouts.at(-1) === "ladder"
            ? "matrix"
            : layout === "ladder"
              ? "ladder"
              : "index";
      else layout = layouts.at(-1) === "quote" ? "essay" : "quote";
    }
    directions.push({ ...direction, role, key: layout });
    layouts.push(layout);
  }
  const slides = [];
  for (let i = 0; i < plan.pages.length; i += 3)
    slides.push(
      ...(await Promise.all(
        pages
          .slice(i, i + 3)
          .map((p, j) =>
            reuse && !reuse.targets.has(i + j)
              ? reuse.draft.deck.slides[i + j]
              : compose(
                  p,
                  i + j,
                  slots[i + j],
                  layouts[i + j],
                  theme,
                  plan.series || plan.style.toUpperCase(),
                  plan.pages.length,
                  directions[i + j],
                ),
          ),
      )),
    );
  const deck = deckSchema.parse({
    title: req.topic,
    width: W,
    height: H,
    version: 1,
    slides,
  });
  return {
    deck,
    media: { slots, decisions },
    attribution,
    rules: {
      mode: "creative",
      preset: theme.name,
      audience: plan.audience,
      goal: plan.goal,
      autoReference: {
        title: family.title,
        key: family.key,
        source: family.source,
        reason: plan.reason || family.fit,
        typography: family.typography,
        pages: rules.map(({ id, composition }) => ({ id, composition })),
      },
      palette: [
        ...new Set([
          theme.paper,
          theme.ink,
          theme.accent,
          theme.secondary,
          theme.titleColor,
        ]),
      ],
      policy: theme.policy,
      colorRoles: {
        background: theme.paper,
        primary: theme.ink,
        secondary: theme.secondary,
        accent: theme.accent,
        title: theme.titleColor,
      },
      typography:
        theme.headFont +
        " / " +
        font +
        " " +
        [theme.display, theme.heading, theme.body].join(" / ") +
        "px",
      layout: directions.map((d) => d.key),
      directions,
      margin: theme.margin,
      density: theme.density,
      imagery: theme.picture,
      messages: plan.pages.map((p) => p.title),
    },
  };
}
