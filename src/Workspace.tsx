import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { type Deck } from "./schema";
import { review, type Issue } from "./review";
import { Icon } from "./Icon";
import { Canvas } from "./Canvas";
import { Inspector } from "./Inspector";
import { designModes, type QualityReport } from "./projects";

const num = (n: number) => String(n).padStart(2, "0");
function DesignReview({
  report,
  go,
}: {
  report: QualityReport;
  go: (index: number) => void;
}) {
  return (
    <section className="design-review">
      <h2>
        디자인 품질
        {report.issues.length > 0 && <em>{report.issues.length}</em>}
      </h2>
      <p>
        {designModes[report.mode]} · {report.preset}
      </p>
      {report.autoReference && (
        <>
          <h2>Auto Reference</h2>
          <p>{report.autoReference.title}</p>
          <p>{report.autoReference.reason}</p>
        </>
      )}
      {report.observation && (
        <>
          <h2>화면 검수</h2>
          <p>{report.observation}</p>
        </>
      )}
      {report.issues.length ? (
        report.issues.map(({ page, category, message }, i) => (
          <button className="issue" key={i} onClick={() => go(page)}>
            <b>
              {num(page + 1)} · {category}
            </b>
            <br />
            {message}
          </button>
        ))
      ) : (
        <p className="text-emerald-700">
          자동 검사에서 발견된 경고가 없습니다.
        </p>
      )}
    </section>
  );
}

export function Workspace({
  deck,
  quality,
}: {
  deck: Deck;
  quality?: QualityReport;
}) {
  const [page, setPage] = useState(0),
    [id, select] = useState(""),
    [audit, setAudit] = useState(false),
    [issues, setIssues] = useState<Issue[]>([]);
  const [zoom, setZoom] = useState(100),
    [focus, setFocus] = useState(false);
  const list = useRef<HTMLDivElement>(null),
    stage = useRef<HTMLDivElement>(null);
  function go(i: number) {
    setPage(Math.max(0, Math.min(deck.slides.length - 1, i)));
    select("");
  }

  const slide = deck.slides[page],
    item = slide.elements.find((e) => e.id === id);
  const issueCount = issues.length + (quality?.issues.length ?? 0);
  useLayoutEffect(() => {
    const oversized = new Set<string>();
    list.current
      ?.querySelectorAll<HTMLElement>("[data-measure]")
      .forEach((el) => {
        if (
          el.offsetWidth > el.parentElement!.clientWidth ||
          el.offsetHeight > el.parentElement!.clientHeight
        )
          oversized.add(el.dataset.measure!);
      });
    setIssues(review(deck, (e) => oversized.has(e.id)));
  }, [deck]);
  useEffect(() => {
    list.current?.children[page]?.scrollIntoView({
      block: "nearest",
      inline: "nearest",
    });
    function key(e: KeyboardEvent) {
      if (e.key === "Escape") {
        select("");
        setFocus(false);
      }
      if (e.key === "ArrowLeft") go(page - 1);
      if (e.key === "ArrowRight") go(page + 1);
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [page, deck]);
  useLayoutEffect(() => {
    const s = stage.current!;
    s.scrollLeft = (s.scrollWidth - s.clientWidth) / 2;
    s.scrollTop = (s.scrollHeight - s.clientHeight) / 2;
  }, [zoom, focus, page]);
  return (
    <main className={focus ? "focusMode" : ""}>
      <nav>
        <h2>
          <Icon name="slides" />
          슬라이드 <small>{deck.slides.length}</small>
        </h2>
        <div ref={list} className="thumbs">
          {deck.slides.map((s, i) => (
            <button
              aria-label={num(i + 1) + " " + s.title}
              aria-current={i === page}
              key={s.id}
              onClick={() => go(i)}
            >
              <b>{num(i + 1)}</b>
              <Canvas slide={s} />
            </button>
          ))}
        </div>
      </nav>
      <article>
        <div className="preview">
          <Icon name="screen" />
          미리보기<span className="text-gray-400">/</span>
          <span className="truncate">{slide.title}</span>
          <button
            className="ml-auto"
            title={focus ? "원래 화면" : "크게 보기"}
            onClick={() => {
              select("");
              setFocus(!focus);
            }}
          >
            <Icon name={focus ? "close" : "expand"} />
          </button>
        </div>
        <div className="stage" ref={stage} onClick={() => select("")}>
          <div
            className="frame"
            style={{
              width:
                "calc(min(100cqw - min(72px,7vw), (100cqh - 48px) * 16 / 9) * " +
                zoom / 100 +
                ")",
            }}
          >
            <Canvas
              slide={slide}
              selected={id}
              select={
                focus
                  ? undefined
                  : (key) => {
                      select(key);
                      setAudit(false);
                    }
              }
            />
          </div>
        </div>
        <footer>
          <div className="toolbar">
            <button
              title="이전 슬라이드"
              disabled={!page}
              onClick={() => go(page - 1)}
            >
              <Icon name="left" />
            </button>
            <b>{num(page + 1)}</b>
            <span>/</span>
            {num(deck.slides.length)}
            <button
              title="다음 슬라이드"
              disabled={page === deck.slides.length - 1}
              onClick={() => go(page + 1)}
            >
              <Icon name="right" />
            </button>
            <hr />
            <button
              title="축소"
              disabled={zoom <= 50}
              onClick={() => setZoom(zoom - 25)}
            >
              <Icon name="minus" />
            </button>
            <button
              className="percent"
              title="기본 배율"
              onClick={() => setZoom(100)}
            >
              {zoom}%
            </button>
            <button
              title="확대"
              disabled={zoom >= 300}
              onClick={() => setZoom(zoom + 25)}
            >
              <Icon name="plus" />
            </button>
            <hr />
            <button title="화면에 맞추기" onClick={() => setZoom(100)}>
              <Icon name="fit" />
            </button>
          </div>
        </footer>
      </article>
      <aside>
        <div className="tabs">
          <button aria-pressed={!audit} onClick={() => setAudit(false)}>
            <Icon name="settings" />
            속성
          </button>
          <button aria-pressed={audit} onClick={() => setAudit(true)}>
            디자인 검수
            {issueCount ? (
              <em>{issueCount}</em>
            ) : (
              <span className="text-emerald-600">
                <Icon name="check" size={15} />
              </span>
            )}
          </button>
        </div>
        <div
          key={audit ? "review" : page + id}
          className="overflow-auto flex-1"
        >
          {audit && quality && <DesignReview report={quality} go={go} />}
          {audit ? (
            <section>
              <h2>
                기술 검사
                {issues.length > 0 && <em>{issues.length}</em>}
              </h2>
              {issues.length ? (
                issues.map(({ page, id, message }, i) => (
                  <button
                    className="issue"
                    key={i}
                    onClick={() => {
                      go(page);
                      select(id);
                      setAudit(false);
                    }}
                  >
                    {num(page + 1)} · {id}
                    <br />
                    {message}
                  </button>
                ))
              ) : (
                <p className="text-emerald-700">
                  {deck.slides.length}장 모두 기술 검사를 통과했습니다.
                </p>
              )}
            </section>
          ) : (
            <Inspector item={item} select={select} slide={slide} />
          )}
        </div>
      </aside>
    </main>
  );
}
