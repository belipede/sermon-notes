// Tiny IndexedDB wrapper. All notes live on the device first (works offline).
// Stores:
//   notes      the notes themselves
//   syncMeta   per note: { id, dirty, deleted?, at?, serverAt? }  (kept apart so the editor never overwrites it)
//   photos     { id, blob, uploaded }  photo files, kept out of the notes so notes stay small
//   verseCache, settings
import { sermonKey } from './model.js';
export { newId, blankNote } from './model.js';

const DB_NAME = 'sermon-notes';
const DB_VERSION = 2;
let dbPromise;

function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = e => {
      const db = req.result;
      const t = req.transaction;
      if (!db.objectStoreNames.contains('notes')) {
        const s = db.createObjectStore('notes', { keyPath: 'id' });
        s.createIndex('date', 'date');
      }
      if (!db.objectStoreNames.contains('verseCache')) db.createObjectStore('verseCache');
      if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings');
      if (!db.objectStoreNames.contains('photos')) db.createObjectStore('photos', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('syncMeta')) {
        const meta = db.createObjectStore('syncMeta', { keyPath: 'id' });
        // Upgrading from v1: mark every existing note as needing upload under the new sync.
        if (e.oldVersion >= 1) {
          t.objectStore('notes').getAllKeys().onsuccess = ev => {
            for (const id of ev.target.result) meta.put({ id, dirty: true });
          };
          // Restart pulling from the beginning with the new server-side timestamps.
          t.objectStore('settings').delete('lastPull');
          t.objectStore('settings').delete('lastPush');
        }
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

const done = req => new Promise((resolve, reject) => { req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); });

// Runs fn inside one transaction over the given stores; resolves when it commits.
function tx(stores, mode, fn) {
  return open().then(db => new Promise((resolve, reject) => {
    const t = db.transaction(stores, mode);
    const s = Array.isArray(stores) ? Object.fromEntries(stores.map(n => [n, t.objectStore(n)])) : t.objectStore(stores);
    let out;
    Promise.resolve(fn(s, t)).then(v => { out = v; }, err => { try { t.abort(); } catch {} reject(err); });
    t.oncomplete = () => resolve(out && typeof out === 'object' && 'readyState' in out && 'result' in out ? out.result : out);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('Transaction aborted'));
  }));
}

export const db = {
  allNotes: () => tx('notes', 'readonly', s => s.getAll()),
  getNote: id => tx('notes', 'readonly', s => s.get(id)),

  // Every local edit goes through here: saves the note and marks it for upload.
  saveNote: note => tx(['notes', 'syncMeta'], 'readwrite', async s => {
    note.sermonKey = sermonKey(note);
    s.notes.put(note);
    const meta = (await done(s.syncMeta.get(note.id))) || { id: note.id };
    s.syncMeta.put({ ...meta, dirty: true, deleted: false });
  }),

  // Deletes locally and leaves a marker so the delete reaches the cloud.
  removeNote: id => tx(['notes', 'syncMeta'], 'readwrite', async s => {
    s.notes.delete(id);
    const meta = (await done(s.syncMeta.get(id))) || { id };
    s.syncMeta.put({ ...meta, dirty: true, deleted: true, at: Date.now() });
  }),

  getMeta: id => tx('syncMeta', 'readonly', s => s.get(id)),
  allMeta: () => tx('syncMeta', 'readonly', s => s.getAll()),

  // Applies one row from the server. `decide(local, meta)` runs inside the transaction,
  // so a local edit cannot slip in between reading and writing.
  // It returns { put?, del?, meta?, copy? } or null to do nothing.
  mergeRemote: (id, decide) => tx(['notes', 'syncMeta'], 'readwrite', async s => {
    const local = await done(s.notes.get(id));
    const meta = await done(s.syncMeta.get(id));
    const r = decide(local, meta);
    if (!r) return null;
    if (r.put) s.notes.put(r.put);
    if (r.del) s.notes.delete(id);
    if (r.meta) s.syncMeta.put(r.meta);
    if (r.copy) { s.notes.put(r.copy); s.syncMeta.put({ id: r.copy.id, dirty: true, deleted: false }); }
    return r;
  }),

  // After an upload: clears the dirty mark only if the note was not edited again meanwhile.
  markPushed: (id, sentUpdatedAt, serverAt) => tx(['notes', 'syncMeta'], 'readwrite', async s => {
    const meta = (await done(s.syncMeta.get(id))) || { id };
    const note = await done(s.notes.get(id));
    const unchanged = meta.deleted ? !note : note && note.updatedAt === sentUpdatedAt;
    s.syncMeta.put({ ...meta, serverAt, dirty: unchanged ? false : meta.dirty });
  }),

  getPhoto: id => tx('photos', 'readonly', s => s.get(id)),
  putPhoto: photo => tx('photos', 'readwrite', s => s.put(photo)),
  allPhotos: () => tx('photos', 'readonly', s => s.getAll()),

  getCache: key => tx('verseCache', 'readonly', s => s.get(key)),
  putCache: (key, val) => tx('verseCache', 'readwrite', s => s.put(val, key)),
  getSetting: key => tx('settings', 'readonly', s => s.get(key)),
  putSetting: (key, val) => tx('settings', 'readwrite', s => s.put(val, key)),
};
