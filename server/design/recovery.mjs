import { prefilter, queryFor, retrieve } from "./commons.mjs";
import { curate } from "./curator.mjs";

// A missing cover or a majority of missing subjects is a quality failure.
// Never expose an approved page or its assets to the second selection.
export function recoveryPlan(plan, slots, queries) {
  const wanted = plan.pages.flatMap((p, i) =>
    p.visual === "photo" ? [i] : [],
  );
  const missing = wanted.filter((i) => !slots[i]);
  if (!missing.includes(0) && 2 * missing.length <= wanted.length) return;
  const tried = new Set(
    queries.filter((q) => !q.failed).map((q) => q.q.toLowerCase()),
  );
  const lookups = [];
  const pages = plan.pages.map((page, i) => {
    if (!missing.includes(i)) return { ...page, visual: "type" };
    const terms = [page.alternative, page.search, page.second]
      .map((search) => queryFor({ ...page, search }))
      .filter((q) => q && !tried.has(q.toLowerCase()));
    if (terms.length)
      lookups.push({
        ...page,
        search: terms[0],
        alternative: undefined,
        second: undefined,
        shot: 0,
      });
    return page;
  });
  if (!lookups.length) return;
  return { review: { ...plan, pages }, lookups: { pages: lookups }, missing };
}

export async function recoverPhotos({
  req,
  plan,
  selection,
  remote,
  photos,
  assets,
  ask,
  pass,
  timed,
  stage,
  signal,
}) {
  const recovery = recoveryPlan(plan, selection?.slots ?? [], remote.queries);
  if (!recovery) return selection;
  const { review, lookups, missing } = recovery;
  const stats = (pass.recovery = { missing, added: [] });
  await stage(
    "사진이 부족한 장만 다른 검색어나 실패한 요청으로 다시 찾고 있습니다.",
  );
  const extra = await timed("commons", () =>
    retrieve(req, lookups, [], signal),
  );
  remote.queries.push(...extra.queries);
  pass.searches.push(
    ...extra.queries.map(({ count, hit, failed }) => ({ count, hit, failed })),
  );
  const known = new Set(photos.map((p) => p.sha256));
  const fresh = extra.photos.filter((p) => !known.has(p.sha256));
  stats.fresh = fresh.length;
  if (!fresh.length) return selection;
  const locked = new Set(
    selection?.slots.filter(Boolean).flatMap((p) => [p.sha256, p.pair?.sha256]),
  );
  const relevant = new Set(
    review.pages
      .filter((p) => p.visual === "photo")
      .flatMap((p) => [p.search, p.alternative, p.second])
      .filter(Boolean)
      .map((t) => t.toLowerCase()),
  );
  const pool = prefilter(
    [...fresh, ...photos.filter((p) => relevant.has(p.query?.toLowerCase()))],
    review,
    locked,
  );
  const board =
    pool.length >= 3 ? pool : prefilter([...fresh, ...photos], review, locked);
  stats.candidates = board.length;
  if (board.length < 3) return selection;
  await stage("추가 후보의 주제 일치도와 구도를 비교하고 있습니다.");
  const updated = await timed("curation", () =>
    curate(review, board, assets, ask, "recovery", req),
  );
  for (const i of missing)
    if (updated.slots[i]) {
      stats.added.push(i);
      if (selection) {
        selection.slots[i] = updated.slots[i];
        selection.decisions[i] = updated.decisions[i];
      }
    }
  return selection ?? updated;
}
