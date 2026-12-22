# 슬라이드 JSON v1

실행 기준은 src/schema.ts의 deckSchema다. 미정의 속성은 허용하지 않는다. 아래 예시를 UTF-8 JSON 파일로 저장해 불러올 수 있다.

```json
{
  "version": 1,
  "title": "발표 예시",
  "width": 1920,
  "height": 1080,
  "slides": [
    {
      "id": "cover",
      "title": "표지",
      "background": { "color": "#F8F7F4" },
      "elements": [
        {
          "id": "heading",
          "type": "text",
          "x": 160, "y": 400, "width": 1600, "height": 280,
          "text": "숲에서 보낸 하루",
          "fontFamily": "Apple SD Gothic Neo",
          "fontSize": 120, "fontWeight": 700,
          "color": "#223344", "align": "center"
        }
      ]
    }
  ]
}
```

## 덱과 슬라이드

위 예시의 루트 필드는 모두 필수다. version은 1, width와 height는 1920과 1080으로 고정한다. slides에는 한 장 이상 있어야 한다. 슬라이드에 id, title, background, elements를 지정한다. background.color는 필수이며 background.image는 선택이다. 모든 색상은 #RRGGBB 문자열이다.

## 공통 요소

| 필드 | 의미 |
| --- | --- |
| id, type | 필수. 슬라이드와 요소 ID는 덱 전체에서 유일해야 한다. |
| name | 선택. 레이어와 PPTX 개체 이름이다. ID와 이름, 제목은 1~100자다. |
| x, y | 필수. 회전 전 좌상단 기준 픽셀 좌표다. 음수는 검수에서 확인한다. |
| width, height | 필수. 0 초과 20000 이하 픽셀이다. |
| rotation | 중심 기준 시계 방향 각도다. -360~360이며 기본값은 0이다. |
| opacity | 0은 투명, 기본값 1은 불투명이다. |
| zIndex | 기본값은 정수 0이다. 큰 값이 앞에 오고 동률이면 배열 뒤가 앞에 온다. |
| decorative | 기본값은 false다. true면 해당 요소와의 겹침만 제외한다. 영역 이탈 검사는 유지한다. 불투명도 0도 겹침에서 제외한다. |

## type별 필드

- text는 text, fontFamily, fontSize(0 초과 800 이하 px), color가 필요하다. fontWeight는 400(기본) 또는 700이다. letterSpacing은 px 단위로 기본 0이다. lineHeight는 글자 크기에 곱하는 양수이며 기본 1.2다. align은 left(기본), center, right 중 하나다. 세로 가운데 정렬이며 줄바꿈은 문자열 안의 `\n`으로 지정한다. 자동 줄바꿈이나 글자 축소는 적용하지 않는다.
- image는 src가 필요하다. src와 background.image에는 `data:image/jpeg;base64,` 또는 `data:image/png;base64,` 뒤에 실제 Base64 데이터를 붙인다. 외부 URL이나 파일 경로는 받지 않는다. 상자를 채우도록 늘어나므로 원본 비율에 맞춰 크기를 지정한다.
- shape는 shape와 fill이 필요하다. rect, ellipse, triangle을 지원한다.
- line과 arrow는 color가 필요하다. width는 선 길이, height는 두께다. 상자 중앙을 왼쪽에서 오른쪽으로 그린다. 방향은 rotation으로 바꾼다. 화살촉은 두께의 약 3배 높이다.
