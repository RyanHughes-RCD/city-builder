// Economy simulation: connectivity, happiness, rates, ticking, levels.
import { MAP, DAY, HOUR, BASE_STORAGE, TILL_HOURS, ROADS, DECOR, DEBRIS, happyMult, levelFor, levelReward, crewsFor, tierFor } from './config.js';
import { BY_ID, statsOf, isHome, townHall } from './state.js';
import { weatherAt, WEATHER, isEvening, isNight, isWeekend } from './weather.js';

const MATS = ['l', 's', 'm'];
const N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];

// ---------- Derived layout data (recomputed when the layout changes) ----------
export function derive(s) {
  const D = { connectedRoads: new Set(), conn: new Map(), roadBonus: new Map(), happy: new Float32Array(MAP * MAP).fill(50), near: new Map() };
  const th = townHall(s);
  // BFS over roads that touch the town hall
  const q = [];
  if (th && th.st === 'done') {
    for (let y = th.y - 1; y <= th.y + th.h; y++) for (let x = th.x - 1; x <= th.x + th.w; x++) {
      const k = x + ',' + y;
      const edge = (x === th.x - 1 || x === th.x + th.w) !== (y === th.y - 1 || y === th.y + th.h);
      if (edge && s.roads[k] && !D.connectedRoads.has(k)) { D.connectedRoads.add(k); q.push([x, y]); }
    }
  }
  while (q.length) {
    const [x, y] = q.pop();
    for (const [dx, dy] of N4) {
      const k = (x + dx) + ',' + (y + dy);
      if (s.roads[k] && !D.connectedRoads.has(k)) { D.connectedRoads.add(k); q.push([x + dx, y + dy]); }
    }
  }
  // Which buildings touch a connected road, and the best road tier touched
  for (const o of s.objects) {
    if (o.kind !== 'b') continue;
    let best = -1, conn = o === th;
    for (let y = o.y - 1; y <= o.y + o.h; y++) for (let x = o.x - 1; x <= o.x + o.w; x++) {
      const edge = (x === o.x - 1 || x === o.x + o.w) !== (y === o.y - 1 || y === o.y + o.h);
      if (!edge) continue;
      const k = x + ',' + y;
      if (D.connectedRoads.has(k)) { conn = true; best = Math.max(best, ROADS[s.roads[k]].bonus); }
    }
    D.conn.set(o.id, conn);
    D.roadBonus.set(o.id, Math.max(0, best));
  }
  // Happiness field
  const groups = new Map(); // type -> {amt, r, list}
  const addSrc = (type, amt, r, cx, cy, w, h, variety) => {
    if (!variety) { stamp(D.happy, cx, cy, w, h, r, amt); return; }
    let g = groups.get(type);
    if (!g) { g = { amt, counts: new Uint8Array(MAP * MAP) }; groups.set(type, g); }
    const c = g.counts;
    for (let y = Math.max(0, cy - r); y < Math.min(MAP, cy + h + r); y++)
      for (let x = Math.max(0, cx - r); x < Math.min(MAP, cx + w + r); x++) c[y * MAP + x] = Math.min(255, c[y * MAP + x] + 1);
  };
  for (const o of s.objects) {
    if (o.kind === 'd') { const d = DECOR[o.type]; addSrc(o.type, d.happy[0], d.happy[1], o.x, o.y, o.w || 1, o.h || 1, true); }
    else if (o.kind === 'x' && o.st === 'kept') { const d = DEBRIS[o.type]; addSrc('debris-' + o.type, d.keep[0], d.keep[1], o.x, o.y, o.w, o.h, true); }
    else if (o.kind === 'b' && o.st === 'done') {
      const st = statsOf(o.type);
      if (!st.happy) continue;
      let amt = st.happy[0];
      if (st.grows) amt += Math.min(st.grows[1] - amt, st.grows[0] * Math.floor((Date.now() - (o.end || 0)) / (7 * DAY)));
      if (amt < 0) addSrc(null, amt, st.happy[1], o.x, o.y, o.w, o.h, false);
      else addSrc(BY_ID[o.type].base, amt, st.happy[1], o.x, o.y, o.w, o.h, true);
    }
  }
  for (const g of groups.values()) {
    const c = g.counts;
    for (let i = 0; i < c.length; i++) if (c[i]) D.happy[i] += g.amt * (c[i] === 1 ? 1 : 1.5 + 0.25 * (c[i] - 2));
  }
  // Landmark boosts: shops and homes within reach earn a share more (blueprint perk), capped at +30%
  D.boost = new Map();
  const boosters = s.objects.filter((o) => o.kind === 'b' && o.st === 'done' && statsOf(o.type).boost);
  if (boosters.length) for (const o of s.objects) if (o.kind === 'b' && o.st === 'done') {
    let b = 0;
    for (const L of boosters) {
      if (L === o) continue;
      const [amt, r] = statsOf(L.type).boost;
      if (o.x + o.w > L.x - r && o.x < L.x + L.w + r && o.y + o.h > L.y - r && o.y < L.y + L.h + r) b += amt;
    }
    if (b) D.boost.set(o.id, Math.min(0.3, b));
  }
  // Suppliers for the nearby-delivery bonus
  const suppliers = { l: [], s: [], m: [] };
  for (const o of s.objects) if (o.kind === 'b' && o.st === 'done') {
    const st = statsOf(o.type);
    if (st.make) for (const k in st.make) suppliers[k].push(o);
  }
  for (const o of s.objects) if (o.kind === 'b') {
    const st = statsOf(o.type);
    if (!st.input) continue;
    let near = true;
    for (const k in st.input) if (!suppliers[k].some((p) => Math.abs(p.x - o.x) + Math.abs(p.y - o.y) <= 10)) near = false;
    D.near.set(o.id, near);
  }
  return D;
}

function stamp(field, x0, y0, w, h, r, amt) {
  for (let y = Math.max(0, y0 - r); y < Math.min(MAP, y0 + h + r); y++)
    for (let x = Math.max(0, x0 - r); x < Math.min(MAP, x0 + w + r); x++) field[y * MAP + x] += amt;
}

export function happinessOf(s, D, o, weatherHappy = 0) {
  let sum = 0;
  for (let y = o.y; y < o.y + o.h; y++) for (let x = o.x; x < o.x + o.w; x++) sum += D.happy[y * MAP + x];
  return Math.max(0, Math.min(100, sum / (o.w * o.h) + weatherHappy));
}

export function townHappiness(s, D, wh = 0) {
  const bs = s.objects.filter((o) => o.kind === 'b' && o.st === 'done');
  if (!bs.length) return 50;
  return bs.reduce((a, o) => a + happinessOf(s, D, o, wh), 0) / bs.length;
}

// ---------- Rates ----------
// Returns per-day rates and per-building details. `temporal` applies time-of-day and weather effects.
export function rates(s, D, t, temporal = true) {
  const w = weatherAt(t, s.nudges);
  const wh = WEATHER[w]?.happy || 0;
  const R = { coinsDay: 0, incomeDay: 0, rentDay: 0, make: { l: 0, s: 0, m: 0 }, use: { l: 0, s: 0, m: 0 }, residents: 0, capacity: 0, workers: 0, staff: 1, per: new Map(), weather: w, storage: BASE_STORAGE };
  const bs = s.objects.filter((o) => o.kind === 'b' && o.st === 'done');
  for (const o of bs) {
    const st = statsOf(o.type);
    if (st.store) R.storage += st.store;
    if (!D.conn.get(o.id)) continue;
    if (st.res) { R.capacity += st.res; R.residents += o.occ || 0; }
    if (st.work) R.workers += st.work;
  }
  R.staff = R.workers ? Math.min(1, R.residents / R.workers) : 1;
  // supply fraction per material: if we have stock, full supply; otherwise production / demand
  const demand = { l: 0, s: 0, m: 0 }, prod = { l: 0, s: 0, m: 0 };
  for (const o of bs) {
    if (!D.conn.get(o.id)) continue;
    const st = statsOf(o.type);
    const hm = happyMult(happinessOf(s, D, o, wh));
    if (st.input) for (const k in st.input) demand[k] += st.input[k] * R.staff;
    if (st.make) for (const k in st.make) prod[k] += st.make[k] * R.staff * hm * (1 + D.roadBonus.get(o.id));
  }
  const supply = {};
  for (const k of MATS) supply[k] = s.res[k] > 0.5 ? 1 : demand[k] ? Math.min(1, prod[k] / demand[k]) : 1;
  const discount = bs.some((o) => D.conn.get(o.id) && statsOf(o.type).discount) ? 0.1 : 0;
  R.discount = discount;
  for (const o of bs) {
    const st = statsOf(o.type);
    const conn = D.conn.get(o.id);
    const h = happinessOf(s, D, o, wh);
    const hm = happyMult(h);
    const road = D.roadBonus.get(o.id) || 0;
    const boost = D.boost.get(o.id) || 0;
    const p = { conn, happy: h, mult: hm, road, boost, coins: 0, rent: 0, make: {}, supply: 1, staff: R.staff, near: D.near.get(o.id) };
    R.per.set(o.id, p);
    if (!conn) continue;
    let sup = 1;
    if (st.input) {
      for (const k in st.input) sup = Math.min(sup, supply[k]);
      sup = Math.max(0.25, sup);
      for (const k in st.input) R.use[k] += st.input[k] * R.staff * sup;
    }
    p.supply = sup;
    const near = p.near ? 0.1 : 0;
    if (st.coins) {
      const staff = st.work ? R.staff : 1;
      let base = st.coins * staff * sup * hm * (1 + road + near + boost);
      if (st.nextToDecor && hasDecorNeighbour(s, o)) base *= 1 + st.nextToDecor;
      R.incomeDay += base;
      let temp = 1;
      if (temporal) {
        if (st.sunny && (w === 'sun' || w === 'rainbow')) temp += st.sunny;
        if (st.evening && isEvening(t)) temp += st.evening;
        if (st.night && isNight(t)) temp += st.night;
        if (st.weekend && isWeekend(t)) temp += st.weekend;
      }
      p.coins = base * temp;
      R.coinsDay += p.coins;
    }
    if (st.res) {
      p.rent = st.rent * ((o.occ || 0) / st.res) * hm * (1 + road + boost);
      R.rentDay += p.rent;
      R.incomeDay += p.rent;
    }
    if (st.make) for (const k in st.make) { p.make[k] = st.make[k] * R.staff * hm * (1 + road); R.make[k] += p.make[k]; }
  }
  R.happy = townHappiness(s, D, wh);
  return R;
}

function hasDecorNeighbour(s, o) {
  return s.objects.some((d) => d.kind === 'd' && d.x >= o.x - 1 && d.x <= o.x + o.w && d.y >= o.y - 1 && d.y <= o.y + o.h);
}

// ---------- Tick ----------
// Advances the world from s.lastTick to `now`. Returns events for the UI.
export function tick(s, now, ctx) {
  const events = [];
  let t = s.lastTick;
  if (now <= t) return events;
  const span = now - t;
  const step = span > DAY * 1000 ? 300000 : span > HOUR * 1000 ? 60000 : span;
  let D = ctx.D;
  while (t < now) {
    const dt = Math.min(step, now - t);
    t += dt;
    // construction and clearing
    let changed = false;
    for (const o of s.objects) {
      if (o.st === 'build' && o.end <= t) {
        o.st = 'done'; o.fresh = true; o.occ = 0; changed = true;
        s.stats.built++;
        events.push({ type: 'built', o });
        const st = statsOf(o.type);
        if (st.upgradeOf) {
          // City Hall replaces the Town Hall in place
          s.objects = s.objects.filter((x) => !(x.kind === 'b' && BY_ID[x.type].base === st.upgradeOf));
        }
      }
      if (o.kind === 'x' && o.st === 'clearing' && o.end <= t) {
        o.st = 'gone'; changed = true;
        events.push({ type: 'cleared', o });
      }
    }
    if (changed) {
      for (const e of events) if (e.type === 'cleared' && e.o.st === 'gone') {
        const d = DEBRIS[e.o.type];
        if (ctx.rng() < d.tube) { const q = d.tube >= 0.25 && ctx.rng() < 0.3 ? 'fine' : 'plain'; s.tubes.push({ q }); e.tube = q; }
        e.o.st = 'removed';
      }
      s.objects = s.objects.filter((o) => o.st !== 'removed');
      D = ctx.D = derive(s);
    }
    const R = rates(s, D, t, true);
    const f = dt / 1000 / DAY;
    // residents move in: a home fills in ~2 hours at neutral happiness
    for (const o of s.objects) {
      if (o.kind !== 'b' || o.st !== 'done' || !isHome(o.type) || !D.conn.get(o.id)) continue;
      const st = statsOf(o.type);
      const p = R.per.get(o.id);
      o.occ = Math.min(st.res, (o.occ || 0) + st.res * (dt / 1000 / (2 * HOUR)) * p.mult);
    }
    // coins: shops fill their till, rent and the town hall pay straight in
    for (const o of s.objects) {
      const p = R.per.get(o.id);
      if (!p || !p.conn) continue;
      if (p.coins) {
        const cap = (p.coins / 24) * TILL_HOURS;
        const isHall = ['town-hall', 'city-hall'].includes(BY_ID[o.type].base);
        if (isHall) { s.res.c += p.coins * f; s.stats.earned += p.coins * f; }
        else o.till = Math.min(Math.max(cap, o.till || 0), (o.till || 0) + p.coins * f);
      }
      if (p.rent) { s.res.c += p.rent * f; s.stats.earned += p.rent * f; }
    }
    for (const k of MATS) s.res[k] = Math.max(0, Math.min(R.storage, s.res[k] + (R.make[k] - R.use[k]) * f));
    // level: best daily income, minigames excluded
    if (R.incomeDay > s.best) s.best = R.incomeDay;
    const L = levelFor(s.best);
    while (s.level < L) {
      s.level++;
      const rw = levelReward(s.level);
      s.res.c += rw.coins;
      for (const q of rw.tubes) s.tubes.push({ q });
      events.push({ type: 'level', level: s.level, reward: rw, tier: tierFor(s.level).from === s.level ? tierFor(s.level).name : null, crews: crewsFor(s.level) > crewsFor(s.level - 1) });
    }
  }
  s.lastTick = now;
  return events;
}

export function collectTill(s, o) {
  const v = o.till || 0;
  o.till = 0;
  s.res.c += v; s.stats.earned += v;
  return v;
}

export function activeBuilds(s) {
  return s.objects.filter((o) => o.kind === 'b' && o.st === 'build').length;
}
