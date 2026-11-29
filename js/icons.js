// Line icons drawn to match the ink-pen look: one stroke weight, round ends, currentColor.
const P = {
  back: '<path d="M15 5l-7 7 7 7"/>',
  settings: '<path d="M20.4 10.3 L22.1 10.7 L22.1 13.3 L20.4 13.7 L19.2 16.8 L20.1 18.2 L18.2 20.1 L16.8 19.2 L13.7 20.4 L13.3 22.1 L10.7 22.1 L10.3 20.4 L7.2 19.2 L5.8 20.1 L3.9 18.2 L4.8 16.8 L3.6 13.7 L1.9 13.3 L1.9 10.7 L3.6 10.3 L4.8 7.2 L3.9 5.8 L5.8 3.9 L7.2 4.8 L10.3 3.6 L10.7 1.9 L13.3 1.9 L13.7 3.6 L16.8 4.8 L18.2 3.9 L20.1 5.8 L19.2 7.2Z"/><circle cx="12" cy="12" r="3.2"/>',
  chart: '<path d="M4 20h16"/><path d="M7 16v-5M12 16V6M17 16v-8"/>',
  share: '<path d="M12 15V3.5M7.5 8L12 3.5 16.5 8"/><path d="M8 11H6a1.5 1.5 0 0 0-1.5 1.5v7A1.5 1.5 0 0 0 6 21h12a1.5 1.5 0 0 0 1.5-1.5v-7A1.5 1.5 0 0 0 18 11h-2"/>',
  page: '<rect x="5.5" y="3" width="13" height="18" rx="1.5"/><path d="M3.5 7h3M3.5 12h3M3.5 17h3M9.5 8h6M9.5 11.5h6"/>',
  trash: '<path d="M4 6.5h16M9.5 6.5V4h5v2.5M6.5 6.5l1 14h9l1-14"/><path d="M10 10.5v6M14 10.5v6"/>',
  music: '<path d="M9 18V5.5l11-2V16"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
  cross: '<path d="M12 3v18M7 8.5h10"/>',
  pen: '<path d="M4 20l1-4.5L16 4.5a2.1 2.1 0 0 1 3 3L8 18.5z"/><path d="M14 6.5l3 3"/>',
  star: '<path d="M12 3.5l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.8l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/>',
  arrow: '<path d="M4 12h15M13 6l6 6-6 6"/>',
  cup: '<path d="M4 9h12v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z"/><path d="M16 10.5h1.5a2.5 2.5 0 0 1 0 5H16"/><path d="M8 3.5c-.8 1 .8 2 0 3M12 3.5c-.8 1 .8 2 0 3"/>',
  book: '<path d="M12 6.5C10 5 7 4.5 3.5 5v13c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5z"/><path d="M12 6.5v13"/>',
  layers: '<path d="M12 3.5l9 4.5-9 4.5-9-4.5z"/><path d="M3 12.5l9 4.5 9-4.5"/><path d="M3 16.5l9 4.5 9-4.5"/>',
  tag: '<path d="M3.5 12.5V4h8.5l8.5 8.5-8.5 8.5z"/><circle cx="8" cy="8.5" r="1.3"/>',
  more: '<circle cx="5.5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="18.5" cy="12" r="1.2"/>',
  pdf: '<path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4M9 17h7M9 13.5h7"/>',
  message: '<path d="M4 5.5h16v10.5H10l-4.5 3.5V16H4z"/><path d="M8 10.5h8"/>',
  download: '<path d="M12 3.5V15M7.5 10.5L12 15l4.5-4.5"/><path d="M4.5 16.5v3h15v-3"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
  circle: '<circle cx="12" cy="12" r="7.5"/>',
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  external: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v5.5H4.5V6H10"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  hand: '<path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V11M11 10.5V4a1.5 1.5 0 0 1 3 0v6.5M14 10.5V5.5a1.5 1.5 0 0 1 3 0V13"/><path d="M17 9.5a1.5 1.5 0 0 1 3 0V14a7 7 0 0 1-7 7h-1a6 6 0 0 1-5-2.7L4 14.5a1.5 1.5 0 0 1 2.4-1.8L8 14.5"/>',
};

export function iconSvg(name) {
  return `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ''}</svg>`;
}

export function icon(name) {
  const s = document.createElement('span');
  s.className = 'ico-wrap';
  s.innerHTML = iconSvg(name);
  return s;
}
