import { connection, bangkokDate, writeJob } from "./notion.js";

const pending = new Map();
chrome.tabs.onRemoved.addListener(tabId => {
  chrome.storage.session.remove(`attached:${tabId}`);
});

const origins = ["http://*/*", "https://*/*"];
const launcherId = "einer-launcher";

async function setPagePin(enabled) {
  const registered = await chrome.scripting.getRegisteredContentScripts({ ids: [launcherId] });
  if (enabled && !registered.length) {
    await chrome.scripting.registerContentScripts([{
      id: launcherId, matches: origins, js: ["launcher.js"], runAt: "document_idle"
    }]);
  } else if (!enabled && registered.length) {
    await chrome.scripting.unregisterContentScripts({ ids: [launcherId] });
  }
  await chrome.storage.local.set({ pagePinned: enabled });
  const tabs = await chrome.tabs.query({ url: origins });
  // Some matching tabs may be restricted, discarded or closed during the update.
  await Promise.allSettled(tabs.map(tab => chrome.scripting.executeScript(enabled
    ? { target: { tabId: tab.id }, files: ["launcher.js"] }
    : { target: { tabId: tab.id }, func: () => document.getElementById("einer-page-launcher-" + chrome.runtime.id)?.remove() }
  )));
  if (!enabled) await chrome.permissions.remove({ origins });
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (message?.type === "set-page-pin" && sender.url === chrome.runtime.getURL("popup.html")) {
    setPagePin(message.enabled === true).then(() => reply({ ok: true }), () => reply({ ok: false }));
    return true;
  }
  if (message?.type === "save-notion-job" && sender.frameId === 0 && sender.tab?.active) {
    const url = sender.url;
    const date = bangkokDate(new Date());
    const key = date + " " + url;
    if (!pending.has(key)) {
      const capture = async () => {
        const config = await connection();
        if (!config) throw new Error("Connect Notion in Einer Settings first.");
        return writeJob(config, url, date);
      };
      pending.set(key, capture().finally(() => pending.delete(key)));
    }
    pending.get(key).then(text => reply({ ok: true, text }), err => reply({ ok: false, text: err.message }));
    return true;
  }
});

async function restorePagePin() {
  if ((await chrome.storage.local.get("pagePinned")).pagePinned) {
    await setPagePin(await chrome.permissions.contains({ origins }));
  }
}
chrome.runtime.onInstalled.addListener(restorePagePin);
chrome.runtime.onStartup.addListener(restorePagePin);
