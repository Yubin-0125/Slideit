import PptxGenJS from "pptxgenjs";
import type { Deck } from "./schema.ts";
import license from "../samples/illustrations/notice.json" with { type: "json" };
export function presentation(deck: Deck, credits: string[] = []) {
  const ppt = new PptxGenJS();
  ppt.layout = "LAYOUT_WIDE";
  ppt.title = deck.title;
  ppt.author = "Slideit";
  for (const [index, page] of deck.slides.entries()) {
    const slide = ppt.addSlide();
    const illustrated = page.elements.some(
      (e) => e.type === "image" && e.name?.startsWith("Fluent Emoji / "),
    );
    const notes = [credits[index], illustrated ? license.text : ""]
      .filter(Boolean)
      .join("\n\n");
    if (notes) slide.addNotes(notes);
    slide.background = {
      color: page.background.color.slice(1),
      data: page.background.image,
    };
    for (const e of page.elements) {
      const box = {
        x: e.x / 144,
        y: e.y / 144,
        w: e.width / 144,
        h: e.height / 144,
        rotate: (e.rotation + 360) % 360,
        objectName: e.name || e.id,
      };
      const transparency = (1 - e.opacity) * 100;
      switch (e.type) {
        case "image":
          slide.addImage({ ...box, data: e.src, transparency });
          break;
        case "shape":
          slide.addShape(ppt.ShapeType[e.shape], {
            ...box,
            fill: { color: e.fill.slice(1), transparency },
            line: { type: "none" },
          });
          break;
        case "text":
          slide.addText(e.text, {
            ...box,
            margin: 0,
            paraSpaceAfter: 0,
            paraSpaceBefore: 0,
            wrap: false,
            valign: "middle",
            align: e.align,
            fontFace: e.fontFamily,
            fontSize: e.fontSize / 2,
            bold: e.fontWeight === 700,
            charSpacing: e.letterSpacing / 2,
            lineSpacing: (e.fontSize * e.lineHeight) / 2,
            color: e.color.slice(1),
            transparency,
          });
          break;
        default:
          slide.addShape(ppt.ShapeType.line, {
            ...box,
            y: box.y + box.h / 2,
            h: 0,
            line: {
              color: e.color.slice(1),
              width: e.height / 2,
              transparency,
              endArrowType: e.type === "arrow" ? "triangle" : undefined,
            },
          });
      }
    }
  }
  return ppt;
}
