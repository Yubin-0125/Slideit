import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { W, H, type Item, type Slide } from "./schema";

export function Canvas({
  slide,
  selected,
  select,
}: {
  slide: Slide;
  selected?: string;
  select?: (id: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) =>
      setScale(entry.contentRect.width / W),
    );
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);
  return (
    <div className="canvas" ref={ref} onClick={() => select?.("")}>
      <div
        style={{
          width: W,
          height: H,
          transform: "scale(" + scale + ")",
          transformOrigin: "top left",
          backgroundColor: slide.background.color,
          position: "relative",
        }}
      >
        {slide.background.image && (
          <img
            className="absolute inset-0 size-full"
            src={slide.background.image}
            alt=""
          />
        )}
        {slide.elements.map((e) => (
          <div
            key={e.id}
            style={{
              position: "absolute",
              left: e.x,
              top: e.y,
              width: e.width,
              height: e.height,
              transform: "rotate(" + e.rotation + "deg)",
              cursor: select ? "pointer" : undefined,
            }}
            className={selected === e.id ? "chosen" : ""}
            onClick={(event) => {
              if (select) {
                event.stopPropagation();
                select(e.id);
              }
            }}
          >
            <div style={{ opacity: e.opacity, width: "100%", height: "100%" }}>
              <Content item={e} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
function Content({ item: e }: { item: Item }) {
  switch (e.type) {
    case "image":
      return <img draggable={false} className="size-full" src={e.src} alt="" />;
    case "shape":
      return (
        <div
          className="size-full"
          style={{
            background: e.fill,
            borderRadius: e.shape === "ellipse" ? "50%" : 0,
            clipPath:
              e.shape === "triangle"
                ? "polygon(50% 0,100% 100%,0 100%)"
                : undefined,
          }}
        />
      );
    case "text": {
      const {
        fontFamily,
        fontSize,
        fontWeight,
        letterSpacing,
        lineHeight,
        color,
      } = e;
      const style: CSSProperties = {
        fontFamily,
        fontSize,
        fontWeight,
        letterSpacing,
        lineHeight,
        color,
        textAlign: e.align,
        whiteSpace: "pre",
      };
      return (
        <div className="flex flex-col justify-center size-full" style={style}>
          <span
            style={{
              width: "max-content",
              flexShrink: 0,
              alignSelf: {
                left: "flex-start",
                center: "center",
                right: "flex-end",
              }[e.align],
            }}
            data-measure={e.id}
          >
            {e.text}
          </span>
        </div>
      );
    }
    default:
      return (
        <svg width={e.width} height={e.height} style={{ overflow: "visible" }}>
          <path
            fill={e.color}
            d={
              e.type === "line"
                ? "M0 0H" + e.width + "V" + e.height + "H0Z"
                : arrow(e.width, e.height)
            }
          />
        </svg>
      );
  }
}
function arrow(w: number, h: number) {
  const end = Math.max(0, w - 3 * h);
  return (
    "M0 0H" +
    end +
    "V" +
    -h +
    "L" +
    w +
    " " +
    h / 2 +
    "L" +
    end +
    " " +
    2 * h +
    "V" +
    h +
    "H0Z"
  );
}
