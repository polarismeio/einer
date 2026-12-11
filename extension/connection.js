// Connection credentials live in extension-origin IndexedDB, outside website content scripts.
const connectionDB = () => new Promise((resolve, reject) => {
  const req = indexedDB.open("einer-notion", 1);
  req.onupgradeneeded = () => req.result.createObjectStore("settings");
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});

export async function connection(value, key = "notion") {
  const db = await connectionDB();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction("settings", value === undefined ? "readonly" : "readwrite");
      const store = tx.objectStore("settings");
      if (key === "astra-session" && value !== undefined) store.delete("popup-status");
      const req = value === undefined ? store.get(key) :
        value === null ? store.delete(key) : store.put(value, key);
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = () => reject(tx.error || new Error("Connection storage unavailable."));
    });
  } finally { db.close(); }
}

// IndexedDB is local to this Chrome profile; this ID is never synced or sent to webpages.
export async function browserIdentity() {
  const db = await connectionDB();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction("settings", "readwrite");
      const store = tx.objectStore("settings");
      const req = store.get("google-browser-id");
      let value;
      req.onsuccess = () => {
        value = req.result;
        if (!value) {
          value = Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, "0")).join("");
          store.put(value, "google-browser-id");
        }
      };
      tx.oncomplete = () => resolve(value);
      tx.onabort = () => reject(tx.error || new Error("Browser connection storage unavailable."));
    });
  } finally { db.close(); }
}

// Check the live session and read/write its display cache in one transaction.
// Cache data is never authority to perform an authenticated action.
export async function sessionStatus(config, patch) {
  if (!config?.token) return null;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(config.token));
  const tag = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2,"0")).join("");
  const db = await connectionDB();
  try {
    return await new Promise((resolve,reject) => {
      const tx = db.transaction("settings", patch === undefined ? "readonly" : "readwrite");
      const store = tx.objectStore("settings");
      let result = null;
      const current = store.get("astra-session");
      current.onsuccess = () => {
        if (current.result?.token !== config.token) return;
        if (patch === null) {store.delete("popup-status");return;}
        const cached = store.get("popup-status");
        cached.onsuccess = () => {
          result = cached.result?.tag === tag ? cached.result : null;
          if (patch !== undefined) {
            result = {...result,...patch,tag,updatedAt:Date.now()};
            store.put(result,"popup-status");
          }
        };
      };
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(tx.error || new Error("Status cache unavailable."));
    });
  } finally {db.close();}
}
