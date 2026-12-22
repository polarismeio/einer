import {requireAccess} from "./backend.js";
import {profileTemplate, readTemplate} from "./profile-template.js";

export function templateControl(profile, session) {
  const box = document.createElement("section");
  box.className = "profile-template";
  box.innerHTML = `
    <div><strong>Résumé template</strong><button type="button" class="template-remove" hidden>Remove</button></div>
    <input type="file" accept=".docx,.pdf" hidden>
    <button type="button" class="template-drop" disabled>
      <strong></strong><span>Drop here or choose a file</span>
    </button>
    <small>DOCX or text PDF · Up to 3 MB</small>
    <small class="template-hint"></small>
    <small role="status"></small>`;
  const input = box.querySelector("input");
  const drop = box.querySelector(".template-drop");
  const remove = box.querySelector(".template-remove");
  const status = box.querySelector("[role=status]");
  remove.setAttribute("aria-label", "Remove résumé template for " + profile.name);
  const render = file => {
    drop.querySelector("strong").textContent = file?.name || "Add template";
    drop.querySelector("span").textContent = file ? "Drop or click to replace" : "Drop here or choose a file";
    box.querySelector(".template-hint").textContent = file
      ? "Saved in this browser. Sent to Astra when generating a PDF." + (file.pdf ? " PDF formatting is rebuilt." : "")
      : "Use a template with your name, Skills and bulleted Experience. DOCX keeps formatting best.";
    remove.hidden = !file;
  };
  async function change(files) {
    if (drop.disabled) return;
    remove.disabled = drop.disabled = true;
    status.textContent = "";
    try {
      if (files && files.length !== 1) throw Error("Choose one template.");
      const file = files ? await readTemplate(files[0]) : null;
      const identity = await requireAccess();
      if (identity.email !== session.email || !box.isConnected) throw Error("Reopen the profile and try again.");
      await profileTemplate(session.email, profile.id, file);
      render(file);
      status.textContent = file ? "Template saved." : "Template removed.";
    } catch (error) {
      status.textContent = error.message;
    } finally {
      remove.disabled = drop.disabled = false;
    }
  }
  drop.onclick = () => input.click();
  input.onchange = () => {
    if (input.files.length) void change([...input.files]);
    input.value = "";
  };
  remove.onclick = () => change(null);
  for (const event of ["dragenter","dragover","dragleave","drop"]) {
    drop.addEventListener(event, e => {
      e.preventDefault();
      drop.classList.toggle("dragging", event === "dragenter" || event === "dragover");
      if (event === "drop") void change([...e.dataTransfer.files]);
    });
  }
  profileTemplate(session.email, profile.id).then(file => {
    render(file);
    drop.disabled = false;
  }).catch(error => { status.textContent = error.message; });
  return box;
}
