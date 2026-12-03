// Cloud sync: local-first. Notes always save to the phone first, then sync to Supabase when online.
//
// How it stays safe:
// - The server stamps every saved row with its own clock (server_updated_at). Devices pull by that
//   stamp, so a note written offline and uploaded days later is still picked up by other devices.
// - Each note has a "dirty" mark that is cleared only after the exact version saved has uploaded.
//   An edit made while a sync is running stays dirty and goes up next time.
// - If the same note changed on two devices, the newer one wins and the other is kept as a
//   "(conflict copy)" note. Nothing is thrown away silently.
import { db } from './db.js';
import { newId, sameContent } from './model.js';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

let client = null;
let syncing = false;
let timer = null;
let lastError = null;
const listeners = new Set();
const statusListeners = new Set();

const PULL_OVERLAP_MS = 2 * 60 * 1000; // re-check the last 2 minutes, in case a slow upload committed late
const MAX_BATCH_BYTES = 900 * 1024;
const online = () => typeof navigator === 'undefined' || navigator.onLine !== false;

export const syncConfigured = () => !!(client || (SUPABASE_URL && SUPABASE_ANON_KEY));
export const onSynced = fn => listeners.add(fn);
export const onStatus = fn => { statusListeners.add(fn); refreshStatus(); return () => statusListeners.delete(fn); };

export async function getClient() {
  if (client) return client;
  if (!syncConfigured()) return null;
  const { createClient } = await import('./vendor/supabase.js');
  client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: true, detectSessionInUrl: false } });
  return client;
}

// For tests: use a stand-in for Supabase.
export function _setClient(c) { client = c; }

export async function currentUser() {
  try {
    const c = await getClient();
    if (!c) return null;
    const { data } = await c.auth.getSession();
    return data.session?.user || null;
  } catch { return null; }
}

// Email + password sign-in (works inside the iPhone home-screen app).
export async function signIn(email, password) {
  const c = await getClient();
  const { error } = await c.auth.signInWithPassword({ email, password });
  if (error) throw error;
  await db.putSetting('pullCursor', 0);
  return syncNow();
}

// First time only. Supabase emails a confirmation link; tap it once, then sign in.
export async function signUp(email, password) {
  const c = await getClient();
  const { data, error } = await c.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname } });
  if (error) throw error;
  return data;
}

export async function signOut() {
  const c = await getClient();
  await c?.auth.signOut();
  refreshStatus();
}

// Display name for when sharing arrives. Stored in the profiles table.
export async function getProfile() {
  const c = await getClient(); const user = await currentUser();
  if (!c || !user) return null;
  const { data, error } = await c.from('profiles').select('display_name').eq('id', user.id).maybeSingle();
  if (error) throw error;
  return data;
}
export async function saveProfile(fields) {
  const c = await getClient(); const user = await currentUser();
  if (!c || !user) throw new Error('Sign in first');
  const { error } = await c.from('profiles').upsert({ id: user.id, ...fields, updated_at: new Date().toISOString() });
  if (error) throw error;
}

export function scheduleSync(delay = 4000) {
  refreshStatus();
  if (!syncConfigured()) return;
  clearTimeout(timer);
  timer = setTimeout(() => syncNow().catch(() => {}), delay);
}

// ---------- status (for the dot in the header) ----------
export async function syncStatus() {
  const meta = await db.allMeta();
  const photos = await db.allPhotos();
  const pending = meta.filter(m => m.dirty).length + photos.filter(p => !p.uploaded).length;
  let status;
  if (!syncConfigured()) status = 'local';
  else if (!(await currentUser())) status = 'signed-out';
  else if (!online()) status = 'offline';
  else if (syncing) status = 'syncing';
  else if (lastError) status = 'error';
  else status = pending ? 'pending' : 'synced';
  return { status, pending, error: lastError, lastSyncedAt: await db.getSetting('lastSyncedAt') };
}

let statusQueued = false;
export function refreshStatus() {
  if (!statusListeners.size || statusQueued) return;
  statusQueued = true;
  setTimeout(async () => {
    statusQueued = false;
    try { const s = await syncStatus(); statusListeners.forEach(fn => fn(s)); } catch {}
  }, 50);
}

// ---------- server timestamps ----------
// Postgres timestamps have microseconds; JS dates only milliseconds. Keep them exact as a number of µs.
export function ts(v) {
  if (typeof v === 'number') return v;
  const m = String(v).match(/^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d+))?(Z|[+-]\d\d(?::?\d\d)?)?$/);
  if (!m) return Date.parse(v) * 1000;
  let zone = m[3] || 'Z';
  if (/^[+-]\d\d$/.test(zone)) zone += ':00';
  return Date.parse(m[1] + zone) * 1000 + Number((m[2] || '').padEnd(6, '0').slice(0, 6));
}

// ---------- merge rules (pure, tested) ----------
// local: the note on this device (or undefined); meta: its sync mark; row: from the server.
export function decide(local, meta, row, now = Date.now(), makeId = newId) {
  const serverAt = ts(row.server_updated_at);
  if (meta?.serverAt && serverAt <= meta.serverAt) return null; // already have this version
  const remote = row.deleted ? null : row.data;
  const clean = { id: row.id, dirty: false, deleted: !remote, serverAt };

  if (!meta?.dirty) return remote ? { put: remote, meta: clean } : { del: true, meta: clean };

  // This device has unsent changes.
  if (meta.deleted) {
    if (!remote) return { meta: clean };            // deleted on both
    return { put: remote, meta: clean };            // edited elsewhere after we deleted: keep the edit
  }
  if (!local) return remote ? { put: remote, meta: clean } : { meta: clean };
  if (!remote) return { meta: { ...meta, serverAt } };          // deleted elsewhere, edited here: keep ours, re-upload
  if (sameContent(local, remote)) return { meta: { ...meta, serverAt } };

  // Real conflict: newer edit wins, the other becomes a copy.
  const localWins = (local.updatedAt || 0) >= (remote.updatedAt || 0);
  const loser = localWins ? remote : local;
  const copy = { ...loser, id: makeId(), title: `${loser.title || 'Untitled'} (conflict copy)`, createdAt: now, updatedAt: now };
  return localWins ? { meta: { ...meta, serverAt }, copy } : { put: remote, meta: clean, copy };
}

// ---------- the sync itself ----------
export async function syncNow() {
  if (syncing || !online()) { refreshStatus(); return { skipped: true }; }
  const c = await getClient();
  if (!c) return { skipped: true };
  const user = await currentUser();
  if (!user) { refreshStatus(); return { skipped: true }; }
  syncing = true;
  refreshStatus();
  try {
    await migrateLegacyTombstones();
    const pulled = await pull(c);
    const photos = await pushPhotos(c, user);
    const pushed = await push(c, user);
    lastError = null;
    await db.putSetting('lastSyncedAt', Date.now());
    const result = { pushed, pulled: pulled.count, changed: pulled.changed, conflicts: pulled.conflicts, photos };
    listeners.forEach(fn => fn(result));
    return result;
  } catch (e) {
    lastError = e?.message || String(e);
    throw e;
  } finally {
    syncing = false;
    refreshStatus();
  }
}

async function pull(c) {
  const cursor = (await db.getSetting('pullCursor')) || 0;
  const since = new Date(Math.max(0, cursor / 1000 - PULL_OVERLAP_MS)).toISOString();
  let maxSeen = cursor, count = 0, conflicts = 0, from = 0;
  const changed = [];
  while (true) {
    const { data, error } = await c.from('notes').select('id,data,updated_at,deleted,server_updated_at')
      .gt('server_updated_at', since).order('server_updated_at').order('id').range(from, from + 49);
    if (error) throw error;
    for (const row of data) {
      maxSeen = Math.max(maxSeen, ts(row.server_updated_at));
      const r = await db.mergeRemote(row.id, (local, meta) => decide(local, meta, row));
      if (r && (r.put || r.del || r.copy)) { count++; changed.push(row.id); }
      if (r?.copy) { conflicts++; changed.push(r.copy.id); }
    }
    if (data.length < 50) break;
    from += 50;
  }
  await db.putSetting('pullCursor', maxSeen);
  return { count, conflicts, changed };
}

async function push(c, user) {
  const dirty = (await db.allMeta()).filter(m => m.dirty);
  const rows = [];
  for (const m of dirty) {
    if (m.deleted) { rows.push({ id: m.id, user_id: user.id, data: {}, updated_at: m.at || Date.now(), deleted: true }); continue; }
    const note = await db.getNote(m.id);
    if (!note) continue;
    rows.push({ id: note.id, user_id: user.id, data: note, updated_at: note.updatedAt, deleted: false });
  }
  // Batch by size so a few big notes don't make one huge request.
  let batch = [], bytes = 0, pushed = 0;
  const flush = async () => {
    if (!batch.length) return;
    const { data, error } = await c.from('notes').upsert(batch).select('id,server_updated_at');
    if (error) throw error;
    const sent = new Map(batch.map(r => [r.id, r.updated_at]));
    for (const r of data) await db.markPushed(r.id, sent.get(r.id), ts(r.server_updated_at));
    pushed += batch.length; batch = []; bytes = 0;
  };
  for (const r of rows) {
    const size = JSON.stringify(r).length;
    if (batch.length && bytes + size > MAX_BATCH_BYTES) await flush();
    batch.push(r); bytes += size;
  }
  await flush();
  return pushed;
}

export const photoPath = (userId, photoId) => `${userId}/${photoId}.jpg`;

async function pushPhotos(c, user) {
  const waiting = (await db.allPhotos()).filter(p => !p.uploaded && p.blob);
  let n = 0;
  for (const p of waiting) {
    const { error } = await c.storage.from('photos').upload(photoPath(user.id, p.id), p.blob, { upsert: true, contentType: p.blob.type || 'image/jpeg' });
    if (error) throw error;
    await db.putPhoto({ ...p, uploaded: true });
    n++;
  }
  return n;
}

// Deletes recorded by the old sync (before Dec 2026) become delete marks.
async function migrateLegacyTombstones() {
  const old = await db.getSetting('tombstones');
  if (!old?.length) return;
  for (const t of old) {
    if (!(await db.getNote(t.id))) await db.removeNote(t.id);
  }
  await db.putSetting('tombstones', []);
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => scheduleSync(1000));
  window.addEventListener('offline', refreshStatus);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') syncNow().catch(() => {}); });
}
