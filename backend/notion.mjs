async function api(token, path, body) {
  const res = await fetch("https://api.notion.com/v1/" + path, {
    method: body ? "POST" : "GET", redirect: "error", credentials: "omit",
    headers: { Authorization: "Bearer " + token, "Notion-Version": "2025-09-03", "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(12000)
  });
  if (!res.ok) {
    if ([401, 403, 404].includes(res.status)) throw new Error("Check the Notion connection token and database access on the Einer server.");
    throw new Error("Notion returned HTTP " + res.status + ". Try again.");
  }
  return res.json();
}

export function bangkokDate(now) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit", day: "2-digit"
  }).formatToParts(now);
  const get = type => parts.find(p => p.type === type).value;
  return [get("year"), get("month"), get("day")].join("-");
}

export async function writeJob({ id, token }, url, date) {
  if (!/^https?:\/\//i.test(url)) throw new Error("Open a job web page first.");
  const properties = { Date: { date: { start: date } }, "Job Link": { url } };
  const found = await api(token, "data_sources/" + id + "/query", {
    page_size: 1, filter: { and: [
      { property: "Date", date: { equals: date } }, { property: "Job Link", url: { equals: url } }
    ] }
  });
  if (found.results.length) return "Already saved today";
  await api(token, "pages", { parent: { type: "data_source_id", data_source_id: id }, properties });
  return "Saved to Notion";
}

const pending = new Map();

export function captureJob(url) {
  const id = process.env.NOTION_DATA_SOURCE_ID;
  const token = process.env.NOTION_TOKEN;
  if (!id || !token) throw new Error("Configure the Notion tracker on the Einer server.");
  const date = bangkokDate(new Date());
  const key = date + " " + url;
  if (!pending.has(key)) {
    pending.set(key, writeJob({ id, token }, url, date).finally(() => pending.delete(key)));
  }
  return pending.get(key);
}
