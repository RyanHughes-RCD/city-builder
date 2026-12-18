import { loadAll } from './sprites.js';
import { loadIcons, watchIcons } from './icons.js';
import { buildDecor } from './decor.js';
import { Game } from './game.js';
import { Renderer, iso } from './render.js';
import { UI } from './ui.js';
import { setupInput } from './input.js';
import { townHall } from './state.js';
import { PLOT, MAP } from './config.js';
import { fmt } from './util.js';

async function boot() {
  const bar = document.querySelector('#loading i');
  await loadAll((p) => { bar.style.width = (p * 100).toFixed(0) + '%'; });
  await loadIcons();
  watchIcons();
  try { await document.fonts.load("600 12px 'DotGothic16'"); } catch (e) { /* fall back to system font */ }
  await buildDecor();
  const g = new Game();
  const cv = document.getElementById('world');
  const r = new Renderer(cv, g);
  const ui = new UI(g, r);
  window.__game = { g, r, ui };
  setupInput(cv, g, r, ui);
  window.addEventListener('resize', () => r.resize());

  // catch up on time away
  const away = g.now() - g.s.lastTick;
  const before = { ...g.s.res };
  g.update();
  const th = townHall(g.s);
  if (th) r.centerOn(th.x + th.w / 2, th.y + th.h / 2); else r.centerOn(MAP / 2, MAP / 2);
  r.cam.z = 2;
  if (away > 10 * 60 * 1000 && th) {
    const gained = g.s.res.c - before.c;
    ui.toast(`Welcome back! While you were away the town earned 🪙 ${fmt(Math.max(0, gained))}. Tap shops to collect their tills.`);
  }
  if (!th) ui.startPlace('b', 'town-hall');
  document.getElementById('loading').remove();

  const params = new URLSearchParams(location.search);
  if (params.has('dev')) devTools(g, ui, r);

  let last = performance.now(), acc = 0, saveAcc = 0;
  function loop(now) {
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    acc += dt; saveAcc += dt;
    if (acc > 0.5) { g.update(); ui.refresh(); acc = 0; }
    if (saveAcc > 15) { g.save(); saveAcc = 0; }
    if (g.dirtyGround) { r.groundDirty = true; g.dirtyGround = false; }
    g.animate(dt);
    g.residents.update(g.now(), dt);
    r.frame(g.now(), dt);
    if (ui.mode === 'land') drawLand(r, g);
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
  document.addEventListener('visibilitychange', () => { if (document.hidden) g.save(); else { g.update(); ui.refresh(); } });
  window.addEventListener('pagehide', () => g.save());
}

function drawLand(r, g) {
  const ctx = r.ctx, p = g.plotPrice(), ok = g.s.level >= p.level;
  ctx.setTransform(r.dpr, 0, 0, r.dpr, 0, 0);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const pl of g.buyablePlots()) {
    const [wx, wy] = iso(pl.px * PLOT + PLOT / 2, pl.py * PLOT + PLOT / 2);
    const [sx, sy] = r.worldToScreen(wx, wy);
    ctx.fillStyle = ok ? 'rgba(255,248,230,0.95)' : 'rgba(200,190,170,0.85)';
    ctx.strokeStyle = '#2b1d1a'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(sx - 40, sy - 14, 80, 28, 8); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#2b1d1a'; ctx.font = "600 12px 'DotGothic16', system-ui";
    ctx.fillText(ok ? 'Buy · ' + fmt(p.coins) : 'Level ' + p.level, sx, sy + 1);
  }
}

function devTools(g, ui, r) {
  const box = document.createElement('div');
  box.className = 'dev';
  box.innerHTML = '<button data-a="coins">+coins</button><button data-a="mats">+mats</button><button data-a="hour">+1h</button><button data-a="day">+1d</button><button data-a="night">night</button><button data-a="lvl">+lvl</button><button data-a="wx">wx</button>';
  document.body.append(box);
  box.onclick = (e) => {
    const a = e.target.dataset.a;
    if (a === 'coins') g.s.res.c += 10000;
    if (a === 'mats') { g.s.res.l += 500; g.s.res.s += 500; g.s.res.m += 500; }
    if (a === 'hour') g.timeOffset += 3600e3;
    if (a === 'day') g.timeOffset += 86400e3;
    if (a === 'night') g.debugDaylight = g.debugDaylight === 0 ? undefined : 0;
    if (a === 'wx') { const L = ['sun', 'cloud', 'breeze', 'showers', 'rain', 'storm', 'fog', 'snow', 'rainbow', 'aurora', 'meteor', undefined]; g.debugWeather = L[(L.indexOf(g.debugWeather) + 1) % L.length]; ui.toast('Weather: ' + (g.debugWeather || 'real')); }
    if (a === 'lvl') g.s.best = 50 * (g.s.level + 1) ** 2;
    g.update(); ui.refresh();
  };
}

boot().catch((e) => {
  const l = document.getElementById('loading');
  if (l) l.innerHTML = '<p style="padding:20px">Something went wrong loading the town.<br><small>' + e.message + '</small></p>';
  console.error(e);
});
