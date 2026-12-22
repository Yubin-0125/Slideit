import { z } from "zod";
export const W = 1920,
  H = 1080;
const color = z.string().regex(/^#[0-9a-f]{6}$/i, "#RRGGBB 형식이 필요합니다");
const image = z
  .string()
  .regex(
    /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/,
    "PNG 또는 JPEG 데이터 URL이 필요합니다",
  );
const id = z.string().trim().min(1).max(100);
const size = z.number().positive().max(20000);
const base = {
  id,
  name: id.optional(),
  x: z.number(),
  y: z.number(),
  width: size,
  height: size,
  rotation: z.number().min(-360).max(360).default(0),
  opacity: z.number().min(0).max(1).default(1),
  decorative: z.boolean().default(false),
  zIndex: z.int().default(0),
};
const element = z.discriminatedUnion("type", [
  z.strictObject({
    ...base,
    type: z.literal("text"),
    text: z.string().min(1),
    fontFamily: id.regex(/^[\p{L}\d ._-]+$/u),
    fontSize: size.max(800),
    fontWeight: z.union([z.literal(400), z.literal(700)]).default(400),
    letterSpacing: z.number().default(0),
    lineHeight: z.number().positive().default(1.2),
    align: z.enum(["left", "center", "right"]).default("left"),
    color,
  }),
  z.strictObject({ ...base, type: z.literal("image"), src: image }),
  z.strictObject({
    ...base,
    type: z.literal("shape"),
    shape: z.enum(["rect", "ellipse", "triangle"]),
    fill: color,
  }),
  z.strictObject({ ...base, type: z.enum(["line", "arrow"]), color }),
]);
const slide = z.strictObject({
  id,
  title: id,
  background: z.strictObject({ color, image: image.optional() }),
  elements: z.array(element),
});
export const deckSchema = z
  .strictObject({
    version: z.literal(1),
    title: id,
    width: z.literal(W),
    height: z.literal(H),
    slides: z.array(slide).min(1),
  })
  .superRefine(({ slides }, ctx) => {
    const ids = new Set<string>();
    function register(key: string, path: (number | string)[]) {
      if (ids.has(key))
        ctx.addIssue({
          code: "custom",
          message: "중복된 ID " + key,
          path: [...path, "id"],
        });
      ids.add(key);
    }
    slides.forEach((s, i) => {
      register(s.id, ["slides", i]);
      s.elements.forEach((e, j) =>
        register(e.id, ["slides", i, "elements", j]),
      );
    });
  })
  .transform((deck) => {
    for (const s of deck.slides) s.elements.sort((a, b) => a.zIndex - b.zIndex);
    return deck;
  });
export type Deck = z.infer<typeof deckSchema>;
export type Slide = Deck["slides"][number];
export type Item = Slide["elements"][number];
