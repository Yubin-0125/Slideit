// Small offline input shared by the layout and browser tests.
const req = {
  topic: "우주 탐사의 역사",
  details: "중학생",
  slideCount: 5,
  designNotes: "",
  references: [],
};
const pairs = [
  ["관찰", "밤하늘에서 밝은 별을 찾는다."],
  ["기록", "밝기와 위치를 간단히 적어 본다."],
  ["비교", "계절에 따라 무엇이 달라지는지 본다."],
];
const pages = [
  ["cover", req.topic, "지구 밖으로 향하는 사람들", "우주 우주인"],
  [
    "scene",
    "우주에서 바라본 지구",
    "우주인은 지구의 구름이 움직이는 모습을 볼 수 있다.",
    "지구 구름",
  ],
  [
    "steps",
    "하늘을 관찰하는 순서",
    "같은 자리에서 밤하늘을 관찰해 보자.",
    "관찰",
    pairs,
  ],
  [
    "compare",
    "눈으로 보는 별과 사진 속 별",
    "맨눈과 사진으로 보이는 별의 수를 비교한다.",
    "별",
    pairs.slice(0, 2),
  ],
  [
    "list",
    "기록에 남길 정보",
    "어떤 환경에서 관찰했는지 적으면 나중에 서로 비교할 수 있다.",
    "우주 관측",
    pairs,
  ],
].map(([kind, title, lead, query, points = []]) => ({
  kind,
  title,
  lead,
  query,
  points,
}));
const plan = {
  style: "nature",
  audience: "중학생",
  goal: "관찰 방법 배우기",
  pages,
};
export { req, plan, pages };
