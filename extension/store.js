import { requireAccess } from "./backend.js";

const database = new Promise((resolve, reject) => {
  const request = indexedDB.open("einer", 2);
  request.onupgradeneeded = event => {
    if (event.oldVersion < 1) {
      request.result.createObjectStore("profiles", { keyPath: "id" });
      request.result.createObjectStore("resumes");
    }
    request.result.createObjectStore("jobs", { keyPath: "jobLink" });
  };
  request.onsuccess = () => {
    request.result.onversionchange = () => request.result.close();
    resolve(request.result);
  };
  request.onerror = () => reject(request.error);
});

export async function listProfiles() {
  await requireAccess();
  const db = await database;
  return new Promise((resolve, reject) => {
    const request = db.transaction("profiles").objectStore("profiles").getAll();
    request.onsuccess = () => resolve(request.result.sort((a, b) => b.createdAt - a.createdAt));
    request.onerror = () => reject(request.error);
  });
}

export async function saveProfile(title, location, name, details = {}) {
  await requireAccess();
  const db = await database;
  const id = crypto.randomUUID();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("profiles", "readwrite");
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error || new Error("Save interrupted"));
    tx.objectStore("profiles").add({
      id, name, title, location, createdAt: Date.now(),
      workHistory: details.workHistory || [],
      education: details.education || [],
    });
  });
}

export async function deleteProfile(id) {
  await requireAccess();
  const db = await database;
  await new Promise((resolve, reject) => {
    const tx = db.transaction(["profiles", "resumes"], "readwrite");
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error || new Error("Deletion interrupted"));
    tx.objectStore("profiles").delete(id);
    tx.objectStore("resumes").delete(id);
  });
}

export async function renameProfile(id, name) {
  await requireAccess();
  const db = await database;
  await new Promise((resolve, reject) => {
    const tx = db.transaction("profiles", "readwrite");
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error || new Error("Rename interrupted"));
    const store = tx.objectStore("profiles");
    const read = store.get(id);
    read.onsuccess = () => {
      if (read.result) store.put({ ...read.result, name });
      else tx.abort();
    };
  });
}
