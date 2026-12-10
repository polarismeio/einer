const database = new Promise((resolve, reject) => {
  const request = indexedDB.open("einer", 1);
  request.onupgradeneeded = () => {
    request.result.createObjectStore("profiles", { keyPath: "id" });
    request.result.createObjectStore("resumes");
  };
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

export async function listProfiles() {
  const db = await database;
  return new Promise((resolve, reject) => {
    const request = db.transaction("profiles").objectStore("profiles").getAll();
    request.onsuccess = () => resolve(request.result.sort((a, b) => b.createdAt - a.createdAt));
    request.onerror = () => reject(request.error);
  });
}

export async function saveProfile(title, location, file) {
  const db = await database;
  const id = crypto.randomUUID();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(["profiles", "resumes"], "readwrite");
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error || new Error("Save interrupted"));
    tx.objectStore("profiles").add({ id, title, location, resumeName: file?.name ?? null, createdAt: Date.now() });
    if (file) tx.objectStore("resumes").add(file, id);
  });
}

export async function deleteProfile(id) {
  const db = await database;
  await new Promise((resolve, reject) => {
    const tx = db.transaction(["profiles", "resumes"], "readwrite");
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error || new Error("Deletion interrupted"));
    tx.objectStore("profiles").delete(id);
    tx.objectStore("resumes").delete(id);
  });
}
