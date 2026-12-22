// Pin the screenshots to their review. Never mark a slide as visually approved from geometry alone.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import assert from "node:assert/strict";
import { z } from "zod";

const [directory, flag] = process.argv.slice(2);
assert(directory, "npm run curate:review -- <review-folder> [--draft]");
const read = (name) => readFileSync(resolve(directory, name));
const json = (name) => JSON.parse(read(name));
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const audit = json("audit.json");
const plan = json("curation.json");
const deck = json("slides.json");
assert.equal(
  hash(read("slides.json")),
  audit.deckSha256,
  "Deck changed. Run curate again.",
);
const png = (path) => {
  const bytes = read(path);
  assert.equal(bytes.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  assert.equal(bytes.readUInt32BE(16), deck.width, path);
  assert.equal(bytes.readUInt32BE(20), deck.height, path);
  return hash(bytes);
};
const pins = deck.slides.map(({ id }, i) => ({
  id,
  browser: png("screenshots/browser/" + (i + 1) + ".png"),
  pptx: png("screenshots/pptx/" + (i + 1) + ".png"),
}));
const stamp = {
  deck: audit.deckSha256,
  plan: hash(read("curation.json")),
  style: hash(read("style-profile.json")),
  images: pins,
};
assert.equal(
  audit.planSha256,
  stamp.plan,
  "Selection record changed. Run curate again.",
);
assert.equal(
  audit.styleSha256,
  stamp.style,
  "Style changed. Run curate again.",
);
const path = (name) => resolve(directory, name);
if (flag === "--draft") {
  const draft = {
    stamp,
    before: "../screenshots/browser",
    pages: pins.map(({ id }) => ({ id, approved: false, observation: "" })),
  };
  writeFileSync(
    path("review.draft.json"),
    JSON.stringify(draft, null, 2) + "\n",
  );
  process.exit(0);
}
const notes = json("review.json");
assert.deepEqual(
  notes.stamp,
  stamp,
  "Images or inputs changed. Repeat the visual review.",
);
assert.equal(notes.pages.length, pins.length);
const before = z
  .string()
  .regex(/^[.\w/-]+$/)
  .parse(notes.before);
const escape = (v) =>
  String(v)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const css = `
*{box-sizing:border-box}body{max-width:1320px;margin:0 auto;padding:52px 4% 70px;color:#161a20;background:#f6f5f2;
font:16px/1.6 -apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo",sans-serif;word-break:keep-all}
header,footer,.row,.cols,.candidate{display:flex;align-items:center;gap:24px}
header,footer,.row{justify-content:space-between}header,footer{font-size:14px}
header strong{letter-spacing:.12em;font-size:13px}h1,h2,p{margin:0}h1{font-size:clamp(31px,4vw,54px);letter-spacing:-.045em;line-height:1.25;margin:26px 0 14px}
a{color:inherit;text-underline-offset:4px}a:hover{color:#875132}main{margin-top:36px}
section{border-top:1px solid #cfcdc7;padding:24px 0 40px}footer{border-top:1px solid #cfcdc7;padding-top:20px}
.cols{align-items:flex-start;gap:18px}.cols a{flex:1}img{display:block;width:100%;height:auto}
h2{font-size:23px;letter-spacing:-.03em}em{font-style:normal;color:#8c6953;font-variant-numeric:tabular-nums;margin-right:18px}
.row{margin-bottom:14px}.row a,small{font-size:14px;color:#555753}p{color:#494d51}.caption{margin-top:14px}
.legends{font-size:13px;color:#575c60;margin:0 0 7px;font-weight:600}.legends span{flex:1}
.candidate{border-top:1px solid #deddd7;padding:18px 0;align-items:flex-start}
.candidate img{object-fit:contain;object-position:top left;width:180px;height:138px}.candidate p{margin-top:7px}
.candidate strong{color:#865931;margin-right:16px}section>p+div{margin-top:18px}
.candidate small{display:block;margin-top:5px;font-variant-numeric:tabular-nums}
@media(max-width:760px){body{padding:25px 5%}.cols,.candidate{display:grid;grid-template-columns:1fr}
.row{gap:4px;flex-wrap:wrap}.cols img:before{display:block}.legends{display:none}.cols a:before{content:attr(aria-label);font-size:14px}
h2{font-size:20px}.candidate{gap:14px}.candidate img{object-position:left center}header,footer{flex-wrap:wrap;gap:6px}}
`;
function html(title, subtitle, link, body) {
  return `<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escape(title)}</title><style>${css}</style>
<header><strong>SLIDEIT　 /　 VISUAL ASSET CURATOR</strong>${link}</header>
<h1>${escape(title)}</h1><p>${escape(subtitle)}</p><main>${body}</main>
<footer><a href="slides.json">Slideit JSON</a><a href="curation.json">출처와 평가 데이터</a><a href="audit.json">이미지 유사도 기록</a></footer></html>`;
}
let rows = "",
  gallery = "";
let total = 0,
  used = 0;
const labels = {
  topic: "주제",
  style: "스타일",
  aesthetics: "미감",
  clarity: "선명도",
  placement: "배치",
  consistency: "일관성",
};
for (const [index, slide] of deck.slides.entries()) {
  const i = index + 1;
  const page = plan.pages[index];
  const note = notes.pages[index];
  assert.equal(page.slideId, slide.id);
  assert.equal(note.id, slide.id);
  assert.equal(note.approved, true, "Review slide " + i);
  z.string().trim().min(1).parse(note.observation);
  const heading = `<h2><em>${String(i).padStart(2, "0")}</em>${escape(slide.title)}</h2>`;
  png(before + "/" + i + ".png");
  const shot = (label, folder) =>
    `<a aria-label="${label}" href="${folder}/${i}.png"><img src="${folder}/${i}.png" alt="${i}장 ${label}"></a>`;
  rows += `<section><div class="row">${heading}<a href="screenshots/pptx/${i}.png">PPTX 렌더링 ↗</a></div>
    <div class="cols legends"><span>이전</span><span>개선 후</span></div>
    <div class="cols">${shot("이전", before)}${shot("개선 후", "screenshots/browser")}</div>
    <p class="caption">${escape(note.observation)}</p></section>`;
  if (!page.slots.length)
    gallery += `<section>${heading}<p>${escape(page.composition)}</p></section>`;
  for (const slot of page.slots) {
    if (slot.choice) used++;
    const decision = audit.decisions.find((d) => d.id === slot.id);
    assert.equal(decision.choice, slot.choice);
    gallery += `<section><div class="row">${heading}<small>${escape(slot.name)}</small></div><p>${escape(page.message)}</p>
    <small>검색어　${escape(slot.queries.join("　/　"))}</small>
    <p class="caption"><b>${slot.choice ? "선정" : "사진 생략"}</b>　${escape(slot.rationale)}</p>`;
    for (const c of slot.candidates) {
      total++;
      const m = decision.candidates.find((x) => x.id === c.file);
      assert.equal(hash(read("candidates/" + c.file)), c.sha256);
      const status =
        c.file === slot.choice
          ? "<strong>선정</strong>"
          : m.rejected.length
            ? "제외　"
            : "대안　";
      const scores = Object.entries(labels)
        .map(([k, v]) => v + " " + c.scores[k])
        .join("　");
      gallery += `<div class="candidate"><a href="candidates/${escape(c.file)}"><img alt="${escape(c.author)} 사진" src="candidates/${escape(c.file)}"></a>
      <div>${status}<a href="${escape(c.url)}">${escape(c.author)}</a>　<small style="display:inline">${m.width} × ${m.height}　<a href="${escape(c.licenseUrl)}">이용 조건</a> · ${c.rights === "permitted" ? "사용 가능" : "사용 보류"}</small>
      <small>${scores}</small><p>${escape(c.note)}</p></div></div>`;
    }
    gallery += "</section>";
  }
}
writeFileSync(
  path("comparison.html"),
  html(
    deck.title,
    `사진 후보 ${total}장을 비교해 ${used}장을 골랐습니다. 양쪽 화면을 누르면 원본 크기로 볼 수 있습니다.`,
    '<a href="candidates.html">사진 후보와 선정 근거 ↗</a>',
    rows,
  ),
);
writeFileSync(
  path("candidates.html"),
  html(
    "사진 후보와 선정 근거",
    "여섯 항목은 5점 만점입니다. 이용 조건과 레퍼런스 중복 여부는 점수와 별개로 확인했습니다. 촬영자 이름을 누르면 출처가 열립니다.",
    '<a href="comparison.html">전후 비교로 돌아가기</a>',
    gallery,
  ),
);
console.log(
  pins.length,
  "reviewed pages,",
  total,
  "candidates,",
  used,
  "selected",
);
