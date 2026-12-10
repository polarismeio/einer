import { saveJob } from "./backend.js";
import { connection } from "./connection.js";

chrome.tabs.onRemoved.addListener(tabId => {
  chrome.storage.session.remove(`attached:${tabId}`);
});

const origins = ["http://*/*", "https://*/*"];
const launcherId = "einer-launcher";

const popupPorts = new Set();
async function updateLauncherVisibility() {
  const tabs = await chrome.tabs.query({ url: origins });
  await Promise.allSettled(tabs.map(tab => chrome.tabs.sendMessage(tab.id, {
    type: "einer-popup-visibility", open: popupPorts.size > 0,
  })));
}
chrome.runtime.onConnect.addListener(port => {
  if (port.name !== "einer-popup" || port.sender?.url !== chrome.runtime.getURL("popup.html")) return;
  popupPorts.add(port);
  void updateLauncherVisibility();
  port.onDisconnect.addListener(() => {
    popupPorts.delete(port);
    void updateLauncherVisibility();
  });
});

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
  if (message?.type === "einer-popup-state") {
    reply({ open: popupPorts.size > 0 });
    return;
  }
  if (message?.type === "set-page-pin" && sender.url === chrome.runtime.getURL("popup.html")) {
    setPagePin(message.enabled === true).then(() => reply({ ok: true }), () => reply({ ok: false }));
    return true;
  }
  if (message?.type === "save-notion-job" && sender.frameId === 0 && sender.tab?.active) {
    saveJob(sender.url).then(text => reply({ ok: true, text }), err => reply({ ok: false, text: err.message }));
    return true;
  }
});

async function restorePagePin() {
  if ((await chrome.storage.local.get("pagePinned")).pagePinned) {
    await setPagePin(await chrome.permissions.contains({ origins }));
  }
}
chrome.runtime.onInstalled.addListener(() => {
  connection(null, "notion").catch(() => {});
  return restorePagePin();
});
chrome.runtime.onStartup.addListener(restorePagePin);
