const DB_NAME = "janvaani-db";
const DB_VERSION = 2;

export const STORE_USERS = "users";
export const STORE_GRIEVANCES = "grievances";
export const STORE_SESSIONS = "sessions";

export type DbStoreName = typeof STORE_USERS | typeof STORE_GRIEVANCES | typeof STORE_SESSIONS;

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDatabase(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || typeof window.indexedDB === "undefined") {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = (event) => {
        const db = request.result;
        const tx = request.transaction;
        if (!db.objectStoreNames.contains(STORE_USERS)) {
          const users = db.createObjectStore(STORE_USERS, { keyPath: "id" });
          users.createIndex("by_role", "role", { unique: false });
          users.createIndex("by_identifier", "identifier", { unique: true });
          users.createIndex("by_department", "department", { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_GRIEVANCES)) {
          const grievances = db.createObjectStore(STORE_GRIEVANCES, { keyPath: "trackingId" });
          grievances.createIndex("by_citizenId", "citizenId", { unique: false });
          grievances.createIndex("by_department", "department", { unique: false });
          grievances.createIndex("by_status", "status", { unique: false });
          grievances.createIndex("by_submittedAt", "submittedAt", { unique: false });
        } else if (event.oldVersion < 2 && tx) {
          tx.objectStore(STORE_GRIEVANCES).clear();
        }
        if (!db.objectStoreNames.contains(STORE_SESSIONS)) {
          db.createObjectStore(STORE_SESSIONS, { keyPath: "key" });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => {
        dbPromise = null;
        resolve(null);
      };
    } catch {
      dbPromise = null;
      resolve(null);
    }
  });

  return dbPromise;
}

export async function idbGetAll<T>(storeName: DbStoreName): Promise<T[] | null> {
  const db = await openDatabase();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, "readonly");
      const store = tx.objectStore(storeName);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as T[]) ?? []);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function idbReplaceAll<T>(storeName: DbStoreName, records: T[]): Promise<void> {
  const db = await openDatabase();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(storeName, "readwrite");
      const store = tx.objectStore(storeName);
      store.clear();
      for (const record of records) {
        store.put(record);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function idbPut<T>(storeName: DbStoreName, record: T): Promise<void> {
  const db = await openDatabase();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(storeName, "readwrite");
      tx.objectStore(storeName).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function idbDelete(storeName: DbStoreName, key: string): Promise<void> {
  const db = await openDatabase();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(storeName, "readwrite");
      tx.objectStore(storeName).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}
