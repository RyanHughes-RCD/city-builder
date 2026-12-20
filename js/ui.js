import { el, fmt, fmtTime, costText } from './util.js';
import { BY_ID, LOOKS, BASES, statsOf, isHome, townHall, builtCount, decorUnlocked } from './state.js';
import { TIERS, DECOR, DEBRIS, ROADS, ROAD_ORDER, BRIDGE, TUBES, levelNeed, happyMult, crewsFor, PLOT } from './config.js';
import { WEATHER } from './weather.js';
import { playGame } from './minigames.js';
import { WEATHER_LUCK } from './game.js';

const $ = (s) => document.querySelector(s);

const TYPE_ICON = { Home: '🏠', Shop: '🛍️', Workshop: '🔨', Civic: '🏛️', Milestone: '🎲', Landmark: '🌟', 'Home + Shop': '🏘️', 'Shop + Civic': '🎭' };

export class UI {
  constructor(game, renderer) {
    this.g = game; this.r = renderer;
    this.mode = 'view'; // view | place | road | land
    this.roadType = 'footpath';
    this.erase = false;
    this.sheet = null; // { kind, render() }
    this.decorThumbs = {};
    this.buildTab = null;
    this.buildHUD();
    this.buildToolbar();
    game.on((e) => this.onEvent(e));
  }

  // ---------- HUD ----------
  buildHUD() {
    const h = $('#hud');
    h.innerHTML = '';
    this.hud = {
      level: el('div', { class: 'lvl' }),
      bar: el('div', { class: 'lvlbar' }, el('i')),
      income: el('div', { class: 'income' }),
      wx: el('button', { class: 'wx', onclick: () => this.openWeather() }),
      res: el('div', { class: 'res', onclick: (e) => {
        if (!e.target.closest('.chip[title="Workers / jobs"]') || !this.g.R) return;
        const R = this.g.R, jobs = Math.round(R.workers), pop = Math.floor(R.residents);
        this.toast(jobs > pop ? `${jobs} jobs for ${pop} residents: shops are short-staffed (${Math.round(R.staff * 100)}%). Build more homes.`
          : pop > jobs + 2 ? `${jobs} jobs for ${pop} residents: ${pop - jobs} have no work. Build more shops.`
          : `${jobs} jobs for ${pop} residents: nicely balanced.`);
      } }),
    };
    h.append(
      el('div', { class: 'hud-row' }, el('button', { class: 'lvlwrap', onclick: () => this.openTown() }, this.hud.level, el('div', { class: 'lvlinfo' }, this.hud.bar, this.hud.income)), this.hud.wx),
      this.hud.res,
    );
    this.hint = el('div', { class: 'hint hidden' });
    h.append(this.hint);
  }

  updateHUD() {
    const g = this.g, s = g.s, R = g.R;
    if (!R) return;
    const t = g.tier();
    const need = levelNeed(s.level + 1), prev = levelNeed(s.level);
    const prog = Math.max(0, Math.min(1, (R.incomeDay - prev) / (need - prev)));
    this.hud.level.innerHTML = `<b>${s.level}</b><small>${t.name}</small>`;
    this.hud.bar.firstChild.style.width = (prog * 100).toFixed(1) + '%';
    this.hud.income.textContent = `${fmt(R.incomeDay)} / ${fmt(need)} a day`;
    const w = WEATHER[g.weather] || WEATHER.sun;
    const d = new Date(g.now());
    this.hud.wx.innerHTML = `<span>${w.icon}</span><small>${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}</small>`;
    const chips = [
      ['🪙', fmt(s.res.c), 'Coins'],
      ['🪵', fmt(s.res.l), 'Lumber', R.storage],
    ];
    if (s.level >= 10 || s.res.s > 0) chips.push(['🪨', fmt(s.res.s), 'Stone', R.storage]);
    if (s.level >= 15 || s.res.m > 0) chips.push(['🔩', fmt(s.res.m), 'Metal', R.storage]);
    chips.push(['🐾', `${Math.floor(R.residents)}/${R.capacity}`, 'Residents']);
    // jobs vs residents: red when shops are short of workers (build homes), blue when residents sit idle (build shops)
    const jobs = Math.round(R.workers), pop = Math.floor(R.residents);
    this.jobState = jobs > pop ? 'short' : pop > jobs + 2 ? 'idle' : 'ok';
    chips.push(['👷', `${jobs}/${pop}`, 'Workers / jobs', 0, this.jobState]);
    chips.push([R.happy >= 60 ? '😊' : R.happy >= 45 ? '🙂' : '😐', Math.round(R.happy), 'Happiness']);
    const html = chips.map(([i, v, n, cap, cls]) => {
      const full = cap && parseFloat(v) >= cap * 0.98;
      return `<div class="chip${full ? ' full' : ''}${cls ? ' job-' + cls : ''}" title="${n}"><span>${i}</span>${v}</div>`;
    }).join('');
    if (this.hud.res.innerHTML !== html) this.hud.res.innerHTML = html;
  }

  // ---------- Toolbar ----------
  buildToolbar() {
    const tb = $('#toolbar');
    tb.innerHTML = '';
    const b = (icon, label, fn, id) => el('button', { class: 'tool', id: id || '', onclick: fn }, el('span', { class: 'ti' }, icon), el('span', { class: 'tl' }, label), el('i', { class: 'badge hidden' }));
    tb.append(
      b('🏠', 'Build', () => this.openBuild(), 'tb-build'),
      b('🛤️', 'Roads', () => this.enterRoadMode(), 'tb-roads'),
      b('🌷', 'Decor', () => this.openDecor(), 'tb-decor'),
      b('📜', 'Tubes', () => this.openTubes(), 'tb-tubes'),
      b('🗺️', 'Land', () => this.enterLandMode(), 'tb-land'),
      b('☰', 'Town', () => this.openTown(), 'tb-town'),
    );
  }

  updateBadges() {
    const s = this.g.s;
    const set = (id, v) => { const e = document.querySelector('#' + id + ' .badge'); if (!e) return; e.textContent = v; e.classList.toggle('hidden', !v); };
    const ready = s.tubes.filter((t) => t.start && t.end <= this.g.now()).length;
    set('tb-tubes', ready ? '!' : s.tubes.length || '');
    const freeDecor = Object.values(s.freeDecor).reduce((a, b) => a + b, 0);
    set('tb-decor', freeDecor || '');
    const c = this.g.crews();
    set('tb-build', c.max - c.used > 0 ? (c.max - c.used) : '');
  }

  refresh() {
    this.updateHUD();
    this.updateBadges();
    if (this.sheet && this.sheet.live) this.sheet.render();
    this.updateHint();
  }

  // ---------- Hints (gentle tutorial) ----------
  updateHint() {
    const s = this.g.s;
    let text = '';
    const th = townHall(s);
    if (!th) text = 'Welcome! Tap a spot for your Town Hall, then press ✔.';
    else if (!Object.keys(s.roads).length) text = 'Lay a road from the Town Hall. Tap 🛤️ Roads, pick Footpath, then drag along the grass.';
    else if (!s.objects.some((o) => o.kind === 'b' && isHome(o.type))) text = 'Build a cottage next to the road so residents can move in. Tap 🏠 Build.';
    else if (!s.objects.some((o) => o.kind === 'b' && BY_ID[o.type].type === 'Shop')) text = 'Residents need work. Build a Corner Grocer by the road.';
    else if (!s.objects.some((o) => o.kind === 'b' && statsOf(o.type).make)) text = 'Build a Lumber Mill (level 2) to keep timber coming in.';
    else if (this.g.R && BASES.some((b) => b.source !== 'Blueprint' && this.g.buildingStatus(b.id).ok && ['l', 's', 'm'].some((k) => ((statsOf(b.id).cost || {})[k] || 0) > this.g.R.storage)) && !builtCount(s, 'storehouse', false)) text = 'Some buildings need more materials than you can store. A Storehouse holds more.';
    else if (!s.flags.tubeHint && s.tubes.length) text = 'You have a blueprint tube! Tap 📜 Tubes to start unrolling it.';
    if (this.mode !== 'view' || this.sheet) text = '';
    this.hint.textContent = text;
    this.hint.classList.toggle('hidden', !text);
  }

  // ---------- Sheets ----------
  openSheet(title, render, opts = {}) {
    this.closeSheet();
    const sh = $('#sheet');
    sh.classList.remove('hidden');
    const body = el('div', { class: 'sheet-body' });
    sh.innerHTML = '';
    sh.append(el('div', { class: 'sheet-head' }, el('h2', {}, title), el('button', { class: 'x', onclick: () => this.closeSheet() }, '✕')), body);
    // Live sheets refresh twice a second. Rebuilding the DOM mid-swipe kills momentum scrolling, so build
    // the new content off-screen, keep the old nodes when nothing changed, and wait while a finger is down
    // or the list is still gliding.
    let touchT = 0;
    const poke = () => { touchT = performance.now(); };
    for (const ev of ['touchstart', 'touchmove', 'pointerdown', 'wheel']) body.addEventListener(ev, poke, { passive: true });
    body.addEventListener('scroll', poke, { passive: true, capture: true });
    body.addEventListener('click', () => { touchT = 0; }, true); // a tap isn't a scroll: let its result show at once
    let lastHTML = null;
    this.sheet = { title, live: !!opts.live, render: (force) => {
      if (!force && performance.now() - touchT < 900) return;
      const tmp = document.createElement('div'); render(tmp);
      const html = tmp.innerHTML;
      if (!force && html === lastHTML) return;
      lastHTML = html;
      const keep = body.scrollTop, keepX = [...body.querySelectorAll('.cards, .tabs')].map((c) => c.scrollLeft);
      body.replaceChildren(...tmp.childNodes);
      body.scrollTop = keep;
      body.querySelectorAll('.cards, .tabs').forEach((c, i) => { if (keepX[i]) c.scrollLeft = keepX[i]; });
    } };
    this.sheet.render(true);
  }
  closeSheet() { $('#sheet').classList.add('hidden'); this.sheet = null; this.g.selected = null; }

  // ---------- Build menu ----------
  openBuild() {
    const g = this.g;
    if (!townHall(g.s)) { this.startPlace('b', 'town-hall'); return; }
    const tiers = [...TIERS.map((t) => t.name), 'Blueprints'];
    if (!this.buildTab) this.buildTab = g.tier().name;
    this.openSheet('Build', (body) => {
      const c = g.crews();
      body.append(el('div', { class: 'sub' }, `Build crews: ${c.max - c.used} free of ${c.max}`));
      const tabs = el('div', { class: 'tabs' }, tiers.map((t) => el('button', { class: 'tab' + (t === this.buildTab ? ' on' : ''), onclick: () => { this.buildTab = t; this.sheet.render(true); } }, t)));
      body.append(tabs);
      const list = BASES.filter((b) => this.buildTab === 'Blueprints' ? b.source === 'Blueprint' : b.tier === this.buildTab && b.base !== 'town-hall');
      const cards = el('div', { class: 'cards' });
      for (const b of list) cards.append(this.buildCard(b));
      body.append(cards);
    }, { live: true });
  }

  buildCard(b) {
    const g = this.g, st = statsOf(b.id);
    // choose the first available look for blueprints
    let id = b.id;
    if (b.source === 'Blueprint') { const looks = LOOKS[b.id]; const n = g.s.blueprints[b.id] || 0; if (n === 0) id = b.id; }
    const status = g.buildingStatus(id);
    const afford = g.canAfford(st.cost || {});
    const cap = g.R ? g.R.storage : 150;
    const c0 = st.cost || {};
    const overCap = ['l', 's', 'm'].some((k) => (c0[k] || 0) > cap);
    const lines = [];
    if (st.res) lines.push(`🐾 ${st.res} residents`);
    if (st.coins) lines.push(`🪙 ${fmt(st.coins)}/day`);
    if (st.rent) lines.push(`🪙 ${st.rent} rent/day`);
    if (st.work) lines.push(`👷 ${st.work} workers`);
    if (st.make) for (const k in st.make) lines.push(`${{ l: '🪵', s: '🪨', m: '🔩' }[k]} +${st.make[k]}/day`);
    if (st.input) lines.push('uses ' + Object.entries(st.input).map(([k, v]) => `${{ l: '🪵', s: '🪨', m: '🔩' }[k]}${v}`).join(' '));
    if (st.happy) lines.push(`${st.happy[0] > 0 ? '😊 +' : '😟 '}${st.happy[0]} nearby`);
    if (st.boost) lines.push(`🪙 +${Math.round(st.boost[0] * 100)}% income nearby`);
    if (st.store) lines.push(`📦 +${st.store} storage`);
    if (st.game) lines.push('🎲 daily minigame');
    const rarity = b.rarity ? el('span', { class: 'rar ' + b.rarity.toLowerCase() }, b.rarity) : null;
    const card = el('button', { class: 'card' + (status.ok ? '' : ' locked') + (status.ok && !afford ? ' poor' : ''), onclick: () => {
      if (!status.ok) { this.toast(status.why); return; }
      if (overCap) { this.toast('Your storage can only hold ' + cap + ' of each material. Build a Storehouse first.'); return; }
      if (!afford) { this.toast('Not enough materials yet'); return; }
      const c = g.crews(); if (c.used >= c.max) { this.toast('All build crews are busy'); return; }
      this.closeSheet(); this.startPlace('b', id);
    } },
      el('div', { class: 'thumb' }, el('img', { src: 'assets/buildings/' + id + '.png', alt: '' }), status.ok ? null : el('div', { class: 'lock' }, status.blueprint ? '📜' : '🔒')),
      el('div', { class: 'cname' }, b.name, rarity),
      el('div', { class: 'cmeta' }, `${TYPE_ICON[b.type] || ''} ${b.type} · ${b.size.join('×')}`),
      el('div', { class: 'cstats' }, lines.join(' · ')),
      el('div', { class: 'ccost' }, status.ok ? costText(st.cost || {}, g.costMult()) : status.why),
      el('div', { class: 'ctime' }, st.time ? '⏳ ' + fmtTime(st.time) : ''),
      status.ok && overCap ? el('div', { class: 'warn' }, '📦 Needs more storage') : null,
    );
    return card;
  }

  // ---------- Decor ----------
  decorThumb(id) { return 'assets/decor/' + id + '.png'; }
  openDecor() {
    const g = this.g;
    this.openSheet('Decorate', (body) => {
      body.append(el('div', { class: 'sub' }, 'Decorations raise happiness nearby. Variety counts: a mix beats ten of the same.'));
      const rows = { small: el('div', { class: 'cards' }), big: el('div', { class: 'cards' }) };
      for (const id in DECOR) {
        const d = DECOR[id];
        const cards = d.size ? rows.big : rows.small;
        const ok = decorUnlocked(g.s, id);
        const free = g.s.freeDecor[id] || 0;
        const why = d.building ? 'Build a ' + BY_ID[d.building].name : 'Level ' + d.level;
        cards.append(el('button', { class: 'card small' + (ok ? '' : ' locked'), onclick: () => {
          if (!ok && !free) { this.toast(why); return; }
          if (!free && !g.canAfford(d.cost, 1)) { this.toast('Not enough coins'); return; }
          this.closeSheet(); this.startPlace('d', id);
        } },
          el('div', { class: 'thumb' }, el('img', { src: this.decorThumb(id), alt: '' }), free ? el('div', { class: 'free' }, '×' + free) : null, ok || free ? null : el('div', { class: 'lock' }, '🔒')),
          el('div', { class: 'cname' }, d.name),
          el('div', { class: 'cstats' }, (d.size ? d.size.join('×') + ' · ' : '') + `😊 +${d.happy[0]} · reach ${d.happy[1]}`),
          el('div', { class: 'ccost' }, free ? 'Free ×' + free : ok ? costText(d.cost, 1) : why),
        ));
      }
      body.append(rows.small, el('div', { class: 'sub' }, 'Fields, farmland and showpieces'), rows.big);
    });
  }

  // ---------- Placement ----------
  startPlace(kind, type, moving = null) {
    const g = this.g;
    g.camTile = this.r.screenToTile(this.r.W / 2, this.r.H / 2);
    g.startPlace(kind, type, moving);
    this.mode = 'place';
    this.showPlaceBar();
  }
  showPlaceBar() {
    const g = this.g, gh = g.ghost, mb = $('#modebar');
    mb.innerHTML = '';
    mb.classList.remove('hidden');
    let name, cost;
    if (gh.kind === 'b') { name = BY_ID[gh.type].name; cost = gh.moving || !townHall(g.s) ? (gh.moving ? 'Move for free' : 'Free') : costText(statsOf(gh.type).cost, g.costMult()); }
    else { name = DECOR[gh.type].name; cost = g.s.freeDecor[gh.type] ? 'Free ×' + g.s.freeDecor[gh.type] : costText(DECOR[gh.type].cost, 1); }
    const looks = gh.kind === 'b' ? LOOKS[BY_ID[gh.type].base] : [];
    mb.append(
      el('div', { class: 'mb-info' }, el('b', {}, name), el('small', {}, cost + ' · tap the map to move')),
      el('div', { class: 'mb-btns' },
        el('button', { class: 'btn no', onclick: () => this.endPlace() }, '✕'),
        looks.length > 1 && !gh.upgrade ? el('button', { class: 'btn', onclick: () => { g.rotateGhost(); this.showPlaceBar(); } }, '🎨 Look') : null,
        gh.kind === 'b' && !gh.upgrade ? el('button', { class: 'btn', onclick: () => { g.mirrorGhost(); this.showPlaceBar(); } }, '⇋ Flip') : null,
        el('button', { class: 'btn yes', onclick: () => this.confirmPlace() }, '✔'),
      ),
    );
  }
  confirmPlace() {
    const g = this.g, wasFirst = !townHall(g.s);
    const r = g.confirmPlace();
    if (!r.ok) { this.toast(r.why); return; }
    this.r.groundDirty = true;
    if (r.again) {
      const gh = g.ghost;
      if (!(g.s.freeDecor[gh.type] > 0) && !g.canAfford(DECOR[gh.type].cost, 1)) { this.endPlace(); return; }
      this.showPlaceBar();
      return;
    }
    if (wasFirst) this.toast('🏛️ Your Town Hall stands! Now lay a road from it.');
    this.endPlace();
  }
  endPlace() { this.g.cancelPlace(); this.mode = 'view'; $('#modebar').classList.add('hidden'); this.refresh(); }

  // ---------- Roads ----------
  enterRoadMode() {
    if (!townHall(this.g.s)) { this.toast('Place your Town Hall first'); return; }
    this.closeSheet();
    this.mode = 'road';
    this.g.view = 'roads';
    this.roadPicked = false; this.erase = false; // nothing picked: dragging just moves the map
    this.showRoadBar();
  }
  showRoadBar() {
    const g = this.g, mb = $('#modebar');
    mb.innerHTML = '';
    mb.classList.remove('hidden');
    const types = ROAD_ORDER.map((k) => {
      const ok = g.roadAvailable(k);
      return el('button', { class: 'rt' + (this.roadPicked && this.roadType === k && !this.erase ? ' on' : '') + (ok ? '' : ' locked'), onclick: () => { if (!ok) { this.toast(ROADS[k].name + ' unlocks at level ' + ROADS[k].level); return; } const again = this.roadPicked && this.roadType === k && !this.erase; this.roadType = k; this.erase = false; this.roadPicked = !again; this.showRoadBar(); } },
        el('b', {}, ROADS[k].name), el('small', {}, ok ? costText(ROADS[k].cost, 1) + (ROADS[k].bonus ? ` · +${ROADS[k].bonus * 100}%` : '') : 'Lv ' + ROADS[k].level));
    });
    mb.append(
      el('div', { class: 'mb-info' }, el('b', {}, this.erase ? 'Drag to erase roads (free)' : this.roadPicked ? 'Drag to lay ' + ROADS[this.roadType].name.toLowerCase() : 'Pick a road to start drawing'), el('small', {}, (this.roadPicked || this.erase ? 'Two fingers to move the map · tap the road again to stop drawing' : 'Drag to move the map') + ' · green = connected · over the river it builds a bridge (' + costText(BRIDGE.cost, 1) + ')')),
      el('div', { class: 'roadtypes' }, types, el('button', { class: 'rt' + (this.erase ? ' on' : ''), onclick: () => { this.erase = !this.erase; this.roadPicked = false; this.showRoadBar(); } }, el('b', {}, '🧽'), el('small', {}, 'Erase'))),
      el('div', { class: 'mb-btns' }, el('button', { class: 'btn yes', onclick: () => this.exitRoadMode() }, 'Done')),
    );
  }
  exitRoadMode() { this.mode = 'view'; this.g.view = null; $('#modebar').classList.add('hidden'); this.g.layoutChanged(); this.refresh(); }
  paintAt(x, y) {
    const g = this.g;
    const r = this.erase ? g.eraseRoad(x, y) : g.paintRoad(x, y, this.roadType);
    if (r === 'poor' && !this._poorToast) { this.toast('Not enough for more road'); this._poorToast = true; setTimeout(() => this._poorToast = false, 2000); }
    if (r === true) { this.r.groundDirty = true; g.quickDerive(); }
  }

  // ---------- Land ----------
  enterLandMode() {
    this.closeSheet();
    this.mode = 'land';
    const g = this.g, p = g.plotPrice(), mb = $('#modebar');
    mb.innerHTML = '';
    mb.classList.remove('hidden');
    mb.append(
      el('div', { class: 'mb-info' }, el('b', {}, 'Buy land'), el('small', {}, g.s.level >= p.level ? `Next plot: 🪙 ${fmt(p.coins)}. Tap a sign on the map.` : `Next plot needs level ${p.level} (🪙 ${fmt(p.coins)})`)),
      el('div', { class: 'mb-btns' }, el('button', { class: 'btn yes', onclick: () => { this.mode = 'view'; mb.classList.add('hidden'); } }, 'Done')),
    );
  }
  tapLand(x, y) {
    const g = this.g, px = Math.floor(x / PLOT), py = Math.floor(y / PLOT);
    if (!g.buyablePlots().some((p) => p.px === px && p.py === py)) return;
    const p = g.plotPrice();
    this.confirm(`Buy this ${PLOT}×${PLOT} plot for 🪙 ${fmt(p.coins)}? It will come with giant debris to clear.`, () => {
      const r = g.buyPlot(px, py);
      if (!r.ok) this.toast(r.why); else { this.toast('🗺️ New land! Clear the debris to build on it.'); this.r.groundDirty = true; this.enterLandMode(); }
    });
  }

  // ---------- Selection ----------
  select(o) {
    const g = this.g;
    g.selected = o;
    if (o.kind === 'b') {
      if (o.fresh) { o.fresh = false; this.celebrateBuilt(o); g.save(); return; }
      if (g.gameReady(o)) { this.closeSheet(); playGame(g, this, o); return; }
      const base = BY_ID[o.type].base;
      if (o.till >= 1 && !['town-hall', 'city-hall'].includes(base)) {
        const v = g.collect(o);
        this.floatText('+' + fmt(v) + ' 🪙');
        this.refresh();
        return;
      }
      this.openBuildingInfo(o);
    } else if (o.kind === 'd') this.openDecorInfo(o);
    else if (o.kind === 'x') this.openDebrisInfo(o);
  }

  openBuildingInfo(o) {
    const g = this.g, b = BY_ID[o.type], st = statsOf(o.type);
    this.openSheet(b.name, (body) => {
      const p = g.R && g.R.per.get(o.id);
      const t = g.now();
      const rows = [];
      if (o.st === 'build') {
        rows.push(['Status', `🔨 Building · ${fmtTime((o.end - t) / 1000)} left`]);
      } else if (p) {
        rows.push(['Road', p.conn ? (p.road ? `Connected · +${Math.round(p.road * 100)}% from the road` : 'Connected') : '🚧 Not connected to the Town Hall']);
        rows.push(['Happiness', `${Math.round(p.happy)} · earning ${p.mult.toFixed(2)}×`]);
        if (p.boost) rows.push(['Landmark', `+${Math.round(p.boost * 100)}% income from landmarks nearby`]);
        if (st.boost) rows.push(['Perk', `Shops and homes within ${st.boost[1]} tiles earn +${Math.round(st.boost[0] * 100)}%`]);
        if (st.res) rows.push(['Residents', `${Math.floor(o.occ || 0)} of ${st.res}`]);
        if (st.coins) rows.push(['Income', `🪙 ${fmt(p.coins)}/day`]);
        if (st.rent) rows.push(['Rent', `🪙 ${fmt(p.rent)}/day`]);
        if (st.work) rows.push(['Staff', `${Math.round(p.staff * 100)}% of ${st.work} workers`]);
        if (st.input) rows.push(['Supplies', `${Math.round(p.supply * 100)}%` + (p.near ? ' · fresh-delivery bonus +10%' : '')]);
        if (st.make) rows.push(['Makes', Object.entries(p.make).map(([k, v]) => `${{ l: '🪵', s: '🪨', m: '🔩' }[k]} ${fmt(v)}/day`).join(' ')]);
        if (st.store) rows.push(['Storage', `+${st.store} each material`]);
        if (st.game) { const pl = g.s.plays[b.base]; rows.push(['Minigame', pl ? `${pl.bank} play${pl.bank === 1 ? '' : 's'} banked` : '—']); }
      }
      body.append(el('div', { class: 'info' },
        el('img', { class: 'big-thumb', src: 'assets/buildings/' + o.type + '.png' }),
        el('table', {}, rows.map(([a, v]) => el('tr', {}, el('th', {}, a), el('td', {}, v)))),
      ));
      if (b.notes && !b.notes.startsWith('Same as') && !b.notes.startsWith('Alternate')) body.append(el('p', { class: 'note' }, b.notes));
      const btns = el('div', { class: 'row-btns' });
      const isHall = ['town-hall', 'city-hall'].includes(b.base);
      if (isHall) btns.append(el('button', { class: 'btn yes', onclick: () => { const v = g.collectAll(); this.floatText('+' + fmt(v) + ' 🪙'); this.toast(v ? `Collected 🪙 ${fmt(v)} from every shop` : 'Nothing to collect yet'); this.refresh(); } }, '🪙 Collect all'));
      if (o.till >= 1 && !isHall) btns.append(el('button', { class: 'btn yes', onclick: () => { const v = g.collect(o); this.floatText('+' + fmt(v) + ' 🪙'); this.refresh(); } }, `🪙 Collect ${fmt(o.till)}`));
      if (st.game && o.st === 'done') btns.append(el('button', { class: 'btn' + (g.gameReady(o) ? ' yes' : ''), onclick: () => { if (g.gameReady(o)) { this.closeSheet(); playGame(g, this, o); } else this.toast(st.game === 'stars' || st.game === 'lighthouse' ? 'Come back at night' : 'No plays left today'); } }, '🎲 Play'));
      if (isHall && g.s.level >= 30 && !g.s.objects.some((x) => x.kind === 'b' && BY_ID[x.type].base === 'city-hall')) btns.append(el('button', { class: 'btn', onclick: () => { this.closeSheet(); this.startPlace('b', 'city-hall'); } }, '🏛️ Upgrade to City Hall'));
      if (LOOKS[b.base].length > 1) btns.append(el('button', { class: 'btn', onclick: () => { g.switchLook(o); this.sheet.render(true); } }, '🎨 Look'));
      btns.append(el('button', { class: 'btn', onclick: () => { if (!g.mirror(o)) this.toast('No room to flip it here'); this.sheet.render(true); } }, '⇋ Flip'));
      btns.append(el('button', { class: 'btn', onclick: () => { this.closeSheet(); this.startPlace('b', o.type, o); } }, '↔ Move'));
      if (!isHall) btns.append(el('button', { class: 'btn no', onclick: () => this.confirm(o.st === 'build' ? 'Cancel this construction? You get everything back.' : `Demolish the ${b.name}? You get half the cost back.`, () => { g.remove(o); this.closeSheet(); this.r.groundDirty = true; }) }, o.st === 'build' ? 'Cancel' : 'Demolish'));
      body.append(btns);
    }, { live: true });
  }

  openDecorInfo(o) {
    const g = this.g, d = DECOR[o.type];
    this.openSheet(d.name, (body) => {
      body.append(el('p', {}, `😊 +${d.happy[0]} happiness within ${d.happy[1]} tile${d.happy[1] > 1 ? 's' : ''}. The first of a kind nearby counts fully, a second counts half.`));
      body.append(el('div', { class: 'row-btns' },
        el('button', { class: 'btn', onclick: () => { this.closeSheet(); this.startPlace('d', o.type, o); } }, '↔ Move'),
        el('button', { class: 'btn no', onclick: () => { g.remove(o); this.closeSheet(); this.toast('Put away. You can place it again for free.'); } }, 'Put away'),
      ));
    });
  }

  openDebrisInfo(o) {
    const g = this.g, d = DEBRIS[o.type];
    this.openSheet(d.name, (body) => {
      if (o.st === 'clearing') { body.append(el('p', {}, `🧹 Clearing · ${fmtTime((o.end - g.now()) / 1000)} left`)); return; }
      if (o.st === 'kept') { body.append(el('p', {}, `Kept as a feature: 😊 +${d.keep[0]} nearby.`)); }
      else body.append(el('p', {}, `Something giant fell here. Clearing takes ${fmtTime(d.time)} and might leave a blueprint tube behind.`));
      const btns = el('div', { class: 'row-btns' });
      btns.append(el('button', { class: 'btn yes', onclick: () => { const r = g.clearDebris(o); if (!r.ok) this.toast(r.why); else this.closeSheet(); } }, `🧹 Clear · 🪙 ${d.cost}`));
      if (d.keep && o.st !== 'kept') btns.append(el('button', { class: 'btn', onclick: () => { g.keepDebris(o); this.closeSheet(); this.toast('Kept as a little feature'); } }, `🌿 Keep (+${d.keep[0]} 😊)`));
      body.append(btns);
    }, { live: true });
  }

  // ---------- Tubes ----------
  openTubes() {
    const g = this.g;
    g.s.flags.tubeHint = true;
    this.openSheet('Blueprint tubes', (body) => {
      const s = g.s, t = g.now();
      const luck = WEATHER_LUCK[g.weather];
      body.append(el('div', { class: 'sub' }, `One tube unrolls at a time. Better tubes take longer and give rarer blueprints.${luck ? ' 🌈 Rare weather right now: better odds when you open!' : ''} Pity: ${s.pity}/8`));
      if (!s.tubes.length) body.append(el('p', { class: 'empty' }, 'No tubes yet. They come from levelling up, minigames, clearing debris and lucky days.'));
      const busy = g.unrolling();
      s.tubes.forEach((tb, i) => {
        const T = TUBES[tb.q];
        let action;
        if (tb.start && tb.end <= t) action = el('button', { class: 'btn yes glow', onclick: () => this.revealTube(i) }, 'Open!');
        else if (tb.start) {
          const p = (t - tb.start) / (tb.end - tb.start);
          action = el('div', { class: 'tprog' }, el('div', { class: 'pbar' }, el('i', { style: `width:${(p * 100).toFixed(1)}%` })), el('small', {}, fmtTime((tb.end - t) / 1000) + ' left'));
        } else action = el('button', { class: 'btn' + (busy ? ' dim' : ''), onclick: () => { if (!g.startUnroll(i)) this.toast('Another tube is unrolling'); this.sheet.render(true); } }, `Unroll · ${fmtTime(T.time)}`);
        const odds = Object.entries(T.odds).filter(([, v]) => v).map(([k, v]) => `${k[0].toUpperCase() + k.slice(1)} ${v}%`).join(' · ');
        body.append(el('div', { class: 'tube ' + tb.q }, el('div', { class: 'ticon' }, '📜'), el('div', { class: 'tinfo' }, el('b', {}, T.name), el('small', {}, odds)), action));
      });
      // collection
      const owned = BASES.filter((b) => b.source === 'Blueprint');
      body.append(el('h3', {}, 'Collection'));
      body.append(el('div', { class: 'collection' }, owned.map((b) => {
        const n = s.blueprints[b.id] || 0;
        return el('div', { class: 'col-item' + (n ? '' : ' unknown') }, el('img', { src: 'assets/buildings/' + b.id + '.png' }), el('small', {}, n ? b.name + (n > 1 ? ' ★' : '') : '???'), el('span', { class: 'rar ' + b.rarity.toLowerCase() }, b.rarity));
      })));
    }, { live: true });
  }

  revealTube(i) {
    const g = this.g;
    const res = g.openTube(i);
    if (!res) return;
    this.closeSheet();
    const box = el('div', { class: 'reveal ' + res.rarity });
    const m = this.modal('Unrolling…', box);
    const title = m.box.querySelector('h2');
    box.append(el('div', { class: 'unroll' }, '📜'));
    setTimeout(() => {
      title.textContent = res.building ? (res.isNew ? 'New blueprint!' : res.twin ? 'New look!' : 'Duplicate') : 'Supplies';
      box.innerHTML = '';
      box.append(el('div', { class: 'rar big ' + res.rarity }, res.rarity.toUpperCase()));
      if (res.building) {
        const b = BY_ID[res.look || res.building];
        box.append(el('img', { class: 'reveal-img', src: 'assets/buildings/' + (res.look || res.building) + '.png' }));
        box.append(el('h3', {}, b.name));
        if (res.isNew) box.append(el('p', {}, 'A new blueprint! Find it in Build → Blueprints.'));
        else if (res.twin) box.append(el('p', {}, 'A duplicate unlocked an alternate look: ' + b.name + '.'));
        else box.append(el('p', {}, `Duplicate. Pity +2 and 🪙 ${fmt(res.coins)}.`));
      } else {
        box.append(el('img', { class: 'reveal-img small', src: this.decorThumb(res.decor) }));
        box.append(el('p', {}, `A common bundle: 🪙 ${fmt(res.coins)}, 🪵 ${res.lumber} and two free ${DECOR[res.decor].name.toLowerCase()}s.`));
      }
      if (res.lucky) box.append(el('p', { class: 'note' }, '🌈 Rare weather improved the odds.'));
      box.append(el('button', { class: 'btn big', onclick: () => { m.close(); this.refresh(); } }, 'Wonderful'));
    }, 1400);
  }

  // ---------- Town / more ----------
  openTown() {
    const g = this.g;
    this.openSheet('Town', (body) => {
      const s = g.s, R = g.R;
      const need = levelNeed(s.level + 1);
      const rows = [
        ['Level', `${s.level} · ${g.tier().name}`],
        ['Daily income', `🪙 ${fmt(R.incomeDay)} (best ${fmt(s.best)})`],
        ['Next level', `🪙 ${fmt(need)} a day`],
        ['Residents', `${Math.floor(R.residents)} of ${R.capacity} · ${R.workers} jobs`],
        ['Staffing', Math.round(R.staff * 100) + '%'],
        ['Happiness', `${Math.round(R.happy)} average (${happyMult(R.happy).toFixed(2)}×)`],
        ['Materials', `🪵 ${fmt(R.make.l - R.use.l)}/day · 🪨 ${fmt(R.make.s - R.use.s)}/day · 🔩 ${fmt(R.make.m - R.use.m)}/day`],
        ['Storage', `${fmt(R.storage)} each`],
        ['Build crews', `${g.crews().max}`],
        ['Earned so far', `🪙 ${fmt(s.stats.earned)}`],
      ];
      body.append(el('table', { class: 'stats' }, rows.map(([a, v]) => el('tr', {}, el('th', {}, a), el('td', {}, v)))));
      body.append(el('div', { class: 'row-btns' },
        el('button', { class: 'btn' + (g.view === 'happy' ? ' yes' : ''), onclick: () => { g.view = g.view === 'happy' ? null : 'happy'; this.sheet.render(true); } }, '😊 Happiness view'),
        el('button', { class: 'btn' + (g.view === 'roads' ? ' yes' : ''), onclick: () => { g.view = g.view === 'roads' ? null : 'roads'; this.sheet.render(true); } }, '🛤️ Road view'),
        el('button', { class: 'btn', onclick: () => this.openWeather() }, '🌦️ Weather'),
      ));
      body.append(el('p', { class: 'note' }, 'Your level comes from your best day of income from shops, rent and the Town Hall. Minigame winnings never count. Saved on this device automatically.'));
      body.append(el('div', { class: 'row-btns' }, el('button', { class: 'btn no', onclick: () => this.confirm('Start a brand new town? This deletes your current town.', () => g.reset()) }, 'New town')));
    }, { live: true });
  }

  openWeather() {
    const g = this.g;
    const w = WEATHER[g.weather];
    this.openSheet('Weather', (body) => {
      body.append(el('div', { class: 'wx-big' }, w.icon, el('b', {}, w.name)));
      const eff = [];
      if (w.happy) eff.push(`${w.happy > 0 ? '+' : ''}${w.happy} happiness town-wide`);
      if (g.weather === 'sun') eff.push('ice cream sells 50% more');
      if (g.weather === 'breeze') eff.push('chimney smoke and leaves blow across town');
      if (g.weather === 'rain' || g.weather === 'storm' || g.weather === 'showers') eff.push('fewer residents out walking');
      if (w.rare) eff.push('better blueprint odds while it lasts');
      body.append(el('p', {}, eff.length ? eff.join(', ') + '.' : 'A quiet day.'));
      body.append(el('p', { class: 'note' }, 'The weather follows the real calendar. The Observatory can reveal tomorrow, and the Weather Vane can nudge it.'));
    });
  }

  // ---------- Events ----------
  onEvent(e) {
    if (e.type === 'built') {
      this._built = (this._built || 0) + 1;
      clearTimeout(this._builtT);
      const name = BY_ID[e.o.type].name;
      this._builtT = setTimeout(() => { this.toast(this._built > 1 ? `✨ ${this._built} buildings are finished! Tap them to cut the ribbon.` : `✨ ${name} is finished! Tap it to cut the ribbon.`); this._built = 0; }, 50);
    }
    if (e.type === 'cleared') this.toast(`🧹 ${DEBRIS[e.o.type].name} cleared${e.tube ? ` and left a ${e.tube} blueprint tube!` : '.'}`);
    if (e.type === 'level') this.celebrateLevel(e);
    if (e.type === 'toast') this.toast(e.text);
    this.r.groundDirty = true;
  }

  celebrateLevel(e) {
    const parts = [`🪙 ${fmt(e.reward.coins)}`];
    for (const q of e.reward.tubes) parts.push(`📜 ${TUBES[q].name.toLowerCase()}`);
    const unlocked = BASES.filter((b) => b.minLevel === e.level && b.source !== 'Blueprint');
    const box = el('div', { class: 'levelup' },
      el('div', { class: 'lvl-num' }, e.level),
      e.tier ? el('h3', {}, `Your hamlet is now a ${e.tier.toLowerCase()}!`) : null,
      el('p', {}, 'Rewards: ' + parts.join(', ')),
      e.crews ? el('p', {}, '👷 A new build crew joins the town.') : null,
      unlocked.length ? el('div', { class: 'unlocks' }, unlocked.map((b) => el('div', {}, el('img', { src: 'assets/buildings/' + b.id + '.png' }), el('small', {}, b.name)))) : null,
    );
    const m = this.modal(`Level ${e.level}!`, box);
    box.append(el('button', { class: 'btn big', onclick: () => m.close() }, 'Hooray'));
    confetti();
  }

  celebrateBuilt(o) {
    const b = BY_ID[o.type];
    const box = el('div', { class: 'levelup' }, el('img', { class: 'reveal-img', src: 'assets/buildings/' + o.type + '.png' }), el('p', {}, `The ${b.name} is open!`));
    const m = this.modal('Ribbon cut! ✂️', box);
    box.append(el('button', { class: 'btn big', onclick: () => m.close() }, 'Lovely'));
    confetti(18);
  }

  // ---------- helpers ----------
  toast(text) {
    const t = el('div', { class: 'toast' }, text);
    $('#toasts').append(t);
    setTimeout(() => t.classList.add('out'), 2800);
    setTimeout(() => t.remove(), 3300);
  }
  floatText(text) {
    const t = el('div', { class: 'float' }, text);
    t.style.left = (this.lastTap ? this.lastTap[0] : this.r.W / 2) + 'px';
    t.style.top = (this.lastTap ? this.lastTap[1] : this.r.H / 2) + 'px';
    document.body.append(t);
    setTimeout(() => t.remove(), 1200);
  }
  modal(title, content, opts = {}) {
    const root = $('#modal-root');
    const box = el('div', { class: 'modal' }, el('h2', {}, title), content);
    const wrap = el('div', { class: 'modal-wrap' }, box);
    const close = () => wrap.remove();
    if (!opts.noClose) wrap.addEventListener('click', (e) => { if (e.target === wrap) close(); });
    root.append(wrap);
    return { close, box };
  }
  confirm(text, yes) {
    const m = this.modal('Are you sure?', el('div', {}, el('p', {}, text), el('div', { class: 'row-btns' },
      el('button', { class: 'btn', onclick: () => m.close() }, 'No'),
      el('button', { class: 'btn yes', onclick: () => { m.close(); yes(); } }, 'Yes'))));
  }
}

function confetti(n = 40) {
  const cols = ['#ffd34e', '#f47a5a', '#7cc858', '#5aa0e0', '#e88aa8'];
  for (let i = 0; i < n; i++) {
    const c = el('div', { class: 'confetti', style: `left:${Math.random() * 100}vw;background:${cols[i % cols.length]};animation-delay:${Math.random() * 0.4}s;animation-duration:${1.6 + Math.random()}s` });
    document.body.append(c);
    setTimeout(() => c.remove(), 3200);
  }
}
