// Connection credentials live in extension-origin IndexedDB, outside website content scripts.
const connectionDB = () => new Promise((resolve, reject) => {
  const req = indexedDB.open("einer-notion", 1);
  req.onupgradeneeded = () => req.result.createObjectStore("settings");
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});

export async function connection(value, key = "notion") {
  const db = await connectionDB();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction("settings", value === undefined ? "readonly" : "readwrite");
      const store = tx.objectStore("settings");
      const req = value === undefined ? store.get(key) :
        value === null ? store.delete(key) : store.put(value, key);
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = () => reject(tx.error || new Error("Connection storage unavailable."));
    });
  } finally { db.close(); }
}

async function api(token, path, body) {
  const res = await fetch("https://api.notion.com/v1/" + path, {
    method: body ? "POST" : "GET", redirect: "error", credentials: "omit",
    headers: { Authorization: "Bearer " + token, "Notion-Version": "2025-09-03", "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(12000)
  });
  if (!res.ok) {
    if ([401, 403, 404].includes(res.status)) throw new Error("Check the Notion connection token and database access in Einer Settings.");
    throw new Error("Notion returned HTTP " + res.status + ". Try again.");
  }
  return res.json();
}

export async function connectNotion(url, token) {
  const parsed = new URL(url);
  const match = parsed.pathname.replace(/\/$/, "").match(/([a-f\d]{32}|[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12})$/i);
  if (!match || !/(^|\.)notion\.(com|so)$/.test(parsed.hostname)) throw new Error("Paste the Notion database link.");
  const database = await api(token, "databases/" + match[1]);
  if (database.data_sources?.length !== 1) throw new Error("Select a database with one job data source.");
  const id = database.data_sources[0].id;
  const source = await api(token, "data_sources/" + id);
  if (source.properties?.Date?.type !== "date" || source.properties?.["Job Link"]?.type !== "url") {
    throw new Error("The tracker needs a Date column and a Job Link URL column.");
  }
  await connection({ id, token, name: database.data_sources[0].name });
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
