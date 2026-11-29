// Cloud sync: local-first. Notes always save to the phone first, then sync to Supabase when online.
import { db } from './db.js';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

let client = null;
let syncing = false;
let timer = null;
const listeners = new Set();

export const syncConfigured = () => !!(SUPABASE_URL && SUPABASE_ANON_KEY);
export const onSynced = fn => listeners.add(fn);

async function getClient() {
  if (!syncConfigured()) return null;
  if (client) return client;
  const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2');
  client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: true, detectSessionInUrl: false } });
  return client;
}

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
  await db.putSetting('lastPull', 0);
  await db.putSetting('lastPush', 0);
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
}

export function scheduleSync(delay = 4000) {
  if (!syncConfigured()) return;
  clearTimeout(timer);
  timer = setTimeout(() => syncNow().catch(() => {}), delay);
}

export async function syncNow() {
  if (syncing || !navigator.onLine) return { skipped: true };
  const c = await getClient();
  if (!c) return { skipped: true };
  const user = await currentUser();
  if (!user) return { skipped: true };
  syncing = true;
  try {
    // 1. Push local changes since last push (including deletions).
    const lastPush = (await db.getSetting('lastPush')) || 0;
    const notes = (await db.allNotes()).filter(n => n.updatedAt > lastPush);
    const tombstones = (await db.getSetting('tombstones')) || [];
    const rows = [
      ...notes.map(n => ({ id: n.id, user_id: user.id, data: n, updated_at: n.updatedAt, deleted: false })),
      ...tombstones.map(t => ({ id: t.id, user_id: user.id, data: {}, updated_at: t.at, deleted: true })),
    ];
    const pushStart = Date.now();
    for (let i = 0; i < rows.length; i += 20) {
      const { error } = await c.from('notes').upsert(rows.slice(i, i + 20));
      if (error) throw error;
    }
    await db.putSetting('lastPush', pushStart);
    await db.putSetting('tombstones', []);

    // 2. Pull anything newer from other devices.
    const lastPull = (await db.getSetting('lastPull')) || 0;
    let maxSeen = lastPull, pulled = 0, from = 0;
    while (true) {
      const { data, error } = await c.from('notes').select('id,data,updated_at,deleted')
        .gt('updated_at', lastPull).order('updated_at').range(from, from + 49);
      if (error) throw error;
      for (const row of data) {
        maxSeen = Math.max(maxSeen, row.updated_at);
        const local = await db.getNote(row.id);
        if (local && local.updatedAt >= row.updated_at) continue;
        if (row.deleted) { if (local) await db.deleteNote(row.id); }
        else await db.putNote(row.data);
        pulled++;
      }
      if (data.length < 50) break;
      from += 50;
    }
    await db.putSetting('lastPull', maxSeen);
    await db.putSetting('lastSyncedAt', Date.now());
    listeners.forEach(fn => fn({ pushed: rows.length, pulled }));
    return { pushed: rows.length, pulled };
  } finally {
    syncing = false;
  }
}

export async function recordDeletion(id) {
  const t = (await db.getSetting('tombstones')) || [];
  t.push({ id, at: Date.now() });
  await db.putSetting('tombstones', t);
  scheduleSync(500);
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => scheduleSync(1000));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') syncNow().catch(() => {}); });
}
