import { useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { Canvas } from "./Canvas";
import type { Slide } from "./schema";

export function AuditView() {
  const [slide, setSlide] = useState<Slide>();
  useEffect(() => {
    const target = window as Window & {
      auditSlide?: (slide: Slide) => Promise<string[]>;
    };
    target.auditSlide = async (next) => {
      flushSync(() => setSlide(next));
      await Promise.all(Array.from(document.images, (image) => image.decode()));
      await document.fonts.ready;
      const overflow: string[] = [];
      document.querySelectorAll<HTMLElement>("[data-measure]").forEach((el) => {
        if (
          el.offsetWidth > el.parentElement!.clientWidth ||
          el.offsetHeight > el.parentElement!.clientHeight
        )
          overflow.push(el.dataset.measure!);
      });
      return overflow;
    };
    return () => {
      delete target.auditSlide;
    };
  }, []);
  return slide && <Canvas slide={slide} />;
}
