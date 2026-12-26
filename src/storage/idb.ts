/**
 * Minimal IndexedDB store for the drawing library.
 *
 * localStorage is capped at about 5 MB and is shared with the offline template
 * cache, so saved drawings quickly filled it up (failed saves and false
 * "storage full" errors). IndexedDB has a much larger quota, so the library
 * lives there; `library.ts` keeps an in-memory copy for its synchronous API.
 */
const DB_NAME = "pandadraw";
const DB_VERSION = 1;
const STORE = "library";

export function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is not available"));
      return;
    }
    const open = indexedDB.open(DB_NAME, DB_VERSION);
    open.onupgradeneeded = () => {
      const db = open.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: "id" });
      }
    };
    open.onsuccess = () => resolve(open.result);
    open.onerror = () =>
      reject(open.error ?? new Error("IndexedDB could not be opened"));
    open.onblocked = () => reject(new Error("IndexedDB is blocked"));
  });
}

export function getAllEntries<T>(db: IDBDatabase): Promise<T[]> {
  return new Promise((resolve, reject) => {
    const request = db
      .transaction(STORE, "readonly")
      .objectStore(STORE)
      .getAll() as IDBRequest<T[]>;
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error("IndexedDB read failed"));
  });
}

export function putEntry(db: IDBDatabase, entry: unknown): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(entry);
    tx.oncomplete = () => resolve();
    tx.onerror = () =>
      reject(tx.error ?? new Error("IndexedDB write failed"));
    tx.onabort = () =>
      reject(tx.error ?? new Error("IndexedDB write aborted"));
  });
}

export function deleteEntryById(db: IDBDatabase, id: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () =>
      reject(tx.error ?? new Error("IndexedDB delete failed"));
    tx.onabort = () =>
      reject(tx.error ?? new Error("IndexedDB delete aborted"));
  });
}
