// Offline aggregate. Total input already includes the cached portion.
import { readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { join } from "node:path";
const path = "docs/speed";
const json = (p) => JSON.parse(readFileSync(p, "utf8"));
const results = json(join(path, "results-final.json"));
const inputs = json(join(path, "inputs.json"));
const describe = (values) => {
  assert.ok(values.length && values.every(Number.isFinite));
  const xs = values.slice().sort((a, b) => a - b);
  const n = xs.length,
    sum = xs.reduce((a, b) => a + b, 0),
    mean = sum / n,
    round = (x) => Number(x.toFixed(3));
  return {
    count: n,
    sum: round(sum),
    mean: round(mean),
    min: xs[0],
    median: round((xs[Math.floor(n / 2)] + xs[Math.floor((n - 1) / 2)]) / 2),
    max: xs[n - 1],
    populationSD: round(
      Math.sqrt(xs.reduce((n, v) => n + (v - mean) ** 2, 0) / n),
    ),
  };
};
const stats = {},
  evidence = {};
for (const phase of ["before", "final"]) {
  const rows = results.filter((r) => r.phase === phase);
  assert.equal(rows.length, Object.keys(inputs).length * 2);
  const roles = {},
    styles = {};
  let filtered = 0,
    available = 0,
    tools = 0;
  for (const row of rows) {
    const root = join(".verify/speed", phase);
    const id = readFileSync(join(root, row.run + ".id"), "utf8").trim();
    const read = (f) => json(join(root, "projects", id, f + ".json"));
    const m = read("metrics"),
      quality = read("quality"),
      rules = read("design-rules");
    assert.equal(m.state, "completed");
    assert.deepEqual(
      m,
      json(join(path, "raw", phase + "-" + row.run + ".json")),
    );
    assert.equal(m.callCount, m.calls.length);
    const family = rules.autoReference.key;
    styles[family] = (styles[family] ?? 0) + 1;
    evidence[phase + "-" + row.run] = {
      family,
      layout: rules.layout,
      issues: quality.issues,
      observation: quality.observation,
      credits: quality.credits,
    };
    for (const p of m.passes) {
      filtered += p.candidates || 0;
      available += p.beforeFilter || 0;
    }
    for (const [i, c] of m.calls.entries()) {
      tools += Object.keys(c.tools).length;
      const role = c.role || "position" + (i + 1);
      (roles[role] ??= []).push(c);
    }
  }
  const fields = Object.keys(rows[0]).filter(
    (k) => typeof rows[0][k] === "number",
  );
  const aggregate = Object.fromEntries(
    fields.map((k) => [k, describe(rows.map((r) => r[k]))]),
  );
  const passed = rows.filter(
    (r) => r.calls <= 3 && r.seconds <= 60 && r.tokens <= 30000,
  );
  stats[phase] = {
    ...aggregate,
    passed: passed.length,
    exceptions: rows.filter((r) => !passed.includes(r)).map((r) => r.run),
    tools,
    styles,
    available: phase === "final" ? available : null,
    filtered,
    byCall: Object.fromEntries(
      Object.entries(roles).map(([k, calls]) => [
        k,
        {
          ms: describe(calls.map((c) => c.ms)),
          input: describe(calls.map((c) => c.usage.input_tokens)),
          output: describe(calls.map((c) => c.usage.output_tokens)),
        },
      ]),
    ),
  };
}
for (const [file, data] of Object.entries({ summary: stats, evidence }))
  writeFileSync(
    join(path, file + ".json"),
    JSON.stringify(data, null, 2) + "\n",
  );
