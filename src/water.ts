import { shaderWater, shadedChunk, flowShaded } from './shader';
import { T, clamp, shown, covers } from './world';
import { fbm, hash, valueNoise, generated } from './terrain';
import { paintRock, stroke, ink, greyed, paintBoulder } from './paint';
import { app } from './state';
import { groves } from './sky';
import { piece } from './pieces';

// ---------- ponds: a smooth reflective sheet of colour, with mud and stones painted round and under it ----------
export const POND = {
  deep: '#2c5b5c', mud: '#566142', pale: '#93b99a', silt: '#5e4c3a', floor: '#8f8b60', // over deep water, over mud, over stones
  mirror: 0.42, ripple: 1.6, fps: 15
};

export function pondShape(it, tiles) {
  const seed = it.id * 13, w = it.w * T, h = it.d * T, open = new Set(tiles.map(p => p.x + ',' + p.y));
  // How far out from the middle: under 1 is water. Noise makes every pond its own shape
  const inside = (x, y) => open.has(Math.floor(x / T) + ',' + Math.floor(y / T));
  // 0 in open ground, 1 right against a tile that can't hold water
  const crowd = (x, y) => {
    const X = Math.floor(x / T), Y = Math.floor(y / T);
    let near = 26;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (open.has((X + dx) + ',' + (Y + dy))) continue;
      const l = (X + dx) * T, t = (Y + dy) * T;
      near = Math.min(near, Math.hypot(Math.max(l - x, 0, x - l - T), Math.max(t - y, 0, y - t - T)));
    }
    return 1 - near / 26;
  };
  const reach = (x, y) => Math.hypot((x - w / 2) / (w * 0.44), (y - h / 2) / (h * 0.42)) + (fbm(x / 38, y / 38, seed + 200) - 0.5) * 0.7 + crowd(x, y) ** 2 * 1.1;
  const muddy = (x, y) => clamp((fbm(x / 52, y / 52, seed + 201) - 0.42) * 7, 0, 1);
  const rim = a => { // where the bank is, going out from the middle at angle a
    let k = 0.3;
    for (; k < 1.8; k += 0.02) { const x = w / 2 + Math.cos(a) * w * 0.43 * k, y = h / 2 + Math.sin(a) * h * 0.41 * k; if (reach(x, y) >= 1 || !inside(x, y)) break; }
    return { x: w / 2 + Math.cos(a) * w * 0.43 * k, y: h / 2 + Math.sin(a) * h * 0.41 * k };
  };
  return { seed, w, h, reach, inside };
}

// ---------- one water system: every pond spills streams that find their own way down and cut through the ledges ----------
export const WATER = {
  cell: 2, chunk: 256, streams: 0, fps: 12,
  res: 2, gutter: 2, // the still layers are painted at twice the size, with a margin borrowed from next door
  // golden shallows: the bed from the grass down: [from this depth on the shelf, colour, how solid]
  mud: [[0, '#b9a345', 0.85], [0.2, '#f0d27c', 1], [0.6, '#ddb660', 1], [1.15, '#b99a58', 1], [1.9, '#8d8a5c', 1]],
  // the water by depth past the shelf lip in px: [from here on, colour, how much it hides]
  tint: [[-12, '#efd878', 0.14], [-5, '#c8d27c', 0.36], [2, '#86c9a0', 0.62], [9, '#58b4a8', 0.8], [22, '#3f97a0', 0.9]],
  light: '#fff1b8', // the glints riding the current
  foam: '#fff6cf'
};

// The way from a pond down to the open land, one tile at a time. Water never climbs
export function streamPaths(it, at, bare, stairTrail) {
  const count = Math.min(1, it.streams === undefined ? WATER.streams : it.streams);
  if (!count) return [];
  const sx = it.x + (it.w >> 1), sz = it.z + (it.d >> 1), top = at(sx, sz), seed = it.id * 13;
  if (!top) return [];
  const key = (x, z) => x + ',' + z, used = new Set(), paths = [];
  // Where each stream is heading: out along its own bearing to the far side of the land
  const goals = [];
  for (let n = 0; n < 8; n++) { // several bearings, the first that works becomes the river
    const a = (n + 0.15 + hash(n, 1, seed + 300) * 0.7) / 8 * Math.PI * 2 + hash(seed, 2, 301) * 6.28;
    let last = null;
    for (let d = 2; d < 80; d++) {
      const x = Math.round(sx + Math.cos(a) * d), z = Math.round(sz + Math.sin(a) * d);
      if (!at(x, z)) break;
      if (!bare.has(key(x, z)) && at(Math.round(x + Math.cos(a) * 2), Math.round(z + Math.sin(a) * 2))) last = { x, z, d };
    }
    if (last && last.d > Math.max(it.w, it.d) / 2 + 2) goals.push(last);
  }
  goals.sort((a, b) => b.d - a.d); // the longest run makes the best river
  for (const goal of goals) {
    if (paths.length >= count) break;
    const start = key(sx, sz), cost = new Map([[start, 0]]), from = new Map(), heap = [[0, sx, sz]];
    const push = e => { let i = heap.push(e) - 1; while (i && heap[(i - 1) >> 1][0] > e[0]) { heap[i] = heap[(i - 1) >> 1]; i = (i - 1) >> 1; } heap[i] = e; };
    const pop = () => {
      const first = heap[0], last = heap.pop();
      if (heap.length) {
        let i = 0;
        for (;;) {
          let c = 2 * i + 1;
          if (c >= heap.length) break;
          if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
          if (heap[c][0] >= last[0]) break;
          heap[i] = heap[c]; i = c;
        }
        heap[i] = last;
      }
      return first;
    };
    while (heap.length) {
      const [c, x, z] = pop(), here = key(x, z);
      if (x === goal.x && z === goal.z) break;
      if (c > cost.get(here)) continue;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, nz = z + dz, k = at(nx, nz), there = key(nx, nz);
        if ((!dx && !dz) || !k || k > at(x, z) || bare.has(there)) continue;
        // noise bends the course; stairs and trails are crossed only if there is no other way
        const wander = 7 * valueNoise(nx / 3.2, nz / 3.2, seed + 302) ** 2;
        const next = c + Math.hypot(dx, dz) * (1 + wander + (stairTrail.stair(nx, nz) ? 14 : 0) + (stairTrail.trail(nx, nz) ? 2 : 0) + (used.has(there) ? 4 : 0));
        if (next < (cost.has(there) ? cost.get(there) : Infinity)) { cost.set(there, next); from.set(there, here); push([next, nx, nz]); }
      }
    }
    if (!from.has(key(goal.x, goal.z))) continue;
    const path = [];
    for (let k = key(goal.x, goal.z); k; k = from.get(k)) { const [x, z] = k.split(',').map(Number); path.unshift({ x, z }); }
    for (const p of path.slice(4)) used.add(key(p.x, p.z));
    paths.push(path);
  }
  return paths;
}

// A path of tiles as a flowing line: rounded off, swaying, wider at bends and where it has cut a ledge
export function streamLine(path, at, seed, mouth?) { // mouth: the point on another river this one ends at
  let way = path.map(p => ({ x: (p.x + 0.5) * T, y: (p.z + 0.5) * T }));
  if (mouth) way[way.length - 1] = mouth;
  for (let pass = 0; pass < 3; pass++) way = way.map((p, i) => (i && i < way.length - 1 ? { x: (way[i - 1].x + p.x * 2 + way[i + 1].x) / 4, y: (way[i - 1].y + p.y * 2 + way[i + 1].y) / 4 } : p));
  const pts = [];
  for (let i = 0; i < way.length - 1; i++) {
    const at4 = k => way[clamp(k, 0, way.length - 1)], a = at4(i - 1), b = at4(i), c = at4(i + 1), d = at4(i + 2);
    const steps = Math.max(1, Math.round(Math.hypot(c.x - b.x, c.y - b.y) / 3));
    for (let n = 0; n < steps; n++) {
      const t = n / steps, bend = q => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t);
      pts.push({ x: bend('x'), y: bend('y') });
    }
  }
  if (pts.length < 8) return null;
  let s = 0;
  pts.forEach((p, i) => { if (i) s += Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y); p.s = s; });
  const normal = i => { const a = pts[Math.max(0, i - 3)], b = pts[Math.min(pts.length - 1, i + 3)], len = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { x: -(b.y - a.y) / len, y: (b.x - a.x) / len }; };
  const sway = pts.map(p => clamp(Math.min(p.s, s - p.s) / 50, 0, 1) * (Math.sin(p.s / 31 + seed) * 6 + (valueNoise(p.s / 46, 0.5, seed + 303) - 0.5) * 18));
  const nrm = pts.map((_, i) => normal(i));
  pts.forEach((p, i) => { p.x += nrm[i].x * sway[i]; p.y += nrm[i].y * sway[i]; });
  // Ledges crossed, and how hard the course turns
  const level = p => at(Math.floor(p.x / T), Math.floor(p.y / T));
  const cuts = [];
  for (let i = 1; i < pts.length; i++) if (level(pts[i]) && level(pts[i - 1]) && level(pts[i]) !== level(pts[i - 1]) && !cuts.some(c => Math.abs(c.s - pts[i].s) < 24)) cuts.push(pts[i]);
  pts.forEach((p, i) => {
    const a = pts[Math.max(0, i - 8)], b = pts[Math.min(pts.length - 1, i + 8)];
    const turn = Math.atan2((p.x - a.x) * (b.y - p.y) - (p.y - a.y) * (b.x - p.x), (p.x - a.x) * (b.x - p.x) + (p.y - a.y) * (b.y - p.y));
    p.turn = turn;
    let half = 8 + 5 * valueNoise(p.s / 40, 1.5, seed + 304) + Math.min(6, Math.abs(turn) * 6);
    for (const c of cuts) half += 6 * Math.exp(-(((p.s - c.s) / 22) ** 2));
    p.ease = mouth ? 1 : 0.3 + 0.7 * clamp((s - p.s) / 110, 0, 1); // thins away into the land, unless it joins a river
    p.half = half * p.ease;
  });
  const n2 = pts.map((_, i) => normal(i));
  pts.forEach((p, i) => { p.nx = n2[i].x; p.ny = n2[i].y; });
  return { pts, cuts, length: s };
}

// A river's route is kept until a tile it looked at changes: finding it again on every edit froze big maps
const routes = new Map();
export function keptPaths(it, at, bare, ways) {
  const sig = [it.x, it.z, it.w, it.d, it.streams].join();
  const code = (x, z) => at(x, z) * 8 + (bare.has(x + ',' + z) ? 4 : 0) + (ways.stair(x, z) ? 2 : 0) + (ways.trail(x, z) ? 1 : 0);
  const old = routes.get(it.id);
  if (old && old.sig === sig && old.seen.every(([x, z, was]) => code(x, z) === was)) return old.paths;
  const seen = new Map(); // every tile the search asks about, it asks the height of first
  const paths = streamPaths(it, (x, z) => {
    const k = x * 65536 + z;
    if (!seen.has(k)) seen.set(k, [x, z, code(x, z)]);
    return at(x, z);
  }, bare, ways);
  routes.set(it.id, { sig, seen: [...seen.values()], paths });
  return paths;
}

const JOIN_TILES = 3; // a river this close to running water flows into it

// Oldest pond first, so it keeps its course; a later river that comes close joins it and stops there
export function joinedStreams(pools, at, bare, ways) {
  const running = new Map(), lines = [];
  const here = new Set(pools.map(p => p.it.id));
  for (const id of routes.keys()) if (!here.has(id)) routes.delete(id); // one route per pond there is
  const near = p => {
    let best = null, far = Infinity;
    for (let dz = -JOIN_TILES; dz <= JOIN_TILES; dz++) for (let dx = -JOIN_TILES; dx <= JOIN_TILES; dx++) {
      const q = running.get((p.x + dx) + ',' + (p.z + dz)), d = Math.hypot(dx, dz);
      if (q && d < far && at(p.x + dx, p.z + dz) <= at(p.x, p.z)) { best = q; far = d; } // water never climbs
    }
    return best;
  };
  for (const { it } of [...pools].sort((a, b) => a.it.id - b.it.id)) keptPaths(it, at, bare, ways).forEach((path, n) => {
    let mouth = null;
    const end = path.findIndex((p, i) => i > 4 && (mouth = near(p))); // not right at its own spring
    const line = streamLine(end < 0 ? path : path.slice(0, end + 1), at, it.id * 13 + n * 7, mouth);
    if (!line) return;
    lines.push(line);
    for (const p of line.pts) {
      const k = Math.floor(p.x / T) + ',' + Math.floor(p.y / T);
      if (!running.has(k)) running.set(k, { x: p.x, y: p.y });
    }
  });
  return lines;
}

// Squares of the field from the last call, by what they were worked out from
let fieldMemo = new Map();

// Which ponds and stream points reach into each square
function reaching(pools, lines) {
  const cell = WATER.cell, size = WATER.chunk / cell, squares = new Map();
  const add = (x0, y0, x1, y1, item) => {
    for (let cy = Math.floor(Math.floor(y0 / cell) / size); cy <= Math.floor(Math.floor(y1 / cell) / size); cy++)
      for (let cx = Math.floor(Math.floor(x0 / cell) / size); cx <= Math.floor(Math.floor(x1 / cell) / size); cx++) {
        const id = cx + ',' + cy;
        (squares.get(id) || squares.set(id, { cx, cy, items: [] }).get(id)).items.push(item);
      }
  };
  let order = 0;
  for (const pool of pools) {
    const { it, shape, key } = pool, x = it.x * T, y = it.z * T;
    add(x - 16, y - 16, x + shape.w + 16, y + shape.h + 16, { pool, order: order++, sig: [it.id, it.x, it.z, key] });
  }
  for (const line of lines) for (const p of line.pts) add(p.x - p.half - 36, p.y - p.half - 36, p.x + p.half + 36, p.y + p.half + 36,
    { p, order: order++, sig: [p.x, p.y, p.s, p.half, p.ease, p.turn, p.nx, p.ny] });
  return squares;
}

// One square of the field. `first` remembers which item wet it first, and where: the dressing depends on that order
function fieldSquare(cx, cy, items) {
  const cell = WATER.cell, size = WATER.chunk / cell, i0 = cx * size, j0 = cy * size, i1 = i0 + size - 1, j1 = j0 + size - 1;
  let square = null, first = null;
  const put = (k, i, j, d, u, v, f) => {
    if (!square) {
      square = { cx, cy, d: new Float32Array(size * size).fill(-99), f: new Float32Array(size * size).fill(14), u: new Float32Array(size * size), v: new Float32Array(size * size) };
      first = [k, j, i];
    }
    const at = (j - j0) * size + i - i0;
    if (d > square.d[at]) { square.d[at] = d; square.u[at] = u; square.v[at] = v; square.f[at] = f; }
  };
  // Both depend only on the spot, and many points of a stream reach the same one: worked out once each
  const rag = new Float64Array(size * size).fill(NaN), wide = new Float64Array(size * size);
  const noiseAt = (i, j) => {
    const at = (j - j0) * size + i - i0;
    if (Number.isNaN(rag[at])) {
      rag[at] = (fbm(i * cell / 17, j * cell / 17, 311) - 0.5) * 9;
      wide[at] = valueNoise(i * cell / 33, j * cell / 33, 370) * 7;
    }
    return at;
  };
  items.forEach(({ pool, p }, k) => {
    if (pool) {
      const { it, shape } = pool, ox = it.x * T, oy = it.z * T, scale = Math.min(shape.w, shape.h) * 0.43;
      for (let j = Math.max(j0, Math.floor((oy - 16) / cell)); j <= Math.min(j1, (oy + shape.h + 16) / cell); j++)
        for (let i = Math.max(i0, Math.floor((ox - 16) / cell)); i <= Math.min(i1, (ox + shape.w + 16) / cell); i++) {
          const x = i * cell, y = j * cell;
          if (!shape.inside(x - ox, y - oy)) continue;
          const shelf = 13 + valueNoise(x / 33, y / 33, 370) * 9, d = (1 - shape.reach(x - ox, y - oy)) * scale + shelf * 0.45;
          if (d > -10) put(k, i, j, d, x, y, shelf);
        }
      return;
    }
    const far = p.half + 36;
    for (let j = Math.max(j0, Math.ceil((p.y - far) / cell)); j <= j1 && j * cell <= p.y + far; j++)
      for (let i = Math.max(i0, Math.ceil((p.x - far) / cell)); i <= i1 && i * cell <= p.x + far; i++) {
        const dx = i * cell - p.x, dy = j * cell - p.y, across = dx * p.nx + dy * p.ny;
        const n = noiseAt(i, j);
        // slow water on the inside of a bend lays down a wider shelf; a cut through a ledge stays steep
        const shelf = (9 + wide[n] + (across * p.turn > 0 ? Math.min(1, Math.abs(p.turn)) * 9 : 0)) * p.ease;
        const d = p.half + shelf - Math.hypot(dx, dy) + rag[n] * 0.7;
        if (d > -10) put(k, i, j, d, p.s + dx * p.ny - dy * p.nx, across, shelf);
      }
  });
  return { square, first };
}

// How far in from the bank every point of the water is, with the distance run along the current there.
// Only squares whose ponds or streams changed are worked out again
export function waterField(pools, lines) {
  const cell = WATER.cell, size = WATER.chunk / cell, memo = new Map(), made = [];
  for (const [id, { cx, cy, items }] of reaching(pools, lines)) {
    const sig = items.map(i => i.sig.join()).join(';'), old = fieldMemo.get(id);
    const kept = old && old.sig === sig ? old : { sig, ...fieldSquare(cx, cy, items) };
    memo.set(id, kept);
    if (kept.square) made.push({ id, square: kept.square, order: items[kept.first[0]].order, j: kept.first[1], i: kept.first[2] });
  }
  fieldMemo = memo; // holds only the squares of the water there is now
  made.sort((a, b) => a.order - b.order || a.j - b.j || a.i - b.i);
  const chunks = new Map(made.map(m => [m.id, m.square]));
  const sample = (x, y) => {
    const i = Math.floor(x / cell), j = Math.floor(y / cell), c = chunks.get(Math.floor(i / size) + ',' + Math.floor(j / size));
    return c ? c.d[((j % size + size) % size) * size + ((i % size + size) % size)] : -99;
  };
  const flat = (x, y) => {
    const i = Math.floor(x / cell), j = Math.floor(y / cell), c = chunks.get(Math.floor(i / size) + ',' + Math.floor(j / size));
    return c ? c.f[((j % size + size) % size) * size + ((i % size + size) % size)] : 14;
  };
  return { chunks, sample, flat };
}

// A boulder like the big ones, shrunk to stream size
export function smallBoulder(c, x, y, r, seed, shadow?) {
  c.save();
  c.translate(x, y);
  c.scale(r / 30, r / 30);
  paintRock(c, 0, 0, 34, 27, seed, shadow);
  c.restore();
}

// Boulders in a few clumps along the bank, bigger stones on the bed, and grass where no earth is torn up
export function waterDressing(field, lines, at) {
  const { sample } = field, sunk = [], dry = [], scars = [], tufts = [], clumps = [];
  const span = WATER.chunk, land = s => at(Math.floor(s.x / T), Math.floor(s.y / T)) > 0;
  // A clump: one boulder on the bank with a smaller one or two leaning on it
  const clump = (x, y, big, seed) => {
    if (clumps.some(q => Math.hypot(q.x - x, q.y - y) < 56) || !land({ x, y })) return;
    clumps.push({ x, y });
    dry.push({ x, y, r: big, seed });
    const side = hash(seed, 1, 350) < 0.5 ? -1 : 1;
    dry.push({ x: x + side * big * 1.05, y: y + big * 0.4, r: big * 0.55, seed: seed + 1 });
    if (hash(seed, 2, 350) < 0.4) dry.push({ x: x - side * big * 0.9, y: y + big * 0.5, r: big * 0.42, seed: seed + 2 });
  };
  // Ledges cut through and hard bends come first: the soil is gone there and the rock stands bare
  lines.forEach((line, n) => {
    for (const cut of line.cuts) {
            [-1, 1].forEach(side => clump(cut.x + cut.nx * side * (cut.half + 11), cut.y + cut.ny * side * (cut.half + 11), 13 + hash(n, side + 2, 351) * 5, n * 900 + Math.round(cut.s) * 2 + side));
    }
    line.pts.forEach((p, i) => {
      if (i % 9 || Math.abs(p.turn) < 0.6 || p.half < 9) return;
      const side = p.turn > 0 ? -1 : 1, x = p.x + p.nx * side * (p.half + 10), y = p.y + p.ny * side * (p.half + 10);
      clump(x, y, 11 + hash(n, i, 352) * 6, n * 700 + i);
    });
  });
  for (const c of field.chunks.values()) {
    const x0 = c.cx * span, y0 = c.cy * span;
    for (let gy = 0; gy < span; gy += 9) for (let gx = 0; gx < span; gx += 9) {
      const i = x0 + gx, j = y0 + gy, r = n => hash(i, j, 320 + n), x = i + (r(1) - 0.5) * 7, y = j + (r(2) - 0.5) * 7, d = sample(x, y);
      if (Math.abs(d + 2) > 4) continue;
      if (r(3) < 0.09) clump(x, y, 8 + r(4) * 9, i * 7 + j);
      else if (r(5) < 0.3) tufts.push({ x, y: y - 1, seed: i * 5 + j });
    }
    for (let gy = 0; gy < span; gy += 21) for (let gx = 0; gx < span; gx += 21) {
      const i = x0 + gx, j = y0 + gy, r = n => hash(i, j, 360 + n), x = i + (r(1) - 0.5) * 14, y = j + (r(2) - 0.5) * 14, d = sample(x, y);
      const down = d / field.flat(x, y);
      if (down < 0.3 || d > 44 || r(3) > 0.45) continue;
      sunk.push({ x, y, r: Math.min(d * 0.6 + 2, 5 + r(4) * 7), seed: i * 3 + j, hue: down < 1.1 ? (r(5) < 0.6 ? 'e2' : 'e1') : r(5) < 0.55 ? 'g2' : 's2' });
    }
  }
  for (const d of dry) d.wet = sample(d.x + 3, d.y + 3) > 4;
  const silt = [];
  for (const c of field.chunks.values()) for (let gy = 0; gy < span; gy += 17) for (let gx = 0; gx < span; gx += 17) {
    const i = c.cx * span + gx, j = c.cy * span + gy, r = n => hash(i, j, 390 + n), x = i + (r(1) - 0.5) * 12, y = j + (r(2) - 0.5) * 12, d = sample(x, y);
    if (d < 3 || d > 30 || r(3) > 0.55) continue;
    // lie along the bank: at right angles to the way the depth changes
    const angle = Math.atan2(sample(x + 6, y) - sample(x - 6, y), -(sample(x, y + 6) - sample(x, y - 6)));
    const shallow = d < field.flat(x, y) * 0.8;
    silt.push({ x, y, angle, len: 13 + r(4) * 13, wid: 3.5 + r(5) * 3, tone: shallow ? (r(6) < 0.55 ? 'e2' : 'e1') : r(6) < 0.6 ? 'e0' : 'g1', seed: i * 5 + j });
  }
  return { silt, sunk: sunk.filter(land), dry: dry.sort((a, b) => a.y - b.y), scars, tufts: tufts.filter(q => land(q) && !dry.some(d => Math.hypot(d.x - q.x, d.y - q.y) < d.r)) };
}

export function bedStone(c, s) {
  smallBoulder(c, s.x, s.y, s.r, s.seed, 'silt');
  if (s.hue) { c.save(); c.globalAlpha = 0.58; stroke(c, s.x, s.y, -0.15, s.r * 1.7, s.r, ink(s.hue), s.seed + 7); c.restore(); }
}

// Which band a pixel falls in. Band borders are dragged along the current, like a dry brush
export function bandPaint(part, ox, oy, data, wide, bands, depth) {
  const { res, gutter } = WATER, rgb = hex => [1, 3, 5].map(n => parseInt(hex.slice(n, n + 2), 16));
  const list = bands.map(([from, hex, a]) => [from, rgb(app.world.tinted ? hex : greyed(hex)), a * 255]);
  const { grid } = part, G = grid.size;
  for (let j = 0; j < wide; j++) for (let i = 0; i < wide; i++) {
    const x = (i + 0.5) / res - gutter, y = (j + 0.5) / res - gutter;
    const gx = x / WATER.cell + 2, gy = y / WATER.cell + 2, cx = gx | 0, cy = gy | 0, fx = gx - cx, fy = gy - cy, k = cy * G + cx;
    const D = grid.d;
    if (D[k] < -9 && D[k + 1] < -9 && D[k + G] < -9 && D[k + G + 1] < -9) continue;
    const d = (D[k] * (1 - fx) + D[k + 1] * fx) * (1 - fy) + (D[k + G] * (1 - fx) + D[k + G + 1] * fx) * fy;
    const u = grid.u[k] + (grid.u[k + 1] - grid.u[k]) * fx, v = grid.v[k] + (grid.v[k + G] - grid.v[k]) * fy;
    const drag = (valueNoise(u / 17, v / 2.8, 380) - 0.5) * 5 + (valueNoise(u / 6, v / 2.2, 381) - 0.5) * 1.5;
    const at = depth(d, grid.f[k], drag, ox + x, oy + y);
    let n = list.length - 1;
    while (n >= 0 && at < list[n][0]) n--;
    if (n < 0) continue;
    const [, col, a] = list[n], p = (j * wide + i) * 4;
    data[p] = col[0]; data[p + 1] = col[1]; data[p + 2] = col[2]; data[p + 3] = a;
  }
}

// A painted tile that meets its neighbours without a hairline: it holds a margin of theirs, and shows only its own square
export function waterTile(ox, oy, depth, paint) {
  const { res, gutter, chunk } = WATER, wide = (chunk + gutter * 2) * res, name = 'wet' + app.paintCount++;
  const tex = app.scene.textures.createCanvas(name, wide, wide);
  paint(tex.context, wide);
  tex.refresh();
  const img = app.scene.add.image(ox - gutter, oy - gutter, name).setOrigin(0).setScale(1 / res).setDepth(depth).setCrop(gutter * res, gutter * res, chunk * res, chunk * res);
  return { name, img, canvas: tex };
}

// The bed: damp ground, then mud darkening as the shelf drops, with a few broad strokes of silt and sand on it
export function paintWaterBed(c, wide, part, ox, oy) {
  const { res, gutter } = WATER, data = c.createImageData(wide, wide);
  bandPaint(part, ox, oy, data.data, wide, WATER.mud, (d, f, drag, x, y) => (d < 0.5 ? (d + drag * 0.7) / Math.max(6, f) - 0.01 : (d + drag) / Math.max(6, f) + (fbm(x / 24, y / 24, 315) - 0.5) * 0.8));
  c.putImageData(data, 0, 0);
  c.save();
  c.scale(res, res);
  c.translate(gutter, gutter);
  c.globalCompositeOperation = 'source-atop'; // strokes stay on the bed
  for (const s of part.silt) stroke(c, s.x - ox, s.y - oy, s.angle, s.len, s.wid, ink(s.tone), s.seed);
  c.restore();
}

export function paintWaterTint(c, wide, part, ox, oy) {
  const data = c.createImageData(wide, wide);
  bandPaint(part, ox, oy, data.data, wide, WATER.tint, (d, f, drag, x, y) => (d < 4 ? -99 : d - f + drag + (fbm(x / 26, y / 17, 316) - 0.5) * 9));
  c.putImageData(data, 0, 0);
}

// Bed stones have their own layer above every floor, so a neighbouring chunk can't slice them
export function paintWaterStones(c, part, ox, oy) {
  for (const s of part.sunk) bedStone(c, { ...s, x: s.x - ox, y: s.y - oy });
}

export function paintWaterBank(c, part, ox, oy) {
  for (const s of part.tufts) for (let b = 0; b < 4; b++) {
    const lean = (b - 1.5) * 0.26 + (hash(s.seed, b, 341) - 0.5) * 0.2, len = 7 + hash(s.seed, b, 342) * 8;
    stroke(c, s.x - ox + (b - 1.5) * 2.5 + Math.sin(lean) * len / 2, s.y - oy - Math.cos(lean) * len / 2, lean - 1.5708, len, 3, ink(b % 2 ? 'g2' : 'g1'), s.seed + b);
  }
  for (const s of part.dry) smallBoulder(c, s.x - ox, s.y - oy, s.r, s.seed, s.wet ? 'silt' : 'g1');
}

// A repeating patch of light, long in the direction of flow
export let ripples = null;
export function rippleTile() {
  if (ripples) return ripples;
  ripples = new Uint8Array(128 * 128);
  const wrap = (x, y, sx, sy, seed) => { // noise that repeats every 128
    const tx = x / 128, ty = y / 128, n = (a, b) => valueNoise(a / sx, b / sy, seed);
    return n(x, y) * (1 - tx) * (1 - ty) + n(x - 128, y) * tx * (1 - ty) + n(x, y - 128) * (1 - tx) * ty + n(x - 128, y - 128) * tx * ty;
  };
  for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) ripples[y * 128 + x] = 255 * clamp((wrap(x, y, 17, 4.5, 317) * 0.65 + wrap(x, y, 8, 3, 318) * 0.35 - 0.57) * 5, 0, 1);
  return ripples;
}

export function waterSheet(part, ox, oy) {
  const span = WATER.chunk, W = span + 2, name = 'sheet' + app.paintCount++, names = [name, name + 'mask', name + 'light', name + 'mirror'];
  const [live, mask, sheen, mirror] = names.map((n, i) => app.scene.textures.createCanvas(n, i === 3 ? W + 16 : W, W));
  // the mask is the water's own shape, and each wet pixel remembers its place along the current
  const shape = mask.context.createImageData(W, W), wet = [];
  const { grid } = part, G = grid.size;
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
    const k = (((j - 0.5) / WATER.cell + 2) | 0) * G + (((i - 0.5) / WATER.cell + 2) | 0), d = grid.d[k] - grid.f[k];
    if (d < -11 || grid.d[k] < 4) continue;
    const p = j * W + i;
    shape.data[p * 4 + 3] = 255 * clamp((d + 13) / 14, 0.25, 1);
    wet.push(p, Math.round(grid.u[k]), Math.round(grid.v[k]));
  }
  mask.context.putImageData(shape, 0, 0);
  const glow = sheen.context.createImageData(W, W), sky = shadeOf(WATER.light);
  for (let k = 0; k < wet.length; k += 3) for (let q = 0; q < 3; q++) glow.data[wet[k] * 4 + q] = parseInt(sky.slice(1 + q * 2, 3 + q * 2), 16);
  const img = app.scene.add.image(ox - 1, oy - 1, name).setOrigin(0).setDepth(5000.4).setCrop(1, 1, span, span);
  return { names, live, mask, sheen, mirror, glow, wet: Int32Array.from(wet), img, x: ox - 1, y: oy - 1, W, H: W, stale: true, due: 0 };
}

// Everything standing just behind or beside the water, turned over about its own foot
export function mirrorWater(w, stones) {
  const c = w.mirror.context, { x, y, W, H } = w;
  c.clearRect(0, 0, W + 16, H);
  const art = key => app.scene.textures.get(key).getSourceImage();
  const flipped = (footX, footY, paint) => { c.save(); c.translate(footX - x + 8, footY - y); c.scale(1, -1); paint(); c.restore(); };
  const near = o => o.x > x - 60 && o.x < x + W + 60 && o.y > y - 90 && o.y < y + H;
  for (const o of [...groves.values()].filter(near).sort((a, b) => a.y - b.y)) {
    flipped(o.x, o.y, () => {
      for (const part of o.list || [o]) {
        const pic = art(part.texture.key), s = o.list ? o.scaleX * part.scaleX : o.scaleX, wide = pic.width * s, tall = pic.height * s;
        c.drawImage(pic, (o.list ? part.x * o.scaleX : 0) - wide * part.originX, (o.list ? part.y * o.scaleX : 0) - tall * part.originY, wide, tall);
      }
    });
  }
  for (const b of shown().filter(i => i.type === 'boulder')) {
    const foot = { x: b.x * T, y: (b.z + b.d * 0.92) * T };
    if (near(foot)) flipped(foot.x, foot.y, () => { c.translate(0, -b.d * 0.92 * T); paintBoulder(c, b); });
  }
  for (const s of stones.filter(near)) flipped(s.x, s.y + s.r * 0.5, () => smallBoulder(c, 0, -s.r * 0.5, s.r, s.seed));
}

export function drawWater(w, t) {
  const c = w.live.context, { W, H, glow, wet } = w, tile = rippleTile(), slide = (t * 22) | 0, drift = (t * 8) | 0;
  // The light rides the current, in flat patches with no soft halo
  for (let k = 0; k < wet.length; k += 3) {
    const u = wet[k + 1], v = wet[k + 2];
    const a = tile[((v & 127) << 7) | ((u - slide) & 127)], b = tile[(((v + 61) & 127) << 7) | ((u - drift + 47) & 127)];
    glow.data[wet[k] * 4 + 3] = a > 150 && b > 60 ? 130 : a > 110 ? 62 : 0;
  }
  w.sheen.context.putImageData(glow, 0, 0);
  c.clearRect(0, 0, W, H);
  c.globalAlpha = 0.34;
  const picture = w.mirror.getSourceImage();
  for (let row = 0; row < H; row += 2) {
    const sway = Math.sin((row + w.y) * 0.23 + t * 2.1) * 1.6 + (valueNoise((row + w.y) / 7, t * 1.3, 319) - 0.5) * 3;
    c.drawImage(picture, 0, row, W + 16, 2, sway - 8, row, W + 16, 2);
  }
  c.globalAlpha = 1;
  c.drawImage(w.sheen.getSourceImage(), 0, 0);
  c.save();
  c.globalCompositeOperation = 'destination-in'; // only ever on water
  c.drawImage(w.mask.getSourceImage(), 0, 0);
  c.restore();
  w.live.refresh();
}

export let water = { key: '', sheets: [], parts: [] };
export function scrapChunk({ sheet, still }) {
  sheet.img.destroy();
  for (const n of sheet.names) app.scene.textures.remove(n);
  for (const t of still) { t.img.destroy(); app.scene.textures.remove(t.name); }
}

// Everything one chunk of water is painted from: equal keys paint the same picture
export function chunkKey(look, { chunk, grid, silt, sunk, dry, tufts }) {
  if (grid.hash === undefined) { // a kept grid has not changed, so neither has its hash
    let h = 2166136261;
    for (const field of [grid.d, grid.f, grid.u, grid.v]) for (const word of new Uint32Array(field.buffer)) h = Math.imul(h ^ word, 16777619);
    grid.hash = h >>> 0;
  }
  return [chunk.cx, chunk.cy, grid.hash, look, JSON.stringify([silt, sunk, dry, tufts])].join('|');
}

// Works out the ponds and streams; the tiles they cover are what trees and houses keep clear of
export function planWater(pools, at, bare, look) {
  const gens = shown().filter(i => i.type === 'gen');
  // Listed once: these are asked tile by tile
  const stairs = new Set(), trails = new Set();
  for (const g of gens) {
    const made = generated(g), add = (set, i, j) => { if (covers(g, g.x + i, g.z + j)) set.add((g.x + i) + ',' + (g.z + j)); };
    for (const s of made.stairs) { const [i, j] = s.split(',').map(Number); add(stairs, i, j); }
    for (const n of made.dirt) add(trails, n % g.w, Math.floor(n / g.w));
  }
  const ways = { stair: (x, z) => stairs.has(x + ',' + z), trail: (x, z) => trails.has(x + ',' + z) };
  const lines = joinedStreams(pools, at, bare, ways);
  const key = look + JSON.stringify([pools.map(p => p.key), lines.map(l => l.pts.filter((_, i) => i % 6 === 0).map(p => [Math.round(p.x), Math.round(p.y), Math.round(p.half)]))]);
  const wet = new Set();
  for (const { it, tiles } of pools) for (const p of tiles) wet.add((it.x + p.x) + ',' + (it.z + p.y));
  for (const line of lines) for (const p of line.pts) wet.add(Math.floor(p.x / T) + ',' + Math.floor(p.y / T));
  return { key, lines, wet };
}

// The numbers one square is drawn from: its own cells and a rim borrowed from the squares round it.
// Kept while all nine are the same objects, which waterField promises for squares nothing changed in
export function squareGrid(chunk, chunks, memo, kept) {
  const cell = WATER.cell, size = WATER.chunk / cell, G = size + 5, id = chunk.cx + ',' + chunk.cy, round = [];
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) round.push(chunks.get((chunk.cx + dx) + ',' + (chunk.cy + dy)));
  const old = memo.get(id);
  if (old && old.round.every((q, n) => q === round[n])) { kept.set(id, old); return old.grid; }
  const grid = { size: G, d: new Float32Array(G * G), f: new Float32Array(G * G), u: new Float32Array(G * G), v: new Float32Array(G * G) };
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
    const ci = i - 2, cj = j - 2, a = Math.floor(ci / size), b = Math.floor(cj / size), c = round[(b + 1) * 3 + a + 1];
    const from = (cj - b * size) * size + ci - a * size, k = j * G + i, wet = c && c.d[from] > -99;
    grid.d[k] = c ? c.d[from] : -99;
    grid.f[k] = c ? c.f[from] : 14;
    grid.u[k] = wet ? c.u[from] : chunk.cx * WATER.chunk + ci * cell;
    grid.v[k] = wet ? c.v[from] : chunk.cy * WATER.chunk + cj * cell;
  }
  kept.set(id, { round, grid });
  return grid;
}
let gridMemo = new Map();

export function waterSystem(pools, plan, at, fast, used, look) {
  const mode = look + (shaderWater.on ? 'shader' : '');
  if (water.key !== mode + plan.key && !fast) {
    const field = waterField(pools, plan.lines), dressing = waterDressing(field, plan.lines, at), span = WATER.chunk;
    const kept = new Map(); // only the squares there are now
    const parts = [...field.chunks.values()].map(chunk => {
      const home = s => Math.floor(s.x / span) === chunk.cx && Math.floor(s.y / span) === chunk.cy;
      const ox = chunk.cx * span, oy = chunk.cy * span, grid = squareGrid(chunk, field.chunks, gridMemo, kept);
      const near = q => q.x > ox - 30 && q.x < ox + span + 30 && q.y > oy - 30 && q.y < oy + span + 30;
      return { chunk, grid, silt: dressing.silt.filter(near), sunk: dressing.sunk.filter(home), dry: dressing.dry.filter(home), tufts: dressing.tufts.filter(home), stones: dressing.dry };
    });
    gridMemo = kept;
    // Only chunks that changed are painted again; an edit to one pond leaves the others alone
    const old = new Map(water.sheets.map(w => [w.part.key, w]));
    const sheets = parts.map((made: any) => {
      const part = { ...made, key: chunkKey(mode, made) }, kept = old.get(part.key);
      if (kept) { old.delete(part.key); return { ...kept, part }; }
      const ox = part.chunk.cx * span, oy = part.chunk.cy * span;
      if (shaderWater.on) return { part, still: [], sheet: shadedChunk(part, ox, oy) };
      const still = [waterTile(ox, oy, 5000, (c, wide) => paintWaterBed(c, wide, part, ox, oy)), waterTile(ox, oy, 5000.2, (c, wide) => paintWaterTint(c, wide, part, ox, oy))];
      return { part, still, sheet: waterSheet(part, ox, oy) };
    });
    old.forEach(scrapChunk);
    water = { key: mode + plan.key, parts: sheets.map(w => w.part), sheets };
  }
  for (const part of water.parts) {
    const ox = part.chunk.cx * WATER.chunk, oy = part.chunk.cy * WATER.chunk, id = part.chunk.cx + ',' + part.chunk.cy;
    for (const [name, depth, paint] of [['stones', 5000.1, paintWaterStones], ['deco', 5000.5, paintWaterDeco], ['bank', 5000.6, paintWaterBank]] as [string, number, Function][]) {
      used.add(name + ':' + id);
      piece(name + ':' + id, part.key, WATER.chunk, WATER.chunk, ox, oy, depth, fast, c => paint(c, part, ox, oy), 'painted');
    }
  }
  app.reflectStale = true;
}

export function flowWater(t) {
  shaderWater.time = t;
  const view = app.scene.cameras && app.scene.cameras.main.worldView;
  let painted = 0;
  for (const { part, sheet: w } of water.sheets) {
    if (app.reflectStale) w.stale = true;
    if ((w as any).shaded) {
      if (w.stale && painted < 4) { flowShaded(w, part.stones); w.stale = false; painted++; }
      continue;
    }
    if (t < w.due || (view && (w.x > view.right || w.x + w.W < view.x || w.y > view.bottom || w.y + w.H < view.y))) continue;
    if (w.stale && painted < 4) { mirrorWater(w, part.stones); w.stale = false; painted++; }
    w.due = t + 1 / WATER.fps;
    drawWater(w, t);
  }
}

// ---------- on the water: foam round the boulders, sparkles, ripple dashes and fallen leaves ----------
// points on the water with the way it flows there
export function waterSpots(part, ox, oy, step, salt, lo, hi, paint) {
  const { grid } = part, G = grid.size, span = WATER.chunk;
  for (let gy = 0; gy < span; gy += step) for (let gx = 0; gx < span; gx += step) {
    const r = n => hash(ox + gx, oy + gy, salt + n), x = gx + r(1) * step * 0.8, y = gy + r(2) * step * 0.8;
    const k = Math.round(y / 2 + 2) * G + Math.round(x / 2 + 2);
    if (k + G >= grid.d.length || grid.d[k] < -9) continue;
    const depth = grid.d[k] - grid.f[k];
    if (depth < lo || depth > hi) continue;
    let dx = grid.u[k + 1] - grid.u[k - 1], dy = grid.u[k + G] - grid.u[k - G];
    const len = Math.hypot(dx, dy);
    if (!len || len > 20) { dx = 1; dy = 0; }
    paint(x, y, Math.atan2(dy, dx), r, (ox + gx) * 7 + oy + gy);
  }
}
export const shadeOf = h => (app.world.tinted ? h : greyed(h));
// a curved brush mark: a few short strokes round part of an oval
export function curl(c, x, y, rx, ry, a0, a1, wid, color, seed) {
  const n = Math.max(3, Math.round(Math.abs(a1 - a0) * rx / 5));
  for (let i = 0; i < n; i++) {
    const a = a0 + (a1 - a0) * (i + 0.5) / n, px = -Math.sin(a) * rx, py = Math.cos(a) * ry;
    stroke(c, x + Math.cos(a) * rx, y + Math.sin(a) * ry, Math.atan2(py, px), Math.hypot(px, py) * (a1 - a0) / n * 1.5, wid * (0.45 + 0.55 * Math.sin(Math.PI * (i + 0.5) / n)), color, seed + i);
  }
}
export function collar(c, part, ox, oy, color) {
  for (const s of part.dry) if (s.wet || hash(s.seed, 1, 700) < 0.55) {
    const x = s.x - ox, y = s.y - oy + s.r * 0.35;
    curl(c, x, y, s.r * 1.45, s.r * 0.85, 0.25, 2.9, 2.6, color, s.seed);
    if (s.r > 9) curl(c, x, y + 2, s.r * 1.95, s.r * 1.2, 0.7, 2.3, 1.7, color, s.seed + 40);
  }
}
export function sparkle(c, x, y, s, color) {
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(x, y - s); c.quadraticCurveTo(x, y, x + s, y); c.quadraticCurveTo(x, y, x, y + s); c.quadraticCurveTo(x, y, x - s, y); c.quadraticCurveTo(x, y, x, y - s);
  c.fill();
}
export function paintWaterDeco(c, part, ox, oy) {
   collar(c,part,ox,oy,shadeOf('#fbeeb8'));
   waterSpots(part,ox,oy,33,640,-4,60,(x,y,a,r,id)=>{ if(r(3)<0.3) sparkle(c,x,y,3.5+r(4)*4,shadeOf('#fff6cf')); else if(r(3)<0.62){ c.save(); c.translate(x,y); c.rotate(a+1.5708); for(let n=0;n<3;n++) stroke(c,(n-1)*9,Math.abs(n-1)*-2+n%2*1,(n-1)*0.25,10,2.2,shadeOf('#f7e59c'),id+n); c.restore(); } });
   waterSpots(part,ox,oy,64,641,-4,30,(x,y,a,r,id)=>{ if(r(3)>0.4) return; stroke(c,x+1,y+2,a+0.6,11,5,shadeOf('#3f7f74'),id); stroke(c,x,y,a+0.6,11,5,r(4)<0.5?ink('g4'):ink('e2'),id); });
}
