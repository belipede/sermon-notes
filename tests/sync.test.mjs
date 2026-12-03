import 'fake-indexeddb/auto';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { db } from '../js/db.js';
import { syncNow, decide, ts, _setClient } from '../js/sync.js';
import { fakeSupabase } from './fake-supabase.mjs';

let server;
beforeEach(async () => {
  server = fakeSupabase();
  _setClient(server);
  for (const n of await db.allNotes()) await db.removeNote(n.id);
  await syncNow();
  server.rows.clear();
});

const note = (id, extra = {}) => ({ id, v: 2, type: 'sermon', title: id, blocks: [], verses: [], takeaways: [''], updatedAt: 1000, ...extra });

test('server timestamps keep microseconds', () => {
  assert.equal(ts('2027-01-03T01:00:00.123456+00:00') - ts('2027-01-03T01:00:00.123455+00:00'), 1);
  assert.equal(ts('2027-01-03T09:00:00+08:00'), ts('2027-01-03T01:00:00Z'));
  assert.equal(ts('2027-01-03T01:00:00.1+00:00'), ts('2027-01-03T01:00:00.100000Z'));
});

test('a local note uploads once and is then clean', async () => {
  await db.saveNote(note('n1'));
  const r = await syncNow();
  assert.equal(r.pushed, 1);
  assert.equal(server.rows.get('n1').data.title, 'n1');
  assert.equal((await db.getMeta('n1')).dirty, false);
  const again = await syncNow();
  assert.equal(again.pushed, 0);
  assert.equal(again.pulled, 0, 'our own upload is not pulled back as a change');
});

test('a note written offline elsewhere, uploaded late with an OLD phone time, is still pulled', async () => {
  await db.saveNote(note('mine', { updatedAt: 5000 }));
  await syncNow();
  // Another device uploads a note it wrote days ago (its updatedAt is older than everything we've seen).
  server.serverWrite({ id: 'late', data: note('late', { updatedAt: 10 }), updated_at: 10 });
  const r = await syncNow();
  assert.equal(r.pulled, 1);
  assert.equal((await db.getNote('late')).title, 'late');
});

test('an edit made while a sync is uploading stays dirty and goes up next time', async () => {
  const n = note('n2');
  await db.saveNote(n);
  server.hooks.beforeUpsert = async () => {
    server.hooks.beforeUpsert = null;
    await db.saveNote({ ...n, title: 'edited during sync', updatedAt: 2000 });
  };
  await syncNow();
  assert.equal(server.rows.get('n2').data.title, 'n2');
  assert.equal((await db.getMeta('n2')).dirty, true);
  await syncNow();
  assert.equal(server.rows.get('n2').data.title, 'edited during sync');
  assert.equal((await db.getMeta('n2')).dirty, false);
});

test('same note edited on two devices: newer wins, the other is kept as a conflict copy', async () => {
  await db.saveNote(note('n3', { title: 'original' }));
  await syncNow();
  // This phone edits offline...
  await db.saveNote(note('n3', { title: 'phone edit', updatedAt: 3000 }));
  // ...while the laptop saves a newer edit to the server.
  server.serverWrite({ id: 'n3', data: note('n3', { title: 'laptop edit', updatedAt: 4000 }), updated_at: 4000 });
  const r = await syncNow();
  assert.equal(r.conflicts, 1);
  const all = await db.allNotes();
  assert.equal((await db.getNote('n3')).title, 'laptop edit');
  const copy = all.find(x => x.title === 'phone edit (conflict copy)');
  assert.ok(copy, 'the losing version is kept');
  assert.ok([...server.rows.values()].some(x => x.data.title === 'phone edit (conflict copy)'), 'and uploaded');
});

test('deletes reach the server, and a delete from elsewhere removes the note here', async () => {
  await db.saveNote(note('d1'));
  await db.saveNote(note('d2'));
  await syncNow();
  await db.removeNote('d1');
  await syncNow();
  assert.equal(server.rows.get('d1').deleted, true);
  server.serverWrite({ id: 'd2', data: {}, updated_at: 9999, deleted: true });
  await syncNow();
  assert.equal(await db.getNote('d2'), undefined);
});

test('photos upload once to the owner\'s folder', async () => {
  await db.putPhoto({ id: 'ph1', blob: new Blob(['x'], { type: 'image/jpeg' }), uploaded: false });
  const r = await syncNow();
  assert.equal(r.photos, 1);
  assert.ok(server.files.has('user-1/ph1.jpg'));
  assert.equal((await syncNow()).photos, 0);
});

test('decide: a remote delete never wipes unsent local edits', () => {
  const local = note('x', { title: 'unsent' });
  const r = decide(local, { id: 'x', dirty: true, serverAt: 1 }, { id: 'x', deleted: true, data: {}, server_updated_at: '2027-01-03T01:00:00Z' });
  assert.ok(!r.del && !r.put);
  assert.equal(r.meta.dirty, true);
});
