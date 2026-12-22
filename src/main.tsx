import { createRoot } from "react-dom/client";
import { useEffect, useRef, useState } from "react";
import { Icon } from "./Icon";
import { AuditView } from "./AuditView";
import { Workspace } from "./Workspace";
import { Create } from "./Create";
import { StudioArt } from "./StudioArt";
import {
  api,
  checkDeck,
  message,
  projectPath,
  states,
  type Engine,
  type Project,
  type QualityReport,
} from "./projects";
import { Canvas } from "./Canvas";
import type { Deck, Slide } from "./schema";
import "./style.css";
import "./studio.css";

function Logo() {
  return (
    <a className="brand" href="#new" aria-label="Slideit 새 프로젝트">
      <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true">
        <rect width="32" height="32" rx="9" fill="#6554ed" />
        <path fill="white" d="M10 7h17l-4 7H6zM9 18h17l-4 7H5z" />
      </svg>
      Slideit
    </a>
  );
}
const route = () => location.hash.slice(1) || "new";
const go = (id: string) => {
  location.hash = "project/" + id;
};
function App() {
  const [view, setView] = useState(route);
  const [engine, setEngine] = useState<Engine>();
  const [project, setProject] = useState<Project>();
  const [result, setResult] = useState<{
    key: string;
    revision: string;
    deck: Deck;
    quality?: QualityReport;
  }>();
  const [list, setList] = useState<Project[]>();
  const [syncError, reportSync] = useState("");
  const [error, fail] = useState(""),
    [offline, setOffline] = useState(""),
    [working, setWorking] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const change = () => {
      setView(route());
      fail("");
      reportSync("");
      setOffline("");
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  useEffect(() => {
    let disposed = false,
      timeout: number;
    async function refresh() {
      try {
        const info = await api<Engine>("engine");
        if (!disposed) {
          setEngine(info);
          setOffline("");
        }
      } catch (e) {
        if (!disposed) {
          setEngine(undefined);
          setOffline(message(e));
        }
      }
      if (!disposed) timeout = window.setTimeout(refresh, 8000);
    }
    refresh();
    return () => {
      disposed = true;
      clearTimeout(timeout);
    };
  }, []);
  const id = view.startsWith("project/") ? view.slice(8) : "";
  const active = project?.id === id ? project : undefined;
  const deck =
    result?.key === view &&
    (view === "import" ||
      (active?.state === "completed" && active.revision === result.revision))
      ? result.deck
      : undefined;
  useEffect(() => {
    let stopped = false,
      timer: number,
      last = "";
    if (view === "projects") setList(undefined);
    if (view !== "projects" && !id) return;
    async function update() {
      let delay = 1800;
      try {
        if (view === "projects") {
          const rows = await api<Project[]>("projects");
          if (!stopped) setList(rows);
        } else {
          const path = "projects/" + id;
          const current = await api<Project>(path);
          if (stopped) return;
          setProject((prev) =>
            prev?.id === id &&
            prev.updatedAt === current.updatedAt &&
            prev.revision === current.revision &&
            prev.state === current.state &&
            prev.message === current.message
              ? prev
              : current,
          );
          if (current.state !== "completed") delay = 1000;
          else if (current.revision && current.revision !== last) {
            const [next, report] = await Promise.all([
              api(path + "/slides").then(checkDeck),
              // Edited decks can also have matching review data and image credits.
              api<QualityReport>(path + "/quality").catch(() => undefined),
            ]);
            if (stopped) return;
            last = current.revision;
            setResult({
              key: view,
              revision: last,
              deck: next,
              quality: report?.revision === last ? report : undefined,
            });
          }
        }
        if (!stopped) reportSync("");
      } catch (e) {
        if (!stopped) reportSync(message(e));
      }
      if (!stopped) timer = window.setTimeout(update, delay);
    }
    update();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [view, id]);

  const open = (next: Project) => {
    setProject(next);
    go(next.id);
  };
  async function run(fn: () => Promise<void>) {
    setWorking(true);
    fail("");
    try {
      await fn();
    } catch (e) {
      fail(message(e));
    } finally {
      setWorking(false);
    }
  }
  const pick = (
    <>
      <input
        hidden
        type="file"
        ref={file}
        accept=".json,application/json"
        aria-label="슬라이드 JSON 파일"
        onChange={(e) => {
          const upload = e.currentTarget.files?.[0];
          e.currentTarget.value = "";
          if (upload)
            run(async () => {
              const raw = await upload.text();
              let data;
              try {
                data = JSON.parse(raw);
              } catch {
                throw Error("올바른 JSON 파일을 선택해 주세요.");
              }
              const loaded = await checkDeck(data);
              setResult({
                key: "import",
                revision: crypto.randomUUID(),
                deck: loaded,
              });
              location.hash = "import";
            });
        }}
      />
      <button
        className="action json-action"
        title="JSON 불러오기"
        aria-label="JSON 불러오기"
        disabled={working}
        onClick={() => file.current?.click()}
      >
        <Icon name="upload" size={16} />
        <span>JSON 불러오기</span>
      </button>
    </>
  );
  const header = (
    <header className={"studio-header" + (deck ? " viewing" : "")}>
      <Logo />
      {deck && (
        <div className="filename">
          <Icon name="file" />
          <span className="truncate">{deck.title}</span>
          {active && <Status project={active} />}
        </div>
      )}
      <div className="head-actions">
        {!deck && engine && (
          <span className={"connection " + engine.mode} title={engine.message}>
            <span />
            {engine.mode === "auto" ? "Codex 연결됨" : "수동 작업 모드"}
          </span>
        )}
        <a
          className="library-link"
          href={view === "projects" ? "#new" : "#projects"}
        >
          <Icon name={view === "projects" ? "plus" : "folder"} size={18} />
          {view === "projects" ? "새 프로젝트" : "내 프로젝트"}
        </a>
        {pick}
        {deck && (
          <button
            className="action primary"
            disabled={working}
            onClick={() =>
              run(async () => {
                const { presentation } = await import("./export");
                await presentation(deck, result?.quality?.credits).writeFile({
                  fileName:
                    deck.title.replace(/[^\p{L}\p{N} ._-]/gu, "_") + ".pptx",
                });
              })
            }
          >
            <Icon name="download" />
            PPTX 내보내기
          </button>
        )}
      </div>
    </header>
  );
  return (
    <div className={deck ? "viewer" : "studio"}>
      {header}
      {(error || syncError || offline) && (
        <div role="alert">
          <button
            onClick={() => {
              fail("");
              reportSync("");
              setOffline("");
            }}
            aria-label="닫기"
            className="float-right"
          >
            <Icon name="close" />
          </button>
          {error || syncError || offline}
        </div>
      )}
      {deck ? (
        <Workspace
          key={view + "-" + (id ? deck.slides.length : result?.revision)}
          deck={deck}
          quality={result?.quality}
        />
      ) : id ? (
        <Progress
          project={active}
          engine={engine}
          disabled={working}
          restart={(action) =>
            run(async () =>
              open(await api<Project>("projects/" + id + "/" + action, {})),
            )
          }
        />
      ) : view === "projects" ? (
        <Library list={list} />
      ) : (
        <Create engine={engine} open={open} fail={fail} />
      )}
    </div>
  );
}

function Status({ project }: { project: Project }) {
  return (
    <span className={"state " + project.state}>
      <span />
      {states[project.state]}
    </span>
  );
}
function Progress({
  project,
  engine,
  disabled,
  restart,
}: {
  project?: Project;
  engine?: Engine;
  disabled: boolean;
  restart: (action: string) => void;
}) {
  const [copied, copy] = useState(false);
  if (!project)
    return <div className="placeholder">프로젝트를 불러오는 중입니다.</div>;
  const { id, state, mode, message: detail, requirements: req } = project;
  const manual = mode === "manual",
    failed = state === "failed";
  const request = projectPath(id) + "/request.md";
  return (
    <div className="progress-page">
      <div className="progress-panel" aria-live="polite">
        <StudioArt />
        <Status project={project} />
        <h1>{req.topic}</h1>
        <p>
          {req.slideCount}장　·　{manual ? "수동 작업" : "Codex 자동 생성"}
          　·　레퍼런스 {req.references.length}개
        </p>
        <div className="stage-message">
          {failed ? (
            <Icon name="alert" />
          ) : state === "generating" ? (
            <span className="spinner" />
          ) : (
            <Icon name="clock" />
          )}
          {detail}
        </div>
        {manual && (
          <div className="manual">
            <b>Codex에 작업 요청하기</b>
            <p>
              Slideit 폴더를 연 Codex에서 아래 요청을 전달하세요. 결과가
              저장되면 이 화면에 자동으로 나타납니다.
            </p>
            <code>{request}에 따라 이 프로젝트의 발표 자료를 만들어 줘.</code>
            <button
              className="action"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(
                    request + "에 따라 이 프로젝트의 발표 자료를 만들어 줘.",
                  );
                  copy(true);
                } catch {
                  window
                    .getSelection()
                    ?.selectAllChildren(
                      document.querySelector(".manual code")!,
                    );
                }
              }}
            >
              <Icon name={copied ? "check" : "copy"} />
              {copied ? "복사됨" : "요청 복사"}
            </button>
          </div>
        )}
        {failed && (
          <div className="retry">
            {!manual && (
              <button
                className="action"
                disabled={disabled}
                onClick={() => restart("manual")}
              >
                수동으로 진행
              </button>
            )}
            {engine?.mode === "auto" && (
              <button
                className="action primary"
                disabled={disabled}
                onClick={() => restart("retry")}
              >
                다시 시도
              </button>
            )}
          </div>
        )}
        <a className="sub-link" href="#projects">
          <Icon name="back" />내 프로젝트로 이동
        </a>
      </div>
    </div>
  );
}
function Cover({ project }: { project: Project }) {
  const [slide, setSlide] = useState<Slide>();
  useEffect(() => {
    let current = true;
    if (project.state === "completed")
      api<Slide>("projects/" + project.id + "/cover")
        .then((s) => {
          if (current) setSlide(s);
        })
        .catch(() => {});
    return () => {
      current = false;
    };
  }, [project.id, project.state, project.revision]);
  return slide && project.state === "completed" ? (
    <div className="cover" aria-hidden="true">
      <Canvas slide={slide} />
    </div>
  ) : (
    <span className="doc-icon">
      <Icon name="slides" size={23} />
    </span>
  );
}
function Library({ list }: { list?: Project[] }) {
  return (
    <div className="create-page library">
      <div className="intro">
        <div>
          <h1>내 프로젝트</h1>
          <p>이 기기에 저장한 발표 자료를 확인하세요.</p>
        </div>
        <StudioArt />
      </div>
      <div className="library-body">
        {!list ? (
          <div className="placeholder">불러오는 중입니다.</div>
        ) : list.length ? (
          list.map((p) => (
            <a key={p.id} href={"#project/" + p.id} className="project-row">
              <Cover project={p} />
              <div>
                <h2>{p.requirements.topic}</h2>
                <p>
                  {p.requirements.slideCount}장　·　
                  {p.requirements.references.length
                    ? "레퍼런스 첨부"
                    : "레퍼런스 없음"}
                  　·　
                  {new Date(p.createdAt).toLocaleString("ko-KR", {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}
                </p>
              </div>
              <Status project={p} />
              <Icon name="right" />
            </a>
          ))
        ) : (
          <div className="empty">
            <Icon name="folder" size={36} />
            <h2>아직 저장된 프로젝트가 없습니다.</h2>
            <a href="#new" className="action primary">
              새 프로젝트 만들기
            </a>
          </div>
        )}
      </div>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(
  location.hash === "#internal-review" ? <AuditView /> : <App />,
);
