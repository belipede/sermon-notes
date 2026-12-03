import { iconSvg } from './icons.js';
// Finger-friendly sketch pad. Strokes are saved as JSON so they stay crisp and editable.
export const PEN_COLORS = ['#2b2b2b', '#1f4e9c', '#b3261e', '#2e7d32', '#e0a100'];

export function createSketchPad(block, onChange) {
  const wrap = document.createElement('div');
  wrap.className = 'sketch';
  const tools = document.createElement('div');
  tools.className = 'sketch-tools';
  const canvas = document.createElement('canvas');
  canvas.height = 260;
  wrap.append(tools, canvas);

  let tool = { color: PEN_COLORS[0], width: 2.5, mode: 'pen' };
  block.strokes = block.strokes || [];
  let current = null;
  let drawing = false; // toggled so finger-scrolling still works on phone

  const toggle = button('', () => {
    drawing = !drawing;
    toggle.classList.toggle('on', drawing);
    setToggle();
    canvas.style.touchAction = drawing ? 'none' : 'pan-y';
  });
  const setToggle = () => { toggle.innerHTML = iconSvg(drawing ? 'hand' : 'pen') + (drawing ? ' Scroll' : ' Draw'); };
  setToggle();
  tools.append(toggle);
  PEN_COLORS.forEach(c => {
    const b = button('', () => { tool = { color: c, width: 2.5, mode: 'pen' }; mark(b); });
    b.className = 'swatch'; b.style.background = c; tools.append(b);
  });
  const hi = button('Highlight', () => { tool = { color: '#ffe066', width: 14, mode: 'hi' }; mark(hi); });
  const er = button('Eraser', () => { tool = { mode: 'erase', width: 16 }; mark(er); });
  const undo = button('Undo', () => { block.strokes.pop(); redraw(); save(); });
  const clear = button('Clear', () => { if (confirmClear()) { block.strokes = []; redraw(); save(); } });
  tools.append(hi, er, undo, clear);
  canvas.style.touchAction = 'pan-y';

  function mark(b) { tools.querySelectorAll('.swatch,.sel').forEach(x => x.classList.remove('sel')); b.classList.add('sel'); }
  function confirmClear() { return block.strokes.length < 3 || window.confirm('Clear this sketch?'); }

  function pos(e) {
    const r = canvas.getBoundingClientRect();
    return [ (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height, e.pressure || 0.5 ];
  }

  canvas.addEventListener('pointerdown', e => {
    if (!drawing && e.pointerType === 'touch') return;
    canvas.setPointerCapture(e.pointerId);
    if (tool.mode === 'erase') { eraseAt(pos(e)); current = { erase: true }; return; }
    current = { c: tool.color, w: tool.width, hi: tool.mode === 'hi', p: [pos(e)] };
    block.strokes.push(current);
  });
  canvas.addEventListener('pointermove', e => {
    if (!current) return;
    if (current.erase) { eraseAt(pos(e)); return; }
    current.p.push(pos(e));
    redraw();
  });
  const end = () => { if (current) { current = null; save(); } };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);

  function eraseAt([x, y]) {
    const r = 0.03;
    const before = block.strokes.length;
    block.strokes = block.strokes.filter(s => !s.p.some(([px, py]) => Math.hypot(px - x, (py - y) * canvas.height / canvas.width) < r));
    if (block.strokes.length !== before) redraw();
  }

  function redraw() {
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawStrokes(ctx, block.strokes, canvas.width, canvas.height);
  }

  // Only the strokes are saved (small and editable); images are drawn from them when exporting.
  function save() {
    delete block.png;
    block.aspect = +(canvas.width / canvas.height).toFixed(3);
    onChange();
  }

  function resize() {
    const w = wrap.clientWidth || 320;
    if (canvas.width !== w) { canvas.width = w; redraw(); }
  }
  new ResizeObserver(resize).observe(wrap);
  requestAnimationFrame(resize);
  return wrap;
}

export function drawStrokes(ctx, strokes, W, H) {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const s of strokes) {
    ctx.globalAlpha = s.hi ? 0.4 : 1;
    ctx.strokeStyle = s.c;
    ctx.lineWidth = s.w;
    const p = s.p.map(([x, y]) => [x * W, y * H]);
    ctx.beginPath();
    ctx.moveTo(p[0][0], p[0][1]);
    if (p.length === 1) ctx.lineTo(p[0][0] + 0.1, p[0][1]);
    for (let i = 1; i < p.length - 1; i++) {
      const mx = (p[i][0] + p[i + 1][0]) / 2, my = (p[i][1] + p[i + 1][1]) / 2;
      ctx.quadraticCurveTo(p[i][0], p[i][1], mx, my);
    }
    if (p.length > 1) ctx.lineTo(p[p.length - 1][0], p[p.length - 1][1]);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

// Draws a saved sketch to a PNG data URL (for PDF export).
export function sketchToPng(block, width = 640) {
  if (!block.strokes?.length) return block.png || '';
  const c = document.createElement('canvas');
  c.width = width;
  c.height = Math.round(width / (block.aspect || 1.27));
  drawStrokes(c.getContext('2d'), block.strokes, c.width, c.height);
  return c.toDataURL('image/png');
}

function button(label, onClick) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = label;
  b.addEventListener('click', onClick);
  return b;
}

// Shrinks a photo to ~1200px wide JPEG so storage stays small.
export function compressImage(file, maxW = 1200, quality = 0.75) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxW / img.width);
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      resolve(c.toDataURL('image/jpeg', quality));
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}
