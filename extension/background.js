import './workday-worker.js';
import './tailoring-worker.js';
import './verification-worker.js';
import './browser-input.js';
import './resume-worker.js';
import { saveJob, searchApplications, notionJob } from "./backend.js";
import { connection } from "./connection.js";

// Upgrade existing installations without leaving a job-page popup trigger.
async function configurePanel(){
  await chrome.sidePanel.setPanelBehavior({openPanelOnActionClick:true});
  const ids=['einer-auto-open'];
  if((await chrome.scripting.getRegisteredContentScripts({ids})).length)
    await chrome.scripting.unregisterContentScripts({ids});
}
void configurePanel();

chrome.tabs.onRemoved.addListener(tabId => {
  chrome.storage.session.remove([`workday:${tabId}`, `attached:${tabId}`, `fill-profile:${tabId}`, `input-result:${tabId}`]);
});

const origins = ["http://*/*", "https://*/*"];
const launcherId = "einer-launcher";

const panelWindows = new Map();
const panelVisible = windowId => [...panelWindows.values()].includes(windowId);
async function updateLauncherVisibility() {
  const tabs = await chrome.tabs.query({ url: origins });
  await Promise.allSettled(tabs.map(tab => chrome.tabs.sendMessage(tab.id, {
    type: "einer-popup-visibility", open: panelVisible(tab.windowId),
  })));
}
chrome.runtime.onConnect.addListener(port => {
  if (port.name !== "einer-popup" || port.sender?.url !== chrome.runtime.getURL("popup.html")) return;
  port.onMessage.addListener(({windowId,visible})=>{
    if(!Number.isInteger(windowId))return;
    if(visible)panelWindows.set(port,windowId);
    else panelWindows.delete(port);
    void updateLauncherVisibility();
  });
  port.onDisconnect.addListener(() => {
    panelWindows.delete(port);
    void updateLauncherVisibility();
  });
});

async function setPagePin(enabled) {
  const registered = await chrome.scripting.getRegisteredContentScripts({ ids: [launcherId] });
  if (enabled && !registered.length) {
    await chrome.scripting.registerContentScripts([{
      id: launcherId, matches: origins, js: ["job-context.js", "launcher.js"], runAt: "document_idle"
    }]);
  } else if (enabled && registered.length) {
    await chrome.scripting.updateContentScripts([{id: launcherId, js: ["job-context.js", "launcher.js"]}]);
  } else if (!enabled && registered.length) {
    await chrome.scripting.unregisterContentScripts({ ids: [launcherId] });
  }
  await chrome.storage.local.set({ pagePinned: enabled });
  const tabs = await chrome.tabs.query({ url: origins });
  // Some matching tabs may be restricted, discarded or closed during the update.
  await Promise.allSettled(tabs.map(tab => chrome.scripting.executeScript(enabled
    ? { target: { tabId: tab.id }, files: ["job-context.js", "launcher.js"] }
    : { target: { tabId: tab.id }, func: () => { globalThis.einerLauncherCleanup?.(); document.getElementById("einer-page-launcher-" + chrome.runtime.id)?.remove(); } }
  )));
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (message?.type === "astra-session-changed" && sender.url === chrome.runtime.getURL("popup.html")) {
    chrome.tabs.query({url: origins}).then(tabs => Promise.allSettled(tabs.map(tab =>
      chrome.tabs.sendMessage(tab.id, {type: "einer-history-reset"})))).catch(() => {});
    reply({ok:true});
    return;
  }
  if (message?.type === "einer-application-history" && sender.frameId === 0 && sender.tab?.active) {
    chrome.tabs.get(sender.tab.id).then(tab => {
      if (!/^https?:\/\//i.test(tab.url || "") || tab.url !== message.context?.url) throw new Error("The job page changed. Refresh history.");
      return searchApplications({url:tab.url, company:String(message.context?.company || "").slice(0,200), companyUrl:String(message.context?.companyUrl || "").slice(0,2000)});
    }).then(data => reply({ok:true,data}), error => reply({ok:false,text:error.message}));
    return true;
  }
  if (message?.type === "einer-popup-state") {
    reply({ open: panelVisible(sender.tab?.windowId) });
    return;
  }
  if (message?.type === "set-page-pin" && sender.url === chrome.runtime.getURL("popup.html")) {
    setPagePin(message.enabled === true).then(() => reply({ ok: true }), () => reply({ ok: false }));
    return true;
  }
  if(message?.type==='einer-notion-job'&&sender.frameId===0&&sender.tab?.id) {
    async function handle(){
      if(!['status','add','remove'].includes(message.action))throw Error('Invalid job action.');
      const tab=await chrome.tabs.get(sender.tab.id);
      if(!/^https?:\/\//i.test(tab.url||'')||tab.url!==message.url||(message.action!=='status'&&!tab.active))throw Error('The page changed. Return to the job page and retry.');
      const data=await notionJob(message.action,tab.url);
      if(message.action!=='status'){
        const tabs=await chrome.tabs.query({});
        await Promise.allSettled(tabs.filter(t=>t.url===tab.url&&t.id!==tab.id).map(t=>chrome.tabs.sendMessage(t.id,{type:'einer-job-changed',url:tab.url})));
      }
      return data;
    }
    handle().then(data=>reply({ok:true,data}),error=>reply({ok:false,text:error.message}));return true;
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
