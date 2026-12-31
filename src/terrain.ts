import { shown, covers } from './world';

// ---------- Map Wizard terrain, copied from mapwizard.js (no water, sand or rivers here) ----------
export const MAX_HILL_LEVELS = 7, DIRS4 = [[0, -1], [1, 0], [0, 1], [-1, 0]];
export const fail = msg => { throw new Error(msg); };
// ---------- noise / distribution ----------
export function hash(x, y, seed) {
    var h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function valueNoise(x, y, seed) {
    var x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    var sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    var top = hash(x0, y0, seed) * (1 - sx) + hash(x0 + 1, y0, seed) * sx;
    var bot = hash(x0, y0 + 1, seed) * (1 - sx) + hash(x0 + 1, y0 + 1, seed) * sx;
    return top * (1 - sy) + bot * sy;
}

export function fbm(x, y, seed) {
    return (valueNoise(x, y, seed) * 4 + valueNoise(x * 2, y * 2, seed + 1) * 2 +
            valueNoise(x * 4, y * 4, seed + 2)) / 7;
}

// Optional island mask (Red Blob Games): blend toward "high in the middle, low at the edge".
export function heights(w, h, cfg, ox, oy, pad?) {
    pad = pad || 0;
    var out = [], mix = Math.min(100, cfg.edge || 0) / 100;
    for (var y = 0; y < h; ++y)
        for (var x = 0; x < w; ++x) {
            var e = fbm((x + ox) / cfg.scale, (y + oy) / cfg.scale, cfg.seed);
            if (mix > 0) {
                var nx = 2 * (x - pad + 0.5) / (w - 2 * pad) - 1, ny = 2 * (y - pad + 0.5) / (h - 2 * pad) - 1;
                var d = 1 - (1 - nx * nx) * (1 - ny * ny);
                e = e * (1 - mix) + (1 - d) * mix;
            }
            out.push(e);
        }
    return out;
}

// Cut heights at quantiles, so "30% water" really means 30% water.
export function cutsFor(values, pct) {
    var sorted = values.slice().sort(function (a, b) { return a - b; });
    var total = pct[0] + pct[1] + pct[2] + pct[3], acc = 0, cuts = [];
    if (total <= 0) fail("Percentages must add up to more than 0.");
    for (var i = 0; i < 3; ++i) {
        acc += pct[i];
        var n = Math.round(sorted.length * acc / total);
        cuts.push(n >= sorted.length ? 2 : sorted[n]);
    }
    return cuts;
}

export function bandOf(v, cuts) { return v < cuts[0] ? 0 : v < cuts[1] ? 1 : v < cuts[2] ? 2 : 3; }

export function bandField(w, h, cfg, ox, oy) {
    var P = 8, W = w + 2 * P, H = h + 2 * P, x, y, i;
    var values = heights(W, H, cfg, ox - P, oy - P, P), bands = [];
    for (i = 0; i < W * H; ++i) bands.push(bandOf(values[i], cfg.cuts));
    if (cfg.hillMin > 0) { // hills too small to look like hills turn back into grass
        var seen = new Uint8Array(W * H);
        for (i = 0; i < W * H; ++i) {
            if (seen[i] || bands[i] < 3) continue;
            var stack = [i], cells = [];
            seen[i] = 1;
            while (stack.length) {
                var c = stack.pop(), cx = c % W, cy = Math.floor(c / W);
                cells.push(c);
                DIRS4.forEach(function (d) {
                    var nx = cx + d[0], ny = cy + d[1];
                    if (nx < 0 || ny < 0 || nx >= W || ny >= H) return;
                    var n = ny * W + nx;
                    if (seen[n] || bands[n] < 3) return;
                    seen[n] = 1;
                    stack.push(n);
                });
            }
            if (cells.length < cfg.hillMin) cells.forEach(function (c) { bands[c] = 2; });
        }
    }
    return {
        P: P,
        band: function (x, y) {
            x = Math.max(0, Math.min(W - 1, x + P));
            y = Math.max(0, Math.min(H - 1, y + P));
            return bands[y * W + x];
        }
    };
}

export function withCuts(size, cfg) {
    cfg.cuts = cutsFor(heights(size.w, size.d, cfg, 0, 0), cfg.pct);
    return cfg;
}


// Every terrace keeps a ledge below it: three tiles in front, two at the sides and back (room for houses), and slivers are removed
export function terrace(extra, w, h, side = 2) {
  const raw = extra.slice(), at = (a, x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : a[y * w + x]);
  const all = (a, x, y, r, k, front = r) => {
    for (let dy = -r; dy <= front; dy++) for (let dx = -r; dx <= r; dx++) if (at(a, x + dx, y + dy) < k) return false;
    return true;
  };
  extra.fill(0);
  for (let k = 1; k <= MAX_HILL_LEVELS; k++) {
    const room = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) room[y * w + x] = +(raw[y * w + x] >= k && (k === 1 || all(extra, x, y, side, k - 1, side + 1)));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (all(room, x, y, 1, 1))
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) extra[(y + dy) * w + x + dx] = k;
  }
}
// Levels 2 and up grow out of the room on the level below: a walkway all round, and in front enough for the
// lower wall plus two clear rows for the stairs. Spread is the share of that room, so every step of it shows
export function climb(extra, w, h, cfg) {
  for (let k = 2; k <= cfg.levels; k++) {
    const share = cfg['spread' + k] / 100, v = cfg['vary' + (k - 1)] / 100;
    if (!share) return;
    const under = (x, y) => x >= 0 && y >= 0 && x < w && y < h && extra[y * w + x] >= k - 1;
    let centres = new Set();
    // Tight ground gives up padding before it gives up a level
    for (let front = 2 + Math.round(1.3 * (1 + 0.6 * v) * (1 + v / 2)), side = cfg.levels > 3 ? 1 : 2; centres.size < 8 && front >= 2; front--) {
      centres = new Set();
      const room = new Uint8Array(w * h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        let ok = true;
        for (let dy = -1; dy <= front && ok; dy++) for (let dx = -side; dx <= side && ok; dx++) ok = under(x + dx, y + dy);
        room[y * w + x] = +ok;
      }
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++)
        if ([-1, 0, 1].every(dy => [-1, 0, 1].every(dx => room[(y + dy) * w + x + dx]))) centres.add(y * w + x);
    }
    const block = i => [-w - 1, -w, -w + 1, -1, 0, 1, w - 1, w, w + 1].map(d => i + d);
    const target = Math.max(24, Math.round(new Set([...centres].flatMap(block)).size * share));
    // Noise gives the summit its shape and place; the lean puts it toward the back
    const rank = i => fbm(i % w / cfg.scale * 1.6, Math.floor(i / w) / cfg.scale * 1.6, cfg.seed + 200 + k) - Math.floor(i / w) / h * 0.6;
    const scores = new Map([...centres].map(i => [i, rank(i)])), best = list => list.reduce((a, b) => (scores.get(b) > scores.get(a) ? b : a));
    const edge = new Set(), made = new Set();
    while (made.size < target && centres.size) {
      const i = best([...(edge.size ? edge : centres)]);
      centres.delete(i); edge.delete(i);
      for (const c of block(i)) { made.add(c); extra[c] = k; }
      for (const n of [i - 1, i + 1, i - w, i + w]) if (centres.has(n)) edge.add(n);
    }
    if (!made.size) return;
  }
}
// Walking on the generated grid, by the sandbox's own rules
export function canWalk(extra, w, h, stairs, x, y, a, b) {
  if (a < 0 || b < 0 || a >= w || b >= h) return false;
  const at = (i, j) => (j >= h ? 0 : extra[j * w + i]), stair = (i, j) => stairs.has(i + ',' + j);
  if (at(a, b + 1) < at(a, b) && !stair(a, b)) return false;
  return at(a, b) === at(x, y) || (a === x && stair(x, y) && stair(a, b));
}
// One stair per place that is still cut off, each as far as possible from the others so the climb winds
export function placeStairs(extra, w, h, width, seed) {
  const stairs = new Set(), flights = [];
  if (!width) return { stairs, flights };
  const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : extra[y * w + x]);
  const face = (x, y) => at(x, y + 1) < at(x, y);
  const flood = (sx, sy) => {
    const seen = new Uint8Array(w * h), q = [sy * w + sx];
    let size = 1;
    seen[q[0]] = 1;
    while (q.length) {
      const c = q.pop(), x = c % w, y = (c - x) / w;
      for (const [dx, dy] of DIRS4) {
        const n = (y + dy) * w + x + dx;
        if (!canWalk(extra, w, h, stairs, x, y, x + dx, y + dy) || seen[n]) continue;
        seen[n] = 1; size++; q.push(n);
      }
    }
    return { seen, size };
  };
  for (;;) {
    const { seen } = flood(0, 0);
    let best = null, score = -1;
    for (let y = 1; y < h - 1; ++y) for (let x = 1; x < w - 1; ++x) {
      // (x, y) is the cliff tile, (x, y - 1) the ledge it should open up
      if (!face(x, y) || at(x, y - 1) !== at(x, y) || face(x, y - 1) || seen[(y - 1) * w + x]) continue;
      let end = y + 1;
      while (end < h - 1 && face(x, end)) end++;
      // A stair must lead somewhere worth standing
      if (!seen[end * w + x] || flood(x, y - 1).size < 4) continue;
      let apart = 30;
      for (const f of flights) apart = Math.min(apart, Math.abs(f.x - x) + Math.abs(f.y - y));
      // Flights in the middle of a straight wall look built, ones on a corner look broken
      const flat = +(face(x - 1, y) && face(x + 1, y));
      const v = (MAX_HILL_LEVELS - at(x, y)) * 10000 + flat * 1000 + apart * 10 + hash(x, y, seed + 50);
      if (v > score) {
        let wide = 1;
        while (wide < width && face(x + wide, y) && at(x + wide, y) === at(x, y) && at(x + wide, y + 1) === at(x, y + 1)) wide++;
        score = v; best = { x, y, end, wide };
      }
    }
    if (!best) return { stairs, flights };
    flights.push(best);
    for (let dx = 0; dx < best.wide; ++dx) for (let y = best.y; y <= best.end; ++y) stairs.add((best.x + dx) + ',' + y);
  }
}
// One trail, in walking order: from just below the first stair to the summit, turning as little as it can
export function route(extra, w, h, stairs, flights, seed) {
  if (!flights.length) return [];
  const f = flights[0];
  let start = f.end * w + f.x;
  if (f.end + 1 < h && extra[start + w] === extra[start]) start += w;
  const cost = i => {
    const x = i % w, y = (i - x) / w;
    return 4 + Math.floor(valueNoise(x / 5, y / 5, seed + 77) * 3) + (DIRS4.some(([dx, dy]) => extra[(y + dy) * w + x + dx] < extra[i]) ? 8 : 0);
  };
  const top = Math.max(...extra), peak = [...extra.keys()].filter(i => extra[i] === top);
  const mx = peak.reduce((n, i) => n + i % w, 0) / peak.length, my = peak.reduce((n, i) => n + Math.floor(i / w), 0) / peak.length;
  const far = i => Math.hypot(i % w - mx, Math.floor(i / w) - my);
  // A state is a tile plus the heading used to reach it, so turns can cost extra
  const best = new Array(w * h * 4).fill(Infinity), from = new Int32Array(w * h * 4).fill(-1), buckets = [[0, 1, 2, 3].map(d => start * 4 + d)];
  for (const s of buckets[0]) best[s] = 0;
  for (let d = 0; d < buckets.length; d++) for (const s of buckets[d] || []) {
    if (best[s] !== d) continue;
    const c = s >> 2, x = c % w, y = (c - x) / w;
    DIRS4.forEach(([dx, dy], k) => {
      if (!canWalk(extra, w, h, stairs, x, y, x + dx, y + dy)) return;
      const n = ((y + dy) * w + x + dx) * 4 + k, v = d + cost(n >> 2) + (k === s % 4 ? 0 : 14);
      if (v >= best[n]) return;
      best[n] = v; from[n] = s; (buckets[v] || (buckets[v] = [])).push(n);
    });
  }
  // Finish on the walkable summit tile nearest the middle of the top, by its cheapest heading
  const cheapest = i => [0, 1, 2, 3].reduce((a, k) => (best[i * 4 + k] < best[a] ? i * 4 + k : a), i * 4);
  const reached = peak.filter(i => best[cheapest(i)] < Infinity);
  if (!reached.length) return [];
  const path = [];
  for (let p = cheapest(reached.reduce((a, b) => (far(b) < far(a) ? b : a))); p >= 0; p = from[p]) path.push(p >> 2);
  return path.reverse();
}

export const genCache = new Map();
export const shapeCfg = ({ trees, water, houses, ...rest }) => rest;
// Heights above the land, and stair tiles, for one Noise hills piece
export function generated(item) {
  const w = item.w, h = item.d, key = w + 'x' + h + JSON.stringify(shapeCfg(item.cfg));
  if (genCache.has(key)) return genCache.get(key);
  const cfg = { ...item.cfg, pct: [0, 0, 100 - item.cfg.hills, item.cfg.hills] }; // one level of noise; climb() adds the rest
  withCuts(item, cfg);
  const field = bandField(w, h, cfg, 0, 0), extra = new Uint8Array(w * h);
  // Step down toward the rim of the piece, so no edge drops two levels at once
  for (let y = 0; y < h; ++y) for (let x = 0; x < w; ++x)
    extra[y * w + x] = Math.max(0, Math.min(field.band(x, y) - 2, Math.min(x, y, w - 1 - x, h - 2 - y)));
  terrace(extra, w, h);
  climb(extra, w, h, item.cfg);
  const { stairs, flights } = placeStairs(extra, w, h, Math.min(1, cfg.stairs), cfg.seed);
  const out = { extra, stairs, dirt: route(extra, w, h, stairs, flights, cfg.seed) };
  if (genCache.size > 40) genCache.clear();
  genCache.set(key, out);
  return out;
}
export const genStair = (x, z) => shown().some(i => i.type === 'gen' && covers(i, x, z) && generated(i).stairs.has((x - i.x) + ',' + (z - i.z)));

// Outline loops around every tile at this level or higher, inside on the right
export function outlines(extra, w, h, k) {
  const has = (x, y) => x >= 0 && y >= 0 && x < w && y < h && extra[y * w + x] >= k;
  const from = new Map(), add = (x, y, dx, dy) => { const key = x + ',' + y; (from.get(key) || from.set(key, []).get(key)).push([dx, dy]); };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (has(x, y)) {
    if (!has(x, y - 1)) add(x, y, 1, 0);
    if (!has(x + 1, y)) add(x + 1, y, 0, 1);
    if (!has(x, y + 1)) add(x + 1, y + 1, -1, 0);
    if (!has(x - 1, y)) add(x, y + 1, 0, -1);
  }
  const loops = [];
  for (const [start, list] of from) while (list.length) {
    const loop = [];
    let [x, y] = start.split(',').map(Number), [dx, dy] = list.pop();
    for (;;) {
      loop.push({ x: x + dx / 2, y: y + dy / 2 });
      x += dx; y += dy;
      const next = from.get(x + ',' + y);
      if (!next || !next.length || (x + ',' + y) === start) break;
      // Where two tiles only touch at a corner, turn right so loops never cross
      let i = next.findIndex(d => d[0] === -dy && d[1] === dx);
      [dx, dy] = next.splice(Math.max(i, 0), 1)[0];
    }
    loops.push(loop);
  }
  return loops;
}

// Grass edge look, tuned with the sliders shown when nothing is selected. Kept apart from the world.
export const EDGE = { width: 1, swell: 3, color: '#3f6b45' };
// A labelled range input with its value in the caption
export function slider(id, text, value, [min, max, step], oninput, onchange) {
  const label = document.createElement('label'), name = document.createElement('span'), input = document.createElement('input');
  Object.assign(input, { id, type: 'range', min, max, step });
  input.value = value;
  const caption = () => { name.textContent = text + ': ' + input.value; };
  input.oninput = () => { caption(); if (oninput) oninput(Number(input.value)); };
  if (onchange) input.onchange = () => onchange(Number(input.value));
  caption();
  label.append(name, input);
  return label;
}
export function heading(text) {
  const h = document.createElement('h2');
  h.textContent = text;
  return h;
}
