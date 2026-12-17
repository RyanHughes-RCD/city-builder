// One-press minigames at milestone buildings. Each takes one play from the bank.
import { el, fmt } from './util.js';
import { BY_ID } from './state.js';
import { WEATHER } from './weather.js';
import { DECOR } from './config.js';
import { decorUnlocked } from './state.js';

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const rnd = (a, b) => a + Math.random() * (b - a);

function giveTube(g, q) { g.s.tubes.push({ q }); return `a ${q} blueprint tube`; }
function giveCoins(g, n) { n = Math.round(n); g.s.res.c += n; return `${fmt(n)} coins`; }
function giveMat(g, k, n) { n = Math.round(n); g.s.res[k] += n; return `${fmt(n)} ${{ l: 'lumber', s: 'stone', m: 'metal' }[k]}`; }
function giveDecor(g) {
  const ids = Object.keys(DECOR).filter((d) => decorUnlocked(g.s, d));
  const d = pick(ids); g.s.freeDecor[d] = (g.s.freeDecor[d] || 0) + 1;
  return `a free ${DECOR[d].name.toLowerCase()}`;
}

// Shared stage: a box with a big tap button. `loop(dt, t)` animates, `press()` resolves.
function stage(ui, title, build) {
  return new Promise((resolve) => {
    const box = el('div', { class: 'mg-stage' });
    const btn = el('button', { class: 'btn big' }, 'Tap!');
    const msg = el('div', { class: 'mg-msg' });
    const m = ui.modal(title, el('div', {}, box, msg, btn), { noClose: true });
    const api = build(box, msg);
    let done = false, last = performance.now();
    const raf = (now) => {
      if (done) return;
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      api.loop && api.loop(dt, now);
      requestAnimationFrame(raf);
    };
    requestAnimationFrame(raf);
    btn.onclick = () => {
      if (done) return;
      done = true;
      const text = api.press();
      msg.innerHTML = text;
      btn.textContent = 'Lovely';
      btn.onclick = () => { m.close(); resolve(); };
    };
  });
}

export const GAMES = {
  fishing(g, ui, o) {
    return stage(ui, '🎣 Fishing Pier', (box, msg) => {
      box.classList.add('mg-water');
      const bob = el('div', { class: 'mg-bobber' }, '🔴');
      box.append(bob);
      msg.textContent = 'Wait for the bobber to dip, then tap.';
      let t = 0, dipAt = rnd(1.5, 5), dipping = false;
      return {
        loop(dt) {
          t += dt;
          dipping = t > dipAt && t < dipAt + 0.7;
          if (t > dipAt + 2.2) { dipAt = t + rnd(1.5, 4); }
          bob.style.transform = `translate(-50%, ${dipping ? 12 : Math.sin(t * 3) * 3}px)`;
          bob.style.opacity = dipping ? 0.6 : 1;
        },
        press() {
          if (!dipping) return 'Too early! The fish swam off.<br>You found ' + giveCoins(g, 20 * g.s.level) + ' on the pier.';
          const r = Math.random();
          if (r < 0.04) return '🐠 A <b>golden koi</b>! You traded it for ' + giveTube(g, 'fine') + '.';
          if (r < 0.2) return '🐟 A fine trout! You traded it for ' + giveTube(g, 'plain') + '.';
          if (r < 0.55) return '🐟 A perch. Sold for ' + giveCoins(g, 60 * g.s.level) + '.';
          return '🐟 A little minnow. Sold for ' + giveCoins(g, 35 * g.s.level) + '.';
        },
      };
    });
  },

  bakery(g, ui, o) {
    return stage(ui, '🍞 Bakery', (box, msg) => {
      const bar = el('div', { class: 'mg-bar' }, el('div', { class: 'mg-zone', style: 'left:62%;width:14%' }), el('div', { class: 'mg-gold', style: 'left:67%;width:4%' }));
      const mark = el('div', { class: 'mg-mark' });
      bar.append(mark);
      box.append(el('div', { class: 'mg-big' }, '🥖'), bar);
      msg.textContent = 'Pull the bread out when it is golden.';
      let x = 0, dir = 1;
      return {
        loop(dt) { x += dir * dt * 55; if (x > 100) { x = 100; dir = -1; } if (x < 0) { x = 0; dir = 1; } mark.style.left = x + '%'; },
        press() {
          if (x >= 67 && x <= 71) { g.addBoost(o, 12, 4, 24); return '✨ Perfectly golden! The whole neighbourhood is happier today (+12 for 24h), and you earned ' + giveCoins(g, 40 * g.s.level) + '.'; }
          if (x >= 62 && x <= 76) { g.addBoost(o, 8, 3, 24); return '🥖 Nicely baked. Neighbours are happier today (+8 for 24h).'; }
          g.addBoost(o, 3, 2, 12);
          return x < 62 ? 'A bit doughy, but the neighbours still enjoyed it (+3).' : 'A little toasty! Still a small happiness boost (+3).';
        },
      };
    });
  },

  slots(g, ui, o) {
    const sym = ['🐱', '🪙', '📜', '🔔', '⭐', '🍀'];
    return stage(ui, '🐱 Lucky Cat Casino', (box, msg) => {
      const reels = [0, 1, 2].map(() => el('div', { class: 'mg-reel' }, '❔'));
      box.append(el('div', { class: 'mg-reels' }, reels));
      msg.textContent = 'One pull a day. Good luck!';
      let t = 0;
      return {
        loop(dt) { t += dt; if (Math.floor(t * 15) !== Math.floor((t - dt) * 15)) reels.forEach((r) => { if (!r.dataset.stop) r.textContent = pick(sym); }); },
        press() {
          // weighted result: jackpot 2%, triple 8%, pair 35%
          const r = Math.random();
          let res;
          if (r < 0.02) res = ['🐱', '🐱', '🐱'];
          else if (r < 0.10) { const s = pick(sym.slice(1)); res = [s, s, s]; }
          else if (r < 0.45) { const s = pick(sym), u = pick(sym.filter((x) => x !== s)); res = [s, s, u].sort(() => Math.random() - 0.5); }
          else { const sh = [...sym].sort(() => Math.random() - 0.5); res = sh.slice(0, 3); }
          reels.forEach((el, i) => setTimeout(() => { el.dataset.stop = 1; el.textContent = res[i]; el.classList.add('pop'); }, 300 * i));
          if (res[0] === '🐱' && res[1] === '🐱' && res[2] === '🐱') return '🎉 <b>JACKPOT!</b> Three lucky cats: ' + giveTube(g, 'gilded') + '!';
          if (res[0] === res[1] && res[1] === res[2]) return res[0] === '📜' ? 'Three scrolls: ' + giveTube(g, 'fine') + '!' : 'Three of a kind: ' + giveCoins(g, 400 * g.s.level) + ' and ' + giveTube(g, 'plain') + '.';
          if (res[0] === res[1] || res[1] === res[2] || res[0] === res[2]) return 'A pair! ' + giveCoins(g, 120 * g.s.level) + '.';
          return 'No match. The lucky cat waves you ' + giveCoins(g, 30 * g.s.level) + ' anyway.';
        },
      };
    });
  },

  letter(g, ui, o) {
    return stage(ui, '✉️ Post Office', (box, msg) => {
      box.append(el('div', { class: 'mg-big wobble' }, '✉️'));
      msg.textContent = "Today's letter has arrived.";
      return {
        press() {
          const r = Math.random();
          if (r < 0.02) return '💌 A letter sealed in gold: ' + giveTube(g, 'fine') + '!';
          if (r < 0.10) return '📜 A rolled-up surprise: ' + giveTube(g, 'plain') + '.';
          if (r < 0.35) return '🎁 A parcel with ' + giveDecor(g) + '.';
          if (r < 0.65) return '📦 A crate of ' + giveMat(g, pick(g.s.level >= 15 ? ['l', 's', 'm'] : g.s.level >= 10 ? ['l', 's'] : ['l']), 30 + 6 * g.s.level) + '.';
          return '💌 A thank-you card with ' + giveCoins(g, 80 * g.s.level) + ' tucked inside.';
        },
      };
    });
  },

  vane(g, ui, o) {
    return stage(ui, '🧭 Weather Vane', (box, msg) => {
      const opts = [['sun', '☀️'], ['rain', '🌧️'], ['snow', '🌨️'], ['sun', '☀️'], ['rain', '🌧️'], ['snow', '🌨️']];
      const ring = el('div', { class: 'mg-vane' }, opts.map(([, e], i) => el('span', { style: `transform: rotate(${i * 60}deg) translateY(-62px) rotate(${-i * 60}deg)` }, e)), el('div', { class: 'mg-arrow' }, '➤'));
      box.append(ring);
      msg.textContent = "Spin to nudge tomorrow's weather.";
      let a = 0, v = 360;
      const arrow = ring.querySelector('.mg-arrow');
      return {
        loop(dt) { a += v * dt; arrow.style.transform = `rotate(${a - 90}deg)`; },
        press() {
          const i = Math.floor(((a % 360) + 30) / 60) % 6;
          v = 0;
          const w = opts[i][0];
          g.nudgeTomorrow(w);
          return `The vane points to ${opts[i][1]}. Tomorrow leans <b>${WEATHER[w].name.toLowerCase()}</b>.`;
        },
      };
    });
  },

  train(g, ui, o) {
    const evening = g.timeOfDay() === 'evening' || g.timeOfDay() === 'night';
    return stage(ui, '🚂 Train Station', (box, msg) => {
      box.append(el('div', { class: 'mg-big slide' }, '🚂🚃🚃'));
      msg.textContent = evening ? 'The evening train is in, with better cargo.' : 'A train has pulled in. Unload the cargo!';
      return {
        press() {
          const r = Math.random() - (evening ? 0.06 : 0);
          if (r < 0.03) return '📦 A mystery crate held ' + giveTube(g, 'fine') + '!';
          if (r < 0.12) return '📦 Among the cargo: ' + giveTube(g, 'plain') + '.';
          const parts = [giveMat(g, 'l', 40 + 4 * g.s.level), giveMat(g, 's', 30 + 3 * g.s.level), giveMat(g, 'm', 10 + 2 * g.s.level)];
          return '📦 Unloaded ' + parts.join(', ') + '.';
        },
      };
    });
  },

  stars(g, ui, o) {
    return new Promise((resolve) => {
      const sky = el('div', { class: 'mg-stage mg-sky' });
      const msg = el('div', { class: 'mg-msg' }, 'Pick a star.');
      const m = ui.modal('🔭 Observatory', el('div', {}, sky, msg), { noClose: true });
      for (let i = 0; i < 6; i++) {
        const s = el('button', { class: 'mg-star', style: `left:${10 + i * 14 + rnd(-4, 4)}%;top:${15 + rnd(0, 55)}%` }, '⭐');
        s.onclick = () => {
          const fc = g.forecastTomorrow();
          let text = `Tomorrow's forecast: <b>${WEATHER[fc].icon} ${WEATHER[fc].name}</b>.`;
          if (Math.random() < 0.06) text += '<br>🌠 A shooting star! Your wish: ' + giveTube(g, 'fine') + '.';
          else text += '<br>You also spotted ' + giveCoins(g, 50 * g.s.level) + ' worth of stardust.';
          msg.innerHTML = text;
          sky.querySelectorAll('.mg-star').forEach((x) => x.disabled = true);
          s.classList.add('pop');
          const b = el('button', { class: 'btn big' }, 'Lovely'); b.onclick = () => { m.close(); resolve(); };
          msg.after(b);
        };
        sky.append(s);
      }
    });
  },

  claw(g, ui, o) {
    return stage(ui, '🕹️ Claw Arcade', (box, msg) => {
      const claw = el('div', { class: 'mg-claw' }, '🪝');
      const prizes = el('div', { class: 'mg-prizes' }, '🧸🎁🧸🪀🧸🎁🧸');
      box.append(claw, prizes);
      msg.textContent = 'One drop of the claw.';
      let x = 0, d = 1;
      return {
        loop(dt) { x += d * dt * 70; if (x > 90) d = -1; if (x < 0) d = 1; claw.style.left = x + '%'; },
        press() {
          claw.classList.add('drop');
          const r = Math.random();
          if (r < 0.06) return '🎁 You grabbed a capsule with ' + giveTube(g, 'plain') + '!';
          if (r < 0.55) return '🧸 Got one! It\'s ' + giveDecor(g) + '.';
          return 'So close! It slipped. Here\'s ' + giveCoins(g, 50 * g.s.level) + ' in tokens.';
        },
      };
    });
  },

  chime(g, ui, o) {
    return stage(ui, '🕰️ Clock Tower', (box, msg) => {
      const pend = el('div', { class: 'mg-pend' }, el('div', { class: 'mg-bob' }));
      box.append(el('div', { class: 'mg-big' }, '🔔'), pend);
      msg.textContent = 'Tap as the pendulum swings through the middle.';
      let t = 0, ang = 0;
      return {
        loop(dt) { t += dt; ang = Math.sin(t * 2.6) * 40; pend.style.transform = `rotate(${ang}deg)`; },
        press() {
          const a = Math.abs(ang);
          if (a < 3) return Math.random() < 0.3 ? '🔔 A perfect chime! You won ' + giveTube(g, 'fine') + '.' : '🔔 A perfect chime! You won ' + giveTube(g, 'plain') + '.';
          if (a < 12) return '🔔 A lovely chime: ' + giveCoins(g, 200 * g.s.level) + '.';
          return 'A clunky bong. ' + giveCoins(g, 60 * g.s.level) + '.';
        },
      };
    });
  },

  lighthouse(g, ui, o) {
    return stage(ui, '🗼 Lighthouse', (box, msg) => {
      box.classList.add('mg-sea');
      const beam = el('div', { class: 'mg-beam' });
      const ship = el('div', { class: 'mg-ship' }, '⛵');
      box.append(ship, beam);
      const shipAt = rnd(20, 80);
      ship.style.left = shipAt + '%';
      msg.textContent = 'Sweep the beam and tap when it finds the ship.';
      let x = 0, d = 1;
      return {
        loop(dt) { x += d * dt * 60; if (x > 100) d = -1; if (x < 0) d = 1; beam.style.left = x + '%'; },
        press() {
          if (Math.abs(x - shipAt) < 7) return Math.random() < 0.12 ? '⛵ Ship spotted! It carried ' + giveTube(g, 'gilded') + '!' : '⛵ Ship spotted! It carried ' + giveTube(g, 'fine') + '.';
          return 'Only waves out there tonight. You found ' + giveCoins(g, 80 * g.s.level) + ' washed ashore.';
        },
      };
    });
  },
};

export async function playGame(g, ui, o) {
  const name = g.gameOf(o);
  if (!name || !g.gameReady(o)) return;
  g.usePlay(o);
  await GAMES[name](g, ui, o);
  g.save();
  ui.refresh();
}
