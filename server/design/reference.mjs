// The compact transport keeps unrestricted coordinates and z-order. Expanded data
// must pass the same asset checks and strict v1 deckSchema as a full response.
export const wire = `deck={"title":"발표 제목","slides":[{"id":"s1","title":"한 장의 제목","background":{"color":"#FFFFFF"},"elements":[]}]}. 색은 #RRGGBB, 좌표는 1920×1080 px. 아래 축약 배열을 뒤에서 앞으로 그릴 순서대로 elements에 넣는다.
["t",id,x,y,w,h,글자크기,색,문구,굵기400또는700,정렬"left"|"center"|"right"]
["i",id,x,y,w,h,"asset:01"]
["rect" 또는 "ellipse" 또는 "triangle",id,x,y,w,h,채우기색]
["line" 또는 "arrow",id,x,y,길이,두께,색]
각 배열 끝에 선택적으로 {"rotation":각도,"opacity":0~1,"decorative":true}처럼 필요한 속성만 덧붙인다. 텍스트의 fontFamily, letterSpacing, lineHeight도 이 마지막 객체 안에 쓸 수 있다. 배경 이미지가 필요하면 background.image에 asset 번호를 둔다. 텍스트는 수직 중앙 정렬. 밝은 바탕에는 진한 글자, 대비가 낮은 보조 글씨는 피한다. 레퍼런스가 여러 장의 모음이면 개별 지면의 레이아웃을 응용한다.`;
const types = {
  t: ["text", "fontSize", "color", "text", "fontWeight", "align"],
  i: ["image", "src"],
  rect: ["shape", "fill"],
  ellipse: ["shape", "fill"],
  triangle: ["shape", "fill"],
  line: ["line", "color"],
  arrow: ["arrow", "color"],
};
function expand(item) {
  if (!Array.isArray(item)) return item;
  const [tag, id, x, y, width, height, ...values] = item;
  const [type, ...fields] = types[tag];
  const options = typeof values.at(-1) === "object" ? values.pop() : {};
  if (
    values.length > fields.length ||
    options === null ||
    Array.isArray(options)
  )
    throw Error("element");
  const data = Object.fromEntries(
    fields.slice(0, values.length).map((k, i) => [k, values[i]]),
  );
  return {
    ...(type === "text" ? { fontFamily: "Apple SD Gothic Neo" } : {}),
    ...options,
    id,
    type,
    x,
    y,
    width,
    height,
    ...(type === "shape" ? { shape: tag } : {}),
    ...data,
  };
}
export function expandReference(response) {
  const deck = response.deck;
  response.deck = {
    version: 1,
    width: 1920,
    height: 1080,
    ...deck,
    slides: deck.slides.map((s) => ({
      ...s,
      elements: s.elements.map(expand),
    })),
  };
  return response;
}
