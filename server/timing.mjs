// Only counters and durations are persisted. Prompts, CLI events and file names stay private.
const round = (n) => Math.round(n * 100) / 100;
export function measure(mode) {
  const start = performance.now(),
    spans = [],
    calls = [];
  const record = { mode, startTime: new Date().toISOString(), calls, spans };
  async function timed(stage, work) {
    const at = performance.now();
    try {
      return await work();
    } finally {
      spans.push({
        stage,
        atMs: round(at - start),
        ms: round(performance.now() - at),
      });
    }
  }
  async function invoke(
    run,
    dir,
    prompt,
    images,
    signal,
    selection = false,
    role = "plan",
  ) {
    const call = {
      role,
      promptBytes: Buffer.byteLength(prompt),
      attachments: images.length,
      tools: {},
    };
    calls.push(call);
    const at = performance.now();
    try {
      const result = await timed("codex", () =>
        run(dir, prompt, images, {
          signal,
          stats: call,
          selection,
          creative: mode === "creative",
        }),
      );
      call.responseBytes = Buffer.byteLength(result);
      return result;
    } finally {
      call.ms = round(performance.now() - at);
    }
  }
  function summary() {
    const usage = Object.fromEntries(
      ["input_tokens", "cached_input_tokens", "output_tokens"].map((k) => [
        k,
        calls.length && calls.every((c) => Number.isFinite(c.usage?.[k]))
          ? calls.reduce((s, c) => s + c.usage[k], 0)
          : null,
      ]),
    );
    return {
      ...record,
      totalMs: round(performance.now() - start),
      callCount: calls.length,
      usage,
    };
  }
  return { timed, invoke, record, summary };
}
