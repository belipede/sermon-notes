// Per-note export: PDF (via print), share as text, or download as a Markdown file.
import { photoUrl } from './photos.js';
import { sketchToPng } from './sketch.js';
const fmt = iso => iso ? new Date(iso + 'T00:00').toLocaleDateString('en-SG', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : '';
const has = s => s && String(s).trim();

export function noteToMarkdown(n) {
  const out = [`# ${n.title || 'Untitled'}`, ''];
  out.push([fmt(n.date), n.service, n.speaker].filter(has).join(' · '));
  if (has(n.series)) out.push(`Series: ${n.series}`);
  out.push('');
  const songs = (n.setlist || []).filter(s => has(s.song));
  if (songs.length) { out.push('## Setlist'); songs.forEach((s, i) => out.push(`${i + 1}. ${s.song}`)); out.push(''); }
  if (n.verses?.length) {
    out.push('## Verses');
    for (const v of n.verses) {
      out.push(`### ${v.ref}${v.translation ? ` (${v.translation})` : ''}`);
      if (has(v.text)) out.push(`> ${v.text}`);
      (v.points || []).filter(has).forEach(p => out.push(`- ${p}`));
      out.push('');
    }
  }
  const texts = (n.blocks || []).filter(b => b.kind === 'text' && has(b.text));
  const pics = (n.blocks || []).filter(b => b.kind !== 'text').length;
  if (texts.length || pics) {
    out.push('## Notes'); texts.forEach(b => out.push(b.text, ''));
    if (pics) out.push(`_(${pics} sketch/photo${pics > 1 ? 's' : ''} in the app or PDF export)_`, '');
  }
  const take = (n.takeaways || []).filter(has);
  if (take.length) { out.push('## Takeaways'); take.forEach(t => out.push(`- ${t}`)); out.push(''); }
  if (has(n.cta)) out.push('## Call to action', `${n.ctaDone ? '[x]' : '[ ]'} ${n.cta}`, '');
  const cgm = (n.cgm || []).filter(c => has(c.q) || has(c.mine) || has(c.shared));
  if (cgm.length) {
    out.push('## CGM');
    cgm.forEach((c, i) => {
      out.push(`**Q${i + 1}. ${c.q || ''}**`);
      if (has(c.mine)) out.push(`My thoughts: ${c.mine}`);
      if (has(c.shared)) out.push(`Others shared: ${c.shared}`);
      out.push('');
    });
  }
  const refs = (n.references || []).filter(r => has(r.label) || has(r.url));
  if (refs.length) { out.push('## References'); refs.forEach(r => out.push(`- ${r.label || r.url}${r.url && r.label ? ` (${r.url})` : ''}`)); out.push(''); }
  if (n.tags?.length) out.push(`Tags: ${n.tags.join(', ')}`);
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}

const fileName = (n, ext) => `${n.date || 'note'} ${(n.title || 'Untitled').replace(/[\\/:*?"<>|]/g, '').slice(0, 60)}.${ext}`;

export function downloadMarkdown(n) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([noteToMarkdown(n)], { type: 'text/markdown' }));
  a.download = fileName(n, 'md');
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export async function shareText(n) {
  const text = noteToMarkdown(n);
  if (navigator.share) {
    try { await navigator.share({ title: n.title || 'Sermon note', text }); return 'shared'; }
    catch (e) { if (e.name === 'AbortError') return 'cancelled'; }
  }
  await navigator.clipboard.writeText(text);
  return 'copied';
}

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// Builds a clean printable page and opens the print sheet (on iPhone: Print, then Share > Save to Files for a PDF).
export async function printNote(n) {
  const sec = (title, body) => body ? `<section><h2>${title}</h2>${body}</section>` : '';
  const songs = (n.setlist || []).filter(s => has(s.song));
  const verses = (n.verses || []).map(v => `<div class="pv"><h3>${esc(v.ref)} <small>${esc(v.translation || '')}</small></h3>
    ${has(v.text) ? `<blockquote>${esc(v.text)}</blockquote>` : ''}
    <ul>${(v.points || []).filter(has).map(p => `<li>${esc(p)}</li>`).join('')}</ul></div>`).join('');
  const srcs = await Promise.all((n.blocks || []).map(b => b.kind === 'photo' ? photoUrl(b) : b.kind === 'sketch' ? sketchToPng(b) : ''));
  const blocks = (n.blocks || []).map((b, i) => b.kind === 'text' ? (has(b.text) ? `<p class="pre">${esc(b.text)}</p>` : '')
    : b.kind === 'photo' ? (srcs[i] ? `<figure><img src="${esc(srcs[i])}"><figcaption>${esc(b.caption || '')}</figcaption></figure>` : '')
    : srcs[i] ? `<figure><img src="${esc(srcs[i])}"></figure>` : '').join('');
  const take = (n.takeaways || []).filter(has);
  const cgm = (n.cgm || []).filter(c => has(c.q) || has(c.mine) || has(c.shared));
  const refs = (n.references || []).filter(r => has(r.label) || has(r.url));
  const html = `<article class="print-note">
    <h1>${esc(n.title || 'Untitled')}</h1>
    <p class="meta">${esc([fmt(n.date), n.service, n.speaker, n.series].filter(has).join(' · '))}</p>
    ${sec('Setlist', songs.length ? `<ol>${songs.map(s => `<li>${esc(s.song)}</li>`).join('')}</ol>` : '')}
    ${sec('Verses', verses)}
    ${sec('Notes', blocks)}
    ${sec('Takeaways', take.length ? `<ul>${take.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : '')}
    ${sec('Call to action', has(n.cta) ? `<p>${n.ctaDone ? '☑' : '☐'} ${esc(n.cta)}</p>` : '')}
    ${sec('CGM', cgm.map((c, i) => `<div class="pv"><h3>Q${i + 1}. ${esc(c.q)}</h3>${has(c.mine) ? `<p><b>My thoughts:</b> ${esc(c.mine)}</p>` : ''}${has(c.shared) ? `<p><b>Others shared:</b> ${esc(c.shared)}</p>` : ''}</div>`).join(''))}
    ${sec('References', refs.length ? `<ul>${refs.map(r => `<li>${esc(r.label || r.url)}${r.url && r.label ? ` <small>${esc(r.url)}</small>` : ''}</li>`).join('')}</ul>` : '')}
    ${n.tags?.length ? `<p class="meta">Tags: ${esc(n.tags.join(', '))}</p>` : ''}
  </article>`;
  let host = document.getElementById('print-host');
  if (!host) { host = document.createElement('div'); host.id = 'print-host'; document.body.append(host); }
  host.innerHTML = html;
  const old = document.title;
  document.title = fileName(n, 'pdf').replace(/\.pdf$/, '');
  const done = () => { document.title = old; host.innerHTML = ''; window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  const imgs = [...host.querySelectorAll('img')];
  Promise.all(imgs.map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; }))).then(() => window.print());
}
