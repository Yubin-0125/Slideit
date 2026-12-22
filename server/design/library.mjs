import db from "../../samples/design-library/catalog.json" with { type: "json" };
export const families = new Map(db.families.map((f) => [f.key, f]));
export const guidance =
  "reference는 소재의 분위기, 독자와 서체까지 고려해 고른다. 설명형 발표도 주제에 어울리는 지면을 우선한다.\n" +
  db.families.map((f) => f.key + "=" + f.fit + " / " + f.typography).join("\n");
const defaults = {
  minimal: "studio",
  editorial: "atlas",
  nature: "specimen",
  education: "archive",
  business: "report",
  tech: "signal",
  portfolio: "folio",
  story: "cinema",
};
export function artDirection(plan) {
  const family =
    families.get(plan.reference) || families.get(defaults[plan.style]);
  const [paper, ink, accent, tint] = family.palette;
  return {
    family,
    colors: { paper, ink, accent, tint },
    attribution: `Design study adapted by Slideit · ${family.title} — ${db.author}\n${family.source}\nCC BY 4.0 · ${db.license}\nOriginal layout, typography and media changed.`,
  };
}
export function pickRule(family, p, i, history) {
  const value = (r) =>
    (!i && r.kind === "cover" ? 100 : 0) +
    (r.kind === p.kind ? 12 : 0) +
    (p.points.length
      ? ["rail", "matrix", "index", "ladder", "timeline"].includes(r.layout)
      : ["scene", "focus"].includes(r.kind)) *
      5 -
    (history.at(-1) === r.id ? 16 : 0) -
    history.filter((id) => id === r.id).length * 2;
  return family.slides
    .filter((r) => !i || r.kind !== "cover")
    .sort((a, b) => value(b) - value(a))[0];
}
