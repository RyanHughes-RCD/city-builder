// Touch and mouse: one finger pans (or paints roads), two fingers pinch-zoom, taps select.
import { iso } from './render.js';
import { BY_ID } from './state.js';
import { IMG } from './sprites.js';
import { DECO_IMG, DEBRIS_IMG, placeSprite } from './decor.js';

const alphaCache = new Map();
function alphaAt(canvas, x, y) {
  let d = alphaCache.get(canvas);
  if (!d) { d = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height); alphaCache.set(canvas, d); }
  x = Math.floor(x); y = Math.floor(y);
  if (x < 0 || y < 0 || x >= d.width || y >= d.height) return 0;
  return d.data[(y * d.width + x) * 4 + 3];
}

export function setupInput(cv, g, r, ui) {
  const pts = new Map();
  let start = null, moved = false, pinch = null, painting = false, lastPaint = null;

  const pos = (e) => { const b = cv.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };

  cv.addEventListener('pointerdown', (e) => {
    cv.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, pos(e));
    if (pts.size === 1) {
      start = { p: pos(e), cam: { ...r.cam }, t: performance.now() };
      moved = false;
      painting = ui.mode === 'road' && (ui.roadPicked || ui.erase);
      lastPaint = null;
      if (painting) paint(pos(e));
    } else if (pts.size === 2) {
      painting = false;
      const [a, b] = [...pts.values()];
      pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), z: r.cam.z, mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], cam: { ...r.cam } };
      moved = true;
    }
  });

  cv.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, pos(e));
    if (pts.size === 2 && pinch) {
      const [a, b] = [...pts.values()];
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const z = Math.max(0.5, Math.min(6, pinch.z * d / pinch.d));
      // keep the world point under the pinch midpoint fixed
      const wx = (pinch.mid[0] - r.W / 2) / pinch.z + pinch.cam.x, wy = (pinch.mid[1] - r.H / 2) / pinch.z + pinch.cam.y;
      r.cam.z = z;
      r.cam.x = wx - (mid[0] - r.W / 2) / z; r.cam.y = wy - (mid[1] - r.H / 2) / z;
      r.clampCam();
      return;
    }
    if (pts.size !== 1 || !start) return;
    const p = pos(e);
    const dx = p[0] - start.p[0], dy = p[1] - start.p[1];
    if (Math.hypot(dx, dy) > 8) moved = true;
    if (painting) { paint(p); return; }
    if (moved) {
      r.cam.x = start.cam.x - dx / r.cam.z; r.cam.y = start.cam.y - dy / r.cam.z;
      r.clampCam();
    }
  });

  const end = (e) => {
    if (!pts.has(e.pointerId)) return;
    const p = pts.get(e.pointerId);
    pts.delete(e.pointerId);
    if (pts.size === 0) {
      if (!moved && start && !painting) tap(p);
      if (painting) { g.layoutChanged(); ui.refresh(); }
      start = null; pinch = null; painting = false;
    } else if (pts.size === 1) {
      const [q] = [...pts.values()];
      start = { p: q, cam: { ...r.cam } }; pinch = null; moved = true;
    }
  };
  cv.addEventListener('pointerup', end);
  cv.addEventListener('pointercancel', end);

  cv.addEventListener('wheel', (e) => {
    e.preventDefault();
    const p = pos(e);
    const wx = (p[0] - r.W / 2) / r.cam.z + r.cam.x, wy = (p[1] - r.H / 2) / r.cam.z + r.cam.y;
    r.cam.z = Math.max(0.5, Math.min(6, r.cam.z * (e.deltaY < 0 ? 1.15 : 1 / 1.15)));
    r.cam.x = wx - (p[0] - r.W / 2) / r.cam.z; r.cam.y = wy - (p[1] - r.H / 2) / r.cam.z;
    r.clampCam();
  }, { passive: false });

  function paint(p) {
    const [x, y] = r.screenToTile(p[0], p[1]);
    if (lastPaint) {
      // walk a 4-connected line from the last painted tile so fast drags leave no gaps
      let [cx, cy] = lastPaint;
      let guard = 0;
      while ((cx !== x || cy !== y) && guard++ < 64) {
        if (Math.abs(x - cx) >= Math.abs(y - cy)) cx += Math.sign(x - cx); else cy += Math.sign(y - cy);
        ui.paintAt(cx, cy);
      }
    } else ui.paintAt(x, y);
    lastPaint = [x, y];
  }

  function tap(p) {
    ui.lastTap = p;
    const [tx, ty] = r.screenToTile(p[0], p[1]);
    if (ui.mode === 'place') { g.moveGhost(tx, ty); return; }
    if (ui.mode === 'land') { ui.tapLand(tx, ty); return; }
    if (ui.mode === 'road') return;
    const o = pick(p);
    if (o) ui.select(o);
    else ui.closeSheet();
  }

  // pick the front-most object whose sprite pixel is under the finger
  function pick(p) {
    const [wx, wy] = r.screenToWorld(p[0], p[1]);
    const objs = [...g.s.objects].sort((a, b) => (b.x + b.w + b.y + b.h) - (a.x + a.w + a.y + a.h));
    for (const o of objs) {
      let canvas, x, y;
      let sc = 1;
      if (o.kind === 'b') { [x, y, , sc] = r.spritePos(o); canvas = IMG[o.type].img; }
      else if (o.kind === 'd') { const im = DECO_IMG[o.type]; const [cx, cy] = iso(o.x + o.w / 2, o.y + o.h / 2); [x, y] = placeSprite(im, cx, cy); sc = im.sc; canvas = im.img; }
      else { const im = DEBRIS_IMG[o.type]; const [cx, cy] = iso(o.x + o.w / 2, o.y + o.h / 2); [x, y] = placeSprite(im, cx, cy); sc = im.sc; canvas = im.img; }
      // a little slack for small fingers
      for (const [dx, dy] of [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]]) if (alphaAt(canvas, (wx - x + dx) / sc, (wy - y + dy) / sc) > 60) return o;
    }
    const [tx, ty] = r.screenToTile(p[0], p[1]);
    return g.s.objects.find((o) => tx >= o.x && ty >= o.y && tx < o.x + o.w && ty < o.y + o.h) || null;
  }
}
