// Water: a sea along the bottom of the map and a river that winds down to it.
// Both come from the save's seed, so every town gets its own river.
import { MAP } from './config.js';
import { mulberry32 } from './util.js';

export const LAND = 0, RIVER = 1, SEA = 2, SAND = 3;
export const PAD = 20; // sea keeps going past the edge of the map

let cache = { seed: null };

function gen(seed) {
  const r = mulberry32((seed * 7 + 13) | 0);
  const p1 = r() * 6.28, p2 = r() * 6.28;
  // the shore runs left-right across the screen (constant x+y), with a gentle wobble
  const shore = (d) => 2 * MAP - 19 + Math.round(2 * Math.sin(d * 0.21 + p1) + 1.3 * Math.sin(d * 0.53 + p2));
  const N = MAP + PAD * 2;
  const t = new Uint8Array(N * N);
  const at = (x, y) => (y + PAD) * N + (x + PAD);
  for (let y = -PAD; y < MAP + PAD; y++) for (let x = -PAD; x < MAP + PAD; x++) {
    const h = shore(x - y), v = x + y;
    t[at(x, y)] = v > h ? SEA : v > h - 2 ? SAND : LAND;
  }
  // River: starts at the top edge on the left or right side, outside the starting land,
  // and wanders down until it meets the sea. a = across, b = along.
  const side = r() < 0.5 ? 0 : 1;
  const xy = (a, b) => (side ? [b, a] : [a, b]);
  let a = MAP / 2 + 9 + Math.floor(r() * 8), dir = r() < 0.5 ? -1 : 1;
  const river = [];
  for (let b = 0; b < MAP + PAD; b++) {
    const [x, y] = xy(a, b);
    if (t[at(x, y)] === SEA) break;
    t[at(x, y)] = RIVER; river.push([x, y]);
    if (r() < 0.3) dir = -dir;
    if (r() < 0.5) {
      const na = Math.max(MAP / 2 + 8, Math.min(MAP - 6, a + dir));
      if (na !== a) {
        a = na;
        const [x2, y2] = xy(a, b);
        if (t[at(x2, y2)] === SEA) break;
        t[at(x2, y2)] = RIVER; river.push([x2, y2]);
      }
    }
  }
  return { t, N, side, river };
}

function data(s) {
  if (cache.seed !== s.seed) cache = { seed: s.seed, ...gen(s.seed) };
  return cache;
}

export function terrainAt(s, x, y) {
  const d = data(s);
  if (x < -PAD || y < -PAD || x >= MAP + PAD || y >= MAP + PAD) return x + y > MAP ? SEA : LAND;
  return d.t[(y + PAD) * d.N + (x + PAD)];
}
export const isWater = (s, x, y) => { const t = terrainAt(s, x, y); return t === RIVER || t === SEA; };
export const isRiver = (s, x, y) => terrainAt(s, x, y) === RIVER;
export const isSea = (s, x, y) => terrainAt(s, x, y) === SEA;
