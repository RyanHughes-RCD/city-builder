// The game controller: owns the state and every player action.
import { MAP, PLOT, DAY, HOUR, STATS, DECOR, DEBRIS, ROADS, ROAD_ORDER, BRIDGE, TUBES, PITY_MAX, PLAY_BANK, plotCost, plotLevel, crewsFor, levelNeed, tierFor } from './config.js';
import { ROSTER } from './roster.js';
import { isRiver, isSea } from './terrain.js';
import { BY_ID, LOOKS, BASES, statsOf, isUnique, newGame, addObject, areaFree, isOwned, objectAt, save, load, townHall, builtCount, decorUnlocked, plotOf } from './state.js';
import { derive, rates, tick, collectTill, activeBuilds } from './sim.js';
import { weatherAt, forecastDay } from './weather.js';
import { Residents } from './residents.js';
import { mulberry32, weightedPick, dayKey } from './util.js';

const RAR_ORDER = ['common', 'uncommon', 'rare', 'legendary'];

export class Game {
  constructor() {
    this.s = load() || newGame();
    this.rng = Math.random;
    this.D = derive(this.s);
    this.R = null;
    this.view = null; // null | 'happy' | 'roads'
    this.ghost = null;
    this.residents = new Residents(this);
    this.listeners = [];
    this.weather = 'sun';
    this.snowCover = 0;
    this.lastDerive = 0;
    this.timeOffset = 0; // dev time travel
    this.balloon = null;
    this.s.freeDecor ||= {};
    this.s.boosts ||= [];
    this.s.flags ||= {};
  }

  now() { return Date.now() + this.timeOffset; }
  on(fn) { this.listeners.push(fn); }
  emit(e) { for (const f of this.listeners) f(e); }

  // ---------- main update ----------
  update() {
    const t = this.now();
    const ctx = { D: this.D, rng: this.rng };
    const prevDay = dayKey(this.s.lastTick);
    const events = tick(this.s, t, ctx);
    this.D = ctx.D;
    if (dayKey(t) !== prevDay) this.newDay(prevDay, t, events);
    if (t - this.lastDerive > 10000) { this.boostsExpire(t); this.D = derive(this.s); this.applyExtras(); this.lastDerive = t; }
    this.R = rates(this.s, this.D, t, true);
    this.weather = this.debugWeather || this.R.weather;
    const snowing = this.weather === 'snow';
    this.snowCover = Math.max(0, Math.min(1, this.snowCover + (snowing ? 0.0005 : -0.0003)));
    if (this.s.snow === undefined) this.s.snow = 0;
    for (const e of events) this.emit(e);
    return events;
  }

  applyExtras() {
    // temporary boosts (bakery) and the balloon add to the happiness field
    const add = (x0, y0, r, amt) => {
      for (let y = Math.max(0, y0 - r); y <= Math.min(MAP - 1, y0 + r); y++)
        for (let x = Math.max(0, x0 - r); x <= Math.min(MAP - 1, x0 + r); x++) this.D.happy[y * MAP + x] += amt;
    };
    for (const b of this.s.boosts) add(b.x, b.y, b.r, b.amt);
    const dock = this.s.objects.find((o) => o.kind === 'b' && o.st === 'done' && statsOf(o.type).balloon);
    if (dock) {
      if (!this.balloon) this.balloon = { x: dock.x + 1, y: dock.y + 1, tx: dock.x, ty: dock.y, phase: 0 };
      add(Math.round(this.balloon.x), Math.round(this.balloon.y), statsOf(dock.type).balloon[1], statsOf(dock.type).balloon[0]);
    } else this.balloon = null;
  }

  animate(dt) {
    const b = this.balloon;
    if (b) {
      b.phase += dt;
      const dx = b.tx - b.x, dy = b.ty - b.y, d = Math.hypot(dx, dy);
      if (d < 0.2) {
        const owned = this.s.plots.map((p) => p.split(',').map(Number));
        const [px, py] = owned[Math.floor(Math.random() * owned.length)];
        b.tx = px * PLOT + Math.random() * PLOT; b.ty = py * PLOT + Math.random() * PLOT;
      } else { b.x += dx / d * dt * 0.15; b.y += dy / d * dt * 0.15; }
    }
  }

  boostsExpire(t) { this.s.boosts = this.s.boosts.filter((b) => b.until > t); }

  newDay(prevDay, t, events) {
    const s = this.s;
    // refill minigame plays
    for (const k in s.plays) {
      const p = s.plays[k];
      if (p.day !== dayKey(t)) { p.bank = Math.min(PLAY_BANK, p.bank + 1); p.day = dayKey(t); }
    }
    // daily rolls: once per town, not per building
    const done = s.objects.filter((o) => o.kind === 'b' && o.st === 'done');
    const has = (k) => done.find((o) => statsOf(o.type)[k]);
    const dice = has('d20');
    if (dice && 1 + Math.floor(Math.random() * 20) === 20) { s.tubes.push({ q: 'plain' }); events.push({ type: 'toast', text: `🎲 The ${BY_ID[dice.type].name} rolled a natural 20! A plain blueprint tube dropped.` }); }
    const antique = has('weeklyTube');
    if (antique && Math.random() < statsOf(antique.type).weeklyTube / 7) { s.tubes.push({ q: 'plain' }); events.push({ type: 'toast', text: `🏺 Something turned up at the ${BY_ID[antique.type].name}: a plain blueprint tube.` }); }
    if (has('dailyRoll')) {
      const r = Math.random();
      if (r < 0.08) { s.tubes.push({ q: 'fine' }); events.push({ type: 'toast', text: '🎲 The Giant Dice Tower rolled high: a fine blueprint tube!' }); }
      else { const c = Math.round((200 + r * 800) * s.level); s.res.c += c; events.push({ type: 'toast', text: `🎲 The Giant Dice Tower rolled ${c} coins.` }); }
    }
    for (const e of events) if (e.type === 'toast') this.emit(e);
    this.save();
  }

  save() { this.s.lastTick = Math.min(this.s.lastTick, this.now()); save(this.s); }

  // ---------- costs ----------
  costMult() { return this.R && this.R.discount ? 1 - this.R.discount : 1; }
  canAfford(cost, mult = this.costMult()) {
    const r = this.s.res;
    return (r.c >= Math.ceil((cost.c || 0) * mult)) && (r.l >= Math.ceil((cost.l || 0) * mult)) && (r.s >= Math.ceil((cost.s || 0) * mult)) && (r.m >= Math.ceil((cost.m || 0) * mult));
  }
  pay(cost, mult = this.costMult()) {
    for (const k of ['c', 'l', 's', 'm']) this.s.res[k] -= Math.ceil((cost[k] || 0) * mult);
  }
  refund(cost, frac) { for (const k of ['c', 'l', 's', 'm']) this.s.res[k] += Math.floor((cost[k] || 0) * frac); }

  // ---------- unlocks ----------
  buildingStatus(id) {
    const b = BY_ID[id], st = statsOf(id), s = this.s;
    if (b.source === 'Blueprint') {
      const n = s.blueprints[b.base] || 0;
      const looks = LOOKS[b.base];
      const idx = looks.indexOf(id);
      if (n <= idx) return { ok: false, why: 'Blueprint needed', blueprint: true };
      if (builtCount(s, b.base, false) >= 1) return { ok: false, why: 'Already built', built: true };
    } else if (s.level < b.minLevel) return { ok: false, why: 'Level ' + b.minLevel, level: b.minLevel };
    if (st.req) for (const r of st.req) if (!builtCount(s, r)) return { ok: false, why: 'Needs ' + BY_ID[r].name };
    if (st.upgradeOf) {
      if (!townHall(s)) return { ok: false, why: 'Needs Town Hall' };
    }
    if (isUnique(id) && b.source !== 'Blueprint' && builtCount(s, b.base, false) >= 1) return { ok: false, why: 'Already built', built: true };
    return { ok: true };
  }

  // ---------- placement ----------
  startPlace(kind, type, moving = null) {
    let w = 1, h = 1;
    if (kind === 'b') [w, h] = BY_ID[type].size;
    else if (kind === 'd' && DECOR[type].size) [w, h] = DECOR[type].size;
    const mir = !!(moving && moving.mir);
    if (mir) [w, h] = [h, w]; // a mirrored footprint runs the other way
    const cx = Math.round(this.camTile ? this.camTile[0] : 24), cy = Math.round(this.camTile ? this.camTile[1] : 24);
    this.ghost = { kind, type, w, h, mir, x: moving ? moving.x : cx - (w >> 1), y: moving ? moving.y : cy - (h >> 1), moving };
    if (kind === 'd') { this.ghost.reach = DECOR[type].happy[1]; }
    if (kind === 'b' && statsOf(type).happy) { this.ghost.reach = statsOf(type).happy[1]; this.ghost.reachNeg = statsOf(type).happy[0] < 0; }
    if (kind === 'b' && statsOf(type).upgradeOf) {
      const th = townHall(this.s);
      this.ghost.x = th.x; this.ghost.y = th.y; this.ghost.upgrade = th;
    }
    this.checkGhost();
  }
  moveGhost(x, y) {
    const g = this.ghost; if (!g || g.upgrade) return;
    g.x = x - (g.w >> 1); g.y = y - (g.h >> 1);
    this.checkGhost();
  }
  rotateGhost() {
    const g = this.ghost; if (!g || g.kind !== 'b') return;
    const looks = LOOKS[BY_ID[g.type].base];
    const avail = looks.filter((id) => this.buildingStatus(id).ok || id === g.type || (g.moving && BY_ID[id].source !== 'Blueprint') || (g.moving && (this.s.blueprints[BY_ID[id].base] || 0) > looks.indexOf(id)));
    const i = avail.indexOf(g.type);
    g.type = avail[(i + 1) % avail.length];
    this.checkGhost();
  }
  mirrorGhost() {
    const g = this.ghost; if (!g || g.kind !== 'b' || g.upgrade) return;
    g.mir = !g.mir; [g.w, g.h] = [g.h, g.w];
    this.checkGhost();
  }
  // flip a placed building where it stands (non-square ones need room the other way round)
  mirror(o) {
    if (o.w !== o.h && !areaFree(this.s, o.x, o.y, o.h, o.w, o)) return false;
    o.mir = !o.mir; [o.w, o.h] = [o.h, o.w];
    this.layoutChanged();
    return true;
  }
  checkGhost() {
    const g = this.ghost;
    g.ok = g.upgrade ? true : areaFree(this.s, g.x, g.y, g.w, g.h, g.moving);
  }
  confirmPlace() {
    const g = this.ghost, s = this.s, t = this.now();
    if (!g || !g.ok) return { ok: false, why: 'That spot is blocked' };
    if (g.moving) {
      g.moving.x = g.x; g.moving.y = g.y;
      if (g.kind === 'b') { g.moving.w = g.w; g.moving.h = g.h; g.moving.mir = !!g.mir; }
      if (g.kind === 'b' && g.moving.type !== g.type) g.moving.type = g.type;
      this.ghost = null; this.layoutChanged(); return { ok: true };
    }
    if (g.kind === 'b') {
      const st = statsOf(g.type);
      const first = !townHall(s);
      if (!first) {
        if (activeBuilds(s) >= crewsFor(s.level)) return { ok: false, why: 'All build crews are busy' };
        if (!this.canAfford(st.cost)) return { ok: false, why: 'Not enough materials' };
        this.pay(st.cost);
      }
      const o = addObject(s, { kind: 'b', type: g.type, x: g.x, y: g.y, w: g.w, h: g.h, mir: !!g.mir, st: st.time ? 'build' : 'done', start: t, end: t + (st.time || 0) * 1000, till: 0, occ: 0 });
      if (!st.time) o.fresh = false;
      if (st.game) s.plays[BY_ID[g.type].base] ||= { bank: 1, day: dayKey(t) };
    } else if (g.kind === 'd') {
      const free = (s.freeDecor[g.type] || 0) > 0;
      if (!free) { if (!this.canAfford(DECOR[g.type].cost)) return { ok: false, why: 'Not enough coins' }; this.pay(DECOR[g.type].cost); }
      else s.freeDecor[g.type]--;
      addObject(s, { kind: 'd', type: g.type, x: g.x, y: g.y, w: g.w, h: g.h, st: 'done' });
      // decorations stay in placement mode for quick repeat placing
      this.layoutChanged();
      this.checkGhost();
      return { ok: true, again: true };
    }
    this.ghost = null;
    this.layoutChanged();
    return { ok: true };
  }
  cancelPlace() { this.ghost = null; }

  quickDerive() { this.D = derive(this.s); this.applyExtras(); }
  layoutChanged() { this.D = derive(this.s); this.applyExtras(); this.R = rates(this.s, this.D, this.now()); this.dirtyGround = true; this.save(); }

  remove(o) {
    const s = this.s;
    if (o.kind === 'b') {
      const st = statsOf(o.type);
      if (['town-hall', 'city-hall'].includes(BY_ID[o.type].base)) return false;
      this.refund(st.cost, o.st === 'build' ? 1 : 0.5);
      if (st.game && !s.objects.some((x) => x !== o && BY_ID[x.type]?.base === BY_ID[o.type].base)) delete s.plays[BY_ID[o.type].base];
      if (o.till) collectTill(s, o);
    } else if (o.kind === 'd') { s.freeDecor[o.type] = (s.freeDecor[o.type] || 0) + 1; }
    s.objects = s.objects.filter((x) => x !== o);
    this.layoutChanged();
    return true;
  }

  switchLook(o) {
    const base = BY_ID[o.type].base, looks = LOOKS[base];
    const avail = looks.filter((id) => BY_ID[id].source !== 'Blueprint' || (this.s.blueprints[base] || 0) > looks.indexOf(id));
    o.type = avail[(avail.indexOf(o.type) + 1) % avail.length];
    this.save();
  }

  // ---------- roads ----------
  roadAvailable(type) { return this.s.level >= ROADS[type].level; }
  paintRoad(x, y, type) {
    const s = this.s, k = x + ',' + y;
    if (!isOwned(s, x, y) || objectAt(s, x, y) || isSea(s, x, y)) return false;
    if (s.roads[k] === type) return false;
    const bridge = isRiver(s, x, y);
    if (bridge && s.roads[k]) return false; // a bridge stays a bridge
    const cost = bridge ? BRIDGE.cost : ROADS[type].cost;
    if (!this.canAfford(cost, 1)) return 'poor';
    this.pay(cost, 1);
    s.roads[k] = type;
    return true;
  }
  eraseRoad(x, y) {
    const k = x + ',' + y;
    if (!this.s.roads[k]) return false;
    delete this.s.roads[k];
    return true;
  }

  // ---------- debris ----------
  clearDebris(o) {
    const d = DEBRIS[o.type], t = this.now();
    if (this.s.res.c < d.cost) return { ok: false, why: 'Not enough coins' };
    this.s.res.c -= d.cost;
    o.st = 'clearing'; o.start = t; o.end = t + d.time * 1000;
    this.save();
    return { ok: true };
  }
  keepDebris(o) { o.st = 'kept'; this.layoutChanged(); }

  // ---------- land ----------
  buyablePlots() {
    const s = this.s, out = [];
    const n = MAP / PLOT;
    for (let py = 0; py < n; py++) for (let px = 0; px < n; px++) {
      const k = px + ',' + py;
      if (s.plots.includes(k)) continue;
      let land = 0;
      for (let y = py * PLOT; y < (py + 1) * PLOT; y++) for (let x = px * PLOT; x < (px + 1) * PLOT; x++) if (!isSea(s, x, y)) land++;
      if (land < 16) continue; // mostly sea
      const adj = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => s.plots.includes((px + dx) + ',' + (py + dy)));
      if (adj) out.push({ px, py, k });
    }
    return out;
  }
  plotPrice() { return { coins: plotCost(this.s.plotsBought), level: plotLevel(this.s.plotsBought) }; }
  buyPlot(px, py) {
    const s = this.s, p = this.plotPrice();
    if (s.level < p.level) return { ok: false, why: 'Reach level ' + p.level };
    if (s.res.c < p.coins) return { ok: false, why: 'Not enough coins' };
    s.res.c -= p.coins; s.plotsBought++;
    s.plots.push(px + ',' + py);
    // giant debris on new land
    const rng = mulberry32(px * 977 + py * 131 + s.seed);
    const kinds = Object.keys(DEBRIS);
    const count = 4 + Math.floor(rng() * 4);
    for (let i = 0, tries = 0; i < count && tries < 200; tries++) {
      const k = kinds[Math.floor(rng() * kinds.length)];
      const d = DEBRIS[k];
      const x = px * PLOT + Math.floor(rng() * (PLOT - d.size[0] + 1)), y = py * PLOT + Math.floor(rng() * (PLOT - d.size[1] + 1));
      if (!areaFree(s, x, y, d.size[0], d.size[1])) continue;
      addObject(s, { kind: 'x', type: k, x, y, w: d.size[0], h: d.size[1], st: 'idle' });
      i++;
    }
    this.layoutChanged();
    return { ok: true };
  }

  // ---------- tills ----------
  collect(o) { const v = collectTill(this.s, o); this.save(); return v; }
  collectAll() {
    let v = 0;
    for (const o of this.s.objects) if (o.till) v += collectTill(this.s, o);
    this.save();
    return v;
  }

  // ---------- blueprint tubes ----------
  unrolling() { return this.s.tubes.find((t) => t.start); }
  startUnroll(i) {
    if (this.unrolling()) return false;
    const tb = this.s.tubes[i], t = this.now();
    tb.start = t; tb.end = t + TUBES[tb.q].time * 1000;
    this.save();
    return true;
  }
  openTube(i) {
    const s = this.s, tb = s.tubes[i];
    if (!tb.start || tb.end > this.now()) return null;
    s.tubes.splice(i, 1);
    s.stats.tubes++;
    const odds = { ...TUBES[tb.q].odds };
    const w = WEATHER_LUCK[this.weather];
    if (w) { const shift = Math.min(odds.common, 15); odds.common -= shift; odds.rare += shift * 0.7; odds.legendary += shift * 0.3; }
    let rar = weightedPick(Math.random, odds);
    if (s.pity >= PITY_MAX && RAR_ORDER.indexOf(rar) < 2) rar = Math.random() < 0.8 ? 'rare' : 'legendary';
    const result = { q: tb.q, rarity: rar, lucky: !!w };
    if (rar === 'common') {
      const L = s.level;
      result.coins = 60 * L + Math.floor(Math.random() * 60 * L);
      result.lumber = 20 + 5 * L;
      s.res.c += result.coins; s.res.l += result.lumber;
      const decs = Object.keys(DECOR).filter((d) => decorUnlocked(s, d));
      const d = decs[Math.floor(Math.random() * decs.length)];
      s.freeDecor[d] = (s.freeDecor[d] || 0) + 2; result.decor = d;
      s.pity++;
    } else {
      const pool = BASES.filter((b) => b.source === 'Blueprint' && b.rarity.toLowerCase() === rar);
      const weights = {};
      for (const b of pool) weights[b.id] = (s.blueprints[b.id] || 0) === 0 ? 4 : (s.blueprints[b.id] === 1 ? 2 : 1);
      const id = weightedPick(Math.random, weights);
      const have = s.blueprints[id] || 0;
      result.building = id;
      if (have === 0) { s.blueprints[id] = 1; result.isNew = true; result.look = LOOKS[id][0]; }
      else if (have === 1) { s.blueprints[id] = 2; result.twin = true; result.look = LOOKS[id][1]; }
      else { result.dup = true; s.pity += 2; result.coins = 400 * s.level; s.res.c += result.coins; }
      if (!result.dup && rar !== 'uncommon') s.pity = 0;
      else if (!result.dup) s.pity = Math.max(0, s.pity - 2);
    }
    this.save();
    return result;
  }

  // ---------- minigames ----------
  gameOf(o) { return o.kind === 'b' && o.st === 'done' ? statsOf(o.type).game : null; }
  gameReady(o) {
    const g = this.gameOf(o);
    if (!g) return false;
    const p = this.s.plays[BY_ID[o.type].base];
    if (!p || p.bank <= 0) return false;
    if ((g === 'stars' || g === 'lighthouse') && this.timeOfDay() !== 'night') return false;
    return true;
  }
  timeOfDay() { const h = new Date(this.now()).getHours(); return h >= 20 || h < 5 ? 'night' : h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening'; }
  usePlay(o) { const p = this.s.plays[BY_ID[o.type].base]; if (p && p.bank > 0) { p.bank--; this.save(); return true; } return false; }

  addBoost(o, amt, r, hours) {
    this.s.boosts.push({ x: o.x + (o.w >> 1), y: o.y + (o.h >> 1), r, amt, until: this.now() + hours * HOUR * 1000 });
    this.layoutChanged();
  }
  nudgeTomorrow(w) {
    const d = new Date(this.now()); d.setDate(d.getDate() + 1);
    this.s.nudges[dayKey(d.getTime())] = w;
    this.save();
  }
  forecastTomorrow() { const d = new Date(this.now()); d.setDate(d.getDate() + 1); return forecastDay(d.getTime(), this.s.nudges); }

  // ---------- info ----------
  nextLevelNeed() { return levelNeed(this.s.level + 1); }
  tier() { return tierFor(this.s.level); }
  crews() { return { used: activeBuilds(this.s), max: crewsFor(this.s.level) }; }

  reset() { localStorage.clear(); location.reload(); }
}

export const WEATHER_LUCK = { rainbow: true, aurora: true, meteor: true };
