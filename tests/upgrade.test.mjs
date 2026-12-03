import 'fake-indexeddb/auto';
import { test } from 'node:test';
import assert from 'node:assert/strict';

// Builds the database exactly as the Dec 2026 app (version 1) left it.
function makeV1() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('sermon-notes', 1);
    req.onupgradeneeded = () => {
      const d = req.result;
      d.createObjectStore('notes', { keyPath: 'id' }).createIndex('date', 'date');
      d.createObjectStore('verseCache');
      d.createObjectStore('settings');
    };
    req.onsuccess = () => {
      const d = req.result;
      const t = d.transaction(['notes', 'settings'], 'readwrite');
      t.objectStore('notes').put({ id: 'old1', title: 'Old note', blocks: [{ id: 'p', kind: 'photo', photo: 'data:image/jpeg;base64,/9j/' }] });
      t.objectStore('settings').put(123, 'lastPull');
      t.oncomplete = () => { d.close(); resolve(); };
      t.onerror = () => reject(t.error);
    };
    req.onerror = () => reject(req.error);
  });
}

test('upgrading from the v1 database keeps notes and marks them for upload', async () => {
  await makeV1();
  const { db } = await import('../js/db.js');
  assert.equal((await db.allNotes()).length, 1);
  assert.deepEqual(await db.allMeta(), [{ id: 'old1', dirty: true }]);
  assert.equal(await db.getSetting('lastPull'), undefined, 'old pull marker is reset');
  assert.deepEqual(await db.allPhotos(), []);
});
