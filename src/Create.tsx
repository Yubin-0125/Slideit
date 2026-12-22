import { useRef, useState } from "react";
import { Icon } from "./Icon";
import { StudioArt } from "./StudioArt";
import {
  api,
  designModes,
  message,
  type Project,
  type Input,
  type Engine,
} from "./projects";

const initial: Input = {
  webImages: true,
  topic: "",
  details: "",
  designNotes: "",
  slideCount: 5,
  references: [],
};
function imageData(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(Error("이미지를 읽지 못했습니다."));
    reader.onload = async () => {
      const image = new Image();
      image.src = String(reader.result);
      try {
        await image.decode();
        resolve(image.src);
      } catch {
        reject(Error("이미지 파일이 손상되었거나 지원하지 않는 형식입니다."));
      }
    };
    reader.readAsDataURL(file);
  });
}
export function Create({
  engine,
  open,
  fail,
}: {
  engine?: Engine;
  open: (p: Project) => void;
  fail: (s: string) => void;
}) {
  const [data, setData] = useState(initial);
  const [working, setWorking] = useState(false),
    [reading, setReading] = useState(false);
  const [drag, setDrag] = useState(false);
  const [count, setCount] = useState("5");
  const upload = useRef<HTMLInputElement>(null);
  const refs = data.references;
  const change = (patch: Partial<Input>) =>
    setData((prev) => ({ ...prev, ...patch }));
  async function addFiles(files: File[]) {
    setDrag(false);
    if (reading || !files.length || working) return;
    setReading(true);
    fail("");
    try {
      if (refs.length + files.length > 5)
        throw Error("레퍼런스 이미지는 최대 5개까지 추가할 수 있습니다.");
      const bytes = refs.reduce(
        (sum, f) =>
          sum +
          Math.floor((f.data.split(",")[1].replace(/=+$/, "").length * 3) / 4),
        0,
      );
      if (files.some((f) => !["image/jpeg", "image/png"].includes(f.type)))
        throw Error("PNG 또는 JPG 이미지를 선택해 주세요.");
      if (
        files.some((f) => f.size > 5 * 1024 * 1024) ||
        files.reduce((sum, f) => sum + f.size, bytes) > 15 * 1024 * 1024
      )
        throw Error("이미지는 각 5MB, 전체 15MB까지 추가할 수 있습니다.");
      const additions = await Promise.all(
        files.map(async (f) => ({ name: f.name, data: await imageData(f) })),
      );
      change({ references: [...refs, ...additions] });
    } catch (err) {
      fail(message(err));
    } finally {
      setReading(false);
    }
  }
  async function submit() {
    if (working || reading) return;
    if (!data.topic.trim()) {
      fail("발표 주제를 입력해 주세요.");
      document.getElementById("topic")?.focus();
      return;
    }
    setWorking(true);
    fail("");
    try {
      open(
        await api<Project>("projects", { ...data, slideCount: Number(count) }),
      );
    } catch (e) {
      fail(message(e));
    } finally {
      setWorking(false);
    }
  }
  return (
    <div className="create-page">
      <div className="intro">
        <div>
          <h1>새 프레젠테이션 만들기</h1>
          <p>발표 주제만 입력해도 시작할 수 있어요.</p>
        </div>
        <StudioArt />
      </div>
      <form
        className="brief"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <fieldset className="brief-fields" disabled={working}>
          <div className="brief-column">
            <h2>
              <span>
                <Icon name="note" size={19} />
              </span>
              발표 내용
            </h2>
            <label htmlFor="topic">
              발표 주제 <strong>*</strong>
            </label>
            <input
              id="topic"
              value={data.topic}
              onChange={(e) => change({ topic: e.target.value })}
              placeholder="예) AI 시대에 개발자로 살아남는 법"
              maxLength={100}
              required
            />
            <label htmlFor="details">세부 요구사항</label>
            <div className="textbox">
              <textarea
                id="details"
                maxLength={4000}
                value={data.details}
                onChange={(e) => change({ details: e.target.value })}
                placeholder="발표 대상, 목적, 꼭 포함할 내용 등을 적어주세요."
              />
              <span>{data.details.length.toLocaleString()} / 4,000</span>
            </div>
          </div>
          <div className="brief-column">
            <h2>
              <span>
                <Icon name="palette" size={20} />
              </span>
              디자인
              <small
                className="design-mode"
                aria-live="polite"
                aria-atomic="true"
              >
                <b>
                  {refs.length ? designModes.reference : designModes.creative}
                </b>
                {refs.length
                  ? "이미지의 색과 배치를 참고해요."
                  : "Auto Reference로 디자인을 골라요."}
              </small>
            </h2>
            <label htmlFor="references">
              디자인 레퍼런스 <small>선택</small>
              {refs.length > 0 && (
                <span className="ref-count">{refs.length} / 5</span>
              )}
            </label>
            <input
              id="references"
              ref={upload}
              hidden
              type="file"
              multiple
              accept="image/png,image/jpeg"
              onChange={(e) => {
                addFiles(Array.from(e.currentTarget.files ?? []));
                e.currentTarget.value = "";
              }}
            />
            <div
              className={
                "dropzone" +
                (drag ? " over" : "") +
                (refs.length ? " filled" : "")
              }
              onDragOver={(e) => {
                e.preventDefault();
                setDrag(true);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null))
                  setDrag(false);
              }}
              onDrop={(e) => {
                e.preventDefault();
                addFiles(Array.from(e.dataTransfer.files));
              }}
            >
              {refs.map((f, i) => (
                <div className="ref-image" key={i}>
                  <img src={f.data} alt={f.name} title={f.name} />
                  <button
                    type="button"
                    aria-label={f.name + " 삭제"}
                    disabled={reading}
                    onClick={() =>
                      change({
                        references: refs.filter((_, index) => index !== i),
                      })
                    }
                  >
                    <Icon name="close" size={13} />
                  </button>
                </div>
              ))}
              {refs.length < 5 && (
                <button
                  type="button"
                  disabled={reading}
                  aria-label="디자인 레퍼런스 업로드"
                  className="upload-box"
                  onClick={() => upload.current?.click()}
                >
                  {refs.length ? (
                    <Icon name="plus" size={22} />
                  ) : (
                    <>
                      <Icon name="picture" size={28} />
                      <span>
                        <b>{reading ? "이미지 읽는 중" : "이미지 업로드"}</b>{" "}
                        또는 여기에 끌어놓기
                      </span>
                      <small>PNG, JPG · 최대 5개 · 파일당 5MB</small>
                    </>
                  )}
                </button>
              )}
            </div>
            {!refs.length && engine?.mode === "auto" && (
              <label className="web-images">
                <input
                  type="checkbox"
                  checked={!!data.webImages}
                  onChange={(e) => change({ webImages: e.target.checked })}
                />{" "}
                Commons · Openverse에 사진 검색용 영문 키워드 전송
              </label>
            )}
            <label htmlFor="notes">디자인 추가 요구사항</label>
            <div className="textbox">
              <textarea
                id="notes"
                value={data.designNotes}
                onChange={(e) => change({ designNotes: e.target.value })}
                maxLength={4000}
                placeholder="원하는 색상, 분위기, 레이아웃 등을 적어주세요."
              />
            </div>
          </div>
        </fieldset>
        <div className="form-end">
          <div className="count-row">
            <label htmlFor="count">슬라이드 분량</label>
            <div className="stepper">
              <button
                type="button"
                title="한 장 줄이기"
                disabled={Number(count) <= 1 || working}
                onClick={() => setCount(String(Number(count) - 1))}
              >
                <Icon name="minus" size={15} />
              </button>
              <div>
                <input
                  type="number"
                  required
                  min="1"
                  max="20"
                  id="count"
                  value={count}
                  disabled={working}
                  onChange={(e) => setCount(e.target.value)}
                  onBlur={() =>
                    setCount(
                      String(
                        Math.min(
                          20,
                          Math.max(1, Math.round(Number(count) || 1)),
                        ),
                      ),
                    )
                  }
                />
                <span>장</span>
              </div>
              <button
                type="button"
                title="한 장 늘리기"
                disabled={Number(count) >= 20 || working}
                onClick={() => setCount(String(Number(count) + 1))}
              >
                <Icon name="plus" size={15} />
              </button>
            </div>
            <span className="ratio">
              <Icon name="wide" size={17} />
              16:9
            </span>
          </div>
          <button
            type="submit"
            disabled={working || reading || !engine}
            className="generate primary"
          >
            <Icon name="spark" size={19} />
            {working ? "저장 중…" : "PPT 생성하기"}
          </button>
        </div>
      </form>
      <div className="privacy">
        <Icon name="lock" size={14} />
        {engine?.mode === "manual"
          ? "수동 작업 모드입니다. 입력 내용은 이 기기에 저장됩니다."
          : "프로젝트는 이 기기에 저장되며, 생성 시 입력 내용과 이미지는 Codex로 전달됩니다."}
      </div>
    </div>
  );
}
