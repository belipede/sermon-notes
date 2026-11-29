// Tiny IndexedDB wrapper. All notes live on the device first (works offline).
const DB_NAME = 'sermon-notes';
const DB_VERSION = 1;
let dbPromise;

function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('notes')) {
        const s = db.createObjectStore('notes', { keyPath: 'id' });
        s.createIndex('date', 'date');
      }
      if (!db.objectStoreNames.contains('verseCache')) db.createObjectStore('verseCache');
      if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function tx(store, mode, fn) {
  return open().then(db => new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const s = t.objectStore(store);
    const out = fn(s);
    t.oncomplete = () => resolve(out && 'result' in out ? out.result : out);
    t.onerror = () => reject(t.error);
  }));
}

export const db = {
  allNotes: () => tx('notes', 'readonly', s => s.getAll()),
  getNote: id => tx('notes', 'readonly', s => s.get(id)),
  putNote: note => tx('notes', 'readwrite', s => s.put(note)),
  deleteNote: id => tx('notes', 'readwrite', s => s.delete(id)),
  getCache: key => tx('verseCache', 'readonly', s => s.get(key)),
  putCache: (key, val) => tx('verseCache', 'readwrite', s => s.put(val, key)),
  getSetting: key => tx('settings', 'readonly', s => s.get(key)),
  putSetting: (key, val) => tx('settings', 'readwrite', s => s.put(val, key)),
};

export function newId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

export function blankNote(type = 'sermon') {
  const today = new Date();
  const local = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  return {
    id: newId(),
    type,               // 'sermon' | 'study'
    date: local,
    service: '',
    title: '',
    speaker: '',
    series: '',
    setlist: [],        // [{song, artist}]
    verses: [],         // [{id, ref, text, translation, points: [string]}]
    blocks: [],         // journal blocks: [{id, kind: 'text'|'sketch'|'photo', text?, strokes?, png?, photo?, caption?}]
    takeaways: [''],
    cta: '',
    ctaDone: false,
    references: [],     // [{label, url}]
    cgm: [],            // CGM discussion: [{q, mine, shared}]
    tags: [],
    aiSummary: '',
    aiThemes: [],
    pageStyle: 'lined', // 'lined' | 'dotted' | 'plain'
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}
