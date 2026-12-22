let database;
export function profileDatabase() {
  return database ??= new Promise((resolve, reject) => {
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
}
