import type { Item, Slide } from "./schema";
import { Icon } from "./Icon";
const kinds = {
  text: "텍스트",
  shape: "도형",
  image: "이미지",
  arrow: "화살표",
  line: "선",
};
function Row({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="row">
      <span>{label}</span>
      <strong>
        {/^#[0-9a-f]{6}$/i.test(String(value)) && (
          <i style={{ background: String(value) }} />
        )}
        {value}
      </strong>
    </div>
  );
}
export function Inspector({
  slide,
  item,
  select,
}: {
  slide: Slide;
  item?: Item;
  select: (id: string) => void;
}) {
  return (
    <>
      <section>
        {item ? (
          <>
            <h2>
              <Icon name={item.type} />
              {kinds[item.type]} 속성
              <button
                className="ml-auto"
                aria-label="선택 해제"
                onClick={() => select("")}
              >
                <Icon name="close" />
              </button>
            </h2>
            <Row label="ID" value={item.id} />
            <Row label="위치" value={item.x + ", " + item.y} />
            <Row label="크기" value={item.width + " × " + item.height} />
            <Row label="회전" value={item.rotation + "°"} />
            <Row
              label="불투명도"
              value={Math.round(item.opacity * 100) + "%"}
            />
            <Row label="Z 순서" value={item.zIndex} />
            <Row label="장식 요소" value={item.decorative ? "예" : "아니요"} />
            {item.type === "text" && (
              <>
                <Row label="글꼴" value={item.fontFamily} />
                <Row
                  label="크기 / 굵기"
                  value={item.fontSize + " px / " + item.fontWeight}
                />
                <Row
                  label="자간 / 행간"
                  value={item.letterSpacing + " px / " + item.lineHeight}
                />
                <Row label="정렬" value={item.align} />
              </>
            )}
            {item.type === "shape" && <Row label="종류" value={item.shape} />}
            {item.type === "image" ? (
              <Row label="형식" value={item.src.split(";")[0].slice(5)} />
            ) : (
              <Row
                label="색상"
                value={item.type === "shape" ? item.fill : item.color}
              />
            )}
          </>
        ) : (
          <>
            <h2>슬라이드 속성</h2>
            <Row label="이름" value={slide.title} />
            <Row label="크기" value="1920 × 1080" />
            <Row label="비율" value="16:9" />
            <Row label="배경 색상" value={slide.background.color} />
            {slide.background.image && <Row label="배경 이미지" value="있음" />}
          </>
        )}
      </section>
      <section>
        <h2>
          <Icon name="layers" />
          레이어 <small>{slide.elements.length}</small>
        </h2>
        {[...slide.elements].reverse().map((e) => (
          <button
            key={e.id}
            className="layer"
            aria-pressed={e === item}
            onClick={() => select(e.id)}
          >
            <Icon name={e.type} />
            <span className="truncate">
              {e.name || (e.type === "text" ? e.text : e.id)}
            </span>
          </button>
        ))}
      </section>
    </>
  );
}
