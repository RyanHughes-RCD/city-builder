// Decorations and giant debris: PixelLab sprites in assets/decor and assets/debris.
// Each entry gets a scale and an anchor so its base sits on the tile centre.
import { DECOR, DEBRIS, TW } from './config.js';
import { darken } from './sprites.js';

export const DECO_IMG = {}; // id -> { img, dark, lit, lights, ax, ay, sc, w, h }
export const DEBRIS_IMG = {};

function load(src) {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
}

function prep(img) {
  const c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(img, 0, 0);
  const d = x.getImageData(0, 0, c.width, c.height).data;
  let x0 = c.width, x1 = -1, y0 = c.height, y1 = -1;
  for (let y = 0; y < c.height; y++) for (let i = 0; i < c.width; i++) if (d[(y * c.width + i) * 4 + 3] > 40) {
    x0 = Math.min(x0, i); x1 = Math.max(x1, i); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  return { c, d, bx: x0, by: y0, bw: x1 - x0 + 1, bh: y1 - y0 + 1 };
}

// warm lamp glass in the top part of the sprite
function glowPixels(p) {
  const out = [];
  const { c, d } = p;
  for (let y = p.by; y < p.by + p.bh * 0.4; y++) for (let x = p.bx; x < p.bx + p.bw; x++) {
    const i = (y * c.width + x) * 4;
    if (d[i + 3] > 200 && d[i] > 200 && d[i + 1] > 150 && d[i + 2] < 150) out.push([x, y]);
  }
  return out;
}

// On-map size in world pixels (a tile is 32 wide; a cottage is about 40 wide).
// Width for most things; [h] for tall thin things like lamp posts.
const SIZE = {
  'flower-pot': 10, 'clover': 14, 'bench': 16, 'oak-tree': 26, 'stone-wall': 24, 'well': 20,
  'wood-fence': 26, 'planter': 16, 'crates': 14, 'cafe-table': 16, 'parasol': 18, 'giant-die': 12,
  'flower-cart': 18, 'flower-bed': 22, 'hedge': 22, 'lamp-post': [24], 'birdbath': 11, 'bunting': 26,
  'statue': [26], 'fountain': 26, 'cherry-tree': 26, 'bus-shelter': 24, 'iron-fence': 26, 'cat-tree': 16,
  'topiary': 16, 'gazebo': 30, 'founder-statue': [34],
};

export async function buildDecor() {
  await Promise.all(Object.keys(DECOR).map(async (id) => {
    const p = prep(await load('assets/decor/' + id + '.png'));
    if (DECOR[id].size) {
      // big decor (fields, orchards): the art's ground diamond fills the footprint; its centre is a
      // quarter of the art's width above the bottom tip
      const [w, h] = DECOR[id].size;
      const sc = ((w + h) * TW / 2) / p.bw;
      DECO_IMG[id] = { img: p.c, dark: darken(p.c), lit: null, lights: [], sc, ax: p.bx + p.bw / 2, ay: p.by + p.bh - p.bw / 4, w: p.c.width, h: p.c.height };
      return;
    }
    // the bottom of the art sits a little below the tile centre
    const want = SIZE[id] || TW - 4;
    const sc = Math.min(1, Array.isArray(want) ? want[0] / p.bh : want / p.bw);
    const lights = id === 'lamp-post' ? glowPixels(p) : [];
    const dark = darken(p.c);
    let lit = null;
    if (lights.length) { lit = darken(p.c); const x = lit.getContext('2d'); x.fillStyle = '#ffe9a0'; for (const [a, b] of lights) x.fillRect(a, b, 1, 1); }
    DECO_IMG[id] = { img: p.c, dark, lit, lights, sc, ax: p.bx + p.bw / 2, ay: p.by + p.bh - 3 / sc, w: p.c.width, h: p.c.height };
  }));
  await Promise.all(Object.keys(DEBRIS).map(async (id) => {
    const p = prep(await load('assets/debris/' + id + '.png'));
    const [w, h] = DEBRIS[id].size;
    // giant debris fills most of its footprint
    const sc = ((w + h) * TW / 2) * 0.85 / p.bw;
    DEBRIS_IMG[id] = { img: p.c, dark: darken(p.c), sc, ax: p.bx + p.bw / 2, ay: p.by + p.bh * 0.78, w: p.c.width, h: p.c.height };
  }));
}

// Where to draw a decor or debris sprite whose anchor goes at world point (cx, cy).
export function placeSprite(im, cx, cy) {
  return [cx - im.ax * im.sc, cy - im.ay * im.sc, im.w * im.sc, im.h * im.sc];
}
