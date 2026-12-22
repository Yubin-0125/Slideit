import { W, H, type Item, type Deck } from "./schema.ts";
export type Issue = { page: number; id: string; message: string };
function bounds(e: Item) {
  const a = (e.rotation * Math.PI) / 180,
    c = Math.abs(Math.cos(a)),
    s = Math.abs(Math.sin(a));
  const h = e.type === "arrow" ? e.height * 3 : e.height;
  const dx = (e.width * c + h * s) / 2,
    dy = (e.width * s + h * c) / 2,
    x = e.x + e.width / 2,
    y = e.y + e.height / 2;
  return { left: x - dx, right: x + dx, top: y - dy, bottom: y + dy };
}
export function review(deck: Deck, overflow: (item: Item) => boolean) {
  const issues: Issue[] = [];
  deck.slides.forEach(({ elements }, page) => {
    const boxes = elements.map(bounds);
    elements.forEach((e, i) => {
      const report = (message: string) =>
        issues.push({ page, id: e.id, message });
      const b = boxes[i];
      if (
        b.left < -0.001 ||
        b.top < -0.001 ||
        b.right > W + 0.001 ||
        b.bottom > H + 0.001
      )
        report("슬라이드 영역 이탈");
      if (e.type === "text" && overflow(e)) report("텍스트 넘침");
      if (e.decorative || !e.opacity) return;
      for (let j = 0; j < i; j++) {
        const other = elements[j],
          a = boxes[j];
        if (other.decorative || !other.opacity) continue;
        if (
          Math.min(a.right, b.right) > Math.max(a.left, b.left) + 0.001 &&
          Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top) + 0.001
        )
          report("요소 겹침 · " + (other.name || other.id));
      }
    });
  });
  return issues;
}
