// A signed-in career page can still have OAuth return parameters in its URL.
export function jobLink(url) {
  if (!URL.canParse(url)) return url;
  const parsed = new URL(url);
  const query = parsed.searchParams;
  if (!query.has("code") || !(query.has("state") || query.has("iss"))) return url;
  for (const key of ["code", "state", "iss", "scope", "authuser", "prompt", "session_state"]) query.delete(key);
  return parsed.href;
}

export function jobFromTab(tab, now = new Date()) {
  if (!tab?.url || !/^https?:\/\//i.test(tab.url)) {
    throw new Error("Open Einer on a job web page to capture its link.");
  }
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return { jobLink: jobLink(tab.url), date: `${now.getFullYear()}-${month}-${day}` };
}
