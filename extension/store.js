import { readWorkLinks, requireAccess, saveRemoteProfile, removeRemoteProfile } from "./backend.js";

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
  const profiles = await cachedProfiles();
  // Hydrate older IndexedDB records once. Never overwrite edits or revive deleted profiles.
  const older = profiles.filter(p=>p.serverSaved && (p.github === undefined || p.website === undefined));
  if (!older.length) return profiles;
  const db = await database;
  await Promise.all(older.map(async profile=>{
    const links = await readWorkLinks(profile).catch(()=>null);
    if (!links) return;
    await new Promise((resolve,reject)=>{
      const tx = db.transaction("profiles","readwrite");
      const store = tx.objectStore("profiles");
      const read = store.get(profile.id);
      read.onsuccess = ()=>{
        const current = read.result;
        if (!current || current.createdAt !== profile.createdAt) return;
        current.github ??= links.github;
        current.website ??= links.website;
        store.put(current);
      };
      tx.oncomplete = resolve;
      tx.onabort = ()=>reject(tx.error);
    });
  }));
  return cachedProfiles();
}

// Read-only display before background session validation completes.
export async function cachedProfiles() {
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
  const profile = {
    id: crypto.randomUUID(), name, title, location, city:details.city, addressLine:details.addressLine || "", postalCode:details.postalCode || "", applicationAnswers:details.applicationAnswers, createdAt: Date.now(), browserScoped: true,
    phone: details.phone || "", phoneCountry: details.phoneCountry || "", phoneCountryCode: details.phoneCountryCode || "", email: details.email || "", linkedinUrl: details.linkedinUrl || "", github: details.github || "", website: details.website || "", sourceDigest: details.sourceDigest || null, serverSaved: true,
    workHistory: details.workHistory || [], education: details.education || [],
  };
  await saveRemoteProfile(profile);
  return new Promise((resolve, reject) => {
    const tx = db.transaction("profiles", "readwrite");
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error || new Error("Save interrupted"));
    tx.objectStore("profiles").add(profile);
  });
}

async function getProfile(db, id) {
  return new Promise((resolve, reject) => {
    const req = db.transaction("profiles").objectStore("profiles").get(id);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function deleteProfile(id) {
  await requireAccess();
  const db = await database;
  const profile = await getProfile(db, id);
  if (!profile) return;
  const result = await removeRemoteProfile(profile);
  await new Promise((resolve, reject) => {
    const tx = db.transaction(["profiles", "resumes"], "readwrite");
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error || new Error("Deletion interrupted"));
    tx.objectStore("profiles").delete(id);
    tx.objectStore("resumes").delete(id);
  });
  return result;
}

export async function renameProfile(id, name) {
  await requireAccess();
  const db = await database;
  const profile = await getProfile(db, id);
  if (!profile) throw new Error("Profile unavailable.");
  const next = {...profile, name};
  delete next.projectExamples;
  if (profile.serverSaved) await saveRemoteProfile(next);
  else next.legacyIdentity = profile.legacyIdentity || {fullName: profile.name || profile.linkedin?.fullName || "", title: profile.title, location: profile.location};
  await new Promise((resolve, reject) => {
    const tx = db.transaction("profiles", "readwrite");
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error || new Error("Rename interrupted"));
    tx.objectStore("profiles").put(next);
  });
}

export async function updateProfile(id, title, location, name, details = {}) {
  await requireAccess();
  const db = await database;
  const previous = await getProfile(db, id);
  if (!previous) throw new Error("Profile unavailable. Reopen the profile list.");
  const next = {...previous, name, title, location, city:details.city, addressLine:details.addressLine || "", postalCode:details.postalCode || "", applicationAnswers:details.applicationAnswers, phone: details.phone || "", phoneCountry: details.phoneCountry || "", phoneCountryCode: details.phoneCountryCode || "", email: details.email || "", linkedinUrl: details.linkedinUrl || "", github: details.github || "", website: details.website || "",
    workHistory: details.workHistory ?? previous.workHistory ?? [],
    education: details.education || [],
    legacyIdentity: previous.legacyIdentity || {fullName: previous.name || previous.linkedin?.fullName || "", title: previous.title, location: previous.location},
  };
  delete next.projectExamples;
  const saved = await saveRemoteProfile(next);
  next.sourceDigest = saved.sourceDigest ?? previous.sourceDigest ?? null;
  next.serverSaved = true;
  delete next.legacyIdentity;
  await new Promise((resolve, reject) => {
    const tx = db.transaction("profiles", "readwrite");
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error || new Error("Profile update interrupted"));
    tx.objectStore("profiles").put(next);
  });
}
