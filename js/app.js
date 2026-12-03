import { db, blankNote, newId } from './db.js';
import { migrateNote, needsMigration } from './model.js';
import { storePhoto, photoUrl, photoDataUrl } from './photos.js';
import { lookup, TRANSLATIONS, parseRef } from './bible.js';
import { createSketchPad, compressImage } from './sketch.js';
import { syncConfigured, currentUser, signIn, signUp, signOut, syncNow, scheduleSync, onSynced, onStatus, getProfile, saveProfile } from './sync.js';
import { renderRollup } from './rollup.js';
import { icon } from './icons.js';
import { printNote, shareText, downloadMarkdown } from './export.js';

const app = document.getElementById('app');
let settings = { serviceTypes: ['Zone Service', 'Arrow Service', 'Main Service'], translation: 'NKJV', church: '', apiBibleKey: '', nkjvBibleId: '', customBibleId: '', font: 'hand', theme: 'light' };

// ---------- helpers ----------
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'value') el.value = v;
    else if (k === 'checked') el.checked = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) el.append(k.nodeType ? k : document.createTextNode(k));
  return el;
}

// Textarea that grows with its content (feels like writing on a page).
function grow(attrs) {
  const t = h('textarea', { rows: 1, ...attrs });
  const fit = () => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; };
  t.addEventListener('input', fit);
  requestAnimationFrame(fit);
  return t;
}

function fmtDate(iso) {
  if (!iso) return '';
  return new Date(iso + 'T00:00').toLocaleDateString('en-SG', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

function toast(msg) {
  const t = h('div', { class: 'toast' }, msg);
  document.body.append(t);
  setTimeout(() => t.remove(), 2200);
}

// Sync dot: green synced, amber waiting/syncing, grey offline, red failed, hollow when not signed in.
const STATUS_TEXT = {
  synced: 'All notes synced', pending: 'notes waiting to sync', syncing: 'Syncing…', offline: 'Offline: notes are safe on this phone and will sync later',
  error: 'Sync failed', 'signed-out': 'Not signed in: notes are only on this phone', local: 'Cloud sync is not set up',
};
function syncDot() {
  const dot = h('span', { class: 'dot' });
  const count = h('span', { class: 'dot-n' });
  let state = { status: 'local' };
  const btn = h('button', { class: 'icon-btn sync-dot', 'aria-label': 'Sync status', onclick: async () => {
    if (state.status === 'signed-out' || state.status === 'local') { location.hash = 'settings'; return; }
    if (state.status === 'offline') { toast(STATUS_TEXT.offline); return; }
    try { const r = await syncNow(); if (!r.skipped) toast(r.conflicts ? `Synced. ${r.conflicts} conflict cop${r.conflicts > 1 ? 'ies' : 'y'} saved` : 'All notes synced'); }
    catch (e) { toast('Sync failed: ' + e.message); }
  } }, dot, count);
  let shown = false;
  const off = onStatus(s => {
    if (btn.isConnected) shown = true; else if (shown) { off(); return; }
    state = s;
    btn.dataset.status = s.status;
    count.textContent = (s.status === 'pending' || s.status === 'error') && s.pending ? String(s.pending) : '';
    const label = s.status === 'pending' ? `${s.pending} ${STATUS_TEXT.pending}` : s.status === 'error' ? `${STATUS_TEXT.error}: ${s.error}` : STATUS_TEXT[s.status];
    btn.title = label; btn.setAttribute('aria-label', label);
  });
  return btn;
}

function applyPrefs() {
  document.body.dataset.font = settings.font;
  document.body.dataset.theme = settings.theme;
}

// ---------- router ----------
async function route() {
  const hash = location.hash.slice(1);
  if (hash.startsWith('note/')) return renderEditor(hash.slice(5));
  if (hash === 'settings') return renderSettings();
  if (hash.startsWith('rollup')) return renderRollup(app, h, hash.split('/')[1]);
  return renderList();
}
window.addEventListener('hashchange', route);

// ---------- list ----------
async function renderList() {
  const notes = (await db.allNotes()).sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.updatedAt - a.updatedAt);
  let query = '';
  const listEl = h('div', { class: 'list' });

  function draw() {
    const q = query.toLowerCase();
    const shown = notes.filter(n => !q || JSON.stringify([n.title, n.speaker, n.series, n.verses.map(v => v.ref + v.points.join(' ')), n.takeaways, n.tags, n.blocks.map(b => b.text || b.caption || ''), (n.cgm || []).map(c => [c.q, c.mine, c.shared])]).toLowerCase().includes(q));
    listEl.replaceChildren(...(shown.length ? shown.map(card) : [h('p', { class: 'empty' }, notes.length ? 'No notes match.' : 'No notes yet. Tap + to start your first page.')]));
  }

  function card(n) {
    return h('a', { class: 'card', href: '#note/' + n.id },
      h('div', { class: 'card-date' }, fmtDate(n.date), n.type === 'study' ? ' · Study' : (n.service ? ' · ' + n.service : '')),
      h('div', { class: 'card-title' }, n.title || 'Untitled'),
      h('div', { class: 'card-meta' }, [n.speaker, n.verses.map(v => v.ref).slice(0, 3).join(', ')].filter(Boolean).join(' · ')),
      n.cta && h('div', { class: 'card-cta' + (n.ctaDone ? ' done' : '') }, icon(n.ctaDone ? 'check' : 'circle'), n.cta));
  }

  const year = new Date().getFullYear();
  const thisYear = notes.filter(n => n.type === 'sermon' && (n.date || '').startsWith(String(year)));

  app.replaceChildren(
    h('header', { class: 'top' },
      h('h1', {}, 'Sermon Notes'),
      h('div', {},
        syncDot(),
        h('a', { class: 'icon-btn', href: '#rollup', 'aria-label': 'Monthly and yearly summary' }, icon('chart')),
        h('a', { class: 'icon-btn', href: '#settings', 'aria-label': 'Settings' }, icon('settings')))),
    h('div', { class: 'stats' }, `${thisYear.length} sermon${thisYear.length === 1 ? '' : 's'} in ${year}`),
    await backupBanner(notes.length),
    h('input', { class: 'search', type: 'search', placeholder: 'Search notes, verses, speakers…', oninput: e => { query = e.target.value; draw(); } }),
    listEl,
    h('div', { class: 'fab-row' },
      h('button', { class: 'fab secondary', onclick: () => createNote('study') }, '+ Study'),
      h('button', { class: 'fab', onclick: () => createNote('sermon') }, '+ Sermon')),
  );
  draw();
}

// Shown when nothing has backed the notes up for 30 days (no cloud sync and no exported file).
async function backupBanner(count) {
  if (!count) return null;
  const month = 30 * 24 * 3600 * 1000, now = Date.now();
  const lastSync = (await currentUser()) ? (await db.getSetting('lastSyncedAt')) || 0 : 0;
  const lastBackup = (await db.getSetting('lastBackupAt')) || 0;
  if (now - lastSync < month || now - lastBackup < month) return null;
  return h('a', { class: 'banner', href: '#settings' }, lastBackup
    ? `Last backup was ${Math.floor((now - lastBackup) / 86400000)} days ago. Tap to sign in or export a copy.`
    : 'Your notes are only on this phone. Tap to sign in or export a backup.');
}

async function createNote(type) {
  const n = blankNote(type, { church: settings.church });
  if (type === 'sermon') {
    // Prefill speaker/service from the most recent sermon to save typing.
    const last = (await db.allNotes()).filter(x => x.type === 'sermon').sort((a, b) => b.updatedAt - a.updatedAt)[0];
    if (last && !settings.serviceTypes.length) n.service = last.service;
  }
  await db.saveNote(n);
  scheduleSync();
  location.hash = 'note/' + n.id;
}

// ---------- editor ----------
async function renderEditor(id) {
  const note = await db.getNote(id);
  if (!note) { location.hash = ''; return; }
  const allNotes = await db.allNotes();
  const speakers = [...new Set(allNotes.map(n => n.speaker).filter(Boolean))];
  const songs = [...new Set(allNotes.flatMap(n => n.setlist.map(s => s.song)).filter(Boolean))];

  let saveTimer;
  const status = h('span', { class: 'save-status' }, 'Saved');
  function save() {
    status.textContent = 'Saving…';
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      note.updatedAt = Date.now();
      await db.saveNote(note);
      status.textContent = 'Saved';
      scheduleSync();
    }, 500);
  }
  const bind = (obj, key) => ({ value: obj[key] || '', oninput: e => { obj[key] = e.target.value; save(); } });

  const page = h('main', { class: 'page style-' + note.pageStyle });

  // Service type: pick from a customisable list (edit it in Settings, or add one here).
  function serviceSelect() {
    if (!note.service) { note.service = settings.serviceTypes[0] || ''; save(); }
    const opts = [...new Set([...settings.serviceTypes, note.service].filter(Boolean))];
    const sel = h('select', { class: 'service', 'aria-label': 'Service type', onchange: e => {
      if (e.target.value === '__new') {
        const name = (prompt('New service type') || '').trim();
        if (name) {
          if (!settings.serviceTypes.includes(name)) { settings.serviceTypes.push(name); db.putSetting('prefs', settings); }
          note.service = name; save();
        }
        sel.replaceWith(serviceSelect());
        return;
      }
      note.service = e.target.value; save();
    } },
      opts.map(o => h('option', { value: o, selected: o === note.service }, o)),
      h('option', { value: '__new' }, '+ New type…'));
    return sel;
  }
  const isSermon = note.type === 'sermon';

  // Header
  const header = h('section', { class: 'sec head' },
    h('div', { class: 'row' },
      h('input', { type: 'date', class: 'date', ...bind(note, 'date') }),
      isSermon && serviceSelect()),
    grow({ class: 'title', placeholder: isSermon ? 'Sermon title' : 'Study topic', ...bind(note, 'title') }),
    h('div', { class: 'row' },
      h('input', { list: 'speakers', placeholder: isSermon ? 'Speaker' : 'Source (optional)', ...bind(note, 'speaker') })),
    h('datalist', { id: 'speakers' }, speakers.map(s => h('option', { value: s }))),
    h('datalist', { id: 'songs' }, songs.map(s => h('option', { value: s }))),
  );

  // Setlist
  const setlistEl = h('div', { class: 'setlist' });
  function drawSetlist() {
    setlistEl.replaceChildren(...note.setlist.map((s, i) => h('div', { class: 'row song' },
      h('span', { class: 'num' }, `${i + 1}.`),
      h('input', { list: 'songs', placeholder: 'Song', ...bind(s, 'song') }),
      h('button', { class: 'x', 'aria-label': 'Remove song', onclick: () => { note.setlist.splice(i, 1); drawSetlist(); save(); } }, icon('close')))));
  }
  drawSetlist();
  const setlistSec = isSermon && h('section', { class: 'sec' },
    h('h2', {}, icon('music'), 'Setlist'), setlistEl,
    h('button', { class: 'add', onclick: () => { note.setlist.push({ song: '', artist: '' }); drawSetlist(); save(); setlistEl.lastChild?.querySelector('input')?.focus(); } }, '+ song'));

  // Verses
  const versesEl = h('div', { class: 'verses' });
  function verseCard(v, i) {
    const pts = h('ul', { class: 'points' });
    function drawPoints() {
      pts.replaceChildren(...v.points.map((p, j) => {
        const t = grow({ value: p, placeholder: j === 0 ? 'Notes on this verse…' : '', oninput: e => { v.points[j] = e.target.value; save(); } });
        t.addEventListener('keydown', e => {
          if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); v.points.splice(j + 1, 0, ''); drawPoints(); save(); pts.children[j + 1].querySelector('textarea').focus(); }
          if (e.key === 'Backspace' && !t.value && v.points.length > 1) { e.preventDefault(); v.points.splice(j, 1); drawPoints(); save(); pts.children[Math.max(0, j - 1)].querySelector('textarea').focus(); }
        });
        return h('li', {}, t);
      }));
    }
    drawPoints();
    const textEl = h('blockquote', { class: 'verse-text' }, v.text || '');
    return h('div', { class: 'verse' },
      h('div', { class: 'tape' }),
      h('div', { class: 'verse-head' },
        h('strong', {}, v.ref), h('span', { class: 'tr' }, v.translation || ''),
        h('button', { class: 'x', 'aria-label': 'Remove verse', onclick: () => { if (confirm(`Remove ${v.ref}?`)) { note.verses.splice(i, 1); drawVerses(); save(); } } }, icon('close'))),
      textEl,
      pts,
      h('button', { class: 'add small', onclick: () => { v.points.push(''); drawPoints(); save(); pts.lastChild.querySelector('textarea').focus(); } }, '+ pointer'));
  }
  function drawVerses() { versesEl.replaceChildren(...note.verses.map(verseCard)); }
  drawVerses();

  const refInput = h('input', { class: 'ref-input', placeholder: 'Add verse: heb 11:1-3', enterkeyhint: 'go' });
  const trSelect = h('select', { class: 'tr-select', onchange: e => { settings.translation = e.target.value; db.putSetting('prefs', settings); } },
    TRANSLATIONS.map(t => h('option', { value: t.id, selected: t.id === settings.translation }, t.id === 'CUSTOM' ? 'Other' : t.id)));
  async function addVerse() {
    const raw = refInput.value.trim();
    if (!raw) return;
    const parsed = parseRef(raw);
    if (!parsed) { toast("Couldn't read that reference. Try 'heb 11:1-3'."); return; }
    let tr = settings.translation;
    const needsKey = TRANSLATIONS.find(t => t.id === tr)?.provider === 'apibible';
    if (needsKey && !(settings.apiBibleKey && (tr === 'NKJV' ? settings.nkjvBibleId : settings.customBibleId))) {
      tr = 'KJV';
      toast('NKJV needs an API.Bible key in Settings. Using KJV for now.');
    }
    const v = { id: newId(), ref: parsed.label, text: 'Looking up…', translation: tr, points: [''] };
    note.verses.push(v); refInput.value = ''; drawVerses(); save();
    try {
      const r = await lookup(raw, tr, settings);
      v.text = r.text;
    } catch (err) {
      v.text = '';
      toast(navigator.onLine ? err.message : 'Offline: verse added, text will need a lookup later');
    }
    drawVerses(); save();
    versesEl.lastChild?.querySelector('.points textarea')?.focus();
  }
  refInput.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addVerse(); } });
  const versesSec = h('section', { class: 'sec' },
    h('h2', {}, icon('cross'), 'Verses'), versesEl,
    h('div', { class: 'row add-verse' }, refInput, trSelect, h('button', { class: 'go', onclick: addVerse }, 'Add')));

  // Journal blocks (free notes, sketches, photos)
  const blocksEl = h('div', { class: 'blocks' });
  function blockEl(b, i) {
    const remove = h('button', { class: 'x', 'aria-label': 'Remove', onclick: () => { if (confirm('Remove this block?')) { note.blocks.splice(i, 1); drawBlocks(); save(); } } }, icon('close'));
    const move = h('div', { class: 'move' },
      i > 0 && h('button', { 'aria-label': 'Move up', onclick: () => { [note.blocks[i - 1], note.blocks[i]] = [note.blocks[i], note.blocks[i - 1]]; drawBlocks(); save(); } }, icon('up')),
      remove);
    if (b.kind === 'text') return h('div', { class: 'block text' }, move, grow({ placeholder: 'Write freely…', ...bind(b, 'text') }));
    if (b.kind === 'sketch') return h('div', { class: 'block' }, move, createSketchPad(b, save));
    if (b.kind === 'photo') {
      const img = h('img', { alt: b.caption || 'Photo' });
      photoUrl(b).then(src => { if (src) img.src = src; else img.alt = 'Photo not on this phone yet. Sign in to load it.'; });
      return h('figure', { class: 'block photo' }, move, img,
      h('input', { class: 'caption', placeholder: 'Caption', ...bind(b, 'caption') }));
    }
  }
  function drawBlocks() { blocksEl.replaceChildren(...note.blocks.map(blockEl)); }
  drawBlocks();
  const photoInput = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: async e => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const photoId = await storePhoto(await compressImage(f));
      note.blocks.push({ id: newId(), kind: 'photo', photoId, caption: '' });
      drawBlocks(); save();
    } catch { toast("Couldn't load that photo"); }
    e.target.value = '';
  } });
  const blocksSec = h('section', { class: 'sec' },
    h('h2', {}, icon('pen'), 'Notes & sketches'), blocksEl,
    h('div', { class: 'row tools' },
      h('button', { class: 'add', onclick: () => { note.blocks.push({ id: newId(), kind: 'text', text: '' }); drawBlocks(); save(); blocksEl.lastChild.querySelector('textarea').focus(); } }, '+ text'),
      h('button', { class: 'add', onclick: () => { note.blocks.push({ id: newId(), kind: 'sketch', strokes: [] }); drawBlocks(); save(); } }, '+ sketch'),
      h('button', { class: 'add', onclick: () => photoInput.click() }, '+ photo'),
      photoInput));

  // Takeaways
  const takeEl = h('ol', { class: 'takeaways' });
  function drawTakeaways() {
    takeEl.replaceChildren(...note.takeaways.map((t, i) => {
      const ta = grow({ value: t, placeholder: 'What stuck with you?', oninput: e => { note.takeaways[i] = e.target.value; save(); } });
      ta.addEventListener('keydown', e => {
        if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); note.takeaways.splice(i + 1, 0, ''); drawTakeaways(); save(); takeEl.children[i + 1].querySelector('textarea').focus(); }
        if (e.key === 'Backspace' && !ta.value && note.takeaways.length > 1) { e.preventDefault(); note.takeaways.splice(i, 1); drawTakeaways(); save(); }
      });
      return h('li', {}, ta);
    }));
  }
  drawTakeaways();
  const takeSec = h('section', { class: 'sec' }, h('h2', {}, icon('star'), 'Takeaways'), takeEl);

  // CTA
  const ctaSec = h('section', { class: 'sec cta' },
    h('h2', {}, icon('arrow'), 'Call to action'),
    h('label', { class: 'row cta-row' },
      h('input', { type: 'checkbox', checked: note.ctaDone, onchange: e => { note.ctaDone = e.target.checked; save(); } }),
      grow({ placeholder: 'What will I do this week?', ...bind(note, 'cta') })));

  // CGM (small group after service): questions, my answer, what others shared
  note.cgm = note.cgm || [];
  const cgmEl = h('div', { class: 'cgm' });
  function drawCgm() {
    cgmEl.replaceChildren(...note.cgm.map((c, i) => h('div', { class: 'cgm-q' },
      h('div', { class: 'row' },
        h('span', { class: 'qnum' }, `Q${i + 1}`),
        grow({ class: 'q', placeholder: 'Question from the CGM guide…', ...bind(c, 'q') }),
        h('button', { class: 'x', 'aria-label': 'Remove question', onclick: () => {
          if ((c.q || c.mine || c.shared) && !confirm(`Remove Q${i + 1}?`)) return;
          note.cgm.splice(i, 1); drawCgm(); save(); } }, icon('close'))),
      h('div', { class: 'cgm-label' }, 'My thoughts'),
      grow({ placeholder: 'What I think / will share…', ...bind(c, 'mine') }),
      h('div', { class: 'cgm-label' }, 'What others shared'),
      grow({ placeholder: 'Insights from the group…', ...bind(c, 'shared') }))));
  }
  drawCgm();
  const cgmSec = h('section', { class: 'sec' },
    h('h2', {}, icon('cup'), 'CGM'), cgmEl,
    h('button', { class: 'add', onclick: () => { note.cgm.push({ q: '', mine: '', shared: '' }); drawCgm(); save(); cgmEl.lastChild.querySelector('textarea').focus(); } }, '+ question'));

  // References
  const refsEl = h('div', { class: 'refs' });
  function drawRefs() {
    refsEl.replaceChildren(...note.references.map((r, i) => h('div', { class: 'row ref' },
      h('input', { placeholder: 'Book, article, podcast…', ...bind(r, 'label') }),
      h('input', { type: 'url', placeholder: 'Link (optional)', ...bind(r, 'url') }),
      r.url && h('a', { href: r.url, target: '_blank', rel: 'noopener', class: 'open', 'aria-label': 'Open link' }, icon('external')),
      h('button', { class: 'x', 'aria-label': 'Remove reference', onclick: () => { note.references.splice(i, 1); drawRefs(); save(); } }, icon('close')))));
  }
  drawRefs();
  const refsSec = h('section', { class: 'sec' },
    h('h2', {}, icon('book'), 'References'), refsEl,
    h('button', { class: 'add', onclick: () => { note.references.push({ label: '', url: '' }); drawRefs(); save(); refsEl.lastChild.querySelector('input').focus(); } }, '+ reference'));

  // Tags + AI placeholder
  const tagsSec = h('section', { class: 'sec' },
    isSermon && h('h2', {}, icon('book'), 'Church'),
    isSermon && h('input', { placeholder: 'Church name', ...bind(note, 'church') }),
    h('h2', {}, icon('layers'), 'Series'),
    h('input', { placeholder: 'e.g. Hebrews: Better', ...bind(note, 'series') }),
    h('h2', {}, icon('tag'), 'Tags'),
    h('input', { placeholder: 'faith, prayer, identity', value: note.tags.join(', '), oninput: e => { note.tags = e.target.value.split(',').map(s => s.trim()).filter(Boolean); save(); } }),
    note.aiSummary && h('div', { class: 'ai' }, h('strong', {}, 'Summary: '), note.aiSummary));

  // Fixed header (title, date, speaker) always on top; everything else lives in tabs.
  const tabs = [
    isSermon && { id: 'setlist', ic: 'music', label: 'Setlist', secs: [setlistSec], filled: () => note.setlist.some(s => s.song) },
    { id: 'verses', ic: 'cross', label: 'Verses', secs: [versesSec], filled: () => note.verses.length > 0 },
    { id: 'notes', ic: 'pen', label: 'Notes', secs: [blocksSec], filled: () => note.blocks.length > 0 },
    { id: 'takeaways', ic: 'star', label: 'Takeaways', secs: [takeSec, isSermon && ctaSec].filter(Boolean), filled: () => note.takeaways.some(Boolean) || !!note.cta },
    isSermon && { id: 'cgm', ic: 'cup', label: 'CGM', secs: [cgmSec], filled: () => note.cgm.some(c => c.q || c.mine || c.shared) },
    { id: 'more', ic: 'more', label: 'More', secs: [refsSec, tagsSec], filled: () => note.references.length > 0 || note.tags.length > 0 || !!note.series },
  ].filter(Boolean);
  const body = h('div', { class: 'tab-body' });
  const tabBar = h('nav', { class: 'tabs', role: 'tablist' });
  function showTab(id) {
    const t = tabs.find(x => x.id === id) || tabs[0];
    note.lastTab = t.id;
    tabBar.replaceChildren(...tabs.map(x => h('button', {
      role: 'tab', 'aria-selected': String(x.id === t.id), class: 'tab' + (x.id === t.id ? ' on' : '') + (x.filled() ? ' has' : ''),
      onclick: () => { showTab(x.id); save(); } }, icon(x.ic), x.label)));
    body.className = 'tab-body' + (t.id === 'more' ? '' : ' hide-first-h');
    body.replaceChildren(...t.secs);
    tabBar.querySelector('.on')?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }
  showTab(note.lastTab || (isSermon ? 'setlist' : 'verses'));
  page.append(header, tabBar, body);

  const styleBtn = h('button', { class: 'icon-btn', 'aria-label': 'Page style', onclick: () => {
    const order = ['lined', 'dotted', 'plain'];
    note.pageStyle = order[(order.indexOf(note.pageStyle) + 1) % 3];
    page.className = 'page style-' + note.pageStyle; save(); toast(`Page: ${note.pageStyle}`);
  } }, icon('page'));
  const exportBtn = h('button', { class: 'icon-btn', 'aria-label': 'Export this note', onclick: () => {
    const close = () => sheet.remove();
    const item = (ic, label, fn) => h('button', { class: 'sheet-item', onclick: async () => { close(); await fn(); } }, icon(ic), label);
    const sheet = h('div', { class: 'sheet-backdrop', onclick: e => { if (e.target === sheet) close(); } },
      h('div', { class: 'sheet' },
        h('div', { class: 'sheet-title' }, 'Export this note'),
        item('pdf', 'Save as PDF / Print', () => printNote(note)),
        item('message', 'Share as text', async () => { const r = await shareText(note); if (r === 'copied') toast('Copied to clipboard'); }),
        item('download', 'Download as Markdown file', () => downloadMarkdown(note)),
        h('button', { class: 'sheet-item cancel', onclick: close }, 'Cancel')));
    document.body.append(sheet);
  } }, icon('share'));
  const delBtn = h('button', { class: 'icon-btn danger', 'aria-label': 'Delete note', onclick: async () => {
    if (confirm('Delete this whole note? This cannot be undone.')) { await db.removeNote(note.id); scheduleSync(500); location.hash = ''; }
  } }, icon('trash'));

  app.replaceChildren(
    h('header', { class: 'top' },
      h('a', { class: 'icon-btn', href: '#', 'aria-label': 'Back' }, icon('back')),
      status,
      h('div', {}, syncDot(), exportBtn, styleBtn, delBtn)),
    page);
  window.scrollTo(0, 0);
}

// ---------- settings ----------
async function renderSettings() {
  const bind = key => ({ value: settings[key] || '', oninput: e => { settings[key] = e.target.value; db.putSetting('prefs', settings); } });
  const exportBtn = h('button', { class: 'add', onclick: async () => {
    // A full backup: notes plus their photos, so it can rebuild everything on its own.
    const notes = await db.allNotes();
    const photos = {};
    for (const n of notes) for (const b of n.blocks) if (b.kind === 'photo' && b.photoId) photos[b.photoId] = await photoDataUrl(b);
    const data = JSON.stringify({ exportedAt: new Date().toISOString(), format: 2, notes, photos }, null, 1);
    await db.putSetting('lastBackupAt', Date.now());
    const a = h('a', { href: URL.createObjectURL(new Blob([data], { type: 'application/json' })), download: `sermon-notes-${new Date().toISOString().slice(0, 10)}.json` });
    a.click();
  } }, 'Export all notes (JSON)');
  const importInput = h('input', { type: 'file', accept: 'application/json', hidden: true, onchange: async e => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const { notes, photos = {} } = JSON.parse(await f.text());
      if (!Array.isArray(notes)) throw new Error('bad file');
      let added = 0, skipped = 0;
      for (const raw of notes) {
        const { note, photos: inline } = migrateNote(raw, { church: settings.church });
        // Never overwrite a newer copy already on this phone.
        const local = await db.getNote(note.id);
        if (local && (local.updatedAt || 0) >= (note.updatedAt || 0)) { skipped++; continue; }
        for (const p of inline) await storePhoto(p.dataUrl, p.id);
        for (const b of note.blocks) if (b.photoId && photos[b.photoId]) await storePhoto(photos[b.photoId], b.photoId);
        await db.saveNote(note);
        added++;
      }
      toast(`Imported ${added} note${added === 1 ? '' : 's'}${skipped ? `, kept ${skipped} newer cop${skipped === 1 ? 'y' : 'ies'} already here` : ''}`);
      scheduleSync(500);
    } catch { toast("That file isn't a valid export"); }
    e.target.value = '';
  } });

  app.replaceChildren(
    h('header', { class: 'top' }, h('a', { class: 'icon-btn', href: '#', 'aria-label': 'Back' }, icon('back')), h('h1', {}, 'Settings'), h('span')),
    h('main', { class: 'page style-plain settings' },
      await accountSection(),
      h('section', { class: 'sec' },
        h('h2', {}, 'Look'),
        h('label', {}, 'Writing font ',
          h('select', { onchange: e => { settings.font = e.target.value; applyPrefs(); db.putSetting('prefs', settings); } },
            ['hand', 'neat', 'clean'].map(f => h('option', { value: f, selected: settings.font === f }, { hand: 'Handwritten (Caveat)', neat: 'Neat hand (Patrick Hand)', clean: 'Clean (system)' }[f])))),
        h('label', {}, 'Theme ',
          h('select', { onchange: e => { settings.theme = e.target.value; applyPrefs(); db.putSetting('prefs', settings); } },
            ['light', 'dark'].map(t => h('option', { value: t, selected: settings.theme === t }, t === 'light' ? 'Paper' : 'Dark (for service)'))))),
      h('section', { class: 'sec' },
        h('h2', {}, 'Church'),
        h('p', { class: 'hint' }, 'Added to new sermon notes. Church, date and service together will later match your notes with friends\' notes on the same sermon.'),
        h('input', { placeholder: 'Church name', ...bind('church') })),
      h('section', { class: 'sec' },
        h('h2', {}, 'Service types'),
        h('p', { class: 'hint' }, 'One per line. The first one is the default for new sermons.'),
        (() => { const t = h('textarea', { class: 'service-types', rows: 4, value: settings.serviceTypes.join('\n'), oninput: e => {
          settings.serviceTypes = e.target.value.split('\n').map(x => x.trim()).filter(Boolean); db.putSetting('prefs', settings); } }); return t; })()),
      h('section', { class: 'sec' },
        h('h2', {}, 'Bible'),
        h('label', {}, 'Default translation ',
          h('select', { onchange: e => { settings.translation = e.target.value; db.putSetting('prefs', settings); } },
            TRANSLATIONS.map(t => h('option', { value: t.id, selected: t.id === settings.translation }, t.name)))),
        h('p', { class: 'hint' }, 'KJV, WEB, ASV, BBE and YLT work with no setup. NKJV needs a free key from scripture.api.bible and the NKJV Bible ID shown in your API.Bible dashboard.'),
        h('label', {}, 'API.Bible key ', h('input', { type: 'password', autocomplete: 'off', ...bind('apiBibleKey') })),
        h('label', {}, 'NKJV Bible ID ', h('input', { ...bind('nkjvBibleId') })),
        h('label', {}, 'Other Bible ID ', h('input', { ...bind('customBibleId') }))),
      h('section', { class: 'sec' },
        h('h2', {}, 'Backup'),
        h('p', { class: 'hint' }, 'Notes always save on this phone first. Export a copy now and then as an extra backup.'),
        exportBtn, ' ', h('button', { class: 'add', onclick: () => importInput.click() }, 'Import'), importInput)));
}

// ---------- cloud sync account ----------
async function accountSection() {
  const sec = h('section', { class: 'sec' }, h('h2', {}, 'Cloud sync'));
  if (!syncConfigured()) { sec.append(h('p', { class: 'hint' }, 'Cloud sync is not set up yet.')); return sec; }
  const user = await currentUser();
  if (user) {
    const last = await db.getSetting('lastSyncedAt');
    const info = h('p', { class: 'hint' }, `Signed in as ${user.email}. Last synced: ${last ? new Date(last).toLocaleString('en-SG') : 'never'}.`);
    const nameInput = h('input', { placeholder: 'How friends will see you', autocomplete: 'name' });
    getProfile().then(p => { nameInput.value = p?.display_name || ''; }).catch(() => {});
    let nameTimer;
    nameInput.addEventListener('input', () => {
      clearTimeout(nameTimer);
      nameTimer = setTimeout(() => saveProfile({ display_name: nameInput.value.trim() }).catch(e => toast('Could not save name: ' + e.message)), 800);
    });
    sec.append(info,
      h('label', {}, 'Display name ', nameInput),
      h('button', { class: 'add', onclick: async () => {
        try { const r = await syncNow(); toast(r.skipped ? 'Offline: will sync later' : `Synced (${r.pushed} up, ${r.pulled} down${r.conflicts ? `, ${r.conflicts} conflict copies` : ''})`); renderSettings(); }
        catch (e) { toast('Sync failed: ' + e.message); }
      } }, 'Sync now'), ' ',
      h('button', { class: 'add', onclick: async () => { if (confirm('Sign out? Notes stay on this phone.')) { await signOut(); renderSettings(); } } }, 'Sign out'));
    return sec;
  }
  const email = h('input', { type: 'email', placeholder: 'you@email.com', autocomplete: 'email' });
  const pw = h('input', { type: 'password', placeholder: 'Password', autocomplete: 'current-password' });
  sec.append(
    h('p', { class: 'hint' }, 'Sign in to back up your notes and sync them across devices.'),
    h('label', {}, 'Email ', email),
    h('label', {}, 'Password ', pw),
    h('button', { class: 'add', onclick: async () => {
      try { await signIn(email.value.trim(), pw.value); toast('Signed in and synced'); renderSettings(); }
      catch (e) { toast('Sign-in failed: ' + e.message); }
    } }, 'Sign in'), ' ',
    h('button', { class: 'add', onclick: async () => {
      if (pw.value.length < 8) { toast('Use a password of at least 8 characters'); return; }
      try { await signUp(email.value.trim(), pw.value); toast('Account created. Tap the link in your email once, then Sign in.'); }
      catch (e) { toast('Could not create account: ' + e.message); }
    } }, 'First time? Create account'));
  return sec;
}

// Upgrades notes saved by older versions of the app (moves photos out, adds version numbers).
async function migrateAll() {
  for (const n of await db.allNotes()) {
    if (!needsMigration(n)) continue;
    const { note, photos } = migrateNote(n, { church: settings.church });
    for (const p of photos) await storePhoto(p.dataUrl, p.id);
    await db.saveNote(note);
  }
}

// ---------- boot ----------
(async () => {
  settings = { ...settings, ...((await db.getSetting('prefs')) || {}) };
  applyPrefs();
  // Ask the browser not to clear this app's storage when the phone is low on space.
  navigator.storage?.persist?.().catch(() => {});
  await migrateAll();
  route();
  onSynced(({ changed = [] }) => {
    if (!changed.length) return;
    const open = location.hash.startsWith('#note/') ? location.hash.slice(6) : null;
    // Redraw if the list may have changed, or the open note was updated from another device.
    if (!open || changed.includes(open)) route();
  });
  syncNow().catch(() => {});
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js');
})();
