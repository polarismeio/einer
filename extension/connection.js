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
      const req = value === undefined ? store.get(key) :
        value === null ? store.delete(key) : store.put(value, key);
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = () => reject(tx.error || new Error("Connection storage unavailable."));
    });
  } finally { db.close(); }
}
