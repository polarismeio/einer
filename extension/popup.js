import { backendConnection, checkBackend } from "./backend.js";
import { readLinkedInFiles } from "./linkedin.js";
import { connectNotion, connection } from "./notion.js";
import { jobFromTab } from "./job.js";
import { rememberJob, deleteProfile, renameProfile, listProfiles, saveProfile } from "./store.js";
import { fileType, profileSuggestions } from "./import.js";

const $ = id => document.getElementById(id);
let activeTabId;
let attachmentKey;
let attachment;
let chosenFile = null;
let importVersion = 0;
let suggested = {};
let saving = false;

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
    action.disabled = !attachmentKey;
  }
  const button = $("attach");
  button.setAttribute("aria-pressed", String(Boolean(value)));
  button.setAttribute("aria-label", value ? "Remove Einer from this tab" : "Attach Einer to this tab");
  button.querySelector("b").textContent = value ? "Remove" : "Attach";
  button.querySelector("span").textContent = value ? "−" : "+";
}

async function captureJob() {
  await rememberJob(jobFromTab(await chrome.tabs.get(activeTabId)));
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

async function initTabControls() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!Number.isInteger(tab?.id)) throw new Error("No active tab.");
  activeTabId = tab.id;
  paintPin((await chrome.storage.local.get("pagePinned")).pagePinned === true);
  $("pin").disabled = false;
  attachmentKey = `attached:${tab.id}`;
  paintAttach((await chrome.storage.session.get(attachmentKey))[attachmentKey]);
  $("attach").disabled = false;
}

$("attach").onclick = async () => {
  const button = $("attach");
  button.disabled = true;
  try {
    const attached = button.getAttribute("aria-pressed") === "true";
    if (attached) await chrome.storage.session.remove(attachmentKey);
    else {
      await captureJob();
      await chrome.storage.session.set({ [attachmentKey]: true });
    }
    paintAttach(!attached);
    notify();
  } catch (error) { notify(error.message || "Could not update the tab attachment."); }
  finally { button.disabled = false; }
};

function showTab(id) {
  for (const name of ["profile", "settings"]) {
    const selected = name === id;
    $(name).hidden = !selected;
    $(name + "-tab").setAttribute("aria-selected", String(selected));
    $(name + "-tab").tabIndex = selected ? 0 : -1;
  }
  notify();
}
for (const id of ["profile", "settings"]) {
  $(id + "-tab").onclick = () => showTab(id);
  $(id + "-tab").onkeydown = e => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    const next = e.key === "Home" ? "profile" : e.key === "End" ? "settings" : id === "profile" ? "settings" : "profile";
    showTab(next);
    $(next + "-tab").focus();
  };
}

async function refreshProfiles() {
  const profiles = await listProfiles();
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
      const next = attachment === profile.id ? true : profile.id;
      try {
        if (next === profile.id) await captureJob();
        await chrome.storage.session.set({ [attachmentKey]: next });
        paintAttach(next);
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
        await deleteProfile(profile.id);
        const states = await chrome.storage.session.get(null);
        const cleared = Object.fromEntries(Object.entries(states)
          .filter(([key, value]) => key.startsWith("attached:") && value === profile.id)
          .map(([key]) => [key, true]));
        if (Object.keys(cleared).length) await chrome.storage.session.set(cleared);
        if (attachment === profile.id) paintAttach(true);
        await refreshProfiles();
        $("add").focus();
      } catch { notify("Could not finish removing the profile."); remove.disabled = false; }
    };
    remove.onblur = () => { remove.textContent = "×"; remove.setAttribute("aria-label", remove.title); };
    const heading = document.createElement("div");
    heading.className = "profile-heading";
    heading.append(title, action, remove);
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
    return card;
  });
  $("profiles").replaceChildren(...cards);
  paintAttach(attachment);
  $("empty").hidden = profiles.length > 0;
}

function setExpanded(open) {
  $("composer").classList.toggle("open", open);
  $("add").setAttribute("aria-expanded", String(open));
  $("add").querySelector("span").textContent = open ? "−" : "+";
  $("form").hidden = !open;
  $("list-area").hidden = open;
  if (open) $("composer").scrollTop = 0;
}
$("add").onclick = () => setExpanded($("form").hidden);

function syncSource() {
  const linkedin = $("use-linkedin").checked;
  $("linkedin-fields").hidden = !linkedin;
  $("name").required = linkedin;
  $("drop").hidden = linkedin;
  $("file-info").textContent = "";
  $("save").disabled = false;
  importVersion++;
  chosenFile = null;
  suggested = {};
}

$("profile-source").onchange = () => {
  syncSource();
  for (const field of ["title", "location", "name", "linkedin-export"]) $(field).value = "";
  notify();
};

$("linkedin-export").onchange = async event => {
  const files = [...event.target.files];
  if (!files.length) return;
  event.target.value = "";
  const version = ++importVersion;
  $("save").disabled = true;
  for (const field of ["name", "title", "location"]) $(field).value = "";
  $("file-info").textContent = "Reading LinkedIn profile…";
  try {
    const {fullName, title, location} = await readLinkedInFiles(files);
    if (version !== importVersion) return;
    $("name").value = fullName.slice(0,120);
    $("title").value = title.slice(0, $("title").maxLength);
    $("location").value = location.slice(0,120);
    $("file-info").textContent = "Review the imported fields and complete any missing details.";
  } catch (error) {
    if (version === importVersion) $("file-info").textContent = error.message;
  } finally { if (version === importVersion) $("save").disabled = false; }
};

async function importFile(file) {
  if (!file || saving) return;
  let type;
  try { type = fileType(file); }
  catch (e) { notify(e.message); return; }
  const version = ++importVersion;
  // Preserve manual edits when replacing a previously imported résumé.
  for (const key of ["title", "location"]) {
    if ($(key).value === suggested[key]) $(key).value = "";
  }
  suggested = {};
  chosenFile = file;
  $("file-info").textContent = file.name;
  notify();
  if (!$("prefill").checked) return;
  $("save").disabled = true;
  let fields = {};
  let status = "Review the fields below.";
  try { fields = await profileSuggestions(file, type); }
  catch { status = "Text unavailable. Enter the details below."; }
  if (version !== importVersion) return;
  fields.title ||= file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();
  for (const key of ["title", "location"]) {
    if (!$(key).value.trim() && fields[key]) {
      suggested[key] = fields[key].slice(0, $(key).maxLength);
      $(key).value = suggested[key];
    }
  }
  $("file-info").textContent = file.name + " · " + status;
  $("save").disabled = false;
}

$("resume").onchange = e => {
  importFile(e.target.files[0]);
  e.target.value = "";
};
for (const name of ["dragenter", "dragover"]) {
  $("drop").addEventListener(name, e => { e.preventDefault(); $("drop").classList.add("over"); });
}
$("drop").ondragleave = () => $("drop").classList.remove("over");
$("drop").ondrop = e => {
  e.preventDefault();
  $("drop").classList.remove("over");
  importFile(e.dataTransfer.files[0]);
};

$("form").onsubmit = async e => {
  e.preventDefault();
  if ($("save").disabled || saving) return;
  const title = $("title").value.trim();
  const location = $("location").value.trim();
  if (!title || !location) { notify("Enter a headline and location."); return; }
  const name = $("name").value.trim();
  if ($("use-linkedin").checked && !name) { notify("Enter a name."); return; }
  saving = true;
  $("save").disabled = true;
  try {
    await saveProfile(title, location, chosenFile, name || title);
    $("form").reset();
    syncSource();
    $("file-info").textContent = "";
    chosenFile = null;
    suggested = {};
    setExpanded(false);
    $("add").focus();
    notify();
    await refreshProfiles();
  } catch { notify("Could not save or display this profile. Check browser storage."); }
  finally { saving = false; $("save").disabled = false; }
};

$("prefill").onchange = async () => {
  const enabled = $("prefill").checked;
  if (!enabled && !$("use-linkedin").checked) { importVersion++; if (!saving) $("save").disabled = false; }
  try { await chrome.storage.local.set({ prefill: enabled }); }
  catch { $("prefill").checked = !enabled; notify("Could not save this setting."); }
};

initTabControls().catch(() => notify("Tab controls are unavailable."));
refreshProfiles().catch(() => notify("Could not open profile storage."));
chrome.storage.local.get({ prefill: true }).then(({ prefill }) => {
  $("prefill").checked = prefill;
}).catch(() => notify("Could not load settings."));


async function showNotion() {
  const config = await connection();
  $("notion-status").textContent = config ? "Connected to " + config.name : "Connect your database to save links from the floating +.";
  $("notion-form").hidden = Boolean(config);
  $("notion-disconnect").hidden = !config;
}
$("notion-form").onsubmit = async event => {
  event.preventDefault();
  const submit = event.submitter;
  submit.disabled = true;
  try {
    await connectNotion($("notion-url").value.trim(), $("notion-token").value.trim());
    $("notion-form").reset();
    await showNotion();
  } catch (err) { $("notion-status").textContent = err.message; }
  finally { submit.disabled = false; }
};
$("notion-disconnect").onclick = async () => {
  try { await connection(null); await showNotion(); }
  catch { notify("Could not disconnect Notion."); }
};
showNotion().catch(() => notify("Could not load the Notion connection."));

async function showBackend() {
  const config = await backendConnection();
  $("backend-status").textContent = config
    ? "Your server stores PDF uploads and uses OpenAI to extract profile fields from the first page when configured."
    : "PDFs are processed locally. Connect your server for storage and OpenAI extraction when configured.";
  $("backend-form").hidden = Boolean(config);
  $("backend-disconnect").hidden = !config;
}
$("backend-form").onsubmit = async event => {
  event.preventDefault();
  const config = { token: $("backend-token").value.trim() };
  try {
    await checkBackend(config);
    await backendConnection(config);
    $("backend-form").reset();
    await showBackend();
  } catch (error) { $("backend-status").textContent = error.message; }
};
$("backend-disconnect").onclick = async () => {
  try { await backendConnection(null); await showBackend(); }
  catch { notify("Could not disconnect the PDF server."); }
};
showBackend().catch(() => notify("Could not load PDF storage settings."));
