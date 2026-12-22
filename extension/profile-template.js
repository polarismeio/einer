import {profileDatabase} from "./profile-database.js";

// Store the bytes separately so they never enter a profile, page script or AI answer request.
export const templateKey = (email, id) => ["profile-template", email.toLowerCase(), id];

export async function profileTemplate(email, id, change) {
  const key = templateKey(email, id);
  const db = await profileDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(["profiles", "resumes"], change === undefined ? "readonly" : "readwrite");
    const files = tx.objectStore("resumes");
    const request = tx.objectStore("profiles").getKey(id);
    let read;
    request.onsuccess = () => {
      if (!request.result) return tx.abort();
      if (change === undefined) read = files.get(key);
      else if (change === null) files.delete(key);
      else files.put(change, key);
    };
    tx.oncomplete = () => resolve(read?.result);
    tx.onabort = () => reject(new Error("Could not access this profile’s template. Reopen the profile and try again."));
  });
}

export async function readTemplate(file) {
  if (!file || !/\.(docx|pdf)$/i.test(file.name)) throw Error("Choose a DOCX or PDF file.");
  if (file.size > 3 * 1024 * 1024) throw Error("Choose a template up to 3 MB.");
  const bytes = await file.arrayBuffer();
  const header = String.fromCharCode(...new Uint8Array(bytes).slice(0,5));
  const pdf = /\.pdf$/i.test(file.name);
  if (pdf ? header !== "%PDF-" : !header.startsWith("PK\x03\x04")) throw Error("The file doesn’t match its extension.");
  const hash = await crypto.subtle.digest("SHA-256",bytes);
  const id = "local-" + Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2,"0")).join("");
  return {id, name:file.name, pdf, bytes};
}

export function templatePayload({bytes}) {
  let text = "";
  const view = new Uint8Array(bytes);
  for (let i=0; i<view.length; i+=32768) text += String.fromCharCode(...view.subarray(i,i+32768));
  return btoa(text);
}
