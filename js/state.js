import { ROSTER } from './roster.js';
import { STATS, DECOR, DEBRIS, MAP, PLOT, MAP_SHIFT, START_PLOTS, START, TIER_COST, TIER_MAT, TIER_TIME } from './config.js';
import { mulberry32 } from './util.js';
import { isWater } from './terrain.js';

export const SAVE_KEY = 'cozy-city-save-v1';

// Lookups
export const BY_ID = {};
for (const b of ROSTER) BY_ID[b.id] = b;
export const LOOKS = {}; // base id -> [ids]
for (const b of ROSTER) (LOOKS[b.base] ||= []).push(b.id);
export const BASES = ROSTER.filter((b) => b.base === b.id);

// Apply the tier pacing multipliers once.
for (const b of BASES) {
  const st = STATS[b.id];
  if (!st || st._scaled || b.id === 'town-hall') continue;
  st._scaled = true;
  const r5 = (v) => (v >= 100 ? Math.round(v / 10) * 10 : Math.round(v / 5) * 5);
  if (st.cost.c) st.cost.c = r5(st.cost.c * TIER_COST[b.tier]);
  for (const k of ['l', 's', 'm']) if (st.cost[k]) st.cost[k] = r5(st.cost[k] * TIER_MAT[b.tier]);
  st.time = Math.round(st.time * TIER_TIME[b.tier]);
}

export const statsOf = (id) => STATS[BY_ID[id] ? BY_ID[id].base : id] || {};
export const isHome = (id) => /Home/.test(BY_ID[id]?.type || '');
export const isUnique = (id) => {
  const b = BY_ID[id];
  return b && (b.type === 'Milestone' || b.type === 'Landmark' || b.base === 'town-hall' || b.base === 'city-hall');
};

export function newGame(now = Date.now()) {
  const s = {
    v: 1,
    mapV: 2,
    created: now,
    lastTick: now,
    res: { ...START },
    best: 0,
    level: 1,
    plots: START_PLOTS.map(([x, y]) => x + ',' + y),
    plotsBought: 0,
    objects: [],
    roads: {},
    tubes: [{ q: 'plain' }],
    blueprints: {},
    pity: 0,
    plays: {},
    nudges: {},
    seen: {},
    stats: { earned: 0, built: 0, tubes: 0 },
    nextId: 1,
    log: [],
    seed: (now % 100000) | 0,
    tutorial: 0,
  };
  // Scatter a little giant debris on the starting land (never in the very middle).
  const rng = mulberry32(s.seed);
  const kinds = ['leaf', 'acorn', 'button', 'pebble', 'leaf', 'acorn', 'twig', 'puddle', 'pebble'];
  let tries = 0;
  for (const k of kinds) {
    while (tries++ < 400) {
      const d = DEBRIS[k];
      const C = MAP / 2;
      const x = C - 8 + Math.floor(rng() * 16), y = C - 8 + Math.floor(rng() * 16);
      if (x >= C - 3 && x <= C + 2 && y >= C - 3 && y <= C + 2) continue;
      if (x + d.size[0] > C + 8 || y + d.size[1] > C + 8) continue;
      if (!areaFree(s, x, y, d.size[0], d.size[1])) continue;
      addObject(s, { kind: 'x', type: k, x, y, w: d.size[0], h: d.size[1], st: 'idle' });
      break;
    }
  }
  return s;
}

export function addObject(s, o) {
  o.id = s.nextId++;
  o.seed = (o.id * 7919) % 1000;
  s.objects.push(o);
  return o;
}

export function plotOf(x, y) { return Math.floor(x / PLOT) + ',' + Math.floor(y / PLOT); }
export function isOwned(s, x, y) {
  if (x < 0 || y < 0 || x >= MAP || y >= MAP) return false;
  return s.plots.includes(plotOf(x, y));
}

export function objectAt(s, x, y) {
  for (const o of s.objects) if (x >= o.x && y >= o.y && x < o.x + o.w && y < o.y + o.h) return o;
  return null;
}

export function areaFree(s, x, y, w, h, ignore = null) {
  for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) {
    if (!isOwned(s, i, j)) return false;
    if (isWater(s, i, j)) return false;
    if (s.roads[i + ',' + j]) return false;
    const o = objectAt(s, i, j);
    if (o && o !== ignore) return false;
  }
  return true;
}

export function save(s) {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(s)); } catch (e) { /* storage full or private mode */ }
}

export function load() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw);
    if (!s || s.v !== 1) return null;
    if (!s.mapV) migrateMap(s);
    // drop debris types that no longer exist, and any that sits in water
    s.objects = s.objects.filter((o) => o.kind !== 'x' || (DEBRIS[o.type] && !isWater(s, o.x, o.y)));
    return s;
  } catch (e) { return null; }
}

export const townHall = (s) => s.objects.find((o) => o.kind === 'b' && (BY_ID[o.type].base === 'town-hall' || BY_ID[o.type].base === 'city-hall'));

export const builtCount = (s, base, doneOnly = true) =>
  s.objects.filter((o) => o.kind === 'b' && BY_ID[o.type].base === base && (!doneOnly || o.st === 'done')).length;

export function decorUnlocked(s, id) {
  const d = DECOR[id];
  if (d.building) return builtCount(s, d.building) > 0;
  return s.level >= d.level;
}

// The map grew from 48 to 80 tiles. Move an old town into the middle of the new map.
function migrateMap(s) {
  const d = MAP_SHIFT, dp = MAP_SHIFT / PLOT;
  for (const o of s.objects) { o.x += d; o.y += d; }
  const roads = {};
  for (const k in s.roads) { const [x, y] = k.split(',').map(Number); roads[(x + d) + ',' + (y + d)] = s.roads[k]; }
  s.roads = roads;
  s.plots = s.plots.map((k) => { const [x, y] = k.split(',').map(Number); return (x + dp) + ',' + (y + dp); });
  s.mapV = 2;
}
