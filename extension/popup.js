import { templateControl } from "./profile-template-ui.js";
import {setupAnswers} from './profile-answers.js';
import {setupSavedJob} from './saved-job-ui.js';
import {setupVerification} from './verification-ui.js';
import {readView,saveView} from './popup-view.js';
import {sessionStatus} from './connection.js';
import {phoneParts, phoneCountries, displayPhone} from "./phone.js";
import {setupResume} from "./resume-ui.js";
import {fieldLabel,setupAutofill} from "./autofill.js";
import { applicationRequest, backendConnection, requireAccess, signIn, signOut, saveJob, searchApplications, googleConnections, googleConnectionAction } from "./backend.js";
import { readLinkedInPdf } from "./linkedin.js";
import { jobFromTab } from "./job.js";
import { deleteProfile, renameProfile, listProfiles, cachedProfiles, saveProfile, updateProfile } from "./store.js";

// Identify the personal build loaded when this panel opened.
const build=document.getElementById('personal-build');
build.textContent='v'+chrome.runtime.getManifest().version;
fetch(chrome.runtime.getURL('einer-personal-revision.txt'),{cache:'no-store'})
 .then(response=>response.ok?response.text():'').then(value=>{
  if(!/^[a-f0-9]{40}$/.test(value.trim()))return;
  build.textContent='v'+value.trim().slice(-6);
  build.title='Einer build '+value.trim();
 }).catch(()=>{});

const inPanel=!(await chrome.tabs.getCurrent());
if(inPanel)document.body.classList.add('einer-panel');
const panelWindow=(await chrome.windows.getCurrent()).id;
let panelConnection;
function announcePanel(){
  panelConnection?.postMessage({windowId:panelWindow,visible:!document.hidden});
}
function connectPanel(){
  panelConnection=chrome.runtime.connect({name:'einer-popup'});
  panelConnection.onDisconnect.addListener(()=>{
    panelConnection=null;
    if(chrome.runtime.id)setTimeout(connectPanel,250);
  });
  announcePanel();
}
if(inPanel)connectPanel();
document.addEventListener('visibilitychange',announcePanel);

const $ = id => document.getElementById(id);
const profileAnswers=setupAnswers($("answer-fields"));
const countryOptions = phoneCountries();
function showPhone(profile = {}) {
  const parts = phoneParts(profile);
  const blank = document.createElement("option"); blank.value = ""; blank.textContent = "Choose country code";
  $("phone-country").replaceChildren(blank, ...countryOptions.map(item => {
    const option = document.createElement("option"); option.value = item.country; option.textContent = `${item.name} (${item.code})`; return option;
  }));
  if (!parts.phoneCountry && parts.phoneCountryCode) {
    const option = document.createElement("option"); option.value = "code:" + parts.phoneCountryCode;
    option.textContent = parts.phoneCountryCode + " — choose country"; $("phone-country").append(option);
  }
  $("phone-country").value = parts.phoneCountry || (parts.phoneCountryCode ? "code:" + parts.phoneCountryCode : "");
  $("phone").value = parts.phone;
}
function phoneValues() {
  const value = $("phone-country").value;
  return phoneParts({phone:$("phone").value.trim(), phoneCountry:value.startsWith("code:") ? "" : value,
    phoneCountryCode:value.startsWith("code:") ? value.slice(5) : ""});
}
showPhone();
let activeTabId;
let attachmentKey;
let attachment;
let importVersion = 0;
let saving = false;
let importing = false;
let importedDetails = {};
const viewState=readView();
const expandedProfiles = new Set(viewState.expanded);
const restoredScroll=new Set();
let editingProfileId = null;
let authenticated = false;
let preview = false;
let statusSession = null;
let uiEpoch = 0;
let googleBusy = false;
let authCheck = false;
let historyVersion = 0;
let historyUrl = "";
let historyTimer;
const tabNames = ["application", "profile", "settings"];
const verificationUI = setupVerification({hasAccess:()=>authenticated,getTabId:()=>activeTabId});
const resumeUI = setupResume({hasAccess:()=>authenticated,getTabId:()=>activeTabId});
const savedJobUI = setupSavedJob({hasAccess:()=>authenticated,getTabId:()=>activeTabId,notify,onChanged:()=>void loadApplications(true)});
const formUI = setupAutofill({onApply:()=>showTab("application"),getTabId:()=>activeTabId, hasAccess:()=>authenticated, getAttachedProfile:()=>attachment,onScan:snapshots=>{void resumeUI.scan(snapshots);void verificationUI.scan(snapshots);},onRender:url=>{restoreScroll('application');void cacheApplicationFields(url);}});

function paintUsage(data) {
  const usd=value=>!Number.isFinite(value)?'Unavailable':value>0&&value<0.0001?'<$0.0001':
    value.toLocaleString('en-US',{style:'currency',currency:'USD',maximumFractionDigits:4});
  $('usage-model').textContent=data?(data.configured?'Key configured':'Key missing')+' · '+data.model:'Checking usage…';
  $('usage-totals').hidden=!data;
  $('usage-today').textContent=data?usd(data.today.estimatedUsd):'';
  $('usage-month').textContent=data?usd(data.month.estimatedUsd):'';
  const m=data?.month;
  $('usage-count').textContent=m?'Month · '+m.requests.toLocaleString()+' requests · '+(m.inputTokens+m.outputTokens).toLocaleString()+' tokens':'';
  $('usage-period').textContent=data?'All profiles · UTC'+(data.firstUsage?' · Since '+data.firstUsage:' · No usage yet'):'';
}
async function refreshUsage(){
  const epoch=uiEpoch, button=$('usage-refresh');
  if(!authenticated||button.disabled)return;
  button.disabled=true;
  try{
    const data=await applicationRequest('/openai/usage');
    if(epoch!==uiEpoch||!authenticated)return;
    paintUsage(data);
    await sessionStatus(statusSession,{usage:data}).catch(()=>{});
  }catch{
    if(epoch===uiEpoch){
      paintUsage(null);
      $('usage-model').textContent='Usage unavailable';
    }
  }finally{if(epoch===uiEpoch)button.disabled=false;}
}
$('usage-refresh').onclick=refreshUsage;

function lockWorkspace() {
  paintUsage(null);
  $('usage-refresh').disabled=false;
  uiEpoch++;
  preview = false;
  if (statusSession) void sessionStatus(statusSession,null).catch(()=>{});
  statusSession = null;
  googleBusy = false;
  for (const service of ["drive","gmail"]) {
    $("google-"+service+"-status").textContent = "Checking connection…";
    $("google-"+service+"-connect").disabled = true;
    $("google-"+service+"-disconnect").hidden = true;
  }
  $("google-feedback").hidden = true;
  setPendingAccess(false);
  restoredScroll.clear();formUI.reset();resumeUI.reset();verificationUI.reset();savedJobUI.reset();
  $("history-section").hidden = true;
  $("history-error").hidden = true;
  historyVersion++;
  historyUrl = "";
  $("application-results").replaceChildren();
  $("application-status").textContent = "Sign in to see application history.";
  $("application-period").textContent = "";
  resetEditor();
  authenticated = false;
  importVersion++;
  importedDetails = {};
  $("work-history").open = false;
  $("work-fields").replaceChildren();
  $("education-fields").replaceChildren();
  $("form").reset();
  setImporting(false);
  setExpanded(false);
  $("profiles").replaceChildren();
  $("file-info").textContent = "";
  document.querySelector(".attach-row").hidden = true;
  document.querySelector("nav").hidden = true;
  $("account-features").hidden = true;
  $("settings-heading").textContent = "Sign in to Einer";
  $("attach").hidden = true;
  showTab("settings",false);
}
window.addEventListener("astra-access-lost", () => {
  lockWorkspace();
  $("backend-form").hidden = false;
  $("backend-disconnect").hidden = true;
  $("backend-status").textContent = "Your session expired. Sign in again.";
  void backendConnection(null).catch(()=>{});
});

function notify(text = "") {
  $("notice").textContent = text;
  $("notice").hidden = !text;
}

function paintAttach(value) {
  attachment = value;
  for (const action of document.querySelectorAll(".profile-attach")) {
    const selected = value === action.dataset.profile;
    action.textContent = selected ? "Attached" : "Attach";
    action.setAttribute("aria-pressed", String(selected));
    action.disabled = !attachmentKey || !authenticated;
  }

}

async function captureJob() {
  const message=await saveJob(jobFromTab(await chrome.tabs.get(activeTabId)).jobLink);
  void savedJobUI.refresh();return message;
}

function paintPin(pinned) {
  $("pin").checked = pinned;
  $("pin-label").textContent = pinned ? "Unpin" : "Pin";
}

const pageOrigins = ["http://*/*", "https://*/*"];

$("pin").onchange = async () => {
  const pin = $("pin");
  const requested = pin.checked;
  pin.disabled = true;
  try {
    if (requested && !await chrome.permissions.request({ origins: pageOrigins })) {
      paintPin(false);
      notify("Allow website access to show the + button.");
      return;
    }
    const result = await chrome.runtime.sendMessage({ type: "set-page-pin", enabled: requested });
    if (!result?.ok) throw new Error();
    paintPin(requested);
    notify();
  } catch {
    paintPin((await chrome.storage.local.get("pagePinned")).pagePinned === true);
    notify("Could not update the website button.");
  } finally { pin.disabled = false; }
};

let tabRevision=0;
async function initTabControls() {
  const revision=++tabRevision;
  const [tab] = await chrome.tabs.query(inPanel?{active:true,windowId:panelWindow}:{active:true,currentWindow:true});
  if(revision!==tabRevision)return;
  if (!Number.isInteger(tab?.id)) throw new Error("No active tab.");
  activeTabId = tab.id;
  const {pagePinned}=await chrome.storage.local.get('pagePinned');
  if(revision!==tabRevision)return;
  paintPin(pagePinned===true);
  $("pin").disabled = false;
  attachmentKey = `attached:${tab.id}`;
  const key=attachmentKey;
  const saved=await chrome.storage.session.get(key);
  if(revision!==tabRevision)return;
  paintAttach(saved[key]);
  savedJobUI.setPending(!authenticated);
  if (authenticated) void loadApplications();
}


function persistView(){viewState.expanded=[...expandedProfiles];saveView(viewState);}
function restoreScroll(id) {
 if((!authenticated&&!preview)||$(id).hidden||restoredScroll.has(id))return;
 const target=$(id==='profile'?'list-area':id);
 requestAnimationFrame(()=>{
  if($(id).hidden)return;
  target.scrollTop=viewState.scroll[id]||0;restoredScroll.add(id);
 });
}
for(const id of tabNames) {
 const target=$(id==='profile'?'list-area':id);
 target.addEventListener('scroll',()=>{
  if((!authenticated&&!preview)||$(id).hidden||!restoredScroll.has(id))return;
  viewState.scroll[id]=target.scrollTop;persistView();
 },{passive:true});
}
async function initialTab() {
 if(viewState.tab)return viewState.tab;
 try {
  await tabReady;
  await chrome.scripting.executeScript({target:{tabId:activeTabId},files:['job-context.js']});
  const [result]=await chrome.scripting.executeScript({target:{tabId:activeTabId},func:()=>globalThis.einerJobContext?.()});
  return viewState.tab||(result?.result?.isJob?'application':'profile');
 }catch{return 'profile';}
}
function showTab(id,remember=true) {
  if (!authenticated && !preview && id !== "settings") return;
  for (const name of tabNames) {
    const selected = name === id;
    $(name).hidden = !selected;
    $(name + "-tab").setAttribute("aria-selected", String(selected));
    $(name + "-tab").tabIndex = selected ? 0 : -1;
  }
  if(remember&&(authenticated||preview)){viewState.tab=id;persistView();}
  if(id==='settings'||(id==='profile'&&($('profiles').childElementCount||!$('empty').hidden))||(id==='application'&&$('form-fields').childElementCount))restoreScroll(id);
  if(id==='settings'&&authenticated){void refreshUsage();void formUI.refresh();void resumeUI.refresh();}
  notify();
}
for (const id of tabNames) {
  $(id + "-tab").onclick = () => { showTab(id); if (id === "application") void loadApplications(); };
  $(id + "-tab").onkeydown = e => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    const next = e.key === "Home" ? tabNames[0] : e.key === "End" ? tabNames.at(-1) : tabNames[(tabNames.indexOf(id) + (e.key === "ArrowRight" ? 1 : tabNames.length - 1)) % tabNames.length];
    showTab(next);
    if (next === "application") void loadApplications();
    $(next + "-tab").focus();
  };
}

function paintHistory(data) {
  $("application-results").replaceChildren();
  $("history-error").hidden = true;
    $("history-section").hidden = !data.results?.length;
    $("application-status").textContent = data.results?.length
      ? `${data.company} · ${data.results.length} applied position${data.results.length===1?"":"s"}`
      : data.message || "No matching applied jobs found.";
    $("application-period").textContent = `Since ${data.since} · Based on Date added in Notion`;
    for (const result of data.results || []) {
      const card = document.createElement("article"); card.className = "application-card";
      const title = document.createElement("a"); title.textContent = result.position;
      const link = result.notionUrl || result.jobUrl;
      if (/^https?:\/\//i.test(link)) { title.href=link;title.target="_blank";title.rel="noopener noreferrer"; }
      const profile = document.createElement("p"); profile.textContent = `Profile: ${result.profile || "Not recorded"}`;
      const date = document.createElement("small"); date.textContent = `Added · ${result.date || "Date not recorded"}`;
      card.append(title,profile,date);$("application-results").append(card);
    }
}

async function cacheApplicationFields(url) {
  const config = statusSession;
  if (!authenticated || !config || !Number.isInteger(activeTabId)) return;
  const tab = await chrome.tabs.get(activeTabId).catch(()=>null);
  if (!tab?.url || tab.url !== url || !authenticated) return;
  const fields = [...$("form-fields").children].slice(0,250).map(card=>({
    label:card.querySelector('.form-field-name')?.textContent || '',
    value:card.querySelector('.field-value')?.textContent || '',
    status:card.querySelector('.field-state')?.textContent || '',
    success:Boolean(card.querySelector('.field-state.success')),
  }));
  const selected = $("fill-profile").selectedOptions[0];
  await sessionStatus(config,{application:{tabId:tab.id,url:tab.url,fields,profileId:selected?.value || '',profileName:selected?.textContent || ''}}).catch(()=>{});
}
async function restoreApplication(cache,epoch) {
  await tabReady;
  const tab = await chrome.tabs.get(activeTabId).catch(()=>null);
  if (!tab || epoch !== uiEpoch || !preview) return;
  const matches = value => value?.tabId === tab.id && value.url === tab.url;
  if (matches(cache.history)) {historyUrl=tab.url;paintHistory(cache.history.data);}
  if (matches(cache.application)) {
    const cached = cache.application;
    const option=document.createElement('option');option.value=cached.profileId;option.textContent=cached.profileName;
    $("fill-profile").replaceChildren(option);
    $("form-fields").replaceChildren(...cached.fields.map(field=>{
      const card=document.createElement('div');card.className='form-field';
      const heading=document.createElement('div');heading.className='form-field-heading';
      const label=fieldLabel(field.label);
      const state=document.createElement('span');state.className='field-state'+(field.success?' success':'');state.textContent=field.status==='Required'?'':field.status;state.title='Last known status; checking the current page';
      const value=document.createElement('p');value.className='field-value';value.textContent=field.value;
      heading.append(label,state);card.append(heading);if(field.value&&field.value!=='Complete on the job page')card.append(value);return card;
    }));
    $("apply").disabled=true;
    restoreScroll('application');
  }
}

async function loadApplications(refresh = false) {
  if (!authenticated || !Number.isInteger(activeTabId)) return;
  void formUI.refresh();void savedJobUI.refresh();
  const version = ++historyVersion;
  $("history-error").hidden = true;
  $("refresh-applications").disabled = true;
  try {
    const tab = await chrome.tabs.get(activeTabId);
    if (!/^https?:\/\//i.test(tab.url || "")) throw new Error("Open a job web page to check application history.");
    let context = {url:tab.url, company:"", companyUrl:"", isJob:false};
    try {
      await chrome.scripting.executeScript({target:{tabId:activeTabId},files:["job-context.js"]});
      const [result] = await chrome.scripting.executeScript({target:{tabId:activeTabId},func:()=>globalThis.einerJobContext?.()});
      if (result?.result?.url === tab.url) context = result.result;
    } catch { /* Exact saved URLs can still identify the company without page access. */ }
    if (version !== historyVersion || !authenticated) return;
    historyUrl = tab.url;
    const data = await searchApplications(context, refresh);
    if (version !== historyVersion || !authenticated) return;
    if ((await chrome.tabs.get(activeTabId)).url !== historyUrl) { void loadApplications(); return; }
    paintHistory(data);
    if (statusSession) void sessionStatus(statusSession,{history:{tabId:activeTabId,url:historyUrl,data}}).catch(()=>{});
  } catch (error) {
    if (version === historyVersion) {
      $("history-error").textContent = error.message || "Could not load application history. Reopen Application to retry.";
      $("history-error").hidden = false;
    }
  } finally { if (version === historyVersion) $("refresh-applications").disabled = false; }
}
$("refresh-applications").onclick = () => void loadApplications(true);
if(inPanel)chrome.tabs.onActivated.addListener(({tabId,windowId})=>{
  if(windowId!==panelWindow||tabId===activeTabId)return;
  clearTimeout(historyTimer);
  historyVersion++;
  activeTabId=tabId;
  attachmentKey=undefined;
  paintAttach(null);
  formUI.reset();resumeUI.reset();verificationUI.reset();savedJobUI.reset();
  $('history-section').hidden=true;
  $('history-error').hidden=true;
  $('application-results').replaceChildren();
  void initTabControls().catch(()=>notify('Tab controls are unavailable.'));
});
chrome.tabs.onUpdated.addListener((tabId, change) => {
  if (tabId !== activeTabId || !change.url || (!authenticated && !preview)) return;
  historyVersion++;
  formUI.reset();resumeUI.reset();verificationUI.reset();savedJobUI.reset();
  $("history-section").hidden = true;
  $("history-error").hidden = true;
  $("application-results").replaceChildren();
  $("application-status").textContent = "Job page changed. Checking history…";
  clearTimeout(historyTimer);
  historyTimer = setTimeout(() => void loadApplications(), 400);
});

async function refreshProfiles(cached = false) {
  const epoch = uiEpoch;
  const profiles = await (cached ? cachedProfiles() : listProfiles());
  if (epoch !== uiEpoch || (!authenticated && !(cached && preview))) return;
  const cards = profiles.map(profile => {
    const card = document.createElement("article");
    card.className = "profile-card";
    const title = document.createElement("h3");
    const name = profile.name || profile.linkedin?.fullName || profile.title;
    const rename = document.createElement("button");
    rename.className = "profile-name";
    rename.textContent = name;
    rename.title = "Rename " + name;
    title.append(rename);
    const location = document.createElement("p");
    location.textContent = name === profile.title ? profile.location : profile.title + " · " + profile.location;
    const action = document.createElement("button");
    action.className = "profile-attach";
    action.dataset.profile = profile.id;
    action.setAttribute("aria-label", "Attach " + name + " to this tab");
    action.onclick = async () => {
      if (!authenticated) return;
      const next = attachment === profile.id ? true : profile.id;
      try {
        await requireAccess();
        const message = next === profile.id ? await captureJob() : "";
        await chrome.storage.session.set({ [attachmentKey]: next });
        paintAttach(next);
        notify(message);
      } catch (error) { notify(error.message || "Could not update the attached profile."); }
    };
    const remove = document.createElement("button");
    remove.className = "profile-delete";
    remove.textContent = "×";
    remove.title = "Delete " + name;
    remove.setAttribute("aria-label", remove.title);
    remove.onclick = async () => {
      if (remove.textContent !== "Delete?") {
        remove.textContent = "Delete?";
        remove.setAttribute("aria-label", "Confirm deletion of " + name);
        return;
      }
      remove.disabled = true;
      try {
        const removed = await deleteProfile(profile.id);
        const states = await chrome.storage.session.get(null);
        const cleared = Object.fromEntries(Object.entries(states)
          .filter(([key, value]) => key.startsWith("attached:") && value === profile.id)
          .map(([key]) => [key, true]));
        if (Object.keys(cleared).length) await chrome.storage.session.set(cleared);
        if (attachment === profile.id) paintAttach(true);
        await refreshProfiles();
        $("add").focus();
        notify(removed?.sharedPdf ? "Profile removed. The PDF is still used by another profile." : removed?.localOnly ? "Profile removed. No linked server PDF was found." : "Profile removed. Its Drive PDF is marked [removed].");
      } catch (error) { notify(error.message || "Could not finish removing the profile."); remove.disabled = false; }
    };
    remove.onblur = () => { remove.textContent = "×"; remove.setAttribute("aria-label", remove.title); };
    const heading = document.createElement("div");
    heading.className = "profile-heading";
    const edit = document.createElement("button");
    edit.className = "profile-edit";
    edit.type = "button";
    edit.title = "Edit " + name;
    edit.setAttribute("aria-label", edit.title);
    edit.innerHTML = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m16 3 5 5-12 12-6 1 1-6Z M13 6l5 5"/></svg>';
    edit.onclick = () => {
      if (!authenticated || saving) return;
      resetEditor();
      editingProfileId = profile.id;
      importedDetails = structuredClone(profile);
      $("name").value = name;
      $("title").value = profile.title || "";
      $("location").value = profile.location || "";
      $("city").value = profile.city || "";
      $("address-line").value = profile.addressLine || "";
      $("postal-code").value = profile.postalCode || "";
      profileAnswers.load(profile);
      showPhone(profile);
      $("email").value = profile.email || "";
      $("linkedin-url").value = profile.linkedinUrl || "";
      $("github-url").value = profile.github || "";
      $("portfolio-url").value = profile.website || "";
      for (const entry of profile.workHistory || []) addRole(entry);
      for (const entry of profile.education || []) addEducation(entry);
      $("pdf-drop").hidden = true;
      $("linkedin-limit").hidden = true;
      $("save").textContent = "Save changes";
      setExpanded(true);
      $("add").innerHTML = '<span aria-hidden="true">−</span> Edit profile';
      $("name").focus();
    };
    heading.append(title, action, edit, remove);
    rename.onclick = () => {
      const editor = document.createElement("form");
      editor.className = "rename-form";
      const input = document.createElement("input");
      input.type = "text";
      input.maxLength = 120;
      input.required = true;
      input.setAttribute("aria-label", "New name");
      input.value = name;
      const save = document.createElement("button");
      save.textContent = "Save";
      const cancel = document.createElement("button");
      cancel.type = "button";
      cancel.textContent = "Cancel";
      cancel.onclick = () => { editor.replaceWith(heading); rename.focus(); };
      input.onkeydown = e => { if (e.key === "Escape") cancel.click(); };
      editor.onsubmit = async e => {
        e.preventDefault();
        const next = input.value.trim();
        if (!next) { input.focus(); return; }
        save.disabled = true;
        try {
          await renameProfile(profile.id, next);
          await refreshProfiles();
          document.querySelector(`[data-profile="${CSS.escape(profile.id)}"]`)?.focus();
        } catch { notify("Could not rename the profile."); save.disabled = false; }
      };
      editor.append(input, save, cancel);
      heading.replaceWith(editor);
      input.focus();
      input.select();
    };
    const nameLabel = document.createElement("div");
    nameLabel.className = "profile-name-label";
    nameLabel.textContent = "Name";
    card.append(nameLabel, heading, location);
    const details = document.createElement("dl");
    details.className = "profile-details";
    const detail = (label, value) => {
      const term = document.createElement("dt"), description = document.createElement("dd");
      term.textContent = label;
      description.textContent = value || "Not provided";
      details.append(term, description);
    };
    detail("City",profile.city);
    detail("Postal / ZIP code",profile.postalCode);
    detail("Street address",profile.addressLine);
    detail("Phone", displayPhone(profile));
    detail("Email", profile.email);
    detail("LinkedIn", profile.linkedinUrl);
    detail("GitHub", profile.github);
    detail("Portfolio", profile.website);
    const education = profile.education?.length ? profile.education : [{}];
    for (const entry of education) {
      detail("Education", entry.institution);
      detail("Discipline", entry.fieldOfStudy);
      detail("Degree", entry.degree);
      detail("GPA", entry.gpa);
    }
    const disclosure = document.createElement("details");
    disclosure.className = "profile-disclosure";
    disclosure.open = expandedProfiles.has(profile.id);
    const summary = document.createElement("summary");
    const updateDisclosure = () => {
      summary.textContent = disclosure.open ? "Hide details" : "Show details";
      if (disclosure.open) expandedProfiles.add(profile.id);
      else expandedProfiles.delete(profile.id);
      persistView();
    };
    updateDisclosure();
    disclosure.addEventListener("toggle", updateDisclosure);
    disclosure.append(summary, details);
    if (statusSession?.email) disclosure.append(templateControl(profile, statusSession));
    card.append(disclosure);
    return card;
  });
  $("profiles").replaceChildren(...cards);
  paintAttach(attachment);
  $("empty").hidden = profiles.length > 0;
  restoreScroll("profile");
}

function setExpanded(open) {
  $("composer").classList.toggle("open", open);
  $("add").setAttribute("aria-expanded", String(open));
  $("add").querySelector("span").textContent = open ? "−" : "+";
  $("form").hidden = !open;
  $("list-area").hidden = open;
  if (open) $("composer").scrollTop = 0;
}
function resetEditor() {
  profileAnswers.reset();
  showPhone();
  $("application-answers").open=false;
  editingProfileId = null;
  importedDetails = {};
  importVersion++;
  $("form").reset();
  $("work-history").open = false;
  $("work-fields").replaceChildren();
  $("education-fields").replaceChildren();
  $("file-info").textContent = "";
  $("pdf-drop").hidden = false;
  $("linkedin-limit").hidden = false;
  $("save").textContent = "Save profile";
  $("add").innerHTML = '<span aria-hidden="true">+</span> Add profile';
}
function cancelEditor() {
  if (saving) return;
  resetEditor();
  setImporting(false);
  setExpanded(false);
  $("add").focus();
}
$("cancel-profile").onclick = cancelEditor;
$("add").onclick = () => {
  if (!authenticated || saving) return;
  if (!$("form").hidden) cancelEditor();
  else { resetEditor(); profileAnswers.load(); setExpanded(true); }
};

function addRole(entry = {}) {
  const group = document.createElement("fieldset");
  group.className = "education-entry";
  const legend = document.createElement("legend");
  legend.textContent = [entry.title, entry.company].filter(Boolean).join(" · ") || "New role";
  group.append(legend);
  // Keep imported context on its own row, including after other roles are removed.
  group.entry = {location: entry.location || "", description: entry.description || ""};
  const period = document.createElement("div");
  period.className = "role-period";
  for (const [key, label] of [["company", "Company"], ["title", "Position title"],
      ["startDate", "From"], ["endDate", "To"]]) {
    const wrapper = document.createElement("label");
    wrapper.className = "field";
    wrapper.textContent = label;
    const input = document.createElement("input");
    input.type = "text";
    input.dataset.roleField = key;
    input.value = entry[key] || "";
    if (key === "endDate") input.placeholder = "Present or date";
    wrapper.append(input);
    (key.endsWith("Date") ? period : group).append(wrapper);
  }
  group.append(period);
  const remove = document.createElement("button");
  remove.type = "button";
  remove.textContent = "Remove role";
  remove.onclick = () => group.remove();
  group.append(remove);
  $("work-fields").append(group);
}
$("add-role").onclick = () => { if (authenticated && !importing && !saving) addRole(); };
function roleValues() {
  return Array.from($("work-fields").children, group => {
    const entry = {...group.entry};
    for (const input of group.querySelectorAll("[data-role-field]")) entry[input.dataset.roleField] = input.value.trim();
    return entry;
  }).filter(entry => Object.values(entry).some(Boolean));
}

function addEducation(entry = {}) {
  const group = document.createElement("fieldset");
  group.className = "education-entry";
  group.entry = entry;
  const legend = document.createElement("legend");
  legend.textContent = "Education";
  group.append(legend);
  for (const [key, label] of [["institution", "School / university"], ["fieldOfStudy", "Discipline"], ["degree", "Degree"], ["gpa", "GPA"]]) {
    const wrapper = document.createElement("label");
    wrapper.className = "field";
    wrapper.textContent = label;
    const input = document.createElement("input");
    input.type = "text";
    input.maxLength = key === "gpa" ? 80 : 300;
    input.dataset.education = key;
    input.value = entry[key] || "";
    wrapper.append(input);
    group.append(wrapper);
  }
  const remove = document.createElement("button");
  remove.type = "button";
  remove.textContent = "Remove education";
  remove.onclick = () => group.remove();
  group.append(remove);
  $("education-fields").append(group);
}
$("add-education").onclick = () => { if (authenticated && !importing && !saving) addEducation(); };
function educationValues() {
  return Array.from($("education-fields").children, group => {
    const entry = {institution: "", degree: "", fieldOfStudy: "", gpa: "", startDate: "", endDate: "", description: "", ...group.entry};
    for (const input of group.querySelectorAll("input")) entry[input.dataset.education] = input.value.trim();
    return entry;
  }).filter(entry => Object.values(entry).some(Boolean));
}

function setImporting(busy) {
  importing = busy;
  $("form").setAttribute("aria-busy", String(busy));
  for (const field of $("form").querySelectorAll("input, textarea, select, button")) field.disabled = busy;
}

$("pdf-drop").onclick = () => $("linkedin-export").click();
for (const type of ["dragenter", "dragover", "dragleave", "drop"]) {
  $("pdf-drop").addEventListener(type, event => {
    event.preventDefault();
    const over = type === "dragenter" || type === "dragover";
    $("pdf-drop").classList.toggle("dragging", over && !importing && !saving);
    if (type !== "drop" || importing || saving) return;
    const files = event.dataTransfer?.files;
    if (files?.length !== 1) {
      $("file-info").textContent = "Choose one LinkedIn profile PDF at a time.";
      return;
    }
    importProfile(files[0]);
  });
}
// Prevent dropped files outside the box from navigating away from the popup.
document.addEventListener("dragover", event => event.preventDefault());
document.addEventListener("drop", event => event.preventDefault());
$("linkedin-export").onchange = event => {
  const file = event.target.files[0];
  event.target.value = "";
  importProfile(file);
};

async function importProfile(file) {
  if (!authenticated || editingProfileId || !file || saving || importing) return;
  setImporting(true);
  const version = ++importVersion;
  importedDetails = {};
  $("save").disabled = true;
  for (const field of ["name", "title", "location", "city", "address-line", "postal-code", "phone", "email", "linkedin-url", "github-url", "portfolio-url"]) $(field).value = "";
  $("work-history").open = false;
  $("work-fields").replaceChildren();
  $("education-fields").replaceChildren();
  $("file-info").textContent = "Reading LinkedIn profile…";
  try {
    const details = await readLinkedInPdf(file);
    const {fullName, title, location} = details;
    if (version !== importVersion) return;
    importedDetails = details;
    $("name").value = fullName.slice(0,120);
    $("title").value = title.slice(0, $("title").maxLength);
    $("location").value = location.slice(0,120);
    showPhone(details);
    $("email").value = (details.email || "").slice(0,254);
    $("linkedin-url").value = (details.linkedinUrl || "").slice(0,2048);
    for (const entry of details.workHistory || []) addRole(entry);
    for (const entry of details.education || []) addEducation(entry);
    $("file-info").textContent = "Review the imported fields and complete any missing details.";
  } catch (error) {
    if (version === importVersion) $("file-info").textContent = error.message;
  } finally { if (version === importVersion) setImporting(false); }
}

$("form").onsubmit = async e => {
  e.preventDefault();
  if (!authenticated || $("save").disabled || saving) return;
  const title = $("title").value.trim();
  const location = $("location").value.trim();
  if (!title || !location) { notify("Enter a headline and location."); return; }
  const name = $("name").value.trim();
  if (!name) { notify("Enter a name."); return; }
  const details = {...importedDetails, city:$("city").value.trim(), addressLine:$("address-line").value.trim(), postalCode:$("postal-code").value.trim(), ...phoneValues(), email: $("email").value.trim(), linkedinUrl: $("linkedin-url").value.trim(), github: $("github-url").value.trim(), website: $("portfolio-url").value.trim(), workHistory: roleValues(), education: educationValues()};
  saving = true;
  setImporting(true);
  $("add").disabled = true;
  try {
    details.applicationAnswers = await profileAnswers.read();
    if (editingProfileId) await updateProfile(editingProfileId, title, location, name, details);
    else await saveProfile(title, location, name, details);
    resetEditor();
    $("form").reset();
    importedDetails = {};
    $("file-info").textContent = "";
    setExpanded(false);
    $("add").focus();
    notify();
    await refreshProfiles();
  } catch (error) { notify(error.message || "Could not save or display this profile. Check browser storage."); }
  finally { saving = false; setImporting(false); $("add").disabled = false; }
};

const tabReady=initTabControls().catch(() => notify("Tab controls are unavailable."));

function setPendingAccess(pending) {
  document.querySelector("main").setAttribute("aria-busy",String(pending));
  for (const id of ["account-features","composer","profiles","application"]) $(id).inert = pending;
  savedJobUI.setPending(pending);
  if(pending)$("apply").disabled=true;
}
function showWorkspace(identity) {
  document.querySelector(".attach-row").hidden = false;
  $("attach").hidden = false;
  document.querySelector("nav").hidden = false;
  $("account-features").hidden = false;
  $("settings-heading").textContent = "Settings";
  $("backend-status").textContent = `Signed in as ${identity.email}.`;
}
async function showBackend() {
  if (authCheck) return;
  authCheck = true;
  const epoch = uiEpoch;
  try {
    const config = await backendConnection();
    if (epoch !== uiEpoch) return;
    $("backend-form").hidden = Boolean(config);
    $("backend-disconnect").hidden = !config;
    if (!config) {
      lockWorkspace();
      $("backend-status").textContent = "Sign in with your Astra administrator account. Pin/Unpin is available without signing in.";
      return;
    }
    statusSession = config;
    if (!authenticated && !preview) {
      const cache = await sessionStatus(config).catch(()=>null);
      if (epoch !== uiEpoch) return;
      if (cache?.identity?.email) {
        preview = true;
        showWorkspace(cache.identity);
        if (cache.usage) paintUsage(cache.usage);
        if (cache.google) paintGoogleConnections(cache.google);
        setPendingAccess(true);
        showTab(viewState.tab || "profile",false);
        document.body.removeAttribute("data-starting");
        void refreshProfiles(true);
        void restoreApplication(cache,epoch);
      }
    }
    try {
      const identity = await requireAccess();
      if (epoch !== uiEpoch) return;
      const newlySignedIn = !authenticated;
      const hadPreview = preview;
      authenticated = true;
      preview = false;
      showWorkspace(identity);
      setPendingAccess(false);
      await sessionStatus(config,{identity:{email:identity.email}}).catch(()=>{});
      void refreshGoogleConnections();void resumeUI.refresh();void savedJobUI.refresh();
      if (newlySignedIn) {
        if (!hadPreview) showTab(await initialTab());
        else if (!$("settings").hidden) void refreshUsage();
        document.body.removeAttribute('data-starting');
        await refreshProfiles();void loadApplications();
      }
    } catch (error) {
      if (epoch !== uiEpoch) return;
      if ((await backendConnection())?.token !== config.token) {setTimeout(()=>void showBackend(),0);return;}
      if (error.status === 401 || error.status === 403) {
        lockWorkspace();
        await backendConnection(null);
        $("backend-form").hidden = false;
        $("backend-disconnect").hidden = true;
        $("backend-status").textContent = error.message;
      } else if (preview || authenticated) {
        authenticated = false; preview = true;
        setPendingAccess(true);
        notify("Could not refresh. Showing saved status.");
      } else {
        lockWorkspace();
        $("backend-status").textContent = error.message;
      }
    }
  } finally { authCheck = false;document.body.removeAttribute("data-starting"); }
}
$("backend-form").onsubmit = async event => {
  event.preventDefault();
  const button = event.target.querySelector("button");
  if (button.disabled) return;
  button.disabled = true;
  $("backend-status").textContent = "Signing in…";
  try {
    await signIn($("login-email").value.trim(), $("login-password").value);
    $("backend-form").reset();
    await showBackend();
  } catch (error) { $("backend-status").textContent = error.message; }
  finally { $("login-password").value = ""; button.disabled = false; }
};
$("backend-disconnect").onclick = async () => {
  lockWorkspace();
  $("backend-disconnect").disabled = true;
  try {
    await signOut();
    $("backend-form").hidden = false;
    $("backend-disconnect").hidden = true;
    $("backend-status").textContent = "Sign in with your Astra administrator account.";
    await showBackend();
  }
  catch (error) { $("backend-status").textContent = error.message; }
  finally { $("backend-disconnect").disabled = false; }
};
showBackend().catch(() => notify("Could not load Astra sign-in settings."));

setInterval(() => showBackend().catch(() => lockWorkspace()), 30000);

function paintGoogleConnections(state) {
    for (const service of ["drive", "gmail"]) {
      const account = state[service];
      $("google-" + service + "-status").textContent = account.connected ? account.email : account.pending ? "Waiting for Google authorization…" : "Not connected";
      const connect = $("google-" + service + "-connect");
      connect.textContent = account.connected ? "Reconnect" : service === "drive" ? "Connect Google Drive" : "Connect Gmail";
      connect.disabled = !state.configured;
      $("google-" + service + "-disconnect").hidden = !account.connected && !account.pending;
    }
    if (!state.configured) {
      $("google-feedback").hidden = false;
      $("google-feedback").textContent = "Google authentication needs server configuration.";
    }
 }
async function refreshGoogleConnections() {
  if (!authenticated || googleBusy) return;
  googleBusy = true;
  const epoch = uiEpoch;
  const config = statusSession;
  try {
    const state = await googleConnections();
    if (!authenticated || epoch !== uiEpoch) return;
    paintGoogleConnections(state);
    if (config) await sessionStatus(config,{google:state}).catch(()=>{});
  } catch (error) {
    if (epoch !== uiEpoch || !authenticated) return;
    $("google-feedback").hidden = false;
    $("google-feedback").textContent = error.message;
  } finally { if (epoch === uiEpoch) googleBusy = false; }
}
for (const service of ["drive", "gmail"]) {
  for (const action of ["connect", "disconnect"]) {
    $("google-" + service + "-" + action).onclick = async () => {
      if (googleBusy || !authenticated) return;
      googleBusy = true;
      const actionEpoch = uiEpoch;
      const buttons = document.querySelectorAll(".google-actions button");
      buttons.forEach(button => button.disabled = true);
      $("google-feedback").hidden = false;
      $("google-feedback").textContent = action === "connect" ? "Opening Google…" : "Disconnecting…";
      try {
        await googleConnectionAction(service, action);
        if (actionEpoch !== uiEpoch) return;
        $("google-feedback").textContent = action === "connect" ? "Choose your Google account, then return here." : "Disconnected from this Chrome profile. Drive files are retained.";
      } catch (error) { if (actionEpoch === uiEpoch) $("google-feedback").textContent = error.message; }
      finally {
        if (actionEpoch !== uiEpoch) return;
        googleBusy = false;
        buttons.forEach(button => button.disabled = false);
        await refreshGoogleConnections();
      }
    };
  }
}
window.addEventListener("focus", () => { if (authenticated) void refreshGoogleConnections(); });
setInterval(() => { if (authenticated && document.querySelector('#settings-tab[aria-selected="true"]')) void refreshGoogleConnections(); }, 5000);

async function refreshJobPageAccess(){
 const allowed=await chrome.permissions.contains({origins:pageOrigins});
 $('enable-job-pages').hidden=allowed;
 $('job-page-access-status').textContent=allowed?'Job-page access enabled.':'Allow Einer to read application fields as you switch tabs.';
}
$('enable-job-pages').onclick=async()=>{
 try{await chrome.permissions.request({origins:pageOrigins});await refreshJobPageAccess();}
 catch{notify('Could not enable job-page access. Try again.');}
};
void refreshJobPageAccess();
chrome.permissions.onAdded.addListener(()=>void refreshJobPageAccess());
chrome.permissions.onRemoved.addListener(()=>void refreshJobPageAccess());
