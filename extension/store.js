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
  const db = await database;
  return new Promise((resolve, reject) => {
    const request = db.transaction("profiles").objectStore("profiles").getAll();
    request.onsuccess = () => resolve(request.result.sort((a, b) => b.createdAt - a.createdAt));
    request.onerror = () => reject(request.error);
  });
}

export async function saveProfile(title, location, file, name = title, linkedin = null) {
  const db = await database;
  const id = crypto.randomUUID();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(["profiles", "resumes"], "readwrite");
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error || new Error("Save interrupted"));
    tx.objectStore("profiles").add({ id, name, title, location, ...(linkedin && { linkedin }), resumeName: file?.name ?? null, createdAt: Date.now() });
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

export async function renameProfile(id, name) {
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

export async function rememberJob(job) {
  const db = await database;
  await new Promise((resolve, reject) => {
    const tx = db.transaction("jobs", "readwrite");
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error || new Error("Job capture interrupted"));
    const store = tx.objectStore("jobs");
    const existing = store.getKey(job.jobLink);
    existing.onsuccess = () => {
      if (existing.result === undefined) store.add(job);
    };
  });
}

export async function listJobs() {
  const db = await database;
  return new Promise((resolve, reject) => {
    const request = db.transaction("jobs").objectStore("jobs").getAll();
    request.onsuccess = () => resolve(request.result.sort((a, b) => b.date.localeCompare(a.date)));
    request.onerror = () => reject(request.error);
  });
}
