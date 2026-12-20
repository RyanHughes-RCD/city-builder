// Purely decorative animal residents that stroll along connected roads.
import { RESIDENTS } from './sprites.js';
import { isNight } from './weather.js';

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export class Residents {
  constructor(g) { this.g = g; this.walkers = []; this.seed = 1; }

  target(t) {
    const g = this.g;
    if (!g.R || !g.D || !g.D.connectedRoads.size) return 0;
    let n = Math.min(48, Math.ceil(g.R.residents / 2.5), g.D.connectedRoads.size * 2);
    if (isNight(t)) n = Math.ceil(n * 0.2);
    if (g.weather === 'rain' || g.weather === 'storm' || g.weather === 'showers') n = Math.ceil(n * 0.5);
    return n;
  }

  update(t, dt) {
    const g = this.g, roads = g.D ? g.D.connectedRoads : new Set();
    const want = this.target(t);
    const list = [...roads];
    if (this.walkers.length < want && list.length && Math.random() < dt * 2) {
      const k = list[Math.floor(Math.random() * list.length)];
      const [x, y] = k.split(',').map(Number);
      const sp = Math.floor(Math.random() * RESIDENTS.length);
      this.walkers.push({
        tx: x, ty: y, x: x + 0.5, y: y + 0.5, ox: (Math.random() - 0.5) * 0.5, oy: (Math.random() - 0.5) * 0.5,
        sprite: sp, coat: Math.floor(Math.random() * RESIDENTS[sp].variants.length),
        speed: 0.35 + Math.random() * 0.35, wait: Math.random() * 2, phase: 0, fade: 0, leaving: false, life: 60 + Math.random() * 180,
      });
    }
    if (this.walkers.length > want) {
      const w = this.walkers.find((w) => !w.leaving); if (w) w.leaving = true;
    }
    for (let i = this.walkers.length - 1; i >= 0; i--) {
      const w = this.walkers[i];
      w.life -= dt;
      if (w.life < 0) w.leaving = true;
      if (!roads.has(w.tx + ',' + w.ty) || (w.leaving && w.wait > 0)) { this.walkers.splice(i, 1); continue; }
      if (w.wait > 0) { w.wait -= dt; w.moving = false; continue; }
      if (w.nx === undefined) {
        const opts = DIRS.filter(([dx, dy]) => roads.has((w.tx + dx) + ',' + (w.ty + dy)));
        const fwd = opts.filter(([dx, dy]) => !(w.px === w.tx + dx && w.py === w.ty + dy));
        const pick = (fwd.length ? fwd : opts)[Math.floor(Math.random() * (fwd.length ? fwd.length : opts.length))];
        if (!pick || Math.random() < 0.08) { w.wait = 1 + Math.random() * 3; continue; }
        w.nx = w.tx + pick[0]; w.ny = w.ty + pick[1];
      }
      const gx = w.nx + 0.5 + w.ox * 0.6, gy = w.ny + 0.5 + w.oy * 0.6;
      const dx = gx - w.x, dy = gy - w.y, d = Math.hypot(dx, dy);
      w.moving = true; w.phase += dt;
      const step = w.speed * dt;
      // screen-space direction: right if x-y increases. Mirror the sprite when it faces the other way.
      if (Math.abs(dx - dy) > 0.01) w.flip = (dx - dy < 0) !== !!RESIDENTS[w.sprite].facesLeft;
      if (d <= step) { w.x = gx; w.y = gy; w.px = w.tx; w.py = w.ty; w.tx = w.nx; w.ty = w.ny; w.nx = undefined; if (Math.random() < 0.15) w.wait = 0.5 + Math.random() * 2.5; }
      else { w.x += dx / d * step; w.y += dy / d * step; }
    }
  }
}
