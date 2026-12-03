// The shape of a note, and how older notes are upgraded to it.
// Every note carries a version number (v). When the shape changes, bump NOTE_VERSION
// and add a step to migrateNote, so old notes, backups and other devices upgrade themselves.
export const NOTE_VERSION = 2;

export function newId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

export function localToday() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

const slug = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// Identifies "the same sermon" across people: church + date + service.
// Used later to line up friends' notes on one sermon. Empty for study notes.
export function sermonKey(n) {
  if (n.type !== 'sermon' || !n.date) return '';
  return [slug(n.church) || 'church', n.date, slug(n.service) || 'service'].join('|');
}

export function blankNote(type = 'sermon', defaults = {}) {
  const note = {
    v: NOTE_VERSION,
    id: newId(),
    type,               // 'sermon' | 'study'
    date: localToday(),
    church: defaults.church || '',
    service: '',
    title: '',
    speaker: '',
    series: '',
    setlist: [],        // [{song, artist}]
    verses: [],         // [{id, ref, text, translation, points: [string]}]
    blocks: [],         // [{id, kind: 'text'|'sketch'|'photo', text?, strokes?, aspect?, photoId?, caption?}]
    takeaways: [''],
    cta: '',
    ctaDone: false,
    references: [],     // [{label, url}]
    cgm: [],            // [{q, mine, shared}]
    tags: [],
    aiSummary: '',
    aiThemes: [],
    pageStyle: 'lined', // 'lined' | 'dotted' | 'plain'
    sermonKey: '',
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  note.sermonKey = sermonKey(note);
  return note;
}

const ARRAYS = ['setlist', 'verses', 'blocks', 'references', 'cgm', 'tags', 'aiThemes'];

// Upgrades a note of any older version. Returns the new note, plus any photos that were
// stored inside the note (as data URLs) so the caller can move them to the photo store.
// Safe to run more than once.
export function migrateNote(n, defaults = {}) {
  const note = { ...n };
  const photos = [];
  for (const k of ARRAYS) if (!Array.isArray(note[k])) note[k] = [];
  if (!Array.isArray(note.takeaways) || !note.takeaways.length) note.takeaways = [''];
  note.type = note.type || 'sermon';
  note.pageStyle = note.pageStyle || 'lined';
  if (note.church == null) note.church = defaults.church || '';
  note.blocks = note.blocks.map(b => {
    if (b.kind === 'photo' && b.photo && !b.photoId) {
      // Block ids are only unique inside one note, so the photo id includes the note id.
      // It is the same on every device, so two phones upgrading the same note agree.
      const id = `${note.id}-${b.id || newId()}`;
      photos.push({ id, dataUrl: b.photo });
      const { photo, ...rest } = b;
      return { ...rest, photoId: id };
    }
    if (b.kind === 'sketch' && 'png' in b) {
      const { png, ...rest } = b;
      return rest;
    }
    return b;
  });
  note.sermonKey = sermonKey(note);
  note.v = NOTE_VERSION;
  return { note, photos };
}

export const needsMigration = n => n.v !== NOTE_VERSION || n.blocks?.some(b => (b.kind === 'photo' && b.photo) || (b.kind === 'sketch' && 'png' in b));

// Compares two notes by content, ignoring fields that change without a real edit.
export function sameContent(a, b) {
  const strip = n => { const { updatedAt, lastTab, ...rest } = n || {}; return rest; };
  return stableStringify(strip(a)) === stableStringify(strip(b));
}

function stableStringify(v) {
  if (Array.isArray(v)) return '[' + v.map(stableStringify).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => JSON.stringify(k) + ':' + stableStringify(v[k])).join(',') + '}';
  return JSON.stringify(v);
}
