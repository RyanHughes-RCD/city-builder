// Sprite loading plus derived variants: night (dark), night-with-lit-windows, ghost tints and
// resident palette swaps.
import { ROSTER } from './roster.js';

export const IMG = {}; // id -> { img (canvas), dark, lit, lights:[[x,y]], top:[x,y] }
export const RESIDENTS = []; // { species, n, canvas, variants: [] }
const NIGHT = [0.30, 0.34, 0.58];

function toCanvas(img) {
  const c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  c.getContext('2d', { willReadFrequently: true }).drawImage(img, 0, 0);
  return c;
}

function loadImage(src) {
  return new Promise((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = rej;
    i.src = src;
  });
}

export function darken(c, tint = NIGHT) {
  const d = document.createElement('canvas');
  d.width = c.width; d.height = c.height;
  const x = d.getContext('2d');
  x.drawImage(c, 0, 0);
  const id = x.getImageData(0, 0, d.width, d.height);
  const p = id.data;
  for (let i = 0; i < p.length; i += 4) {
    p[i] *= tint[0]; p[i + 1] *= tint[1]; p[i + 2] *= tint[2];
  }
  x.putImageData(id, 0, 0);
  return d;
}

// Find small clusters of glass-coloured pixels: these are the windows.
function findWindows(c) {
  const W = c.width, H = c.height;
  const p = c.getContext('2d').getImageData(0, 0, W, H).data;
  const glass = (i) => {
    const r = p[i], g = p[i + 1], b = p[i + 2], a = p[i + 3];
    if (a < 200) return false;
    if (b > r + 25 && b >= g - 10 && b > 60 && b < 235) return true;
    if (r > 170 && g > 130 && b < 110 && r - b > 90) return true;
    return false;
  };
  const seen = new Uint8Array(W * H);
  const out = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const k = y * W + x;
    if (seen[k] || !glass(k * 4)) continue;
    const comp = [], st = [k];
    seen[k] = 1;
    while (st.length) {
      const q = st.pop(); comp.push(q);
      const qx = q % W, qy = (q / W) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = qx + dx, ny = qy + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const n = ny * W + nx;
        if (!seen[n] && glass(n * 4)) { seen[n] = 1; st.push(n); }
      }
    }
    let x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1;
    for (const q of comp) { const qx = q % W, qy = (q / W) | 0; x0 = Math.min(x0, qx); x1 = Math.max(x1, qx); y0 = Math.min(y0, qy); y1 = Math.max(y1, qy); }
    // windows are small, roughly upright, and fully framed by the wall around them
    const w = x1 - x0 + 1, h = y1 - y0 + 1;
    let enclosed = true;
    for (const q of comp) {
      const qx = q % W, qy = (q / W) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = qx + dx, ny = qy + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H || p[(ny * W + nx) * 4 + 3] < 200) enclosed = false;
      }
    }
    if (comp.length >= 2 && comp.length <= 16 && w <= 4 && h <= 6 && h >= w - 1 && enclosed) for (const q of comp) out.push([q % W, (q / W) | 0]);
  }
  return out;
}

// The chimney / highest point, used for smoke.
function findTop(c) {
  const W = c.width, H = c.height;
  const p = c.getContext('2d').getImageData(0, 0, W, H).data;
  for (let y = 0; y < H; y++) {
    const xs = [];
    for (let x = 0; x < W; x++) if (p[(y * W + x) * 4 + 3] > 200) xs.push(x);
    if (xs.length) return [xs[xs.length >> 1], y];
  }
  return [W / 2, 0];
}

function litVersion(dark, lights) {
  const d = document.createElement('canvas');
  d.width = dark.width; d.height = dark.height;
  const x = d.getContext('2d');
  x.drawImage(dark, 0, 0);
  for (const [px, py] of lights) {
    x.fillStyle = (px + py) % 3 ? '#ffd97a' : '#ffe9a8';
    x.fillRect(px, py, 1, 1);
  }
  return d;
}

export async function loadAll(onProgress) {
  const ids = ROSTER.map((b) => b.id);
  let done = 0;
  await Promise.all(ids.map(async (id) => {
    const img = await loadImage('assets/buildings/' + id + '.png');
    const c = toCanvas(img);
    const lights = findWindows(c);
    const dark = darken(c);
    IMG[id] = { img: c, dark, lit: litVersion(dark, lights), lights, top: findTop(c) };
    onProgress && onProgress(++done / (ids.length + 19));
  }));
  const species = ['cat', 'frog', 'mouse', 'beetle', 'snake'];
  for (const sp of species) for (let n = 1; n <= 4; n++) {
    if (sp === 'snake' && n === 3) continue;
    const img = await loadImage('assets/residents/' + sp + '-' + n + '.png');
    const c = toCanvas(img);
    RESIDENTS.push({ species: sp, n, canvas: c, variants: paletteSwaps(c, sp), dark: null });
    onProgress && onProgress(++done / (ids.length + 19));
  }
  for (const r of RESIDENTS) r.variantsDark = r.variants.map((v) => darken(v));
}

// Each resident sprite uses up to 4 colours. Keep the outline, swap the rest for a few
// natural-looking coats.
const COATS = {
  cat: [['#e8a25a', '#b86e2e', '#fff1d6'], ['#8a8a96', '#5c5c68', '#f2f2f2'], ['#3a3440', '#24202a', '#f0e6d8'], ['#f3ece0', '#c9bfae', '#f0a0a8'], ['#c98b4f', '#3a2c22', '#f7e8cf']],
  frog: [['#7fc35a', '#4e8a3a', '#f4e27a'], ['#5aa8c3', '#3a6e8a', '#f7f0d0'], ['#c3a25a', '#8a6e3a', '#f0e0b0'], ['#e07a5a', '#a04a3a', '#2a2a2a']],
  mouse: [['#b8a898', '#8a7a6a', '#f3b8b8'], ['#f2ece4', '#c8bfb4', '#f3a8b0'], ['#8a6a4e', '#5e4632', '#f0c0a0'], ['#9a9aa8', '#6a6a78', '#f3b8c8']],
  beetle: [['#3a7a5a', '#245040', '#a0e0c0'], ['#b84a3a', '#7a2a22', '#2a2a2a'], ['#4a5ab8', '#2a3478', '#a0b0ff'], ['#c8a03a', '#8a6a22', '#fff0a0']],
  snake: [['#6aa84a', '#3e6e2c', '#f0e08a'], ['#c87a3a', '#8a4e22', '#f5e0b0'], ['#7a6ac8', '#4e4290', '#f0d0ff'], ['#d0c070', '#9a8a40', '#5a3a2a']],
};

function hexToRgb(h) { return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; }

function paletteSwaps(c, sp) {
  const x = c.getContext('2d');
  const id = x.getImageData(0, 0, c.width, c.height);
  const p = id.data;
  const cols = new Map();
  for (let i = 0; i < p.length; i += 4) if (p[i + 3] > 128) {
    const k = (p[i] << 16) | (p[i + 1] << 8) | p[i + 2];
    cols.set(k, (cols.get(k) || 0) + 1);
  }
  const lum = (k) => ((k >> 16) & 255) * 0.3 + ((k >> 8) & 255) * 0.59 + (k & 255) * 0.11;
  const sorted = [...cols.keys()].sort((a, b) => lum(a) - lum(b));
  // darkest = outline; of the rest, most common = base, darker of the others = shade, remaining = accent
  const outline = sorted[0];
  const rest = sorted.slice(1).sort((a, b) => cols.get(b) - cols.get(a));
  const base = rest[0];
  const others = rest.slice(1).sort((a, b) => lum(a) - lum(b));
  const shade = others.find((k) => lum(k) < lum(base));
  const accent = others.find((k) => k !== shade);
  const out = [c];
  for (const coat of COATS[sp] || []) {
    const v = document.createElement('canvas');
    v.width = c.width; v.height = c.height;
    const vx = v.getContext('2d');
    const nd = vx.createImageData(c.width, c.height);
    const q = nd.data;
    const map = new Map([[base, hexToRgb(coat[0])], [shade, hexToRgb(coat[1])], [accent, hexToRgb(coat[2])]]);
    for (let i = 0; i < p.length; i += 4) {
      q[i + 3] = p[i + 3];
      const k = (p[i] << 16) | (p[i + 1] << 8) | p[i + 2];
      const m = k !== outline && map.get(k);
      if (m) { q[i] = m[0]; q[i + 1] = m[1]; q[i + 2] = m[2]; } else { q[i] = p[i]; q[i + 1] = p[i + 1]; q[i + 2] = p[i + 2]; }
    }
    vx.putImageData(nd, 0, 0);
    out.push(v);
  }
  return out;
}
