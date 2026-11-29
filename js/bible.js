// Verse lookup. Parses refs like "heb 11 1-3", "Heb 11:1-3", "1 cor 13:4", "ps 23".
// Providers:
//   - bible-api.com (no key): KJV, WEB, ASV, BBE, YLT, Darby
//   - API.Bible (free key from scripture.api.bible): NKJV and others, if licensed for the key
import { db } from './db.js';

// [USFM code, display name, ...aliases]
const BOOKS = [
  ['GEN','Genesis','gen','ge','gn'],['EXO','Exodus','exo','ex','exod'],['LEV','Leviticus','lev','lv'],
  ['NUM','Numbers','num','nm','nu'],['DEU','Deuteronomy','deut','deu','dt'],['JOS','Joshua','josh','jos'],
  ['JDG','Judges','judg','jdg','jg'],['RUT','Ruth','ruth','rut','ru'],['1SA','1 Samuel','1sam','1sa','1 sam','1 sa'],
  ['2SA','2 Samuel','2sam','2sa','2 sam','2 sa'],['1KI','1 Kings','1kgs','1ki','1 kings','1 kgs','1 ki'],
  ['2KI','2 Kings','2kgs','2ki','2 kings','2 kgs','2 ki'],['1CH','1 Chronicles','1chr','1ch','1 chron','1 chr','1 ch'],
  ['2CH','2 Chronicles','2chr','2ch','2 chron','2 chr','2 ch'],['EZR','Ezra','ezra','ezr'],['NEH','Nehemiah','neh','ne'],
  ['EST','Esther','esth','est'],['JOB','Job','job','jb'],['PSA','Psalms','ps','psa','psalm','pss'],
  ['PRO','Proverbs','prov','pro','pr','prv'],['ECC','Ecclesiastes','eccl','ecc','ec','qoh'],
  ['SNG','Song of Solomon','song','sos','sng','song of songs','sg'],['ISA','Isaiah','isa','is'],
  ['JER','Jeremiah','jer','je'],['LAM','Lamentations','lam','la'],['EZK','Ezekiel','ezek','eze','ezk'],
  ['DAN','Daniel','dan','da','dn'],['HOS','Hosea','hos','ho'],['JOL','Joel','joel','jl','jol'],['AMO','Amos','amos','am'],
  ['OBA','Obadiah','obad','ob','oba'],['JON','Jonah','jonah','jon','jnh'],['MIC','Micah','mic','mi'],
  ['NAM','Nahum','nah','na','nam'],['HAB','Habakkuk','hab','hb'],['ZEP','Zephaniah','zeph','zep','zp'],
  ['HAG','Haggai','hag','hg'],['ZEC','Zechariah','zech','zec','zc'],['MAL','Malachi','mal','ml'],
  ['MAT','Matthew','matt','mat','mt'],['MRK','Mark','mark','mrk','mk','mr'],['LUK','Luke','luke','luk','lk'],
  ['JHN','John','john','jhn','jn','joh'],['ACT','Acts','acts','act','ac'],['ROM','Romans','rom','ro','rm'],
  ['1CO','1 Corinthians','1cor','1co','1 cor','1 co'],['2CO','2 Corinthians','2cor','2co','2 cor','2 co'],
  ['GAL','Galatians','gal','ga'],['EPH','Ephesians','eph','ep'],['PHP','Philippians','phil','php','pp'],
  ['COL','Colossians','col','co'],['1TH','1 Thessalonians','1thess','1th','1 thess','1 th'],
  ['2TH','2 Thessalonians','2thess','2th','2 thess','2 th'],['1TI','1 Timothy','1tim','1ti','1 tim','1 ti'],
  ['2TI','2 Timothy','2tim','2ti','2 tim','2 ti'],['TIT','Titus','titus','tit','ti'],['PHM','Philemon','phlm','phm','philem'],
  ['HEB','Hebrews','heb','he'],['JAS','James','jas','jam','jm'],['1PE','1 Peter','1pet','1pe','1 pet','1 pe','1 pt'],
  ['2PE','2 Peter','2pet','2pe','2 pet','2 pe','2 pt'],['1JN','1 John','1jn','1john','1 jn','1 john','1 jo'],
  ['2JN','2 John','2jn','2john','2 jn','2 john','2 jo'],['3JN','3 John','3jn','3john','3 jn','3 john','3 jo'],
  ['JUD','Jude','jude','jud'],['REV','Revelation','rev','re','rv','revelations'],
];

function findBook(raw) {
  const k = raw.toLowerCase().replace(/\./g, '').replace(/\s+/g, ' ').trim();
  const kNoSpace = k.replace(/ /g, '');
  for (const [code, name, ...aliases] of BOOKS) {
    const n = name.toLowerCase();
    if (k === n || kNoSpace === n.replace(/ /g, '') || aliases.includes(k) || aliases.includes(kNoSpace)) return { code, name };
  }
  // prefix match on full name, e.g. "phili" -> Philippians
  for (const [code, name] of BOOKS) {
    if (k.length >= 3 && name.toLowerCase().replace(/ /g, '').startsWith(kNoSpace)) return { code, name };
  }
  return null;
}

// Returns { code, book, chapter, vStart, vEnd, label } or null.
export function parseRef(input) {
  const m = input.trim().match(/^([1-3]?\s*[a-zA-Z. ]+?)\s*(\d+)(?:\s*[:.\s]\s*(\d+)(?:\s*[-–]\s*(\d+))?)?\s*$/);
  if (!m) return null;
  const b = findBook(m[1]);
  if (!b) return null;
  const chapter = +m[2];
  const vStart = m[3] ? +m[3] : null;
  const vEnd = m[4] ? +m[4] : vStart;
  let label = `${b.name} ${chapter}`;
  if (vStart) label += `:${vStart}${vEnd && vEnd !== vStart ? '–' + vEnd : ''}`;
  return { code: b.code, book: b.name, chapter, vStart, vEnd, label };
}

export const TRANSLATIONS = [
  { id: 'NKJV', name: 'NKJV (needs API.Bible key)', provider: 'apibible' },
  { id: 'KJV', name: 'KJV', provider: 'bibleapi', key: 'kjv' },
  { id: 'WEB', name: 'WEB (modern, public domain)', provider: 'bibleapi', key: 'web' },
  { id: 'ASV', name: 'ASV', provider: 'bibleapi', key: 'asv' },
  { id: 'BBE', name: 'BBE (simple English)', provider: 'bibleapi', key: 'bbe' },
  { id: 'YLT', name: "YLT (Young's literal)", provider: 'bibleapi', key: 'ylt' },
  { id: 'CUSTOM', name: 'Other API.Bible version (set Bible ID)', provider: 'apibible' },
];

// Known API.Bible id for NKJV can vary by key/licence; the user can override it in Settings.
const DEFAULT_NKJV_ID = '';

async function fetchBibleApi(ref, key) {
  const q = ref.vStart ? `${ref.book} ${ref.chapter}:${ref.vStart}${ref.vEnd !== ref.vStart ? '-' + ref.vEnd : ''}` : `${ref.book} ${ref.chapter}`;
  const res = await fetch(`https://bible-api.com/${encodeURIComponent(q)}?translation=${key}`);
  if (!res.ok) throw new Error(`Lookup failed (${res.status})`);
  const data = await res.json();
  return data.verses.map(v => `${v.verse} ${v.text.trim()}`).join(' ');
}

async function fetchApiBible(ref, settings, translationId) {
  const apiKey = settings.apiBibleKey;
  const bibleId = translationId === 'NKJV' ? (settings.nkjvBibleId || DEFAULT_NKJV_ID) : settings.customBibleId;
  if (!apiKey || !bibleId) throw new Error('Add your API.Bible key and Bible ID in Settings');
  const start = `${ref.code}.${ref.chapter}${ref.vStart ? '.' + ref.vStart : ''}`;
  const end = ref.vEnd && ref.vEnd !== ref.vStart ? `-${ref.code}.${ref.chapter}.${ref.vEnd}` : '';
  const url = `https://api.scripture.api.bible/v1/bibles/${bibleId}/passages/${start}${end}` +
    `?content-type=text&include-notes=false&include-titles=false&include-chapter-numbers=false&include-verse-numbers=true`;
  const res = await fetch(url, { headers: { 'api-key': apiKey } });
  if (!res.ok) throw new Error(`API.Bible lookup failed (${res.status})`);
  const data = await res.json();
  return data.data.content.replace(/\s+/g, ' ').replace(/\[(\d+)\]/g, '$1').trim();
}

export async function lookup(input, translationId, settings) {
  const ref = parseRef(input);
  if (!ref) throw new Error("Couldn't read that reference. Try 'heb 11:1-3'.");
  const t = TRANSLATIONS.find(x => x.id === translationId) || TRANSLATIONS[1];
  const cacheKey = `${t.id}|${ref.label}`;
  const cached = await db.getCache(cacheKey);
  if (cached) return { ref, text: cached, translation: t.id };
  const text = t.provider === 'bibleapi' ? await fetchBibleApi(ref, t.key) : await fetchApiBible(ref, settings, t.id);
  await db.putCache(cacheKey, text);
  return { ref, text, translation: t.id };
}
