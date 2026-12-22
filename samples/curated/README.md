# AI 시대에 개발자로 살아남는 법

소프트웨어 전공 고등학생이 동아리 신청 앱의 마감 조건을 검증하는 수업이다. [요구사항](../requirements.md)과 [Simple P. 레퍼런스](../references/simple.png)를 유지했다. 이전 덱과 새 덱은 각각 별도로 열 수 있다.

| 자료 | 이전 | 개선 후 |
| --- | --- | --- |
| Slideit | [JSON](../slides.json) | [JSON](slides.json) |
| PowerPoint | [PPTX](../AI-Developer-Simple.pptx) | [PPTX](AI-Developer-Curated.pptx) |
| 고정 레이아웃 | [PDF](../AI-Developer-Simple.pdf) | [PDF](AI-Developer-Curated.pdf) |

[화면 비교](comparison.html) · [전후 비교 PNG](comparison.png) · [후보 16장과 평가](candidates.html) · [전체 출처 및 검색어](curation.json) · [실행 절차](../../docs/VISUAL_ASSET_CURATOR.md)

Slideit 시작 화면은 이전 덱을 유지한다. 새 버전은 상단의 JSON 불러오기로 이 폴더의 slides.json을 선택한다. 네 사진은 모두 JSON 안에 포함되어 있다.

## 선정 기록

[스타일 기록](style-profile.json)은 시각 조건만 담는다. 각 장의 메시지와 검색어, 촬영자, 주소, 사진별 평가와 조판 수정값은 [선정 기록](curation.json)에 있다. 후보 파일은 발표용 비율로 받은 사본이다. 각 원문에서 무료 제공 여부와 [Unsplash License](https://unsplash.com/license)를 확인했다. 사진 속 인물과 공간은 수업 상황을 설명하는 예시다.

| 장과 영역 | 후보 수 | 결정과 이유 |
| --- | ---: | --- |
| 표지 전체 | 3 | [Compagnons](https://unsplash.com/photos/woman-working-on-a-laptop-with-code-on-screen-Zi0GmYPm88M)의 사진에서 인물의 시선이 흐릿한 코드 화면으로 향한다. 흰 제목을 읽고 나서 검토하는 장면을 볼 수 있다. |
| 2장 오른쪽 | 3 | [RUT MIIT](https://unsplash.com/photos/a-room-filled-with-lots-of-computer-monitors-Y6hwl3U1oiU)의 빈 실습실에서 반복되는 좌석이 정원 제한을 떠올리게 한다. 실제 좌석 수를 세는 문제로 오해하지 않도록 정원 숫자는 별도 면에 유지했다. |
| 3장 왼쪽 | 3 | [Harshit Katiyar](https://unsplash.com/photos/computer-code-on-a-dark-screen-with-line-numbers-CxOPZszqCQ0)의 화면에서 커서가 한 줄을 가리킨다. 초점이 흐린 코드는 오른쪽의 실제 예제와 경쟁하지 않는다. |
| 3장 오른쪽 | 3 | 숫자 키와 Enter 사진은 마감 조건을 설명하지 못했다. 사진을 생략하고 코드와 질문을 흰 면 중앙으로 옮겼다. |
| 4장 | 해당 없음 | 세 입력값의 결과를 직접 비교하는 구성이라 사진을 추가하지 않았다. 이전과 동일한 도식이다. |
| 5장 중앙 | 4 | [Kelly Sikkema](https://unsplash.com/photos/yellow-click-pen-on-white-printer-paper-gcHFXsdcmJE)의 사진은 손으로 그린 버튼과 다음 화면을 보여 준다. 좁은 세로 구도에서도 펜 끝과 연결선이 남는다. |

## 검수 결과와 한계

- [픽셀 검사](audit.json)에서 기존 2장 사진은 레퍼런스의 두 번째 영역과 상관값 0.99792를 기록해 기준 0.97을 넘었다. 이전 사진 5장 중 이 한 장이 감지됐다. 새 후보 16장과 레퍼런스 사진 영역 13곳을 비교했다. 새 후보의 최대값은 0.79565였다. 후보와 이전 덱도 대조했고 실제 사진을 눈으로 확인했다. 이 방식으로 모든 변형본을 검출할 수는 없다.
- [화면 검토 기록](review.json)에 각 장의 배치와 수정 사항을 담았다. 표지의 작은 삼각형과 질문을 오른쪽 38px, 위쪽 24px로 옮겨 인물 윤곽을 피했다. 2장 질문은 영사막 안에 맞췄고, 3장은 제목 아래로 커서가 드러나도록 배치했다.
- Chromium에서 5장 모두 화면 밖 요소, 비의도적 겹침, 텍스트 넘침 경고가 없었다. 잘못된 JSON을 불러왔을 때 이전 화면이 유지됐다. 내려받은 PPTX의 텍스트 28개, 사진 4개, 도형 13개를 JSON과 대조했다. 개체 순서, 좌표, 크기, 회전, 문구, 사진 바이트가 일치했다. 원래 덱에 있던 28개 텍스트가 전부 유지됐고 PDF 5쪽에서도 모두 추출됐다.
- PPTX 검수는 LibreOffice Impress로 열어 만든 PDF의 1920×1080 렌더링을 사용했다. 브라우저보다 글자가 조금 아래로 보이는 부분이 있으나 문구와 줄바꿈은 유지됐다. Microsoft PowerPoint 자체에서의 편집과 저장은 시험하지 않았다.
- 엔진에 사진 크롭, 채도 조정, 사선 마스크 기능이 없어 대상 비율과 색조로 제공받은 JPEG와 별도의 삼각형을 사용했다. PowerPoint에서 5장 사진을 이동할 때는 모서리 도형도 함께 이동해야 한다. 원본 크롭 범위, 색조, 마스크와 그룹 속성이 있으면 이 제약을 줄일 수 있다. 기존 [엔진 한계](../LIMITATIONS.md)도 참고할 수 있다.
