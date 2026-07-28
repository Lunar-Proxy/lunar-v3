const DB = 'music-player';
const STORE = 'state';

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function dbGet<T>(key: string): Promise<T | undefined> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const req = tx.objectStore(STORE).get(key);
    req.onsuccess = () => { resolve(req.result); db.close(); };
    req.onerror = () => { reject(req.error); db.close(); };
  });
}

export async function dbSet(key: string, val: any): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    const req = tx.objectStore(STORE).put(val, key);
    req.onsuccess = () => { resolve(); db.close(); };
    req.onerror = () => { reject(req.error); db.close(); };
  });
}

export async function dbDel(key: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    const req = tx.objectStore(STORE).delete(key);
    req.onsuccess = () => { resolve(); db.close(); };
    req.onerror = () => { reject(req.error); db.close(); };
  });
}

export async function dbEntries(): Promise<Record<string, any>> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const req = tx.objectStore(STORE).openCursor();
    const out: Record<string, any> = {};

    req.onsuccess = () => {
      const cursor = req.result;
      if (!cursor) {
        resolve(out);
        db.close();
        return;
      }
      out[String(cursor.key)] = cursor.value;
      cursor.continue();
    };

    req.onerror = () => {
      reject(req.error);
      db.close();
    };
  });
}

export async function dbReplace(entries: Record<string, any>): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    const objectStore = tx.objectStore(STORE);
    const clearReq = objectStore.clear();

    clearReq.onerror = () => {
      reject(clearReq.error);
      db.close();
    };

    clearReq.onsuccess = () => {
      Object.entries(entries).forEach(([key, value]) => {
        objectStore.put(value, key);
      });
    };

    tx.oncomplete = () => {
      resolve();
      db.close();
    };

    tx.onerror = () => {
      reject(tx.error);
      db.close();
    };

    tx.onabort = () => {
      reject(tx.error);
      db.close();
    };
  });
}
