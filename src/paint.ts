import { app } from './state';
import { clamp, T } from './world';
import { hash, fbm, valueNoise, EDGE, generated, outlines, DIRS4 } from './terrain';
import { POND } from './water';

// ---------- painting: flat brush strokes on cream paper ----------
// Every colour on the map comes from this list (19, the limit is 20). Neutral view is the same list in grey.
export const PALETTE = {
  h0: '#a84e2c', h1: '#e07b39', h2: '#f5a95c', k0: '#f8dfc4', // the girl's hair and face
  paper: '#f1e9d6', grain: '#e3d8be',
  g0: '#3f6b45', g1: '#648a46', g2: '#89a548', g3: '#a8bc55', g4: '#d2d16c',
  s0: '#585864', s1: '#817c7d', s2: '#b0a391', s3: '#e0cdaa',
  e0: '#815a46', e1: '#b5884e', e2: '#d4ae70',
  w0: '#c9972f', w1: '#e5bc4a', w2: '#f2d87c',
  // water in clear blue-teal, and a lily flower
  q0: '#4a7c85', q1: '#60979e', q2: '#88b7b3', q3: '#bfdccd', bloom: '#e3a79c',
  mark: '#c4553a'
};
export const greyed = hex => {
  const v = parseInt(hex.slice(1), 16), l = Math.round((v >> 16) * 0.3 + (v >> 8 & 255) * 0.59 + (v & 255) * 0.11);
  return '#' + (l * 0x010101).toString(16).padStart(6, '0');
};
export const ink = name => (name === 'paper' || name === 'grain' || app.world.tinted ? PALETTE[name] : greyed(PALETTE[name]));
export const num = name => parseInt(ink(name).slice(1), 16);
export const G = ['g0', 'g1', 'g2', 'g3', 'g4'], S = ['s0', 's1', 's2', 's3'];
export const pickFrom = (ramp, i) => ink(ramp[clamp(i, 0, ramp.length - 1)]);

// One stroke of one flat colour: a loaded body, then bristles that run dry at both ends
export function stroke(c, x, y, angle, len, wid, color, seed) {
  const r = n => hash(seed, n, 977), bend = (r(1) - 0.5) * wid * 0.5;
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.fillStyle = c.strokeStyle = color;
  c.beginPath();
  c.moveTo(-len * 0.42, -wid * 0.3);
  c.quadraticCurveTo(0, -wid * 0.52 + bend, len * 0.36, -wid * 0.3);
  c.lineTo(len * 0.4, wid * 0.26);
  c.quadraticCurveTo(0, wid * 0.52 + bend, -len * 0.42, wid * 0.3);
  c.fill();
  const n = clamp(Math.round(wid / 2.8), 2, 7);
  c.lineWidth = wid / n * 0.55;
  c.lineCap = 'round';
  c.beginPath();
  for (let i = 0; i < n; i++) {
    const v = (i / (n - 1) - 0.5) * wid * 0.86;
    c.moveTo(-len * (0.46 + r(i + 2) * 0.14), v);
    c.quadraticCurveTo(0, v + bend, len * (0.4 + r(i + 11) * 0.2), v + (r(i + 20) - 0.5) * 2);
  }
  c.stroke();
  c.restore();
}
export const trace = (c, pts) => { pts.forEach((q, i) => (i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y))); c.closePath(); };
export function fillShapes(c, loops, color, dx = 0, dy = 0) {
  c.fillStyle = color;
  c.beginPath();
  for (const l of loops) trace(c, dx || dy ? l.map(q => ({ x: q.x + dx, y: q.y + dy })) : l);
  c.fill('evenodd');
}
export function clipped(c, loops, paintInside) {
  c.save();
  c.beginPath();
  for (const l of loops) trace(c, l);
  c.clip('evenodd');
  paintInside();
  c.restore();
}

// Walk a closed outline (base and top share indices) in even steps
export function resample(base, top, step) {
  const out = [];
  let carry = 0, run = 0;
  base.forEach((a, i) => {
    const j = (i + 1) % base.length, b = base[j], len = Math.hypot(top[j].x - top[i].x, top[j].y - top[i].y);
    for (; carry < len; carry += step) {
      const t = carry / len, at = (p, q) => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
      out.push({ base: at(a, b), top: at(top[i], top[j]), s: run });
      run += step;
    }
    carry -= len;
  });
  out.forEach((q, i) => {
    const a = out[(i - 1 + out.length) % out.length].top, b = out[(i + 1) % out.length].top, len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    q.nx = (b.y - a.y) / len; q.ny = -(b.x - a.x) / len;
  });
  return out;
}

// Grass strokes are copied from a ready-made sheet: tracing thousands of outlines was the slow part
export const STAMP = { on: true, shapes: 8, len: 62, wid: 16, w: 84, h: 28, res: 1.5 };
const sheets = new Map(); // one sheet per grass colour, so five tinted and five grey at most
export function stampSheet(color) {
  let sheet = sheets.get(color);
  if (sheet) return sheet;
  sheet = document.createElement('canvas');
  sheet.width = STAMP.shapes * STAMP.w * STAMP.res;
  sheet.height = STAMP.h * STAMP.res;
  const c = sheet.getContext('2d');
  c.scale(STAMP.res, STAMP.res);
  for (let v = 0; v < STAMP.shapes; v++) stroke(c, (v + 0.5) * STAMP.w, STAMP.h / 2, 0, STAMP.len, STAMP.wid, color, v * 37 + 5);
  sheets.set(color, sheet);
  return sheet;
}
export function stampStroke(c, x, y, angle, len, color, seed) {
  const w = STAMP.w * len / STAMP.len, sw = STAMP.w * STAMP.res; // stretched along its length only
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.drawImage(stampSheet(color), seed % STAMP.shapes * sw, 0, sw, STAMP.h * STAMP.res, -w / 2, -STAMP.h / 2, w, STAMP.h);
  c.restore();
}

// Grass the way a painter blocks it in: big shadow and light strokes, no separate blades
export function grassField(c, x0, y0, x1, y1, tone, seed, keep?) {
  const light = (x, y) => { const n = fbm(x / 190, y / 120, seed + 5); return n < 0.43 ? -1 : n > 0.59 ? 1 : 0; };
  for (let row = 0, y = y0; y < y1; y += 13, row++) {
    for (let x = x0 + (row % 2) * 15, col = 0; x < x1; x += 30, col++) {
      const k = hash(col, row, seed), px = x + (k - 0.5) * 26, py = y + (hash(col, row, seed + 1) - 0.5) * 7;
      if (keep && !keep(px, py)) continue; // asked first: the noise below is the costly part
      const mass = light(px, py);
      if (!mass) continue;
      const angle = (valueNoise(px / 150, py / 150, seed + 9) - 0.5) * 0.5, len = 30 + hash(col, row, seed + 3) * 32, color = pickFrom(G, tone + mass);
      if (STAMP.on) stampStroke(c, px, py, angle, len, color, col * 131 + row);
      else stroke(c, px, py, angle, len, STAMP.wid, color, col * 131 + row); // the old way, kept for the speed test
    }
  }
}

// The grass edge, following the outline
export function paintRim(c, pts, seed) {
  const custom = app.world.tinted ? EDGE.color : greyed(EDGE.color);
  pts.forEach((q, i) => {
    const wide = EDGE.width + EDGE.swell * valueNoise(q.s / 22, 0.5, seed);
    const along = Math.atan2(q.nx, -q.ny), x = q.top.x, y = q.top.y;
    stroke(c, x, y, along, 17, wide, custom, i + seed);
  });
}

// Stone faces: block in rock masses, each made of flat planes (lit ledge, mid front, dark side), then crack and accent
export function paintWall(c, pts, seed, open?) {
  const n = pts.length, tall = q => q.base.y - q.top.y;
  const panels = [];
  pts.forEach((a, i) => {
    if (open && i === n - 1) return;
    let l = a, b = pts[(i + 1) % n];
    if (Math.max(tall(a), tall(b)) < 6) return;
    if (l.top.x > b.top.x) [l, b] = [b, l];
    panels.push([{ x: l.top.x - 0.7, y: l.top.y }, { x: b.top.x + 0.7, y: b.top.y }, { x: b.base.x + 0.7, y: b.base.y }, { x: l.base.x - 0.7, y: l.base.y }]);
  });
  if (!panels.length) return;
  // A point on the wall: s runs along it, v from the grass (0) to the foot (1)
  const step = pts[1] ? pts[1].s : 1, total = n * step;
  const at = (s, v) => {
    const f = open ? clamp(s / step, 0, n - 1) : ((s % total) + total) % total / step, i = Math.floor(f) % n, t = f - Math.floor(f);
    const a = pts[i], b = pts[(i + 1) % n], mix = (p, q) => p + (q - p) * t;
    const top = { x: mix(a.top.x, b.top.x), y: mix(a.top.y, b.top.y) };
    return { x: top.x + (mix(a.base.x, b.base.x) - top.x) * v, y: top.y + (mix(a.base.y, b.base.y) - top.y) * v, nx: a.nx, high: mix(tall(a), tall(b)) };
  };
  // Uneven widths; each boundary is a bent line shared by the two masses beside it, so nothing gaps or lines up
  const edges = [];
  for (let s = 0, k = 0; s < total; k++) {
    const j = m => (hash(seed, k, m) - 0.5) * 18;
    edges.push([[s + j(1), -0.1], [s + j(2), 0.35 + hash(seed, k, 3) * 0.3], [s + j(4), 1.1]]);
    s += 28 + hash(seed, k, 5) * 48;
  }
  edges.push(edges[0].map(([s, v]) => [s + total, v]));
  // Long plane sides are subdivided so they bend with the wall
  const shape = corners => corners.flatMap(([s0, v0], i) => {
    const [s1, v1] = corners[(i + 1) % corners.length], parts = Math.max(1, Math.ceil(Math.abs(s1 - s0) / 7));
    return Array.from({ length: parts }, (_, t) => at(s0 + (s1 - s0) * t / parts, v0 + (v1 - v0) * t / parts));
  });
  const plane = (corners, tone) => { c.fillStyle = pickFrom(S, tone); c.beginPath(); trace(c, shape(corners)); c.fill(); };
  // One dry pull of the brush across a plane, running from one wall point to another
  const pull = (from, to, wid, tone, id) => {
    const a = at(...(from as [any, any])), b = at(...(to as [any, any])), len = Math.hypot(b.x - a.x, b.y - a.y);
    if (a.high >= 10 && len > 3) stroke(c, (a.x + b.x) / 2, (a.y + b.y) / 2, Math.atan2(b.y - a.y, b.x - a.x), len, wid, pickFrom(S, tone), seed + id);
  };
  c.save();
  c.beginPath();
  for (const p of panels) trace(c, p);
  c.clip('nonzero');
  c.fillStyle = ink('s1');
  c.fill('nonzero');
  for (let k = 0; k < edges.length - 1; k++) {
    const [l0, l1, l2] = edges[k], [r0, r1, r2] = edges[k + 1], width = r0[0] - l0[0], r = m => hash(seed, k, m);
    // Walls turned to the upper left catch more light; the far side loses it
    const turn = Math.round(-at(l0[0] + width / 2, 0.5).nx * 0.8), low = r(6) < 0.28 ? 1 : 0;
    const vl = 0.36 + r(7) * 0.24, vr = 0.34 + r(8) * 0.28, split = 0.52 + r(9) * 0.26;
    const sTop = l0[0] + width * split, sFoot = sTop + (r(10) - 0.3) * 14, vs = vl + (vr - vl) * split;
    const front = 2 + turn - low, side = 1 + turn - low, ledge = 3 + turn - low;
    plane([l0, r0, r1, [sTop, vs], l1], ledge);
    plane([l1, [sTop, vs], [sFoot, 1.1], l2], front);
    plane([[sTop, vs], r1, r2, [sFoot, 1.1]], side);
    // Brush marks follow each plane: flat along the ledge, downhill on the faces
    pull([l0[0] + 3, vl * 0.6], [sTop, vs * 0.66], 5, ledge - 1, k * 17);
    pull([l1[0] + width * 0.18, vl + 0.1], [l2[0] + width * 0.28, 0.98], 6, front - 1, k * 17 + 1);
    pull([sTop + 5, vs + 0.06], [sFoot + 9, 0.92], 5, side - 1, k * 17 + 2);
    // Accents: light along the edge where the front turns away, shade under the ledge, a crack between masses
    pull([sTop - 1.5, vs + 0.04], [sFoot - 1.5, 0.82], 2.2, ledge, k * 17 + 3);
    if (r(11) < 0.6) pull([l1[0] + 2, l1[1] + 0.05], [sTop - 3, vs + 0.07], 2.5, side, k * 17 + 4);
    pull([l0[0], 0.05], l1, 2.6, 0, k * 17 + 5);
    if (r(12) < 0.7) pull(l1, [l2[0], 1], 2.6, 0, k * 17 + 6);
  }
  c.restore();
}

// A stairway: a dark riser then a lit tread, each a single pull of the brush
export function paintSteps(c, cx, y0, y1, seed) {
  const n = Math.max(3, Math.round((y1 - y0) / 9)), step = (y1 - y0) / n;
  stroke(c, cx, (y0 + y1) / 2, 1.57, y1 - y0 + 4, 24, ink('e0'), seed);
  for (let i = 0; i < n; i++) {
    const y = y0 + (i + 0.4) * step, wide = 17 + 6 * (i / n);
    stroke(c, cx, y, (hash(seed, i, 3) - 0.5) * 0.08, wide, step - 2.5, ink('e2'), seed * 7 + i);
    stroke(c, cx - 2, y - step * 0.2, 0, wide * 0.6, 1.8, ink('w2'), seed * 9 + i);
  }
}

// Trodden earth between two points
export function paintTrail(c, a, b, seed) {
  const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2, angle = Math.atan2(b.y - a.y, b.x - a.x), len = Math.hypot(b.x - a.x, b.y - a.y) || 8;
  stroke(c, x, y, angle, len + 14, 15, ink('e1'), seed);
  stroke(c, x + (hash(seed, 1, 5) - 0.5) * 6, y - 2, angle, len * 0.8, 4, ink('e2'), seed + 7);
  if (hash(seed, 2, 5) < 0.4) stroke(c, x + 3, y + 5, angle, 7, 2.5, ink('e0'), seed + 13);
}

// Corner cutting and averaging turn tile steps into flowing curves
export function flowing(pts) {
  for (let n = 0; n < 2; n++) pts = pts.flatMap((a, i) => {
    const b = pts[(i + 1) % pts.length];
    return [{ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 }, { x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 }];
  });
  for (let n = 0; n < 3; n++) pts = pts.map((q, i) => {
    let x = 0, y = 0;
    for (let d = -3; d <= 3; d++) { const p = pts[(i + d + pts.length) % pts.length]; x += p.x / 7; y += p.y / 7; }
    return { x, y };
  });
  return pts;
}
// Outline points as a wall: the top edge lifts wherever the outline faces the viewer
export function raise(base, seed, vary = 0) {
  const n = base.length, at = i => base[(i + n) % n];
  const lift = base.map((q, i) => {
    const a = at(i - 3), b = at(i + 3), ny = -(b.x - a.x) / (Math.hypot(b.x - a.x, b.y - a.y) || 1);
    const tall = (1 + vary / 100 * 0.6 * clamp((valueNoise(q.x / 200, q.y / 200, seed + 41) - 0.3) / 0.4, 0, 1)) * (1 + vary / 200); // cliffs grow, some hills more than others
    return T * 1.3 * (0.8 + 0.5 * valueNoise(q.x / 90, q.y / 90, seed + 31)) * tall * clamp(ny * 1.6, 0, 1);
  });
  const top = base.map((q, i) => {
    let up = 0;
    for (let d = -6; d <= 6; d++) up += lift[(i + d + n * 6) % n] / 13;
    return { x: q.x, y: q.y - up };
  });
  return { base, top };
}
// One terrace: cast shadow, underpainting, then the strokes
export function paintTier(c, shapes, tone, seed, inside?, detail?) {
  const bases = shapes.map(s => s.base), tops = shapes.map(s => s.top);
  fillShapes(c, bases, ink(G[1]), 9, 8);
  fillShapes(c, bases, ink('s1'));
  fillShapes(c, tops, pickFrom(G, tone));
  const xs = tops.flat().map(q => q.x), ys = tops.flat().map(q => q.y);
  const box = [xs.reduce((a, b) => Math.min(a, b)), ys.reduce((a, b) => Math.min(a, b)), xs.reduce((a, b) => Math.max(a, b)), ys.reduce((a, b) => Math.max(a, b))];
  clipped(c, tops, () => {
    grassField(c, ...(box as [any, any, any, any]), tone, seed, inside);
    if (detail) detail();
  });
  for (const s of shapes) {
    const pts = resample(s.base, s.top, 6.5);
    paintWall(c, pts, seed);
    paintRim(c, pts, seed);
  }
}

export function paintHills(c, item) {
  const { extra, stairs, dirt } = generated(item), w = item.w, h = item.d, seed = item.cfg.seed;
  const mid = i => ({ x: (i % w + 0.5) * T, y: (Math.floor(i / w) + 0.5) * T });
  // Each stretch on one level is resampled and rounded off; its two ends stay put, so stairs line up
  const runs = [];
  dirt.forEach((i, n) => {
    const last = runs[runs.length - 1];
    if (last && last.level === extra[i]) return last.pts.push(mid(i));
    if (last && extra[i] > last.level) last.pts.push(mid(i));
    runs.push({ level: extra[i], pts: [mid(i)] });
  });
  const smooth = pts => {
    const fine = pts.slice(1).flatMap((b, i) => [0, 1, 2, 3].map(t => ({ x: pts[i].x + (b.x - pts[i].x) * t / 4, y: pts[i].y + (b.y - pts[i].y) * t / 4 })));
    fine.push(pts[pts.length - 1]);
    const soft = fine.map((q, i) => {
      const r = Math.min(4, i, fine.length - 1 - i), part = fine.slice(i - r, i + r + 1);
      return { x: part.reduce((n, p) => n + p.x, 0) / part.length, y: part.reduce((n, p) => n + p.y, 0) / part.length };
    });
    return soft.filter((q, i) => i % 2 === 0 || i === soft.length - 1);
  };
  const trail = k => runs.forEach((run, n) => {
    if (run.level !== k || run.pts.length < 2) return;
    const pts = smooth(run.pts);
    for (let i = 1; i < pts.length; i++) paintTrail(c, pts[i - 1], pts[i], n * 97 + i);
  });
  trail(0);
  const tiers = Math.max(0, ...extra);
  for (let k = 1; k <= tiers; k++) {
    const loops = outlines(extra, w, h, k).map(l => flowing(l.map(q => ({ x: q.x * T, y: q.y * T }))));
    const shapes = loops.map(l => raise(l, seed, item.cfg['vary' + k]));
    // Strokes hidden under the next terrace are never painted
    const open = (px, py) => {
      const x = Math.floor(px / T), y = Math.floor(py / T);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (!(extra[(y + dy) * w + x + dx] > k)) return true;
      return false;
    };
    paintTier(c, shapes, k % 2 ? 2 : 3, seed + k, open, () => trail(k));
    for (const key of stairs) {
      const [x, y] = key.split(',').map(Number);
      if (extra[y * w + x] !== k || extra[(y + 1) * w + x] >= k) continue;
      const cx = (x + 0.5) * T, guess = (y + 1) * T;
      let foot = guess, rise = T, gap = T;
      for (const s of shapes) s.base.forEach((a, i) => {
        const j = (i + 1) % s.base.length, b = s.base[j];
        if ((a.x - cx) * (b.x - cx) > 0 || a.x === b.x) return;
        const t = (cx - a.x) / (b.x - a.x), yy = a.y + (b.y - a.y) * t;
        if (Math.abs(yy - guess) < gap) { gap = Math.abs(yy - guess); foot = yy; rise = yy - (s.top[i].y + (s.top[j].y - s.top[i].y) * t); }
      });
      paintSteps(c, cx, foot - rise - 3, foot + 6, seed + x * 31 + y);
    }
  }
}

// A hand-placed hill from an older save: the same terrace around an oval or a rounded box
export function paintMound(c, r, tier) {
  const rx = r.w * T / 2, ry = r.d * T / 2, pow = r.round ? 2.2 : 4;
  const base = Array.from({ length: 96 }, (_, i) => {
    const a = i / 96 * Math.PI * 2, x = Math.cos(a), y = Math.sin(a), wob = 1 + 0.022 * Math.sin(a * 5 + r.id);
    return { x: rx + Math.sign(x) * Math.abs(x) ** (2 / pow) * rx * wob, y: ry + Math.sign(y) * Math.abs(y) ** (2 / pow) * ry * wob };
  });
  const top = base.map(q => ({ x: q.x, y: q.y - (r.h || 1) * T * clamp((q.y - ry) / ry * 1.6 + 0.6, 0, 1) }));
  paintTier(c, [{ base, top }], 2 + tier % 2 + 1, r.id);
}

// Flat ground: an underpainted sheet with ragged, brushed edges and a stone lip at the front
export function paintLand(c, r, front, keep?) {
  const w = r.w * T, h = r.d * T, edge = [];
  const side = (ax, ay, bx, by, k) => {
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / 24));
    for (let i = 0; i < n; i++) {
      const t = i / n, j = i ? (hash(i, k, r.id) - 0.5) * 7 : 0;
      edge.push({ x: ax + (bx - ax) * t + (ay === by ? 0 : j), y: ay + (by - ay) * t + (ay === by ? j : 0) });
    }
  };
  side(0, 0, w, 0, 1); side(w, 0, w, h, 2); side(w, h, 0, h, 3); side(0, h, 0, 0, 4);
  fillShapes(c, [edge], ink('g2'));
  clipped(c, [edge], () => grassField(c, 0, 0, w, h, 2, 11, keep));
  resample(edge, edge, 14).forEach((q, i) => stroke(c, q.top.x, q.top.y, Math.atan2(q.nx, -q.ny), 24, 7, ink(i % 3 ? 'g1' : 'g2'), i));
  // The front lip is a low cliff: one open run of wall per unbroken stretch of front tiles
  const runs = [];
  for (const x of front) {
    const run = runs[runs.length - 1];
    if (run && run[1] === x) run[1] = x + 1; else runs.push([x, x + 1]);
  }
  for (const [a, b] of runs) {
    const n = Math.round((b - a) * T / 6.5) + 1, step = (b - a) * T / (n - 1);
    const pts = Array.from({ length: n }, (_, i) => {
      const px = a * T + i * step, top = { x: px, y: h - 27 + valueNoise(px / 40, 0.5, r.id) * 4 };
      return { top, base: { x: px, y: h + 7 }, s: i * step, nx: 0, ny: 1 };
    });
    c.fillStyle = ink('g1');
    c.fillRect(a * T + 9, h, (b - a) * T, 15);
    paintWall(c, pts, r.id + a, true);
    paintRim(c, pts, r.id + a);
  }
}

// Crops in furrows; only tiles the field can lie on are planted
export function paintField(c, f, open) {
  const [base, dark, light] = [['w1', 'w0', 'w2'], ['g3', 'g1', 'g4'], ['e1', 'e0', 'e2']][f.crop || 0];
  c.fillStyle = ink(base);
  for (const [x, y] of open) c.fillRect(x * T - 0.5, y * T - 0.5, T + 1, T + 1);
  const planted = new Set(open.map(String));
  for (const [x, y] of open) for (const [dx, dy] of DIRS4) {
    if (planted.has(String([x + dx, y + dy]))) continue;
    for (let i = 0; i < 2; i++) {
      const along = 8 + i * 16, out = (hash(x * 4 + dx, y * 4 + dy + i, 23) - 0.3) * 6;
      stroke(c, x * T + (dx ? 16 + dx * (16 + out) : along), y * T + (dy ? 16 + dy * (16 + out) : along), dx ? 1.57 : 0, 21, 7, ink(i ? base : dark), x * 41 + y * 7 + i);
    }
  }
  for (const [x, y] of open) for (let row = 0; row < 3; row++) {
    const k = hash(x * 3 + f.id, y * 3 + row, 21), px = x * T + 16 + (k - 0.5) * 8, py = y * T + 6 + row * 11;
    stroke(c, px, py, (k - 0.5) * 0.14, 36, 5, ink(dark), x * 97 + y * 11 + row);
    if (k < 0.55) stroke(c, px - 2, py - 4.5, (k - 0.3) * 0.2, 20, 2.5, ink(light), x * 89 + y * 13 + row);
  }
}

// Rocks: strokes wrap around the dome, lit from the upper left
export function paintRock(c, cx, cy, rx, ry, seed, shadow = 'g1') {
  const pts = Array.from({ length: 11 }, (_, i) => {
    const a = i / 11 * Math.PI * 2, wob = 0.86 + hash(seed, i, 4) * 0.24, y = Math.sin(a);
    return { x: cx + Math.cos(a) * rx * wob, y: cy + y * ry * wob * (y > 0 ? 0.65 : 1) };
  });
  if (shadow) fillShapes(c, [pts], shadow === 'silt' ? (app.world.tinted ? POND.silt : greyed(POND.silt)) : ink(shadow), 9, 7);
  fillShapes(c, [pts], ink('s1'));
  clipped(c, [pts], () => {
    for (let row = -3, i = 0; row <= 3; row++) for (let col = -3; col <= 3; col++, i++) {
      const u = col / 3 + (hash(seed, i, 6) - 0.5) * 0.2, v = row / 3, tone = Math.round(1.6 - u * 0.9 - v * 1.3 + (hash(seed, i, 7) - 0.5));
      stroke(c, cx + u * rx, cy + v * ry * 0.85, u * 0.9, rx * 0.55, Math.max(6, ry * 0.34), pickFrom(S, tone), seed + i);
    }
    stroke(c, cx - rx * 0.3, cy - ry * 0.62, -0.25, rx * 0.6, 4, ink('s3'), seed + 99);
    stroke(c, cx + rx * 0.15, cy - ry * 0.05, 1.2, ry * 0.8, 2.5, ink('s0'), seed + 98);
  });
}
export function paintBoulder(c, b) {
  const w = b.w * T, h = b.d * T;
  paintRock(c, w * 0.42, h * 0.52, w * 0.4, h * 0.45, b.id * 13);
  paintRock(c, w * 0.78, h * 0.7, w * 0.2, h * 0.26, b.id * 13 + 5);
}
