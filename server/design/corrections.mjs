import { z } from "zod";
import { outlineSchema } from "./brief.mjs";
import { design } from "./layout.mjs";
import { assess, repairDesign } from "./quality.mjs";
import { auditDeck } from "../audit.mjs";

const pageSchema = outlineSchema.shape.pages.element;
const patch = z.strictObject({
  page: z.int().positive(),
  title: z.string().trim().min(2).max(30).optional(),
  lead: z.string().trim().min(3).max(82).optional(),
  dropPin: z.literal(true).optional(),
  points: pageSchema.shape.points.removeDefault().optional(),
  paths: pageSchema.shape.paths,
  bands: z.boolean().optional(),
});

// Only accept edits to reported pages. No resource, URL, theme or coordinate
// can enter the deck through the review channel.
export function corrections({ draft, plan }, screen) {
  const pages = plan.pages.slice(),
    slots = draft.media.slots.slice(),
    decisions = draft.media.decisions.slice(),
    targets = new Set();
  const flagged = new Set(screen.issues.map((i) => i.page));
  for (const raw of screen.fixes) {
    const fix = patch.safeParse(raw).data;
    if (!fix) continue;
    const { page, dropPin, ...fields } = fix;
    const i = page - 1,
      old = pages[i],
      item = slots[i];
    if (!old || !flagged.has(i) || targets.has(i) || (!i && fields.title))
      continue;
    if (
      (fields.points || fields.paths || fields.bands !== undefined) &&
      (!i || item || old.values)
    )
      continue;
    if (fields.points && fields.points.length < 2) continue;
    if (
      fields.paths &&
      (fields.bands || old.bands || (!fields.points && old.kind === "steps"))
    )
      continue;
    const next = pageSchema.safeParse({
      ...old,
      ...fields,
      ...(fields.points
        ? {
            kind:
              old.kind === "steps" && !fields.bands && !fields.paths
                ? "steps"
                : "list",
            visual: "diagram",
            paths: fields.paths,
            sequence: undefined,
          }
        : {}),
    }).data;
    if (
      !next ||
      (next.paths && next.paths.length !== next.points.length) ||
      (next.bands && next.points.length < 2)
    )
      continue;
    const decision = { ...decisions[i], message: next.title };
    if (fields.points) decision.fallback = "화면 검수에서 설명 도식 보완";
    if (dropPin && item?.pin) {
      slots[i] = { ...item, pin: null };
      decision.framing = { ...decision.framing, pin: null };
    } else if (JSON.stringify(old) === JSON.stringify(next)) continue;
    pages[i] = next;
    decisions[i] = decision;
    targets.add(i);
  }
  return { targets, plan: { ...plan, pages }, selection: { slots, decisions } };
}

export async function applyReview(
  best,
  screen,
  { req, directory, origin, timed, pass, photosAvailable },
) {
  const { targets, plan, selection } = corrections(best, screen);
  if (!targets.size) return best;
  pass.patchTargets = [...targets];
  const draft = await timed("patchLayout", () =>
    design(req, plan, [], selection, { draft: best.draft, targets }),
  );
  draft.media.queries = best.draft.media.queries;
  const check = () =>
    assess(draft.deck, req, {
      rules: draft.rules,
      preset: draft.rules.preset,
      photosAvailable,
      decisions: draft.media.decisions,
      intents: plan.pages.map((p) => p.visual),
    });
  const initial = check();
  repairDesign(draft.deck, {
    revise: initial.revise.filter((i) => targets.has(i)),
  });
  // This path only runs after a successful clean browser audit. Unchanged
  // pages retain their original screenshots and measured geometry.
  const audit = await auditDeck(draft.deck, directory, origin, timed, targets);
  const quality = check();
  if (
    !audit.rendered ||
    audit.issues.length ||
    quality.issues.some(
      (issue) =>
        !best.quality.issues.some(
          (prev) =>
            prev.page === issue.page &&
            prev.category === issue.category &&
            prev.message === issue.message,
        ),
    )
  ) {
    pass.patchRejected = true;
    await auditDeck(best.draft.deck, directory, origin, timed, targets);
    return best;
  }
  pass.patched = [...targets];
  quality.autoReference = draft.rules.autoReference;
  quality.observation = "부분 수정 전 화면 평가 · " + screen.observation;
  quality.issues.push(
    ...screen.issues.map((f) =>
      targets.has(f.page)
        ? {
            ...f,
            message: "부분 수정 후 확인 필요 · 수정 전 의견 · " + f.message,
          }
        : f,
    ),
  );
  quality.revise = [...new Set(quality.issues.map((i) => i.page))];
  return { ...best, plan, draft, audit, quality };
}
