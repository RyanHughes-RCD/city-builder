import { TW, TH, MAP, PLOT, DECOR, DEBRIS, ROADS } from './config.js';
import { BY_ID, statsOf, isHome, isOwned } from './state.js';
import { IMG, RESIDENTS } from './sprites.js';
import { DECO_IMG, DEBRIS_IMG, placeSprite } from './decor.js';
import { hash2, fmtTime, mulberry32 } from './util.js';
import { daylight } from './weather.js';
import { terrainAt, isRiver, RIVER, SEA, SAND, PAD } from './terrain.js';

export const OX = MAP * TW / 2 + 40, OY = 120;
export const WORLD_W = MAP * TW + 80, WORLD_H = MAP * TH + 220;

export const iso = (x, y) => [(x - y) * TW / 2 + OX, (x + y) * TH / 2 + OY];
export function toTile(wx, wy) {
  const a = (wx - OX) / (TW / 2), b = (wy - OY) / (TH / 2);
  return [Math.floor((a + b) / 2), Math.floor((b - a) / 2)];
}

export class Renderer {
  constructor(canvas, game) {
    this.cv = canvas; this.g = game;
    this.ctx = canvas.getContext('2d');
    this.cam = { x: iso(24, 24)[0], y: iso(24, 24)[1], z: 2 };
    this.ground = document.createElement('canvas');
    this.ground.width = WORLD_W; this.ground.height = WORLD_H;
    this.groundDirty = true;
    this.particles = [];
    this.weatherParts = [];
    this.lastSmoke = 0;
    this.flash = 0;
    this.resize();
  }

  resize() {
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    this.dpr = dpr;
    this.W = this.cv.clientWidth; this.H = this.cv.clientHeight;
    this.cv.width = Math.round(this.W * dpr); this.cv.height = Math.round(this.H * dpr);
  }

  worldToScreen(wx, wy) { return [(wx - this.cam.x) * this.cam.z + this.W / 2, (wy - this.cam.y) * this.cam.z + this.H / 2]; }
  screenToWorld(sx, sy) { return [(sx - this.W / 2) / this.cam.z + this.cam.x, (sy - this.H / 2) / this.cam.z + this.cam.y]; }
  screenToTile(sx, sy) { const [wx, wy] = this.screenToWorld(sx, sy); return toTile(wx, wy); }
  centerOn(tx, ty) { const [x, y] = iso(tx, ty); this.cam.x = x; this.cam.y = y; }
  clampCam() {
    this.cam.z = Math.max(1, Math.min(6, this.cam.z));
    this.cam.x = Math.max(0, Math.min(WORLD_W, this.cam.x));
    this.cam.y = Math.max(0, Math.min(WORLD_H, this.cam.y));
  }

  // ---------- Ground ----------
  drawGround() {
    const s = this.g.s;
    const c = this.ground.getContext('2d');
    c.clearRect(0, 0, WORLD_W, WORLD_H);
    // sea past the edge of the map
    this.water = [];
    for (let y = -PAD; y < MAP + PAD; y++) for (let x = -PAD; x < MAP + PAD; x++) {
      if (x >= 0 && y >= 0 && x < MAP && y < MAP) continue;
      if (terrainAt(s, x, y) === SEA) { this.seaTile(c, x, y); this.water.push([x, y]); }
    }
    for (let y = 0; y < MAP; y++) for (let x = 0; x < MAP; x++) {
      const owned = isOwned(s, x, y);
      const h = hash2(x, y, 3);
      const ter = terrainAt(s, x, y);
      if (ter === SEA) { this.seaTile(c, x, y, owned); this.water.push([x, y]); continue; }
      if (ter === RIVER) { this.riverTile(c, x, y, owned); this.water.push([x, y]); continue; }
      if (ter === SAND) { this.sandTile(c, x, y, owned); continue; }
      let col;
      if (owned) col = h < 0.33 ? '#7cb45a' : h < 0.66 ? '#76ae55' : '#82b960';
      else col = h < 0.5 ? '#5f8f4a' : '#5a8946';
      this.tile(c, x, y, col);
      if (owned) {
        // grass tufts
        if (h > 0.85) { const [cx, cy] = iso(x + 0.5, y + 0.5); c.fillStyle = '#5e9a44'; c.fillRect(cx - 3, cy, 1, 2); c.fillRect(cx - 2, cy - 1, 1, 3); c.fillRect(cx + 4, cy + 2, 1, 2); }
        if (h < 0.04) { const [cx, cy] = iso(x + 0.5, y + 0.5); c.fillStyle = '#f4f0d8'; c.fillRect(cx, cy, 1, 1); c.fillStyle = '#ffd34e'; c.fillRect(cx + 5, cy - 2, 1, 1); }
      } else {
        // giant grass blades on wild land
        if (h > 0.7) {
          const [cx, cy] = iso(x + 0.5, y + 0.5);
          const r = mulberry32((x * 99 + y) | 0);
          for (let i = 0; i < 3; i++) {
            const bx = cx + (r() - 0.5) * 20, hgt = 8 + r() * 16;
            c.fillStyle = r() > 0.5 ? '#4a7a3a' : '#3e6e32';
            c.fillRect(Math.round(bx), Math.round(cy - hgt), 2, Math.round(hgt));
            c.fillRect(Math.round(bx + 1), Math.round(cy - hgt - 2), 1, 2);
          }
        }
      }
    }
    // plot borders on owned land edge
    c.fillStyle = 'rgba(255,250,220,0.35)';
    for (let y = 0; y < MAP; y++) for (let x = 0; x < MAP; x++) {
      if (!isOwned(s, x, y) || terrainAt(s, x, y) === SEA) continue;
      if (!isOwned(s, x - 1, y)) this.edge(c, x, y, 'L');
      if (!isOwned(s, x + 1, y)) this.edge(c, x, y, 'R');
      if (!isOwned(s, x, y - 1)) this.edge(c, x, y, 'T');
      if (!isOwned(s, x, y + 1)) this.edge(c, x, y, 'B');
    }
    // roads
    for (const k in s.roads) { const [x, y] = k.split(',').map(Number); this.road(c, x, y, s.roads[k]); }
    this.groundDirty = false;
  }

  seaTile(c, x, y, owned = false) {
    const s = this.g.s, h = hash2(x, y, 5);
    this.tile(c, x, y, h < 0.5 ? '#4f9fd3' : '#4a99cd');
    const [cx, cy] = iso(x + 0.5, y + 0.5);
    if (h > 0.75) { c.fillStyle = '#7cc0e6'; c.fillRect(cx - 4 + Math.round(h * 6), cy, 4, 1); }
    // foam where the waves meet the beach
    const foam = '#e8f6ff';
    if (terrainAt(s, x - 1, y) === SAND) this.edge(c, x, y, 'L', foam);
    if (terrainAt(s, x, y - 1) === SAND) this.edge(c, x, y, 'T', foam);
  }
  sandTile(c, x, y, owned) {
    const h = hash2(x, y, 6);
    this.tile(c, x, y, owned ? (h < 0.5 ? '#e8d6a0' : '#e4d098') : (h < 0.5 ? '#c9b77f' : '#c4b27a'));
    const [cx, cy] = iso(x + 0.5, y + 0.5);
    if (h > 0.8) { c.fillStyle = '#f6ead0'; c.fillRect(cx + 3, cy - 1, 1, 1); c.fillRect(cx - 5, cy + 2, 1, 1); }
    if (h < 0.06) { c.fillStyle = '#f0a8a0'; c.fillRect(cx, cy, 2, 1); } // a little shell
  }
  riverTile(c, x, y, owned) {
    const s = this.g.s, h = hash2(x, y, 8);
    this.tile(c, x, y, h < 0.5 ? '#5aaedc' : '#56a9d8');
    const [cx, cy] = iso(x + 0.5, y + 0.5);
    c.fillStyle = '#8ccbeb';
    if (h > 0.4) c.fillRect(cx - 5 + Math.round(h * 4), cy - 1, 3, 1);
    if (h > 0.7) c.fillRect(cx + 2, cy + 2, 2, 1);
    // muddy banks where the river meets land
    const bank = owned ? '#8a6a44' : '#6e5638';
    const land = (dx, dy) => { const t = terrainAt(s, x + dx, y + dy); return t !== RIVER && t !== SEA; };
    if (land(-1, 0)) this.edge(c, x, y, 'L', bank); if (land(1, 0)) this.edge(c, x, y, 'R', bank);
    if (land(0, -1)) this.edge(c, x, y, 'T', bank); if (land(0, 1)) this.edge(c, x, y, 'B', bank);
  }
  plotEdges(c, x, y) {
    const s = this.g.s;
    c.fillStyle = 'rgba(255,250,220,0.35)';
    if (!isOwned(s, x - 1, y)) this.edge(c, x, y, 'L'); if (!isOwned(s, x + 1, y)) this.edge(c, x, y, 'R');
    if (!isOwned(s, x, y - 1)) this.edge(c, x, y, 'T'); if (!isOwned(s, x, y + 1)) this.edge(c, x, y, 'B');
  }

  // A small wooden footbridge. It spans across the river's flow.
  bridge(c, x, y) {
    const s = this.g.s;
    const rx = isRiver(s, x - 1, y) || isRiver(s, x + 1, y), ry = isRiver(s, x, y - 1) || isRiver(s, x, y + 1);
    // river running along y means the bridge spans along x; at a bend, follow the road
    const spanX = ry && !rx ? true : rx && !ry ? false : !!(s.roads[(x - 1) + ',' + y] || s.roads[(x + 1) + ',' + y]);
    const [tx, ty] = iso(x, y);
    const lift = 3;
    // posts in the water
    c.fillStyle = '#5a3a20';
    const [lx, ly] = iso(x, y + 1), [px, pyy] = iso(x + 1, y), [bx, by] = iso(x + 1, y + 1);
    c.fillRect(lx + 2, ly - 1, 2, lift + 2); c.fillRect(px - 4, pyy - 1, 2, lift + 2); c.fillRect(bx - 1, by - 3, 2, lift + 2);
    // deck
    for (let i = 0; i < TH; i++) {
      const w = i < TH / 2 ? (i + 1) * 2 : (TH - i) * 2;
      c.fillStyle = '#8a5a30'; c.fillRect(tx - w, ty + i - lift + 1, w * 2, 1);
    }
    for (let i = 0; i < TH; i++) {
      const w = i < TH / 2 ? (i + 1) * 2 : (TH - i) * 2;
      c.fillStyle = '#c08a52'; c.fillRect(tx - w, ty + i - lift, w * 2, 1);
    }
    // plank seams across the span
    c.fillStyle = '#9a6a3a';
    for (let k = 1; k < 4; k++) {
      const f = k / 4;
      const [ax, ay] = spanX ? iso(x + f, y) : iso(x, y + f), [ex, ey] = spanX ? iso(x + f, y + 1) : iso(x + 1, y + f);
      const n = Math.max(Math.abs(ex - ax), 1);
      for (let j = 0; j <= n; j += 1) c.fillRect(Math.round(ax + (ex - ax) * j / n), Math.round(ay + (ey - ay) * j / n) - lift, 1, 1);
    }
    // rails along both sides of the span
    const rail = (x0, y0, x1, y1) => {
      const [ax, ay] = iso(x0, y0), [ex, ey] = iso(x1, y1);
      c.fillStyle = '#6a4224';
      c.fillRect(Math.round(ax), Math.round(ay) - lift - 5, 1, 5); c.fillRect(Math.round(ex) - 1, Math.round(ey) - lift - 5, 1, 5);
      const n = Math.abs(ex - ax);
      c.fillStyle = '#7a4c28';
      for (let j = 0; j <= n; j++) c.fillRect(Math.round(ax + (ex - ax) * j / n), Math.round(ay + (ey - ay) * j / n) - lift - 5, 1, 1);
    };
    if (spanX) { rail(x, y, x + 1, y); rail(x, y + 1, x + 1, y + 1); }
    else { rail(x, y, x, y + 1); rail(x + 1, y, x + 1, y + 1); }
  }

  tile(c, x, y, col) {
    const [tx, ty] = iso(x, y);
    c.fillStyle = col;
    for (let i = 0; i < TH; i++) {
      const w = i < TH / 2 ? (i + 1) * 2 : (TH - i) * 2;
      c.fillRect(tx - w, ty + i, w * 2, 1);
    }
  }

  // edge: T (towards y-1), R (x+1), B (y+1), L (x-1). Draw a 1px line along it.
  edge(c, x, y, side, col) {
    const [tx, ty] = iso(x, y);
    if (col) c.fillStyle = col;
    for (let i = 0; i < TH / 2; i++) {
      if (side === 'T') c.fillRect(tx + i * 2, ty + i, 2, 1);
      if (side === 'L') c.fillRect(tx - i * 2 - 2, ty + i, 2, 1);
      if (side === 'R') c.fillRect(tx + TW / 2 - i * 2 - 2, ty + TH / 2 + i, 2, 1);
      if (side === 'B') c.fillRect(tx - TW / 2 + i * 2, ty + TH / 2 + i, 2, 1);
    }
  }

  road(c, x, y, type) {
    const s = this.g.s;
    if (isRiver(s, x, y)) { this.bridge(c, x, y); return; }
    const nb = (dx, dy) => !!s.roads[(x + dx) + ',' + (y + dy)];
    const h = hash2(x, y, 7);
    const [cx, cy] = iso(x + 0.5, y + 0.5);
    if (type === 'footpath') {
      this.tile(c, x, y, '#b39a6c');
      const r = mulberry32((x * 31 + y * 17) | 0);
      for (let i = 0; i < 3; i++) {
        const px = Math.round(cx + (r() - 0.5) * 14), py = Math.round(cy + (r() - 0.5) * 6);
        c.fillStyle = '#9c9488'; c.fillRect(px - 2, py, 5, 2); c.fillStyle = '#bab4a8'; c.fillRect(px - 1, py, 3, 1);
      }
      const v = '#6a9a4a';
      if (!nb(-1, 0)) this.edge(c, x, y, 'L', v); if (!nb(1, 0)) this.edge(c, x, y, 'R', v);
      if (!nb(0, -1)) this.edge(c, x, y, 'T', v); if (!nb(0, 1)) this.edge(c, x, y, 'B', v);
    } else if (type === 'lane') {
      this.tile(c, x, y, '#cbb88e');
      const r = mulberry32((x * 13 + y * 7) | 0);
      for (let i = 0; i < 10; i++) { c.fillStyle = r() > 0.5 ? '#a89670' : '#e0d0a8'; c.fillRect(Math.round(cx + (r() - 0.5) * 22), Math.round(cy + (r() - 0.5) * 9), 1, 1); }
      const v = '#5e9a44';
      if (!nb(-1, 0)) this.edge(c, x, y, 'L', v); if (!nb(1, 0)) this.edge(c, x, y, 'R', v);
      if (!nb(0, -1)) this.edge(c, x, y, 'T', v); if (!nb(0, 1)) this.edge(c, x, y, 'B', v);
    } else if (type === 'street') {
      this.tile(c, x, y, '#9e978c');
      const [tx, ty] = iso(x, y);
      c.fillStyle = '#857e74';
      for (let j = 2; j < TH; j += 3) for (let i = -TW / 2 + 2; i < TW / 2 - 2; i += 4) {
        const inside = Math.abs(i) / (TW / 2) + Math.abs(j - TH / 2) / (TH / 2) < 0.85;
        if (inside) c.fillRect(tx + i + ((j / 3) % 2) * 2, ty + j, 2, 1);
      }
      const k = '#d6d0c4';
      if (!nb(-1, 0)) this.edge(c, x, y, 'L', k); if (!nb(1, 0)) this.edge(c, x, y, 'R', k);
      if (!nb(0, -1)) this.edge(c, x, y, 'T', k); if (!nb(0, 1)) this.edge(c, x, y, 'B', k);
    } else if (type === 'avenue') {
      this.tile(c, x, y, '#5d5d66');
      c.fillStyle = '#6a6a74'; if (h > 0.5) c.fillRect(cx - 6, cy + 1, 2, 1);
      // centre dashes along the run direction
      c.fillStyle = '#f0e6b0';
      const ex = nb(-1, 0) || nb(1, 0), ey = nb(0, -1) || nb(0, 1);
      if (ex && !ey) { c.fillRect(cx - 3, cy - 2, 2, 1); c.fillRect(cx + 1, cy, 2, 1); }
      else if (ey && !ex) { c.fillRect(cx + 1, cy - 2, 2, 1); c.fillRect(cx - 3, cy, 2, 1); }
      const k = '#cfc9bd';
      if (!nb(-1, 0)) this.edge(c, x, y, 'L', k); if (!nb(1, 0)) this.edge(c, x, y, 'R', k);
      if (!nb(0, -1)) this.edge(c, x, y, 'T', k); if (!nb(0, 1)) this.edge(c, x, y, 'B', k);
    }
  }

  // ---------- Frame ----------
  frame(t, dt) {
    const g = this.g, s = g.s, ctx = this.ctx;
    if (this.groundDirty) this.drawGround();
    const day = g.debugDaylight ?? daylight(t);
    this.daylight = day;
    const night = 1 - day;
    const z = this.cam.z, dpr = this.dpr;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = false;
    // sky / out-of-world background
    const bgDay = [74, 120, 64], bgNight = [22, 30, 48];
    const mix = (a, b) => a.map((v, i) => Math.round(v * day + b[i] * night));
    ctx.fillStyle = `rgb(${mix(bgDay, bgNight).join(',')})`;
    ctx.fillRect(0, 0, this.cv.width, this.cv.height);
    // world transform
    const ox = this.W / 2 - this.cam.x * z, oy = this.H / 2 - this.cam.y * z;
    ctx.setTransform(z * dpr, 0, 0, z * dpr, ox * dpr, oy * dpr);
    ctx.fillStyle = '#4c9ccf'; ctx.fillRect(-2000, WORLD_H - 60, WORLD_W + 4000, 3000); // open sea below the map
    ctx.drawImage(this.ground, 0, 0);
    this.drawWaterSparkle(ctx, t);
    // ground tints: snow cover, night
    const w = g.weather;
    if (g.snowCover > 0.01) { ctx.globalAlpha = 0.55 * g.snowCover; ctx.globalCompositeOperation = 'screen'; ctx.fillStyle = '#c8d4e8'; ctx.fillRect(0, 0, WORLD_W, WORLD_H); ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; }
    if (night > 0.01) {
      ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = night;
      ctx.fillStyle = 'rgb(77,87,148)'; ctx.fillRect(-2000, -2000, WORLD_W + 4000, WORLD_H + 4000);
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    }
    if (g.view === 'happy') this.drawHappyView(ctx);
    if (g.view === 'roads') this.drawRoadView(ctx);
    // ghost footprint under objects
    if (g.ghost) this.drawGhostFootprint(ctx, g.ghost);
    // sortable objects
    const list = [];
    for (const o of s.objects) {
      if (g.ghost && g.ghost.moving === o) continue;
      list.push({ d: o.x + o.w + o.y + o.h - 2 + (o.kind === 'd' ? 0.1 : 0), o });
    }
    for (const r of g.residents.walkers) list.push({ d: r.x + r.y - 0.5, r });
    if (g.ghost) list.push({ d: g.ghost.x + g.ghost.w + g.ghost.y + g.ghost.h - 2 + 0.05, ghost: g.ghost });
    list.sort((a, b) => a.d - b.d);
    const lamps = [];
    for (const it of list) {
      if (it.o) this.drawObject(ctx, it.o, t, night, lamps);
      else if (it.r) this.drawResident(ctx, it.r, night);
      else this.drawGhost(ctx, it.ghost);
    }
    // smoke and other particles
    this.updateParticles(ctx, t, dt, night);
    // light glows
    if (night > 0.3 && lamps.length) {
      ctx.globalCompositeOperation = 'lighter';
      for (const [x, y, r, a] of lamps) {
        const gr = ctx.createRadialGradient(x, y, 0, x, y, r);
        gr.addColorStop(0, `rgba(255,200,110,${0.35 * a * night})`); gr.addColorStop(1, 'rgba(255,200,110,0)');
        ctx.fillStyle = gr; ctx.fillRect(x - r, y - r, r * 2, r * 2);
      }
      ctx.globalCompositeOperation = 'source-over';
    }
    if (g.balloon) this.drawBalloon(ctx, g.balloon, night);
    // screen-space overlays
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.drawWeather(ctx, t, dt, w, night);
    this.drawBubbles(ctx, t);
  }

  // little glints that drift over the water
  drawWaterSparkle(ctx, t) {
    if (!this.water) return;
    const k = Math.floor(t / 700);
    ctx.fillStyle = 'rgba(235,248,255,0.85)';
    for (const [x, y] of this.water) {
      const h = hash2(x * 3 + k, y * 5 - k, 11);
      if (h > 0.12) continue;
      const [cx, cy] = iso(x + 0.5, y + 0.5);
      const ph = ((t / 700) % 1);
      ctx.fillRect(Math.round(cx - 6 + h * 80), Math.round(cy - 2 + h * 30), ph < 0.5 ? 2 : 3, 1);
    }
  }

  drawHappyView(ctx) {
    const g = this.g;
    if (!g.D) return;
    for (let y = 0; y < MAP; y++) for (let x = 0; x < MAP; x++) {
      if (!isOwned(g.s, x, y)) continue;
      const h = g.D.happy[y * MAP + x];
      const t = Math.max(-1, Math.min(1, (h - 50) / 40));
      ctx.globalAlpha = 0.18 + Math.abs(t) * 0.4;
      this.tile(ctx, x, y, t >= 0 ? '#ffc83a' : '#3a7aff');
    }
    ctx.globalAlpha = 1;
  }

  drawRoadView(ctx) {
    const g = this.g;
    if (!g.D) return;
    ctx.globalAlpha = 0.45;
    for (const k in g.s.roads) {
      const [x, y] = k.split(',').map(Number);
      this.tile(ctx, x, y, g.D.connectedRoads.has(k) ? '#5ad06a' : '#e05a4a');
    }
    ctx.globalAlpha = 1;
  }

  spritePos(o) {
    const b = BY_ID[o.type];
    const m = b.sprite;
    const [bx, by] = iso(o.x + o.w, o.y + o.h);
    const [cx] = iso(o.x + o.w / 2, o.y + o.h / 2);
    // small sprites that overhang their footprint are drawn a little smaller
    const sc = Math.min(1, ((o.w + o.h) * TW / 2 + 2) / m.bw);
    return [cx - (m.bx + m.bw / 2) * sc, by - (m.by + m.bh) * sc + 2, m, sc];
  }

  lightsOn(o, t) {
    const hr = new Date(t).getHours() + new Date(t).getMinutes() / 60;
    const b = BY_ID[o.type];
    if (this.daylight > 0.55) return false;
    const r = (o.seed % 100) / 100;
    if (isHome(o.type)) {
      const bed = 22 + r * 2.5; // 22:00 to 00:30
      return (hr >= 15 && hr < bed) || hr < bed - 24 || (hr >= 5.5 + r && hr < 10);
    }
    if (b.type === 'Shop' || b.type === 'Home + Shop') return hr >= 12 ? hr < 21 + r * 1.5 : hr >= 6;
    if (b.type === 'Workshop') return hr >= 12 ? hr < 20 : hr >= 6;
    return true; // civic, milestones and landmarks stay lit
  }

  drawObject(ctx, o, t, night, lamps) {
    const g = this.g;
    if (o.kind === 'b') {
      const im = IMG[o.type];
      const [x, y, m, sc] = this.spritePos(o);
      const W = m.w * sc, H = m.h * sc;
      if (o.st === 'build') {
        // dirt plot + translucent sprite + scaffold
        for (let j = o.y; j < o.y + o.h; j++) for (let i = o.x; i < o.x + o.w; i++) this.tile(ctx, i, j, night > 0.5 ? '#4a3c30' : '#a8865a');
        const total = o.end - o.start, p = Math.max(0, Math.min(1, (t - o.start) / total));
        ctx.globalAlpha = 0.25 + 0.35 * p;
        ctx.drawImage(night > 0.5 ? im.dark : im.img, x, y, W, H);
        ctx.globalAlpha = 1;
        // scaffold poles
        const [lx, ly] = iso(o.x, o.y + o.h), [rx, ry] = iso(o.x + o.w, o.y), [bx, by] = iso(o.x + o.w, o.y + o.h);
        const ph = Math.round(m.bh * sc * 0.7);
        ctx.fillStyle = night > 0.5 ? '#6a5030' : '#c8904a';
        for (const [px, py] of [[lx + 3, ly], [rx - 4, ry], [bx, by - 2]]) ctx.fillRect(Math.round(px), Math.round(py - ph), 1, ph);
        ctx.fillRect(Math.round(lx + 3), Math.round(ly - ph * 0.5), Math.round(bx - lx - 3), 1);
        ctx.fillRect(Math.round(bx), Math.round(by - 2 - ph * 0.6), Math.round(rx - 4 - bx), 1);
        return;
      }
      const p = g.R && g.R.per.get(o.id);
      const conn = p ? p.conn : false;
      ctx.drawImage(im.img, x, y, W, H);
      if (night > 0.01) {
        const on = conn && this.lightsOn(o, t);
        ctx.globalAlpha = night;
        ctx.drawImage(on ? im.lit : im.dark, x, y, W, H);
        ctx.globalAlpha = 1;
        if (on && night > 0.3) {
          // a soft glow from a couple of windows
          const L = im.lights;
          if (L.length) { const a = L[(o.seed) % L.length]; lamps.push([x + a[0] * sc, y + a[1] * sc, 10, 0.6]); }
        }
      }
      // smoke
      const st = statsOf(o.type);
      if (conn && (isHome(o.type) || st.smoke) && Math.random() < 0.012 * (g.weather === 'snow' ? 1.6 : 1)) {
        const tp = im.top;
        this.particles.push({ x: x + tp[0] * sc, y: y + tp[1] * sc - 1, vx: 0, vy: -4, life: 0, max: 3 + Math.random() * 2, r: 1.5 });
      }
    } else if (o.kind === 'd') {
      const im = DECO_IMG[o.type];
      const [cx, cy] = iso(o.x + 0.5, o.y + 0.5);
      const [x, y, w, h] = placeSprite(im, cx, cy);
      ctx.drawImage(im.img, x, y, w, h);
      if (night > 0.01) {
        ctx.globalAlpha = night; ctx.drawImage(im.lit && night > 0.4 ? im.lit : im.dark, x, y, w, h); ctx.globalAlpha = 1;
        if (im.lit && night > 0.3) { const L = im.lights[0]; lamps.push([x + L[0] * im.sc, y + L[1] * im.sc, 22, 1]); }
      }
    } else if (o.kind === 'x') {
      const im = DEBRIS_IMG[o.type];
      const [cx, cy] = iso(o.x + o.w / 2, o.y + o.h / 2);
      const [x, y, w, h] = placeSprite(im, cx, cy);
      if (o.st === 'clearing') {
        const p = Math.max(0, Math.min(1, (t - o.start) / (o.end - o.start)));
        ctx.globalAlpha = 1 - p * 0.7;
      }
      ctx.drawImage(night > 0.5 ? im.dark : im.img, x, y, w, h);
      ctx.globalAlpha = 1;
    }
  }

  drawResident(ctx, r, night) {
    const R = RESIDENTS[r.sprite];
    const c = night > 0.5 ? R.variantsDark[r.coat] : R.variants[r.coat];
    const [sx, sy] = iso(r.x, r.y);
    const bob = r.moving ? Math.round(Math.abs(Math.sin(r.phase * 8))) : 0;
    ctx.save();
    if (r.flip) { ctx.translate(Math.round(sx), 0); ctx.scale(-1, 1); ctx.drawImage(c, -8, Math.round(sy) - 15 - bob, 16, 16); }
    else ctx.drawImage(c, Math.round(sx) - 8, Math.round(sy) - 15 - bob, 16, 16);
    ctx.restore();
  }

  drawGhostFootprint(ctx, gh) {
    ctx.globalAlpha = 0.5;
    for (let j = gh.y; j < gh.y + gh.h; j++) for (let i = gh.x; i < gh.x + gh.w; i++) this.tile(ctx, i, j, gh.ok ? '#7ae07a' : '#f05a5a');
    // happiness reach preview for decorations
    if (gh.reach) {
      ctx.globalAlpha = 0.18;
      const r = gh.reach;
      for (let j = gh.y - r; j < gh.y + gh.h + r; j++) for (let i = gh.x - r; i < gh.x + gh.w + r; i++) if (isOwned(this.g.s, i, j)) this.tile(ctx, i, j, gh.reachNeg ? '#3a7aff' : '#ffd34e');
    }
    ctx.globalAlpha = 1;
  }

  drawGhost(ctx, gh) {
    ctx.globalAlpha = 0.85;
    if (gh.kind === 'b') {
      const [x, y, m, sc] = this.spritePos(gh);
      ctx.drawImage(IMG[gh.type].img, x, y, m.w * sc, m.h * sc);
    } else if (gh.kind === 'd') {
      const im = DECO_IMG[gh.type];
      const [cx, cy] = iso(gh.x + 0.5, gh.y + 0.5);
      const [x, y, w, h] = placeSprite(im, cx, cy);
      ctx.drawImage(im.img, x, y, w, h);
    }
    ctx.globalAlpha = 1;
  }

  drawBalloon(ctx, b, night) {
    const [x, y] = iso(b.x, b.y);
    const yy = y - 60 + Math.sin(b.phase) * 3;
    ctx.fillStyle = 'rgba(0,0,0,0.15)'; ctx.beginPath(); ctx.ellipse(x, y, 8, 4, 0, 0, Math.PI * 2); ctx.fill();
    const cols = ['#e05a4a', '#ffd34e', '#5aa0e0'];
    for (let i = -9; i <= 9; i++) {
      const h = Math.round(Math.sqrt(81 - i * i) * 1.2);
      ctx.fillStyle = cols[(Math.floor((i + 9) / 6)) % 3];
      ctx.fillRect(x + i, yy - h, 1, h * 2 - Math.max(0, Math.abs(i) - 4));
    }
    ctx.fillStyle = '#7a4e2c'; ctx.fillRect(x - 3, yy + 13, 6, 4);
    ctx.fillStyle = '#3a2a1a'; ctx.fillRect(x - 3, yy + 9, 1, 4); ctx.fillRect(x + 2, yy + 9, 1, 4);
    if (night > 0.3) { ctx.globalAlpha = 0.6 * night; ctx.fillStyle = '#ffb050'; ctx.fillRect(x - 1, yy + 10, 2, 2); ctx.globalAlpha = 1; }
  }

  updateParticles(ctx, t, dt, night) {
    const wind = this.g.wind || 2;
    const ps = this.particles;
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i];
      p.life += dt;
      if (p.life > p.max) { ps.splice(i, 1); continue; }
      p.x += (wind + Math.sin(p.life * 2 + i) * 1.5) * dt; p.y += p.vy * dt;
      const a = (1 - p.life / p.max) * 0.55;
      const r = p.r + p.life * 1.2;
      const v = Math.round(235 - night * 140);
      ctx.fillStyle = `rgba(${v},${v},${v + 8},${a})`;
      ctx.fillRect(Math.round(p.x - r / 2), Math.round(p.y - r / 2), Math.round(r), Math.round(r));
    }
    if (ps.length > 400) ps.splice(0, ps.length - 400);
  }

  // ---------- Weather (screen space) ----------
  drawWeather(ctx, t, dt, w, night) {
    const W = this.W, H = this.H, P = this.weatherParts;
    const want = { rain: 140, storm: 220, snow: 110 }[w] || 0;
    while (P.length < want) P.push({ x: Math.random() * W, y: Math.random() * H, s: 0.6 + Math.random() * 0.8 });
    if (P.length > want) P.length = want;
    if (w === 'rain' || w === 'storm') {
      ctx.strokeStyle = night > 0.5 ? 'rgba(160,180,220,0.45)' : 'rgba(200,220,255,0.6)'; ctx.lineWidth = 1;
      ctx.beginPath();
      for (const p of P) {
        p.y += 520 * p.s * dt; p.x -= 80 * p.s * dt;
        if (p.y > H) { p.y = -10; p.x = Math.random() * (W + 60); }
        ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - 3, p.y + 9 * p.s);
      }
      ctx.stroke();
      ctx.fillStyle = 'rgba(40,50,80,0.15)'; ctx.fillRect(0, 0, W, H);
      if (w === 'storm') {
        if (this.flash <= 0 && Math.random() < dt * 0.08) this.flash = 0.25;
        if (this.flash > 0) { ctx.fillStyle = `rgba(255,255,255,${this.flash * 1.6})`; ctx.fillRect(0, 0, W, H); this.flash -= dt; }
      }
    } else if (w === 'snow') {
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      for (const p of P) {
        p.y += 30 * p.s * dt; p.x += Math.sin(t / 900 + p.s * 10) * 12 * dt;
        if (p.y > H) { p.y = -4; p.x = Math.random() * W; }
        const r = p.s > 1.1 ? 2 : 1;
        ctx.fillRect(Math.round(p.x), Math.round(p.y), r, r);
      }
    } else if (w === 'fog') {
      const gr = ctx.createLinearGradient(0, 0, 0, H);
      gr.addColorStop(0, 'rgba(220,225,230,0.35)'); gr.addColorStop(1, 'rgba(220,225,230,0.15)');
      ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
    } else if (w === 'cloud') {
      ctx.fillStyle = 'rgba(60,70,90,0.08)'; ctx.fillRect(0, 0, W, H);
      // drifting cloud shadows
      for (let i = 0; i < 3; i++) {
        const x = ((t / 120 + i * 400) % (W + 600)) - 300, y = (i * 260 + 120) % H;
        ctx.fillStyle = 'rgba(30,40,60,0.07)'; ctx.beginPath(); ctx.ellipse(x, y, 160, 70, 0, 0, Math.PI * 2); ctx.fill();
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
    } else if (w === 'meteor' || w === 'clear') {
      if (night > 0.5 && !this.stars) this.stars = Array.from({ length: 50 }, () => [Math.random(), Math.random() * 0.4, Math.random()]);
      if (night > 0.5) {
        for (const [x, y, b] of this.stars) { ctx.fillStyle = `rgba(255,255,230,${(0.3 + 0.5 * Math.abs(Math.sin(t / 700 + b * 20))) * night})`; ctx.fillRect(Math.round(x * W), Math.round(y * H), 1, 1); }
        if (w === 'meteor') {
          if (!this.met || this.met.life > 1) this.met = Math.random() < dt * 0.5 ? { x: Math.random() * W, y: Math.random() * H * 0.3, life: 0 } : this.met;
          if (this.met && this.met.life <= 1) { const m = this.met; m.life += dt * 1.5; ctx.strokeStyle = `rgba(255,255,220,${1 - m.life})`; ctx.beginPath(); ctx.moveTo(m.x + m.life * 120, m.y + m.life * 50); ctx.lineTo(m.x + m.life * 120 - 30, m.y + m.life * 50 - 12); ctx.stroke(); }
        }
      }
    }
    // dusk and dawn warmth
    const d = this.daylight;
    if (d > 0.05 && d < 0.95) { ctx.fillStyle = `rgba(255,140,60,${0.12 * (1 - Math.abs(d - 0.5) * 2)})`; ctx.fillRect(0, 0, W, H); }
  }

  // ---------- Bubbles over buildings ----------
  drawBubbles(ctx, t) {
    const g = this.g, s = g.s, z = this.cam.z;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const o of s.objects) {
      let label = null, icon = null, prog = null;
      if (o.kind === 'b') {
        if (o.st === 'build') { prog = (t - o.start) / (o.end - o.start); label = fmtTime((o.end - t) / 1000); icon = '🔨'; }
        else if (o.fresh) icon = '✨';
        else {
          const p = g.R && g.R.per.get(o.id);
          if (p && !p.conn) icon = '🚧';
          else if (g.gameReady(o)) icon = '🎲';
          else if (o.till > 0 && p && p.coins && o.till >= p.coins / 24 * 0.5) icon = '🪙';
        }
      } else if (o.kind === 'x' && o.st === 'clearing') { prog = (t - o.start) / (o.end - o.start); label = fmtTime((o.end - t) / 1000); icon = '🧹'; }
      if (!icon) continue;
      const top = o.kind === 'b' ? (() => { const [x, y, m, sc] = this.spritePos(o); return [x + (m.bx + m.bw / 2) * sc, y + m.by * sc]; })() : iso(o.x + o.w / 2, o.y + o.h / 2).map((v, i) => i ? v - 26 : v);
      const [sx, sy] = this.worldToScreen(top[0], top[1]);
      if (sx < -40 || sy < -40 || sx > this.W + 40 || sy > this.H + 40) continue;
      const bob = Math.sin(t / 300 + o.id) * 2;
      const by = sy - 12 + bob;
      if (prog !== null) {
        const w = 46;
        ctx.fillStyle = 'rgba(43,29,26,0.85)'; roundRect(ctx, sx - w / 2, by - 9, w, 18, 6); ctx.fill();
        ctx.fillStyle = '#5a4a3a'; ctx.fillRect(sx - w / 2 + 4, by + 4, w - 8, 3);
        ctx.fillStyle = '#ffd34e'; ctx.fillRect(sx - w / 2 + 4, by + 4, (w - 8) * Math.max(0, Math.min(1, prog)), 3);
        ctx.fillStyle = '#fff6e0'; ctx.font = "600 10px 'DotGothic16', system-ui, sans-serif"; ctx.fillText(label, sx + 5, by - 2);
        ctx.font = '9px system-ui'; ctx.fillText(icon, sx - w / 2 + 8, by - 2);
      } else {
        ctx.fillStyle = 'rgba(255,248,230,0.95)'; ctx.strokeStyle = '#2b1d1a'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(sx, by, 10, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.font = '12px system-ui'; ctx.fillStyle = '#000'; ctx.fillText(icon, sx, by + 1);
      }
    }
  }
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
