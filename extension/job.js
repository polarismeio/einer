// Keep the URL exactly as supplied by the browser, including its query and fragment.
export function jobFromTab(tab, now = new Date()) {
  if (!tab?.url || !/^https?:\/\//i.test(tab.url)) {
    throw new Error("Open Einer on a job web page to capture its link.");
  }
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return { jobLink: tab.url, date: `${now.getFullYear()}-${month}-${day}` };
}
