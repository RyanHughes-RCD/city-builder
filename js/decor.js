// Placeholder pixel art drawn in code: decorations, giant debris and road tiles.
// Each sprite has an anchor at the centre of its footprint on the ground.
import { DECOR, DEBRIS, TW, TH } from './config.js';
import { darken } from './sprites.js';
import { mulberry32 } from './util.js';

export const DECO_IMG = {}; // id -> { img, dark, lit, ax, ay }
export const DEBRIS_IMG = {};
const OUT = '#2b1d1a';

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

class P {
  constructor(w, h) { this.c = canvas(w, h); this.x = this.c.getContext('2d', { willReadFrequently: true }); this.lights = []; }
  px(x, y, col) { this.x.fillStyle = col; this.x.fillRect(Math.round(x), Math.round(y), 1, 1); }
  rect(x, y, w, h, col) { this.x.fillStyle = col; this.x.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); }
  ellipse(cx, cy, rx, ry, col) {
    this.x.fillStyle = col;
    for (let y = -ry; y <= ry; y++) {
      const w = Math.round(rx * Math.sqrt(Math.max(0, 1 - (y * y) / (ry * ry + 0.01))));
      this.x.fillRect(Math.round(cx - w), Math.round(cy + y), w * 2 + 1, 1);
    }
  }
  // flat iso diamond of half width a centred at cx,cy
  diamond(cx, cy, a, col) {
    this.x.fillStyle = col;
    const b = a / 2;
    for (let y = -b; y <= b; y++) {
      const w = Math.round(a * (1 - Math.abs(y) / (b + 0.5)));
      this.x.fillRect(Math.round(cx - w), Math.round(cy + y), w * 2 + 1, 1);
    }
  }
  // iso box: ground centre cx,cy, half width a, height h
  box(cx, cy, a, h, top, left, right) {
    const b = a / 2;
    for (let i = 0; i <= a; i++) {
      // left face column
      const yTopL = cy - h + (i / a) * b, yTopR = cy - h + (i / a) * b;
      this.x.fillStyle = left; this.x.fillRect(Math.round(cx - a + i), Math.round(yTopL), 1, Math.round(h + 1));
      this.x.fillStyle = right; this.x.fillRect(Math.round(cx + a - i), Math.round(yTopR), 1, Math.round(h + 1));
    }
    this.diamond(cx, cy - h, a, top);
  }
  line(x0, y0, x1, y1, col) {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let i = 0; i <= n; i++) this.px(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, col);
  }
  light(x, y) { this.lights.push([x, y]); }
  outline() {
    const { width: W, height: H } = this.c;
    const d = this.x.getImageData(0, 0, W, H);
    const p = d.data, o = new Uint8ClampedArray(p);
    const a = (x, y) => x >= 0 && y >= 0 && x < W && y < H && p[(y * W + x) * 4 + 3] > 100;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (a(x, y)) continue;
      if (a(x + 1, y) || a(x - 1, y) || a(x, y + 1) || a(x, y - 1)) {
        const i = (y * W + x) * 4; o[i] = 0x2b; o[i + 1] = 0x1d; o[i + 2] = 0x1a; o[i + 3] = 255;
      }
    }
    this.x.putImageData(new ImageData(o, W, H), 0, 0);
    return this;
  }
}

function shadow(p, cx, cy, rx) { p.x.globalAlpha = 0.25; p.ellipse(cx, cy, rx, Math.max(1, rx / 2), '#1e3a1a'); p.x.globalAlpha = 1; }
function shadowLayer(p, fn) { const s = new P(p.c.width, p.c.height); fn(s); return s; }

const W1 = 40, H1 = 60, AX = 20, AY = 48; // 1x1 decor canvas and anchor

const flowers = (p, cx, cy, n, cols, seed, spread = 5) => {
  const r = mulberry32(seed);
  for (let i = 0; i < n; i++) {
    const x = cx + Math.round((r() - 0.5) * spread * 2), y = cy + Math.round((r() - 0.5) * spread);
    p.px(x, y, cols[i % cols.length]); p.px(x + 1, y, cols[i % cols.length]);
  }
};

const DRAW = {
  'flower-pot': (p) => {
    p.rect(AX - 4, AY - 8, 9, 7, '#c8643c'); p.rect(AX - 5, AY - 9, 11, 2, '#e07c50'); p.rect(AX + 2, AY - 7, 2, 6, '#a44c2c');
    p.ellipse(AX, AY - 13, 6, 4, '#4e9a3a'); p.ellipse(AX - 1, AY - 14, 4, 2, '#6cbc4a');
    flowers(p, AX, AY - 14, 6, ['#f45a7a', '#ffd34e', '#ffffff'], 3, 4);
  },
  bench: (p) => {
    for (let i = 0; i < 14; i++) { p.rect(AX - 8 + i, AY - 9 + i / 2, 1, 2, '#b87a44'); p.px(AX - 8 + i, AY - 12 + i / 2, '#9a5e30'); p.px(AX - 8 + i, AY - 13 + i / 2, '#c88a50'); }
    p.rect(AX - 7, AY - 7, 1, 4, '#3a3030'); p.rect(AX + 4, AY - 2, 1, 4, '#3a3030'); p.rect(AX - 4, AY - 6, 1, 3, '#3a3030'); p.rect(AX + 6, AY - 1, 1, 3, '#3a3030');
  },
  clover: (p) => {
    p.diamond(AX, AY, 11, '#5aa040');
    const r = mulberry32(9);
    for (let i = 0; i < 14; i++) { const x = AX + (r() - 0.5) * 18, y = AY + (r() - 0.5) * 8; p.px(x, y, '#7cc858'); p.px(x + 1, y, '#3e7e30'); }
    p.px(AX - 3, AY - 1, '#ffffff'); p.px(AX + 4, AY + 1, '#f8d0f0');
  },
  'oak-tree': (p) => {
    p.rect(AX - 2, AY - 14, 4, 14, '#7a4e2c'); p.rect(AX + 1, AY - 14, 1, 14, '#5a3820');
    p.ellipse(AX, AY - 24, 11, 10, '#3e7e34'); p.ellipse(AX - 2, AY - 26, 8, 7, '#559a40'); p.ellipse(AX - 4, AY - 28, 4, 3, '#7cbc58');
  },
  'stone-wall': (p) => {
    for (let i = 0; i < 4; i++) p.box(AX - 9 + i * 6, AY - 3 + i * 3, 4, 5, '#b8b4a8', '#8a867c', '#a09c90');
  },
  well: (p) => {
    p.ellipse(AX, AY - 4, 9, 5, '#8a867c'); p.rect(AX - 9, AY - 9, 19, 5, '#a09c90'); p.ellipse(AX, AY - 9, 9, 4, '#b8b4a8'); p.ellipse(AX, AY - 9, 6, 2, '#2a4a6a');
    p.rect(AX - 8, AY - 26, 2, 17, '#7a4e2c'); p.rect(AX + 7, AY - 26, 2, 17, '#7a4e2c');
    for (let i = 0; i < 22; i++) { p.rect(AX - 11 + i, AY - 30 + Math.abs(i - 11) / 2.5, 1, 3, '#b84a3a'); }
    p.rect(AX - 1, AY - 20, 3, 4, '#9a6a3a');
  },
  'wood-fence': (p) => {
    for (let i = 0; i < 4; i++) p.rect(AX - 10 + i * 6, AY - 10 + i * 3, 2, 9, '#a8743e');
    for (let i = 0; i < 19; i++) { p.px(AX - 10 + i, AY - 8 + i / 2, '#c88a50'); p.px(AX - 10 + i, AY - 5 + i / 2, '#c88a50'); }
  },
  planter: (p) => {
    p.box(AX, AY, 9, 5, '#5a3a22', '#8a5a30', '#a8743e');
    p.ellipse(AX, AY - 8, 8, 3, '#4e9a3a'); flowers(p, AX, AY - 9, 7, ['#ffd34e', '#f47a5a', '#b07ae0'], 4, 6);
  },
  crates: (p) => {
    p.box(AX - 3, AY + 1, 6, 7, '#d8a464', '#a8743e', '#c08a4e'); p.box(AX + 5, AY - 1, 5, 6, '#d8a464', '#a8743e', '#c08a4e'); p.box(AX - 1, AY - 7, 5, 6, '#e0b070', '#b07a40', '#c89050');
  },
  'cafe-table': (p) => {
    p.rect(AX, AY - 8, 1, 8, '#3a3030'); p.ellipse(AX, AY - 9, 6, 3, '#f0ece0');
    p.rect(AX - 8, AY - 5, 4, 5, '#3a3030'); p.rect(AX - 8, AY - 8, 1, 4, '#3a3030');
    p.rect(AX + 6, AY - 3, 4, 4, '#3a3030'); p.rect(AX + 9, AY - 7, 1, 4, '#3a3030');
    p.px(AX - 1, AY - 10, '#a05a3a'); p.px(AX + 2, AY - 10, '#ffffff');
  },
  parasol: (p) => {
    p.rect(AX, AY - 22, 1, 22, '#5a4a3a');
    for (let i = -12; i <= 12; i++) { const h = 6 - Math.abs(i) / 2.4; p.rect(AX + i, AY - 24 + (6 - h), 1, Math.max(2, h / 1.5), (Math.floor((i + 12) / 4) % 2) ? '#f0ece0' : '#e05a4a'); }
  },
  'giant-die': (p) => {
    p.box(AX, AY, 8, 9, '#ffffff', '#d8d4cc', '#ece8e0');
    p.px(AX, AY - 9, '#2a2a2a'); p.px(AX - 5, AY - 3, '#2a2a2a'); p.px(AX - 3, AY - 6, '#2a2a2a'); p.px(AX + 4, AY - 6, '#2a2a2a'); p.px(AX + 5, AY - 2, '#2a2a2a'); p.px(AX + 3, AY - 2, '#2a2a2a'); p.px(AX + 6, AY - 5, '#2a2a2a');
  },
  'flower-cart': (p) => {
    p.box(AX, AY - 4, 9, 6, '#7a4e2c', '#a8743e', '#c08a4e');
    p.ellipse(AX - 6, AY - 1, 3, 3, '#3a3030'); p.ellipse(AX + 5, AY + 2, 3, 3, '#3a3030');
    p.ellipse(AX, AY - 13, 9, 4, '#4e9a3a'); flowers(p, AX, AY - 14, 14, ['#f45a7a', '#ffd34e', '#ffffff', '#b07ae0', '#f4a04a'], 7, 7);
  },
  'flower-bed': (p) => {
    p.diamond(AX, AY, 12, '#6a4a32'); p.diamond(AX, AY - 1, 10, '#4e9a3a');
    flowers(p, AX, AY - 1, 18, ['#f45a7a', '#ffd34e', '#ffffff', '#b07ae0'], 11, 8);
  },
  hedge: (p) => {
    p.box(AX, AY, 13, 9, '#5aa040', '#2e6a2a', '#3e7e34');
    const r = mulberry32(5); for (let i = 0; i < 20; i++) p.px(AX + (r() - 0.5) * 22, AY - 9 + (r() - 0.5) * 9, '#7cc858');
  },
  'lamp-post': (p) => {
    p.rect(AX - 1, AY - 3, 3, 3, '#2a2a30'); p.rect(AX, AY - 26, 1, 24, '#2a2a30');
    p.rect(AX - 2, AY - 31, 5, 5, '#2a2a30'); p.rect(AX - 1, AY - 30, 3, 3, '#ffe08a'); p.light(AX - 1, AY - 30); p.light(AX, AY - 30); p.light(AX + 1, AY - 30); p.light(AX, AY - 29);
    p.rect(AX - 3, AY - 32, 7, 1, '#2a2a30');
  },
  birdbath: (p) => {
    p.rect(AX - 3, AY - 2, 7, 2, '#a09c90'); p.rect(AX - 1, AY - 9, 3, 7, '#b8b4a8'); p.ellipse(AX, AY - 10, 7, 3, '#b8b4a8'); p.ellipse(AX, AY - 11, 5, 1, '#6ab0e0');
    p.px(AX + 3, AY - 13, '#5a4a3a'); p.px(AX + 4, AY - 13, '#8a5a3a'); p.px(AX + 4, AY - 14, '#5a4a3a');
  },
  bunting: (p) => {
    p.rect(AX - 11, AY - 22, 1, 18, '#7a4e2c'); p.rect(AX + 10, AY - 12, 1, 14, '#7a4e2c');
    const cols = ['#e05a4a', '#ffd34e', '#5aa0e0', '#7cc858', '#f0a0c0'];
    for (let i = 0; i < 21; i++) { const y = AY - 21 + i / 2 + Math.sin(i / 21 * Math.PI) * 3; p.px(AX - 10 + i, y, '#f0ece0'); if (i % 4 === 1) { p.rect(AX - 10 + i, y + 1, 3, 2, cols[(i / 4) | 0]); p.px(AX - 9 + i, y + 3, cols[(i / 4) | 0]); } }
  },
  statue: (p) => {
    p.box(AX, AY, 7, 6, '#b8b4a8', '#8a867c', '#a09c90');
    p.rect(AX - 2, AY - 20, 5, 12, '#9a968a'); p.ellipse(AX, AY - 22, 2, 2, '#a8a498'); p.rect(AX + 3, AY - 19, 2, 5, '#9a968a'); p.rect(AX - 2, AY - 14, 1, 6, '#7a766c');
  },
  fountain: (p) => {
    p.ellipse(AX, AY - 2, 13, 6, '#8a867c'); p.ellipse(AX, AY - 4, 13, 6, '#b8b4a8'); p.ellipse(AX, AY - 4, 10, 4, '#5aa0d8'); p.ellipse(AX - 2, AY - 5, 4, 1, '#a0d8f8');
    p.rect(AX - 1, AY - 14, 3, 10, '#b8b4a8'); p.ellipse(AX, AY - 14, 4, 2, '#b8b4a8');
    p.x.globalAlpha = 0.8; p.rect(AX, AY - 22, 1, 8, '#c8ecff'); p.px(AX - 1, AY - 21, '#c8ecff'); p.px(AX + 1, AY - 21, '#c8ecff'); p.x.globalAlpha = 1;
  },
  'cherry-tree': (p) => {
    p.rect(AX - 1, AY - 13, 3, 13, '#5a3a2a');
    p.ellipse(AX, AY - 22, 11, 9, '#e88aa8'); p.ellipse(AX - 2, AY - 24, 8, 6, '#f4a8c0'); p.ellipse(AX - 4, AY - 26, 3, 2, '#ffd0e0');
    p.px(AX + 7, AY - 2, '#f4a8c0'); p.px(AX - 6, AY, '#f4a8c0');
  },
  'bus-shelter': (p) => {
    p.box(AX, AY, 12, 1, '#a09c90', '#8a867c', '#8a867c');
    p.rect(AX - 10, AY - 18, 1, 16, '#3a5a7a'); p.rect(AX + 9, AY - 14, 1, 16, '#3a5a7a');
    for (let i = 0; i < 22; i++) p.rect(AX - 11 + i, AY - 20 + i / 2.2, 1, 2, '#3a5a7a');
    for (let i = 1; i < 19; i++) { p.x.globalAlpha = 0.5; p.rect(AX - 9 + i, AY - 16 + i / 2.2, 1, 9, '#a0d0f0'); p.x.globalAlpha = 1; }
    p.rect(AX - 6, AY - 6, 9, 2, '#b87a44');
  },
  'iron-fence': (p) => {
    for (let i = 0; i < 7; i++) { p.rect(AX - 10 + i * 3, AY - 10 + i * 1.5, 1, 9, '#2a2a30'); p.px(AX - 10 + i * 3, AY - 11 + i * 1.5, '#5a5a68'); }
    for (let i = 0; i < 19; i++) p.px(AX - 10 + i, AY - 7 + i / 2, '#2a2a30');
  },
  'cat-tree': (p) => {
    p.box(AX, AY, 7, 2, '#c8b498', '#a08a70', '#b09a80');
    p.rect(AX - 1, AY - 24, 3, 22, '#d8c8a8'); p.rect(AX, AY - 22, 1, 20, '#b8a888');
    p.box(AX - 3, AY - 12, 5, 2, '#a05a8a', '#7a3a6a', '#8a4a7a'); p.box(AX + 2, AY - 22, 5, 2, '#a05a8a', '#7a3a6a', '#8a4a7a');
    p.ellipse(AX + 2, AY - 27, 3, 2, '#e8a25a'); p.px(AX + 1, AY - 29, '#e8a25a'); p.px(AX + 4, AY - 29, '#e8a25a');
  },
  topiary: (p) => {
    p.rect(AX - 4, AY - 6, 9, 6, '#c8643c'); p.rect(AX - 5, AY - 7, 11, 2, '#e07c50');
    p.rect(AX, AY - 14, 1, 8, '#5a3a22'); p.ellipse(AX, AY - 15, 5, 4, '#3e7e34'); p.ellipse(AX, AY - 24, 4, 4, '#4e8e3a'); p.ellipse(AX - 1, AY - 25, 2, 2, '#6cae4a'); p.ellipse(AX - 1, AY - 16, 3, 2, '#5a9e44');
  },
  gazebo: (p) => {
    p.ellipse(AX, AY - 1, 13, 6, '#b8b4a8'); p.ellipse(AX, AY - 3, 13, 6, '#e0dcd0');
    for (const dx of [-11, -5, 5, 11]) p.rect(AX + dx, AY - 20, 1, 17, '#f4f0e8');
    p.ellipse(AX, AY - 21, 14, 5, '#5a8a6a');
    for (let i = 0; i < 9; i++) p.rect(AX - i, AY - 26 - (8 - i) / 2 + 4, i * 2 + 1, 1, '#4a7a5a');
    p.rect(AX, AY - 32, 1, 3, '#ffd34e');
  },
  'founder-statue': (p) => {
    p.box(AX, AY, 11, 8, '#b8b4a8', '#8a867c', '#a09c90');
    p.rect(AX - 3, AY - 30, 7, 20, '#c8a03a'); p.ellipse(AX, AY - 33, 3, 3, '#d8b04a'); p.rect(AX + 4, AY - 30, 2, 9, '#c8a03a'); p.rect(AX + 5, AY - 33, 1, 4, '#c8a03a'); p.rect(AX - 3, AY - 26, 2, 14, '#a8822a');
    p.rect(AX - 5, AY - 7, 9, 2, '#d8b04a');
  },
};

// Debris: drawn at its footprint size. Canvas anchor at footprint centre.
const DEB = {
  pinecone: (p, ax, ay) => {
    for (let r = 0; r < 9; r++) for (let i = -3; i <= 3; i++) {
      const w = 12 - Math.abs(r - 3) * 1.4;
      const x = ax - 26 + r * 6, y = ay - 10 - r * 0 + i * 2 + r * 1.5;
      p.ellipse(x, y - 8, 4, 3, (r + i) % 2 ? '#8a5a30' : '#a8743e');
      p.px(x - 2, y - 10, '#c89050'); if (Math.abs(i) > w / 4) break;
    }
    p.rect(ax + 26, ay - 6, 6, 3, '#6a4428');
  },
  leaf: (p, ax, ay) => {
    p.ellipse(ax, ay - 2, 26, 10, '#d8842c'); p.ellipse(ax - 4, ay - 4, 18, 6, '#e89a3c');
    for (let i = -24; i < 26; i++) p.px(ax + i, ay - 2 - i / 6, '#8a4a1a');
    for (let i = 0; i < 6; i++) { p.line(ax - 14 + i * 7, ay - 2 + (14 - i * 7) / 6, ax - 10 + i * 7, ay - 9 + (14 - i * 7) / 6, '#a85a22'); p.line(ax - 14 + i * 7, ay - 2 + (14 - i * 7) / 6, ax - 10 + i * 7, ay + 4 + (14 - i * 7) / 6, '#a85a22'); }
    p.rect(ax + 26, ay - 8, 5, 2, '#6a3a1a');
  },
  button: (p, ax, ay) => {
    p.ellipse(ax, ay, 12, 6, '#b83a4a'); p.ellipse(ax, ay - 2, 12, 6, '#e05a6a'); p.ellipse(ax, ay - 2, 9, 4, '#c84a5a');
    for (const [dx, dy] of [[-3, -1], [3, -1], [-3, 1], [3, 1]]) p.rect(ax + dx * 1.2, ay - 3 + dy * 1.2, 2, 1, '#5a1a22');
  },
  acorn: (p, ax, ay) => {
    p.ellipse(ax, ay - 6, 7, 8, '#b8743a'); p.ellipse(ax - 2, ay - 8, 3, 4, '#d8944a');
    p.ellipse(ax, ay - 13, 8, 4, '#6a4a2a'); for (let i = -6; i < 7; i += 2) p.px(ax + i, ay - 13, '#8a6a4a'); p.rect(ax, ay - 19, 2, 3, '#5a3a1a');
  },
  puddle: (p, ax, ay) => {
    p.ellipse(ax, ay, 24, 11, '#4a7ab0'); p.ellipse(ax - 2, ay - 1, 20, 8, '#6a9ad0'); p.ellipse(ax - 8, ay - 3, 6, 2, '#b0d8f8'); p.ellipse(ax + 8, ay + 2, 3, 1, '#b0d8f8');
  },
  pebble: (p, ax, ay) => {
    p.ellipse(ax, ay - 4, 10, 7, '#8a8a80'); p.ellipse(ax - 2, ay - 6, 7, 4, '#a8a89c'); p.ellipse(ax + 2, ay - 9, 6, 3, '#5aa040'); p.ellipse(ax + 1, ay - 10, 3, 1, '#7cc858');
  },
  twig: (p, ax, ay) => {
    p.line(ax - 30, ay - 6, ax + 30, ay + 8, '#6a4428'); p.line(ax - 30, ay - 5, ax + 30, ay + 9, '#8a5a32'); p.line(ax - 30, ay - 7, ax + 30, ay + 7, '#7a4e2c');
    p.line(ax - 30, ay - 4, ax + 30, ay + 10, '#5a3820');
    p.line(ax - 4, ay, ax + 2, ay - 12, '#7a4e2c'); p.line(ax - 3, ay, ax + 3, ay - 12, '#8a5a32'); p.ellipse(ax + 3, ay - 13, 3, 2, '#5aa040');
  },
  bottlecap: (p, ax, ay) => {
    p.ellipse(ax, ay, 22, 11, '#8a9aa8'); for (let a = 0; a < 24; a++) { const t = a / 24 * Math.PI * 2; p.px(ax + Math.cos(t) * 23, ay + Math.sin(t) * 11.5, '#6a7a88'); }
    p.ellipse(ax, ay - 4, 21, 10, '#c83a3a'); p.ellipse(ax, ay - 4, 17, 8, '#e04a4a'); p.ellipse(ax - 5, ay - 6, 6, 2, '#f08080');
  },
};

export function buildDecor() {
  for (const id in DECOR) {
    const p = new P(W1, H1);
    if (id !== 'clover' && id !== 'flower-bed') shadow(p, AX + 1, AY, 7);
    DRAW[id](p);
    p.outline();
    const dark = darken(p.c);
    let lit = null;
    if (p.lights.length) { lit = darken(p.c); const x = lit.getContext('2d'); x.fillStyle = '#ffe9a0'; for (const [a, b] of p.lights) x.fillRect(a, b, 1, 1); }
    DECO_IMG[id] = { img: p.c, dark, lit, lights: p.lights, ax: AX, ay: AY };
  }
  for (const id in DEBRIS) {
    const [w, h] = DEBRIS[id].size;
    const cw = (w + h) * TW / 2 + 16, chh = (w + h) * TH / 2 + 40;
    const p = new P(cw, chh);
    const ax = cw / 2, ay = chh - (w + h) * TH / 4 - 4;
    DEB[id](p, ax, ay);
    p.outline();
    DEBRIS_IMG[id] = { img: p.c, dark: darken(p.c), ax, ay };
  }
}
