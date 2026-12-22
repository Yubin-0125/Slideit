import { deckSchema } from "./schema";

export type Engine = { mode: "auto" | "manual"; message: string };
export const designModes = {
  creative: "Creative Mode",
  reference: "Reference Mode",
};
export type QualityReport = {
  mode: keyof typeof designModes;
  preset: string;
  autoReference?: { title: string; reason: string };
  observation?: string;
  credits?: string[];
  revision: string;
  issues: { page: number; category: string; message: string }[];
};
export type Brief = {
  webImages?: boolean;
  topic: string;
  details: string;
  slideCount: number;
  designNotes: string;
};
export type Input = Brief & { references: { name: string; data: string }[] };
export type Project = Engine & {
  id: string;
  requirements: Brief & { references: { file: string; name: string }[] };
  state: "waiting" | "generating" | "completed" | "failed";
  createdAt: string;
  updatedAt: string;
  revision: string | null;
};
export const states = {
  waiting: "대기 중",
  generating: "생성 중",
  completed: "완료",
  failed: "실패",
};
export const projectPath = (id: string) => ".slideit/projects/" + id;
export const message = (error: unknown) =>
  error instanceof Error ? error.message : "작업을 완료하지 못했습니다.";
export async function api<T>(route: string, data?: unknown): Promise<T> {
  const response = await fetch("/api/" + route, {
    cache: "no-store",
    ...(data === undefined
      ? {}
      : {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Slideit": "1" },
          body: JSON.stringify(data),
        }),
  }).catch(() => {
    throw Error(
      "로컬 서버에 연결할 수 없습니다. 서버가 실행 중인지 확인해 주세요.",
    );
  });
  const value = await response.json().catch(() => {
    throw Error("Slideit 서버의 응답을 확인할 수 없습니다.");
  });
  if (!response.ok) throw Error(value.error || "요청을 처리하지 못했습니다.");
  return value;
}
export async function checkDeck(input: unknown) {
  const result = deckSchema.safeParse(input);
  if (!result.success)
    throw Error(
      result.error.issues
        .slice(0, 8)
        .map((i) => i.path.join(".") + " · " + i.message)
        .join("\n"),
    );
  for (const s of result.data.slides) {
    const sources = [
      s.background.image,
      ...s.elements.map((e) => (e.type === "image" ? e.src : undefined)),
    ];
    await Promise.all(
      sources.map(async (src) => {
        if (!src) return;
        const img = new Image();
        img.src = src;
        try {
          await img.decode();
        } catch {
          throw Error(s.title + " 이미지 데이터를 확인해 주세요.");
        }
      }),
    );
  }
  return result.data;
}
