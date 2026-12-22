// Only public subject terms go to a fixed Wikimedia endpoint. No redirects, cookies or project files.
import { imageSize } from "image-size";
import { createHash } from "node:crypto";
import { noPhotos } from "./assets.mjs";
const cache = new Map();
const cc =
  /^(?:CC BY(?:-SA)? (?:1\.0|2\.0|2\.5|3\.0|4\.0)|CC0(?: 1\.0)?|Public domain)$/i;
const plain = (s) =>
  String(s ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200);
export function queryFor(page) {
  const s = page.search?.trim().replace(/\s+/g, " ");
  return page.visual === "photo" &&
    s &&
    /^[A-Za-z][A-Za-z-]{1,24}(?: [A-Za-z][A-Za-z-]{1,24}){0,3}$/.test(s)
    ? s
    : null;
}
export function candidate(row) {
  const i = row.imageinfo?.[0],
    m = i?.extmetadata;
  if (!m || !Number.isSafeInteger(row.pageid) || i.mime !== "image/jpeg")
    return;
  const license = plain(m.LicenseShortName?.value),
    author = plain(m.Artist?.value),
    description = plain(row.title).replace(/^File:/, "");
  if (
    !cc.test(license) ||
    !author ||
    !description ||
    m.Restrictions?.value ||
    /unknown author|anonymous/i.test(author) ||
    /logo|icon|selfie|watermark|nude|nudity|porn|explicit|corpse/i.test(
      description,
    )
  )
    return;
  const licenseUrl = /^CC BY/i.test(license)
    ? m.LicenseUrl?.value?.replace(/^http:/, "https:")
    : license.startsWith("CC0")
      ? "https://creativecommons.org/publicdomain/zero/1.0/"
      : "https://creativecommons.org/publicdomain/mark/1.0/";
  if (
    !licenseUrl ||
    !/^https:\/\/creativecommons\.org\/(licenses\/by(?:-sa)?\/[1234]\.[05]|publicdomain\/(zero|mark)\/1\.0)\/?$/i.test(
      licenseUrl,
    )
  )
    return;
  if (
    /^CC BY/i.test(license) &&
    !licenseUrl
      .toLowerCase()
      .includes(
        "/" + license.split(" ")[1].toLowerCase() + "/" + license.split(" ")[2],
      )
  )
    return;
  const imageUrl = i.thumburl || i.url;
  if (
    !/^https:\/\/(?:upload|thumb)\.wikimedia\.org\/wikipedia\/commons\//.test(
      imageUrl,
    ) ||
    !Number.isSafeInteger(i.width) ||
    !Number.isSafeInteger(i.height) ||
    Math.max(i.width, i.height) < 1250 ||
    Math.min(i.width, i.height) < 660 ||
    i.width / i.height < 0.47 ||
    i.width / i.height > 2.7
  )
    return;
  return {
    id: "wm" + row.pageid,
    description,
    author,
    license,
    licenseUrl,
    imageUrl,
    url: "https://commons.wikimedia.org/?curid=" + row.pageid,
    provider: "Wikimedia Commons",
    order: row.index,
  };
}
async function get(url, limit, signal) {
  const r = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.any([signal, AbortSignal.timeout(8500)]),
    headers: {
      "User-Agent":
        "Slideit/1.0 (desktop educational slideshow; Wikimedia Commons)",
    },
  });
  if (!r.ok || +r.headers.get("content-length") > limit) {
    await r.body?.cancel();
    throw Error("unavailable " + r.status);
  }
  const parts = [];
  let length = 0;
  for await (const chunk of r.body) {
    if ((length += chunk.length) > limit) throw Error("limit");
    parts.push(chunk);
  }
  return Buffer.concat(parts);
}
async function search(q, signal) {
  const url = new URL("https://commons.wikimedia.org/w/api.php");
  url.search = new URLSearchParams({
    action: "query",
    format: "json",
    generator: "search",
    gsrsearch: q,
    gsrnamespace: "6",
    gsrlimit: "16",
    prop: "imageinfo",
    iiprop: "url|extmetadata|size|mime",
    iiurlwidth: "1920",
  });
  let data;
  for (const limit of ["16", "12"]) {
    url.searchParams.set("gsrlimit", limit);
    try {
      data = JSON.parse(await get(url, 2500000, signal));
      if (!data.error) break;
    } catch {}
  }
  const list = Object.values(data?.query?.pages || {})
    .map(candidate)
    .filter(Boolean)
    .sort((a, b) => a.order - b.order);
  // The fallback index only supplies public Commons page IDs. Resolve the
  // actual authors, licenses and URLs from the source before any download.
  if (list.length < 3 && !signal.aborted) {
    try {
      const api = new URL("https://api.openverse.org/v1/images/");
      api.search = new URLSearchParams({
        q,
        source: "wikimedia",
        license: "by,by-sa,cc0,pdm",
      });
      const rows = JSON.parse(await get(api, 500000, signal)).results;
      const ids = rows
        .filter((r) => !r.mature && r.source === "wikimedia")
        .map((r) => r.foreign_landing_url?.match(/[?&]curid=(\d+)/)?.[1])
        .filter(Boolean);
      if (ids.length) {
        for (const key of [
          "generator",
          "gsrsearch",
          "gsrnamespace",
          "gsrlimit",
        ])
          url.searchParams.delete(key);
        url.searchParams.set("pageids", ids.join("|"));
        const info = JSON.parse(await get(url, 2500000, signal));
        for (const id of ids) {
          const item = info.query?.pages?.[id];
          const c = item && candidate(item);
          if (c && !list.some((x) => x.id === c.id)) list.push(c);
        }
      }
    } catch {}
  }
  if (!list.length && (!data || data.error)) throw Error("index");
  const ranked = diverse(list);
  const loaded = [];
  for (
    let j = 0;
    j < Math.min(list.length, 7) && loaded.length < 4 && !signal.aborted;
    j += 4
  ) {
    const batch = await Promise.all(
      ranked.slice(j, j + 4).map(async (x) => {
        try {
          const bytes = await get(x.imageUrl, 4500000, signal);
          const { type, width, height } = imageSize(bytes);
          if (
            type !== "jpg" ||
            width * height > 12000000 ||
            Math.max(width, height) < 1200 ||
            Math.min(width, height) < 630
          )
            return;
          const sha256 = createHash("sha256").update(bytes).digest("hex");
          return {
            ...x,
            bytes,
            width,
            height,
            file: sha256 + ".jpg",
            sha256,
            query: q,
            keywords: [q],
            quality: 3,
          };
        } catch {
          return;
        }
      }),
    );
    loaded.push(...batch.filter(Boolean));
  }
  return loaded.slice(0, 4);
}
export async function retrieve(req, plan, local, signal) {
  if (!req.webImages || noPhotos(req)) return { photos: [], queries: [] };
  const qs = [
    ...new Set(
      plan.pages
        .filter(
          (p) =>
            !local.some(
              (i) =>
                p.shot === i.shot &&
                p.shot > 0 &&
                i.keywords.some(
                  (k) =>
                    k.length > 1 &&
                    p.search
                      ?.toLowerCase()
                      .split(/ +/)
                      .includes(k.toLowerCase()),
                ),
            ),
        )
        .flatMap((p) => [
          queryFor(p),
          p.second &&
            p.points?.length === 2 &&
            queryFor({ ...p, search: p.second }),
        ])
        .filter(Boolean),
    ),
  ].slice(0, 8);
  const alternates = new Map(
    plan.pages.map((p) => [
      queryFor(p),
      queryFor({ ...p, search: p.alternative }),
    ]),
  );
  const missed = new Set(plan.pages.filter((p) => p.retry).map(queryFor));
  const queries = qs.map((q) => ({ q, count: 0 })),
    found = [];
  const stop = AbortSignal.any([signal, AbortSignal.timeout(28000)]);
  let cursor = 0;
  async function worker() {
    while (cursor < qs.length) {
      const n = cursor++,
        q = qs[n],
        key = q.toLowerCase(),
        entry = cache.get(key);
      try {
        const hit = entry?.until > Date.now();
        const photos = hit ? entry.photos : await search(q, stop);
        if (!hit && photos.length) {
          if (cache.size >= 20) cache.delete(cache.keys().next().value);
          cache.set(key, { until: Date.now() + 3600000, photos });
        }
        Object.assign(queries[n], { hit, count: photos.length });
        found[n] = photos;
      } catch {
        queries[n].failed = true;
      }
      const extra = alternates.get(q);
      if (
        (queries[n].count < 2 || missed.has(q)) &&
        extra &&
        !stop.aborted &&
        qs.length < 11 &&
        !qs.some((a) => a.toLowerCase() === extra.toLowerCase())
      ) {
        qs.push(extra);
        queries.push({ q: extra, count: 0 });
      }
    }
  }
  await Promise.all([worker(), worker(), worker()]);
  return {
    queries,
    photos: [
      ...new Map(
        found
          .flat()
          .filter(Boolean)
          .map((p) => [p.sha256, p]),
      ).values(),
    ],
  };
}

// Keep distinct subjects ahead of numbered shots from the same burst.
// Rankings are only for shortlisting. Final scores still require visual inspection.
function seriesOf(p) {
  return (
    p.author +
    "|" +
    p.description
      .toLowerCase()
      .replace(/\.jpe?g$/, "")
      .replace(/[^\p{L}]+/gu, " ")
      .trim()
  );
}
function diverse(rows) {
  const seen = new Set(),
    out = [],
    duplicates = [];
  for (const p of rows) {
    const k = seriesOf(p);
    if (seen.has(k)) duplicates.push(p);
    else {
      seen.add(k);
      out.push(p);
    }
  }
  return out.concat(duplicates);
}
export function prefilter(items, plan, locked = new Set()) {
  const seen = new Set(locked),
    groups = new Map();
  const requested = new Set(
    plan.pages
      .filter((p) => p.visual === "photo")
      .map((p) => p.shot)
      .filter(Boolean),
  );
  for (const p of items) {
    if (
      !p.sha256 ||
      seen.has(p.sha256) ||
      !p.description ||
      !p.author ||
      !p.url ||
      !p.license ||
      !p.licenseUrl ||
      !(
        p.quality >= 3 &&
        Math.min(p.width, p.height) >= 630 &&
        Math.max(p.width, p.height) >= 1200
      )
    )
      continue;
    seen.add(p.sha256);
    const key = p.query?.toLowerCase() || "";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(p);
  }
  const selected = [];
  for (const [q, rows] of groups) {
    const score = (p) =>
      (requested.has(p.shot) ? 50 : 0) +
      p.quality +
      Math.min(1.5, Math.min(p.width, p.height) / 900) +
      q
        .split(" ")
        .filter((t) => t.length > 2 && p.description.toLowerCase().includes(t))
        .length *
        2;
    rows.sort((a, b) => score(b) - score(a));
    const ranked = diverse(rows);
    const distinct = new Set(rows.map(seriesOf)).size;
    const cap = q
      ? Math.min(4, Math.max(3, distinct))
      : Math.max(4, requested.size + 2);
    const keep = ranked.filter((p) => requested.has(p.shot));
    selected.push(
      ...keep,
      ...ranked
        .filter((p) => !requested.has(p.shot))
        .slice(0, cap - keep.length),
    );
  }
  return selected;
}
