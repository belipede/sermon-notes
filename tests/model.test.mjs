import { test } from 'node:test';
import assert from 'node:assert/strict';
import { migrateNote, needsMigration, sermonKey, blankNote, sameContent, NOTE_VERSION } from '../js/model.js';

test('old notes are upgraded: photos moved out, sketch images dropped, version set', () => {
  const old = { id: 'a', type: 'sermon', date: '2026-02-08', service: 'Main Service', title: 'T', updatedAt: 1,
    blocks: [{ id: 'p1', kind: 'photo', photo: 'data:image/jpeg;base64,AAA', caption: 'c' }, { id: 's1', kind: 'sketch', strokes: [], png: 'data:...' }],
    verses: [], takeaways: ['x'], setlist: [], references: [], tags: [] };
  assert.ok(needsMigration(old));
  const { note, photos } = migrateNote(old, { church: 'My Church' });
  assert.equal(note.v, NOTE_VERSION);
  assert.deepEqual(photos, [{ id: 'a-p1', dataUrl: 'data:image/jpeg;base64,AAA' }]);
  assert.deepEqual(note.blocks[0], { id: 'p1', kind: 'photo', photoId: 'a-p1', caption: 'c' });
  assert.ok(!('png' in note.blocks[1]));
  assert.deepEqual(note.cgm, []);
  assert.equal(note.church, 'My Church');
  assert.equal(note.sermonKey, 'my-church|2026-02-08|main-service');
  assert.ok(!needsMigration(note));
  // Running it again changes nothing.
  const again = migrateNote(note);
  assert.deepEqual(again.note, note);
  assert.equal(again.photos.length, 0);
});

test('photos with the same block id in different notes get different photo ids', () => {
  const mk = id => ({ id, blocks: [{ id: 'p0', kind: 'photo', photo: 'data:x' }] });
  assert.notEqual(migrateNote(mk('n1')).photos[0].id, migrateNote(mk('n2')).photos[0].id);
});

test('sermon key matches the same sermon and is empty for studies', () => {
  const a = { type: 'sermon', church: 'New Life Church', date: '2027-01-03', service: 'Main Service' };
  const b = { type: 'sermon', church: 'new life  church', date: '2027-01-03', service: 'main service' };
  assert.equal(sermonKey(a), sermonKey(b));
  assert.equal(sermonKey({ ...a, type: 'study' }), '');
  assert.equal(blankNote('sermon').v, NOTE_VERSION);
});

test('sameContent ignores updatedAt, lastTab and key order', () => {
  assert.ok(sameContent({ a: 1, b: [1, { c: 2, d: 3 }], updatedAt: 1, lastTab: 'x' }, { b: [1, { d: 3, c: 2 }], a: 1, updatedAt: 9 }));
  assert.ok(!sameContent({ a: 1 }, { a: 2 }));
});
