// Codex supplies the editorial decisions. This local step enforces their evidence and applies them.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { deckSchema } from "../src/schema.ts";
import { review } from "../src/review.ts";

const text = z.string().trim().min(1);
const url = z.url({ protocol: /^https$/ });
const hash = z.string().regex(/^[0-9a-f]{64}$/);
const grade = z.int().min(1).max(5);
const words = z.array(text).min(1);
const threshold = 0.97;
const styleSchema = z
  .record(
    text,
    z.strictObject({
      tone: text,
      contrast: text,
      ratio: z.string().regex(/^\d+:\d+$/),
      placement: text,
      composition: text,
      medium: text,
      mood: text,
    }),
  )
  .refine(
    (styles) =>
      !/https?:|data:image|\.(?:png|jpe?g|webp)\b/i.test(
        JSON.stringify(styles),
      ),
    "Style profiles must not contain assets",
  );
const candidate = z.strictObject({
  file: z.string().regex(/^[\w-]+\.(?:jpg|jpeg|png)$/i),
  sha256: hash,
  author: text,
  url,
  imageUrl: url,
  licenseUrl: url,
  rights: z.enum(["permitted", "unclear", "denied"]),
  referenceCheck: z.enum(["distinct", "same", "uncertain"]),
  watermark: z.boolean(),
  staged: z.boolean(),
  decorativeOnly: z.boolean(),
  scores: z.strictObject({
    topic: grade,
    style: grade,
    aesthetics: grade,
    clarity: grade,
    placement: grade,
    consistency: grade,
  }),
  note: text,
});
const slot = z.strictObject({
  id: text,
  name: text,
  queries: words,
  candidates: z.array(candidate).min(3),
  choice: text.nullable(),
  rationale: text,
  fallback: z
    .strictObject({
      mode: z.enum(["typography", "diagram", "layout"]),
      remove: z.array(text).default([]),
      elements: z
        .array(
          z
            .object({ type: z.enum(["text", "shape", "line", "arrow"]) })
            .passthrough(),
        )
        .default([]),
    })
    .optional(),
});
const num = z.number();
const page = z.strictObject({
  slideId: text,
  message: text,
  keywords: words,
  composition: text,
  slots: z.array(slot),
  adjustments: z
    .array(
      z.strictObject({
        id: text,
        name: text.optional(),
        opacity: num.optional(),
        x: num.optional(),
        y: num.optional(),
        width: num.optional(),
        height: num.optional(),
        fontSize: num.optional(),
        color: text.optional(),
      }),
    )
    .default([]),
});
const planSchema = z.strictObject({
  references: z
    .array(
      z.strictObject({
        file: text,
        sha256: hash,
        regions: z.array(z.tuple([z.int(), z.int(), z.int(), z.int()])).min(1),
      }),
    )
    .min(1),
  blockedSources: z.array(text),
  pages: z.array(page).min(1),
});

const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
const read = (path) => JSON.parse(readFileSync(path, "utf8"));
const encode = (data) => data.toString("base64");
const check = (ok, why) => {
  if (!ok) throw new Error(why);
};
const cleanUrl = (value) => new URL(value).origin + new URL(value).pathname;
function checkedFile(path, expected) {
  const bytes = readFileSync(path);
  check(digest(bytes) === expected, "File changed after review: " + path);
  return encode(bytes);
}

export function inspect(request) {
  const bundled = join(
    homedir(),
    ".cache/codex-runtimes/codex-primary-runtime/dependencies/python/bin/python3",
  );
  const python =
    process.env.CURATOR_PYTHON || (existsSync(bundled) ? bundled : "python3");
  return JSON.parse(
    execFileSync(
      python,
      [fileURLToPath(new URL("./asset-similarity.py", import.meta.url))],
      {
        input: JSON.stringify({ ...request, threshold }),
        encoding: "utf8",
        maxBuffer: 16 * 1024 * 1024,
      },
    ),
  );
}

// License and provenance cannot be offset by a high aesthetic score.
export function exclusions(c, pixels, target, denied) {
  const reasons = [];
  if (c.rights !== "permitted") reasons.push("license");
  if (
    c.referenceCheck !== "distinct" ||
    pixels.reference >= threshold ||
    denied.some((id) => c.url.includes(id) || c.imageUrl.includes(id))
  )
    reasons.push("reference");
  if (pixels.previous >= threshold) reasons.push("previous");
  if (c.watermark) reasons.push("watermark");
  if (c.staged) reasons.push("staged");
  if (c.decorativeOnly) reasons.push("decorative");
  if (pixels.width < target.width || pixels.height < target.height)
    reasons.push("resolution");
  if (
    Math.abs(
      ((pixels.width / pixels.height) * target.height) / target.width - 1,
    ) > 0.005
  )
    reasons.push("ratio");
  for (const [key, value] of Object.entries(c.scores)) {
    if (value < (key === "topic" ? 4 : 3)) reasons.push(key);
  }
  return reasons;
}

export function curate(input, directory, audit = inspect) {
  const dir = realpathSync(directory);
  const deck = deckSchema.parse(input);
  const planFile = readFileSync(join(dir, "curation.json"));
  const styleFile = readFileSync(join(dir, "style-profile.json"));
  const plan = planSchema.parse(JSON.parse(planFile));
  const styles = styleSchema.parse(JSON.parse(styleFile));
  const references = plan.references.map((r) => ({
    regions: r.regions,
    data: checkedFile(resolve(dir, r.file), r.sha256),
  }));
  const images = [],
    tasks = [],
    originals = new Set(),
    files = new Map();
  check(plan.pages.length === deck.slides.length, "Missing page brief");
  for (const [index, slide] of deck.slides.entries()) {
    const brief = plan.pages[index];
    check(slide.id === brief.slideId, "Wrong page brief: " + slide.id);
    for (const { id, ...changes } of brief.adjustments) {
      const element = slide.elements.find((e) => e.id === id);
      check(element, "Unknown element: " + id);
      Object.assign(element, changes);
    }
    const targets = slide.elements.filter((e) => e.type === "image");
    // A background is a slot too. Its key is the (globally unique) slide ID.
    if (slide.background.image)
      targets.push({
        id: slide.id,
        width: deck.width,
        height: deck.height,
        src: slide.background.image,
      });
    check(
      targets.length === brief.slots.length,
      "Unreviewed images: " + slide.id,
    );
    for (const target of targets) {
      const spec = brief.slots.find((s) => s.id === target.id);
      const style = styles[target.id];
      check(spec && style, "Missing slot or style: " + target.id);
      const [w, h] = style.ratio.split(":").map(Number);
      check(
        Math.abs(w / h - target.width / target.height) < 0.001,
        "Style ratio: " + target.id,
      );
      const data = target.src.split(",")[1];
      originals.add(digest(Buffer.from(data, "base64")));
      images.push({ id: target.id, data, original: true });
      tasks.push({ spec, target, slide });
    }
  }
  check(Object.keys(styles).length === tasks.length, "Unused style profile");
  const sources = new Set(),
    bodies = new Set();
  for (const { spec } of tasks) {
    for (const c of spec.candidates) {
      const path = realpathSync(join(dir, "candidates", c.file));
      check(
        dirname(path) === join(dir, "candidates"),
        "Use local candidates only",
      );
      const data = checkedFile(path, c.sha256);
      check(
        !sources.has(cleanUrl(c.imageUrl)) &&
          !sources.has(cleanUrl(c.url)) &&
          !bodies.has(c.sha256),
        "Duplicate candidate: " + c.file,
      );
      sources.add(cleanUrl(c.imageUrl));
      sources.add(cleanUrl(c.url));
      bodies.add(c.sha256);
      files.set(c.file, data);
      images.push({ id: c.file, data, original: false });
    }
  }
  const measurements = audit({ references, images });
  const pixels = new Map(
    measurements.slice(tasks.length).map((m) => [m.id, m]),
  );
  const history = measurements
    .slice(0, tasks.length)
    .map(({ id, region, reference }) => ({
      id,
      region,
      reference,
      flagged: reference >= threshold,
    }));
  const decisions = [];
  for (const { spec, target, slide } of tasks) {
    const candidates = spec.candidates.map((c) => {
      const m = pixels.get(c.file);
      check(
        !m.duplicates.length,
        "Near-duplicate candidates: " + [c.file, ...m.duplicates].join(", "),
      );
      const rejected = exclusions(c, m, target, plan.blockedSources);
      if (
        originals.has(c.sha256) ||
        plan.references.some((r) => r.sha256 === c.sha256)
      )
        rejected.push("identical");
      return { ...m, rejected };
    });
    const picked = candidates.find((c) => c.id === spec.choice);
    if (spec.choice !== null) {
      check(
        picked && !picked.rejected.length,
        "Ineligible selection: " + spec.choice + " " + picked?.rejected,
      );
      const src =
        "data:image/" + picked.kind + ";base64," + files.get(picked.id);
      if (target.id === slide.id) slide.background.image = src;
      else Object.assign(target, { name: spec.name, src });
    } else {
      check(
        spec.fallback && candidates.every((c) => c.rejected.length),
        "Explain fallback: " + target.id,
      );
      if (target.id === slide.id) delete slide.background.image;
      for (const id of spec.fallback.remove) {
        check(
          slide.elements.some(
            (e) => e.id === id && e.decorative && e.type !== "image",
          ),
          "Only related decorations can be removed: " + id,
        );
      }
      slide.elements = slide.elements.filter(
        (e) => e.id !== target.id && !spec.fallback.remove.includes(e.id),
      );
      slide.elements.push(...spec.fallback.elements);
    }
    decisions.push({
      id: spec.id,
      choice: spec.choice,
      fallback: spec.fallback?.mode,
      candidates,
    });
  }
  const output = deckSchema.parse(deck);
  const issues = review(output, () => false);
  check(!issues.length, "Geometry: " + JSON.stringify(issues));
  return {
    output,
    report: {
      threshold,
      planSha256: digest(planFile),
      styleSha256: digest(styleFile),
      history,
      decisions,
    },
  };
}

if (
  process.argv[1] &&
  fileURLToPath(import.meta.url) === realpathSync(process.argv[1])
) {
  const [base, dir] = process.argv.slice(2);
  check(base && dir, "npm run curate -- <base.json> <review-folder>");
  check(
    realpathSync(dirname(base)) !== realpathSync(dir),
    "Preserve the original in a separate directory",
  );
  const { output, report } = curate(read(base), dir);
  const result = JSON.stringify(output, null, 2) + "\n";
  report.deckSha256 = digest(result);
  for (const [name, data] of [
    ["audit.json", JSON.stringify(report, null, 2) + "\n"],
    ["slides.json", result],
  ]) {
    const path = join(realpathSync(dir), name);
    check(
      !existsSync(path) || realpathSync(path) === path,
      "Refusing symlink: " + path,
    );
    writeFileSync(path, data);
  }
  for (const s of report.decisions) console.log(s.id, s.choice || s.fallback);
  console.log(
    output.slides.length,
    "pages. Review the browser and exported slides visually.",
  );
}
