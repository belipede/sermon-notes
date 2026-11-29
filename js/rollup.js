// Monthly and yearly summary. All counts are computed here (exact), no AI needed.
import { db } from './db.js';
import { icon } from './icons.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function tally(items) {
  const m = new Map();
  for (const x of items) if (x) m.set(x, (m.get(x) || 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}

const bookOf = ref => (ref.match(/^(.*?)\s+\d+/) || [])[1];

export function stats(notes) {
  const sermons = notes.filter(n => n.type === 'sermon');
  const ctas = sermons.filter(n => n.cta);
  return {
    sermons: sermons.length,
    studies: notes.length - sermons.length,
    verses: notes.reduce((a, n) => a + n.verses.length, 0),
    services: tally(sermons.map(n => n.service)),
    speakers: tally(sermons.map(n => n.speaker)),
    books: tally(notes.flatMap(n => n.verses.map(v => bookOf(v.ref)))),
    themes: tally(notes.flatMap(n => [...(n.tags || []), ...(n.aiThemes || [])].map(t => t.toLowerCase()))),
    songs: tally(sermons.flatMap(n => n.setlist.map(s => s.song))),
    ctaDone: ctas.filter(n => n.ctaDone).length,
    ctaTotal: ctas.length,
    takeaways: notes.flatMap(n => n.takeaways.filter(Boolean).map(t => ({ t, date: n.date, id: n.id }))),
  };
}

export async function renderRollup(app, h, key) {
  const all = await db.allNotes();
  const years = [...new Set(all.map(n => (n.date || '').slice(0, 4)).filter(Boolean))].sort().reverse();
  const nowYear = String(new Date().getFullYear());
  if (!years.includes(nowYear)) years.unshift(nowYear);
  const [year, month] = (key || nowYear).split('-');
  const inScope = all.filter(n => (n.date || '').startsWith(month ? `${year}-${month}` : year));
  const s = stats(inScope);
  const title = month ? `${MONTHS[+month - 1]} ${year}` : `${year} in sermons`;

  const bars = (rows, max = 5) => rows.length
    ? h('div', { class: 'bars' }, rows.slice(0, max).map(([label, n]) =>
        h('div', { class: 'bar-row' },
          h('span', { class: 'bar-label' }, label),
          h('span', { class: 'bar' , style: `width:${Math.max(8, (n / rows[0][1]) * 100)}%` }),
          h('span', { class: 'bar-n' }, String(n)))))
    : h('p', { class: 'hint' }, 'Nothing yet.');

  const block = (heading, body) => h('section', { class: 'sec' }, h('h2', {}, heading), body);

  // Month grid (year view only)
  let monthGrid = null;
  if (!month) {
    const counts = MONTHS.map((_, i) => all.filter(n => n.type === 'sermon' && (n.date || '').startsWith(`${year}-${String(i + 1).padStart(2, '0')}`)).length);
    const peak = Math.max(1, ...counts);
    monthGrid = h('div', { class: 'month-grid' }, MONTHS.map((m, i) =>
      h('a', { class: 'month', href: `#rollup/${year}-${String(i + 1).padStart(2, '0')}` },
        h('span', { class: 'month-n' }, counts[i] ? String(counts[i]) : ''),
        h('span', { class: 'month-bar', style: `height:calc(${(counts[i] / peak) * 100}% - 18px)` }),
        h('span', { class: 'month-l' }, m))));
  }

  const yearPicker = h('select', { onchange: e => { location.hash = 'rollup/' + e.target.value; } },
    years.map(y => h('option', { value: y, selected: y === year }, y)));

  app.replaceChildren(
    h('header', { class: 'top' },
      h('a', { class: 'icon-btn', href: month ? `#rollup/${year}` : '#', 'aria-label': 'Back' }, icon('back')),
      h('h1', {}, title),
      month ? h('span') : yearPicker),
    h('main', { class: 'page style-dotted rollup' },
      h('div', { class: 'big-stats' },
        h('div', {}, h('b', {}, String(s.sermons)), h('span', {}, 'sermons')),
        h('div', {}, h('b', {}, String(s.verses)), h('span', {}, 'verses')),
        h('div', {}, h('b', {}, s.ctaTotal ? `${s.ctaDone}/${s.ctaTotal}` : '–'), h('span', {}, 'CTAs done'))),
      monthGrid && block('Sermons by month', monthGrid),
      block('Top themes', bars(s.themes)),
      block('Books of the Bible', bars(s.books)),
      block('Speakers', bars(s.speakers)),
      block('Services', bars(s.services)),
      block('Most sung', bars(s.songs)),
      month && block('Takeaways', s.takeaways.length
        ? h('ul', { class: 'take-list' }, s.takeaways.map(t => h('li', {}, h('a', { href: '#note/' + t.id }, t.t))))
        : h('p', { class: 'hint' }, 'No takeaways this month.')),
      h('p', { class: 'hint' }, 'Themes come from your tags for now. AI themes will add to this once they are switched on.')));
  window.scrollTo(0, 0);
}
