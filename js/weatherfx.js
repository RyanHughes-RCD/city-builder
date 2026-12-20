// Weather effects. Three layers:
//   ground  - drawn on the map before buildings (ripples, splashes)
//   above   - drawn over buildings in world space, so they move with the map (cloud shadows, fog banks)
//   screen  - drawn over everything in screen space (rain, snow, leaves, sunbeams, lightning)
// Everything is drawn in chunky pixels so it matches the art.
import { TW, MAP } from './config.js';
import { hash2, mulberry32 } from './util.js';
import { WORLD_W, WORLD_H, iso } from './render.js';

const RAINY = { rain: 1, storm: 1.6, showers: 0.45 };
const WIND = { breeze: 16, storm: 9, rain: 4, showers: 3, snow: 2, cloud: 3, fog: 0.5 };
export const windFor = (w) => WIND[w] ?? 2;

// ---------- textures (made once) ----------
let cloudTex = null, fogTex = null;
function blobTexture(w, h, n, seed, fill) {
  // draw soft blobs at quarter resolution so the edges come out as big pixel steps
  const lw = Math.ceil(w / 4), lh = Math.ceil(h / 4);
  const c = document.createElement('canvas'); c.width = lw; c.height = lh;
  const x = c.getContext('2d');
  const r = mulberry32(seed);
  x.fillStyle = fill;
  for (let i = 0; i < n; i++) {
    const cx = lw * (0.2 + r() * 0.6), cy = lh * (0.35 + r() * 0.3);
    const rx = lw * (0.12 + r() * 0.18), ry = rx * (0.45 + r() * 0.2);
    x.beginPath(); x.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); x.fill();
  }
  return c;
}
function textures() {
  if (cloudTex) return;
  cloudTex = [1, 2, 3].map((s) => blobTexture(220, 110, 7, s * 101, '#1c2440'));
  fogTex = [4, 5].map((s) => {
    const c = blobTexture(360, 120, 9, s * 77, 'rgba(232,236,240,0.55)');
    const x = c.getContext('2d');
    x.globalCompositeOperation = 'source-atop';
    // a second, denser core
    const core = blobTexture(360, 120, 5, s * 13, '#eef1f4');
    x.globalCompositeOperation = 'source-over'; x.globalAlpha = 0.6; x.drawImage(core, 0, 0);
    return c;
  });
}

// ---------- ground layer ----------
export function fxGround(R, ctx, t, dt, w) {
  const amt = RAINY[w];
  if (!amt) return;
  const sec = t / 1000;
  // rings on the water
  const water = R.water || [];
  if (water.length) {
    const N = Math.round(70 * amt), P = 1.1;
    ctx.fillStyle = 'rgba(225,242,255,0.9)';
    for (let i = 0; i < N; i++) {
      const ph = sec / P + i / N, cyc = Math.floor(ph), age = ph - cyc;
      const k = Math.floor(hash2(i, cyc, 21) * water.length);
      const [x, y] = water[k];
      const [cx, cy] = iso(x + 0.2 + hash2(i, cyc, 22) * 0.6, y + 0.2 + hash2(i, cyc, 23) * 0.6);
      ring(ctx, cx, cy, 1 + age * 4, 1 - age);
    }
  }
  // splashes on land
  const N = Math.round(90 * amt * (MAP / 48) ** 2), P = 0.35;
  for (let i = 0; i < N; i++) {
    const ph = sec / P + i / N, cyc = Math.floor(ph), age = ph - cyc;
    const x = Math.floor(hash2(i, cyc, 31) * MAP), y = Math.floor(hash2(i, cyc, 32) * MAP);
    const [cx, cy] = iso(x + hash2(i, cyc, 33), y + hash2(i, cyc, 34));
    ctx.fillStyle = `rgba(230,240,255,${0.8 * (1 - age)})`;
    const s = age < 0.5 ? 1 : 2;
    ctx.fillRect(Math.round(cx) - s, Math.round(cy) - s, 1, 1); ctx.fillRect(Math.round(cx) + s, Math.round(cy) - s, 1, 1);
    if (age < 0.4) ctx.fillRect(Math.round(cx), Math.round(cy) - 1 - s, 1, 1);
  }
}
function ring(ctx, cx, cy, r, a) {
  // a pixel ellipse, twice as wide as tall
  ctx.globalAlpha = Math.max(0, a) * 0.8;
  const steps = Math.max(8, Math.round(r * 6));
  for (let i = 0; i < steps; i++) {
    const an = (i / steps) * Math.PI * 2;
    ctx.fillRect(Math.round(cx + Math.cos(an) * r * 2), Math.round(cy + Math.sin(an) * r), 1, 1);
  }
  ctx.globalAlpha = 1;
}

// ---------- above layer (world space) ----------
const CLOUDS = { cloud: [18, 0.17], showers: [12, 0.13], breeze: [12, 0.12], sun: [5, 0.07], rain: [18, 0.13], storm: [20, 0.17], snow: [12, 0.08] };
export function fxAbove(R, ctx, t, dt, w, night) {
  textures();
  const AREA = WORLD_W * WORLD_H / (1616 * 988); // counts were tuned on the old 48-tile world
  const sec = t / 1000;
  const cl = CLOUDS[w];
  if (cl && night < 0.8) {
    const [n0, a] = cl, n = Math.round(n0 * AREA);
    const speed = 4 + windFor(w) * 1.5;
    ctx.globalAlpha = a * 0.6 * (1 - night);
    for (let i = 0; i < n; i++) {
      const r = mulberry32(i * 911 + 7);
      const tex = cloudTex[i % 3];
      const sc = 1.6 + r() * 1.6;
      const tw = tex.width * 4 * sc, th = tex.height * 4 * sc;
      const span = WORLD_W + tw * 2;
      const x = ((r() * span + sec * speed * (0.8 + r() * 0.4)) % span) - tw;
      const y = r() * (WORLD_H - th * 0.5) - th * 0.25;
      ctx.drawImage(tex, Math.round(x), Math.round(y), Math.round(tw), Math.round(th));
    }
    ctx.globalAlpha = 1;
  }
  if (w === 'fog') {
    for (let i = 0, nf = Math.round(14 * AREA); i < nf; i++) {
      const r = mulberry32(i * 313 + 3);
      const tex = fogTex[i % 2];
      const sc = 1.2 + r() * 1.2;
      const tw = tex.width * 4 * sc, th = tex.height * 4 * sc;
      const span = WORLD_W + tw * 2;
      const x = ((r() * span + sec * (2 + r() * 3)) % span) - tw;
      const y = 80 + r() * (WORLD_H - 160) - th / 2;
      ctx.globalAlpha = (0.11 + 0.05 * Math.sin(sec / 9 + i)) * (1 - night * 0.4);
      ctx.drawImage(tex, Math.round(x), Math.round(y), Math.round(tw), Math.round(th));
    }
    ctx.globalAlpha = 1;
  }
}

// ---------- screen layer ----------
const LEAVES = ['#d9822b', '#e6b84a', '#9cc45a', '#c0532a', '#f0d07a'];
export function fxScreen(R, ctx, t, dt, w, night) {
  const W = R.W, H = R.H, P = R.weatherParts, sec = t / 1000;
  const px = Math.max(1, Math.round(R.cam.z * 0.75)); // size of one art pixel on screen
  const day = 1 - night;
  const want = { rain: 90, storm: 140, showers: 40, snow: 75, breeze: 28, sun: 18 }[w] || 0;
  while (P.length < want) P.push({ x: Math.random() * W, y: Math.random() * H, s: 0.6 + Math.random() * 0.8, c: Math.floor(Math.random() * 5), ph: Math.random() * 6 });
  if (P.length > want) P.length = want;
  const wind = windFor(w);

  // tints first, so particles sit on top
  if (w === 'rain' || w === 'storm') { ctx.fillStyle = `rgba(36,46,78,${w === 'storm' ? 0.16 : 0.1})`; ctx.fillRect(0, 0, W, H); }
  else if (w === 'cloud') { ctx.fillStyle = 'rgba(60,70,90,0.06)'; ctx.fillRect(0, 0, W, H); }
  else if (w === 'snow') { ctx.fillStyle = 'rgba(200,210,235,0.04)'; ctx.fillRect(0, 0, W, H); }
  else if (w === 'fog') {
    const gr = ctx.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, 'rgba(226,230,236,0.14)'); gr.addColorStop(0.5, 'rgba(226,230,236,0.04)'); gr.addColorStop(1, 'rgba(226,230,236,0.09)');
    ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
  } else if ((w === 'sun' || w === 'showers') && day > 0.3) {
    ctx.fillStyle = `rgba(255,236,170,${0.04 * day})`; ctx.fillRect(0, 0, W, H);
  }

  // sunbeams from the top left
  if ((w === 'sun' || w === 'showers' || w === 'rainbow') && day > 0.3) {
    for (let i = 0; i < 4; i++) {
      const a = (0.03 + 0.02 * Math.sin(sec / 3 + i * 1.7)) * day;
      const x0 = -W * 0.3 + i * W * 0.32 + Math.sin(sec / 11 + i) * 12, bw = W * (0.08 + (i % 2) * 0.06);
      ctx.fillStyle = `rgba(255,244,200,${a})`;
      ctx.beginPath(); ctx.moveTo(x0, -10); ctx.lineTo(x0 + bw, -10); ctx.lineTo(x0 + bw + H * 0.55, H); ctx.lineTo(x0 + H * 0.55, H); ctx.fill();
    }
  }

  if (w === 'rain' || w === 'storm' || w === 'showers') {
    ctx.fillStyle = night > 0.5 ? 'rgba(160,180,225,0.35)' : 'rgba(210,228,255,0.5)';
    const fall = w === 'showers' ? 380 : 560;
    for (const p of P) {
      p.y += fall * p.s * dt; p.x -= (wind * 12) * p.s * dt;
      if (p.y > H) { p.y = -12; p.x = Math.random() * (W + 80); }
      const len = Math.round(3 + p.s * 2);
      for (let k = 0; k < len; k++) ctx.fillRect(Math.round(p.x - k * px * 0.5) , Math.round(p.y + k * px), px, px);
    }
    if (w === 'storm') storm(R, ctx, dt, W, H, px);
  } else if (w === 'snow') {
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    for (const p of P) {
      p.y += 32 * p.s * dt; p.x += (Math.sin(sec * 1.1 + p.ph) * 14 + wind * 3) * dt;
      if (p.y > H) { p.y = -4; p.x = Math.random() * W; }
      if (p.x > W + 4) p.x = -4;
      const r = p.s > 1.1 ? px * 2 : px;
      ctx.fillRect(Math.round(p.x), Math.round(p.y), r, r);
    }
  } else if (w === 'breeze') {
    for (const p of P) {
      p.x += (90 + 60 * p.s) * dt; p.y += Math.sin(sec * 3 + p.ph) * 30 * dt + 8 * dt;
      if (p.x > W + 10) { p.x = -10; p.y = Math.random() * H; }
      ctx.fillStyle = LEAVES[p.c];
      const flip = Math.sin(sec * 6 + p.ph) > 0, q = px * (p.s > 1 ? 2 : 1.5);
      ctx.fillRect(Math.round(p.x), Math.round(p.y), Math.round(q * (flip ? 2 : 1)), Math.round(q));
      ctx.fillRect(Math.round(p.x + (flip ? q : 0)), Math.round(p.y + q), Math.round(q), Math.round(q));
    }
    // wind streaks
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    for (let i = 0; i < 4; i++) {
      const y = ((i * 0.17 + 0.05) % 1) * H, x = ((sec * 260 + i * 197) % (W + 300)) - 150;
      ctx.fillRect(Math.round(x), Math.round(y), 40 + (i % 3) * 20, px);
      ctx.fillRect(Math.round(x + 30), Math.round(y - px), 24, px);
    }
  } else if (w === 'sun' && day > 0.3) {
    // little drifting motes of pollen
    for (const p of P) {
      p.y -= 6 * p.s * dt; p.x += Math.sin(sec * 0.8 + p.ph) * 8 * dt;
      if (p.y < -4) { p.y = H + 4; p.x = Math.random() * W; }
      ctx.fillStyle = `rgba(255,236,150,${(0.35 + 0.45 * Math.abs(Math.sin(sec * 2 + p.ph))) * day})`;
      ctx.fillRect(Math.round(p.x), Math.round(p.y), px, px);
    }
  } else if (w === 'rainbow') {
    const cx = W * 0.7, cy = H * 0.55, cols = ['#ff6a6a', '#ffb04a', '#ffe85a', '#7ad06a', '#5ab0ff', '#8a7aff'];
    ctx.globalAlpha = 0.28; ctx.lineWidth = 7;
    cols.forEach((c, i) => { ctx.strokeStyle = c; ctx.beginPath(); ctx.arc(cx, cy, W * 0.6 - i * 7, Math.PI, Math.PI * 2); ctx.stroke(); });
    ctx.globalAlpha = 1;
  } else if (w === 'aurora') {
    for (let i = 0; i < 3; i++) {
      const gr = ctx.createLinearGradient(0, 0, 0, H * 0.5);
      gr.addColorStop(0, 'rgba(80,255,170,0)'); gr.addColorStop(0.5, `rgba(${80 + i * 50},255,${170 + i * 30},0.16)`); gr.addColorStop(1, 'rgba(80,255,170,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.moveTo(0, 40 + i * 30);
      for (let x = 0; x <= W; x += 20) ctx.lineTo(x, 60 + i * 30 + Math.sin(x / 60 + t / 2000 + i) * 25);
      ctx.lineTo(W, H * 0.45); ctx.lineTo(0, H * 0.45); ctx.fill();
    }
  }
  if (w === 'meteor' || w === 'clear') {
    if (night > 0.5 && !R.stars) R.stars = Array.from({ length: 50 }, () => [Math.random(), Math.random() * 0.4, Math.random()]);
    if (night > 0.5) {
      for (const [x, y, b] of R.stars) { ctx.fillStyle = `rgba(255,255,230,${(0.3 + 0.5 * Math.abs(Math.sin(t / 700 + b * 20))) * night})`; ctx.fillRect(Math.round(x * W), Math.round(y * H), px, px); }
      if (w === 'meteor') {
        if (!R.met || R.met.life > 1) R.met = Math.random() < dt * 0.5 ? { x: Math.random() * W, y: Math.random() * H * 0.3, life: 0 } : R.met;
        if (R.met && R.met.life <= 1) { const m = R.met; m.life += dt * 1.5; ctx.strokeStyle = `rgba(255,255,220,${1 - m.life})`; ctx.beginPath(); ctx.moveTo(m.x + m.life * 120, m.y + m.life * 50); ctx.lineTo(m.x + m.life * 120 - 30, m.y + m.life * 50 - 12); ctx.stroke(); }
      }
    }
  }
  // dusk and dawn warmth
  const d = R.daylight;
  const glow = 0.1 * Math.max(0, 1 - Math.abs(d - 0.75) / 0.22); // warm light only around sunset and sunrise
  if (glow > 0.005) { ctx.fillStyle = `rgba(255,140,60,${glow})`; ctx.fillRect(0, 0, W, H); }
}

function storm(R, ctx, dt, W, H, px) {
  if (R.flash <= 0 && Math.random() < dt * 0.1) {
    R.flash = 0.3;
    // a jagged bolt
    const pts = []; let x = W * (0.15 + Math.random() * 0.7), y = -4;
    while (y < H * (0.35 + Math.random() * 0.2)) { pts.push([x, y]); x += (Math.random() - 0.5) * 26; y += 10 + Math.random() * 14; }
    R.bolt = pts;
  }
  if (R.flash > 0) {
    ctx.fillStyle = `rgba(255,255,255,${R.flash * 0.8})`; ctx.fillRect(0, 0, W, H);
    if (R.bolt && R.flash > 0.15) {
      ctx.fillStyle = '#fffbe0';
      for (let i = 1; i < R.bolt.length; i++) {
        const [a, b] = R.bolt[i - 1], [c, e] = R.bolt[i];
        const n = Math.ceil(Math.max(Math.abs(c - a), Math.abs(e - b)) / px);
        for (let k = 0; k <= n; k++) ctx.fillRect(Math.round(a + (c - a) * k / n), Math.round(b + (e - b) * k / n), px * 2, px);
      }
    }
    R.flash -= dt;
  }
}
