# Auto Reference 디자인 라이브러리

[분석 데이터](catalog.json) · [로컬 미리보기와 분석](../../.slideit/design-library/index.html) · [생성 전후 측정](../../docs/auto-reference/README.md)

SlidesCarnival에 공개된 발표 자료 15종의 지면 180장을 검토했다. 사진 영역과 활자 위계, 여러 종류의 본문 구성, 편집 가능한 개체로 응용할 수 있는지에 따라 8종에서 5장씩 선별했다. 실제 공개 미리보기 40장을 내려받아 SHA-256 중복 여부를 확인했다. 독립된 디자인 40종을 뜻하지 않는다.

원작자는 [SlidesCarnival](https://www.slidescarnival.com/)이다. [이용 조건](https://www.slidescarnival.com/terms-of-use)과 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)에 따라 원작자, 발표별 출처와 변경 내용을 기록한다. 원본 템플릿을 묶어 배포하지 않는다. 미리보기 이미지는 이 기기의 .slideit/design-library에 분석용으로 보관한다. 원본 사진, 문구와 로고는 생성물에 사용하지 않는다. 출력물에서 구성, 활자와 사진을 바꾸고 발표자 노트에 원문 링크와 변경 사실을 표시한다. 별도 라이선스인 시각 자료는 각 장의 출처 기록을 확인한다.

## 사용 방식

서버가 catalog.json을 모듈로 한 번 읽는다. 원본 그림은 생성 중 읽지 않는다. Codex는 발표 주제와 대상, 목적을 기준으로 계열과 선택 이유를 제안한다. 서버는 장의 역할, 비교 항목 유무와 이전 장의 사용 횟수를 반영해 지면을 선정한다. 화면 비율과 사진의 구도, 내용에 따라 다른 배치로 보정한다. 프로젝트의 design-rules.json에서 autoReference.pages는 참조한 지면을, layout은 적용한 배치를 나타낸다. 색상은 관찰한 계열에서 재구성했고 글꼴은 한국어에 맞게 바꿨다. 그라디언트, 오려낸 사진, 질감, 비정형 마스크와 원본의 특수 서체는 정확하게 재현하지 않는다.

## 출처와 조형 분석

### [Tourism in Spain](https://www.slidescarnival.com/template/tourism-in-spain/157840)

여행, 지리, 문화 유산, 장소 소개에 적합하다. 벽돌색 세리프 대제목과 가는 본문, 장 번호를 제목 크기로 강조.

#F1E4CC · #322A24 · #B23E2B · #EAD0AA

- 0-0 (cover)　큰 제목 아래 가로 88% 파노라마와 붉은 바닥 띠
- 0-1 (list)　왼쪽 세로 사진 28%, 오른쪽 큰 숫자와 항목 열
- 0-3 (focus)　붉은 지면 중앙 가로 사진과 양옆 좁은 제목과 번호
- 0-6 (scene)　오른쪽 절반을 채우는 세로 사진과 왼쪽 활자
- 0-8 (compare)　왼쪽 색면 안에 번호 목록, 오른쪽 도시 사진

### [Annual Report](https://www.slidescarnival.com/template/annual-report-presentation/343099)

수치 비교, 경영, 성과 보고, 근거 요약에 적합하다. 가는 세리프 표제와 작은 산세리프 지표, 숫자를 크게 분리.

#F1F7FE · #15243B · #5735C4 · #CEE7FE

- 2-0 (cover)　왼쪽 저채도 대형 숫자와 하단 사진, 오른쪽 제목
- 2-1 (list)　짙은 바탕에 좌측 단어와 우측 정렬 목록
- 2-4 (compare)　상단 제목 아래 2열 지표, 밝은 글씨
- 2-7 (scene)　가로 사진 아래 제목과 설명을 좌우로 분리
- 2-8 (steps)　왼쪽 표제와 수직으로 이어지는 3개 요점

### [Metaverse Newsletter](https://www.slidescarnival.com/template/metaverse-newsletter-2/53058)

기술, 디지털 문화, 게임, 혁신 제안에 적합하다. 형광색 굵은 대문자 표제와 백색 산세리프 본문.

#100C30 · #F7FCFF · #E3FF38 · #261657

- 3-0 (cover)　이미지 전체를 깔고 좌측 중하단에 네온 제목
- 3-2 (scene)　오른쪽 인물, 왼쪽 여백에 제목과 본문
- 3-6 (compare)　중앙 대제목 아래 수평선으로 구분한 2열
- 3-8 (focus)　중앙 상단 인용구와 하단 넓은 피사체
- 3-11 (steps)　윗 제목 아래 중앙축에서 단계가 내려옴

### [History Report](https://www.slidescarnival.com/template/history-report-presentation/343235)

역사, 인문, 사회 변화, 연대기 수업에 적합하다. 문장형 대제목과 작은 색인, 먹색 본문과 종이 질감 대비.

#F2E8D9 · #282721 · #9C3723 · #E5B197

- 6-0 (cover)　상단 넓은 유물 장면과 아래 지면의 중앙 제목
- 6-1 (list)　왼쪽 제목과 자료, 오른쪽 간격 넓은 번호 목차
- 6-4 (scene)　넓은 지면에 낮은 시점의 풍경과 왼쪽 짧은 표제
- 6-7 (steps)　좌측 현장 자료와 오른쪽 가로 연대기
- 6-9 (compare)　왼쪽 단일 자료와 오른쪽 분류별 주석

### [Music Video](https://www.slidescarnival.com/template/music-video-themed-slides/222733)

영화, 시각예술, 인물 이야기, 다큐멘터리, 사진집에 적합하다. 검정 띠 사이 좁고 묵직한 표제와 작은 크레디트.

#F5F4F0 · #161617 · #A83921 · #DCDAD6

- 8-0 (cover)　검정 상하 띠 사이 큰 사진, 중앙 흰 제목
- 8-1 (list)　백지에 번호별 2열, 오른쪽 큰 제목
- 8-3 (scene)　왼쪽 표제와 설명, 오른쪽 세로형 클로즈업
- 8-4 (compare)　어두운 장면 하단에 균등한 설명 열
- 8-10 (focus)　왼쪽 사진을 삽입하고 오른쪽에 제목과 설명

### [Hotel Sales Strategy](https://www.slidescarnival.com/template/hotel-sales-strategy-slides/341608)

브랜드, 디자인 포트폴리오, 공예, 음식, 환대 산업에 적합하다. 고대비 세리프 제목, 줄 간격이 넓은 목록과 금색 포인트.

#263817 · #FFF9E6 · #F2C55C · #354B22

- 9-0 (cover)　사진 위 왼쪽 짙은 패널과 얇은 금색 경계
- 9-2 (scene)　제목과 설명 아래 가로 사진이 지면 절반
- 9-3 (list)　왼쪽 번호별 정보 열과 오른쪽 세로 사진
- 9-4 (focus)　왼쪽 주 피사체와 오른쪽 고객 설명
- 9-6 (steps)　상단 제목 아래 단계별 화살표와 설명 열

### [PR Consulting](https://www.slidescarnival.com/template/pr-consulting/155246)

기업 소개, 협업, 인터뷰, 미니멀 제품 소개에 적합하다. 흰 여백에 검정 굵은 제목, 표지에서만 강한 노랑.

#FFFFFF · #131517 · #3452AD · #E8EDF7

- 10-1 (cover)　전체 화면 인물 상단에 노란색 제목
- 10-2 (list)　좌측 목록과 우측 50% 사진
- 10-4 (scene)　왼쪽 42% 인물, 오른쪽 굵은 표제와 본문
- 10-6 (focus)　왼쪽 정렬 제목 아래 가로 이미지 띠
- 10-10 (steps)　좌측 사진, 우측 세로 진행선과 해설

### [Dark Simple Traumatic Brain Injury](https://www.slidescarnival.com/template/traumatic-brain-injury-slides/215659)

과학, 생태, 어두운 환경, 의학, 구조와 작동 원리에 적합하다. 암부 위 밝은 모노스페이스 레이블, 큰 백색 제목과 주황 숫자.

#0B1016 · #F2F6F7 · #FF884B · #16232F

- 13-0 (cover)　검은 배경 중앙에 피사체를 크게 놓고 위아래 제목과 작은 주석
- 13-3 (scene)　왼쪽 표본 확대 사진과 오른쪽 관찰 해설
- 13-5 (compare)　사진과 설명이 교차하는 관찰 그리드
- 13-6 (focus)　가운데 확대 자료와 가장자리의 짧은 번호 주석
- 13-7 (steps)　주황 번호와 연결선 아래 단계 해설을 균등 배치
