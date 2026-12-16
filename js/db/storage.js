// js/db/storage.js
// Saves and reads values in IndexedDB, the browser's built-in storage.
// Think of it as a one-table key/value store:  KV (key TEXT PRIMARY KEY, value BLOB).
//
// Keys used by the app:
//   'db:main'              the whole SQLite database, as bytes
//   'db:before-import'     safety copy taken just before an import (one slot)
//   'meta:lastSavedAt'     when the database was last saved (timestamp)
//   'meta:lastExportDate'  the date of the last export (YYYY-MM-DD)
// The meta values live OUTSIDE the SQLite database on purpose,
// so importing an old backup does not reset them.

const STORE_NAME = 'kv';

// createStore('workout-tracker') returns an object with get / set / remove.
// The tests use a different name so they never touch the real data.
export function createStore(idbName) {
  let dbPromise = null;

  function openIdb() {
    if (!dbPromise) {
      dbPromise = new Promise((resolve, reject) => {
        const req = indexedDB.open(idbName, 1);
        req.onupgradeneeded = () => req.result.createObjectStore(STORE_NAME);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    }
    return dbPromise;
  }

  // Run one request inside a transaction and wait until it is committed
  async function run(mode, action) {
    const idb = await openIdb();
    return new Promise((resolve, reject) => {
      const tx = idb.transaction(STORE_NAME, mode);
      const req = action(tx.objectStore(STORE_NAME));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  }

  return {
    get:    (key)        => run('readonly',  (s) => s.get(key)),
    set:    (key, value) => run('readwrite', (s) => s.put(value, key)),
    remove: (key)        => run('readwrite', (s) => s.delete(key)),
    clear:  ()           => run('readwrite', (s) => s.clear()),
  };
}

// The store the real app uses
export const appStore = createStore('workout-tracker');

// Ask the browser to treat our storage as "persistent" (less likely to be cleared).
// The browser may say no. Export is still the real safety net.
export async function requestPersistentStorage() {
  if (navigator.storage && navigator.storage.persist) {
    try { return await navigator.storage.persist(); } catch { return false; }
  }
  return false;
}
