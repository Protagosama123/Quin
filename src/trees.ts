import { hash, generated, fbm, DIRS4 } from './terrain';
import { stroke, ink, pickFrom, G } from './paint';
import { app } from './state';
import { HOUSE_W, HOUSE_H, paintHouse, paintGlow, homes } from './houses';
import { clamp, TYPES, shown, covers } from './world';

// ---------- trees: they grow on hill terraces only ----------
export const MAX_TREES = 65; // per Hills layer, at 100% density
export const TREE_W = 88, TREE_H = 104, TREE_FOOT = 94, TREE_KINDS = 6;

// Leaf clumps of one variant as [dx, dy from the foot, radius], back to front. Round crowns for most, tapering ones for two
export function crown(v) {
  const r = (a, b) => hash(a, b, 500 + v);
  const shape = v > 3
    ? [[0, -28, 18], [-5, -40, 15], [6, -46, 14], [-1, -57, 13], [1, -69, 10], [0, -80, 6]]
    : [[-19, -42, 14], [18, -40, 13], [0, -46, 17], [-13, -60, 15], [14, -58, 15], [1, -71, 14]];
  const placed = shape.map(([dx, dy, rad], i) => [dx + (r(2, i) - 0.5) * 6, dy + (r(3, i) - 0.5) * 6, rad * (0.88 + r(4, i) * 0.24)]);
  return { placed, sorted: placed.slice().sort((a, b) => a[1] - b[1]) };
}

// A tree is stacked from layers so the wind can move the leaves and leave the trunk planted:
// 0 = trunk, 1 = the shaded inside of the crown, 2 and up = one leaf clump each
export const TREE_PARTS = 8;
// Where the lit patch and its bright tips sit on a clump, in radii, for the sun going left to right
export const SUNS = [[-0.34, -0.06, -0.55, -0.09], [-0.22, -0.26, -0.36, -0.42], [0, -0.34, 0, -0.55], [0.22, -0.26, 0.36, -0.42], [0.34, -0.06, 0.55, -0.09]];
export function paintTree(c, v, part, sun = 1) {
  const [ax, ay, bx, by] = SUNS[sun];
  const x = TREE_W / 2, y = TREE_FOOT, tall = v > 3, r = (a, b) => hash(a, b, 500 + v);
  if (part === 0) stroke(c, x + 6, y + 1, 0.08, 18, 6, ink('g1'), v * 40); // where the trunk meets the ground
  const limb = (ax, ay, bx, by, wid, id) => {
    const a = Math.atan2(by - ay, bx - ax), len = Math.hypot(bx - ax, by - ay);
    stroke(c, (ax + bx) / 2, (ay + by) / 2, a, len + 3, wid, ink('e0'), v * 70 + id);
  };
  if (part === 0) {
  const lean = (r(1, 1) - 0.5) * 6, fork = y - (tall ? 20 : 26);
  limb(x, y, x + lean, fork, 7, 1);
  limb(x + lean, fork + 2, x - 15, fork - 19, 4, 2);
  limb(x + lean, fork + 2, x + 16, fork - 17, 3.5, 3);
  limb(x + lean, fork, x + lean * 0.3, fork - 30, 3.5, 4);
  stroke(c, x + lean * 0.5 - 1.5, (y + fork) / 2, -1.57 + lean * 0.02, y - fork - 6, 2, ink('e1'), v * 70 + 5);
  }
  const leaf = (cx, cy, rad, tone, count, size, id) => {
    for (let i = 0; i < count; i++) {
      const a = r(id, i) * Math.PI * 2, d = Math.sqrt(r(id, i + 40)) * rad;
      stroke(c, x + cx + Math.cos(a) * d, y + cy + Math.sin(a) * d * 0.72, (r(id, i + 80) - 0.5) * 1.3 - 0.3, size * (0.8 + r(id, i + 120) * 0.5), size * 0.56, pickFrom(G, tone), v * 900 + id * 50 + i);
    }
  };
  const { placed, sorted } = crown(v);
  // Each clump throws its own patch on the ground, down and to the right, so the shadow can move with it
  if (part >= TREE_PARTS) {
    const [dx, dy, rad] = sorted[part - TREE_PARTS], cx = x + 14 + dx * 0.8, cy = y + (dy + 50) * 0.18;
    for (let i = 0; i < 7; i++) {
      const a = r(60 + part, i) * Math.PI * 2, d = Math.sqrt(r(80 + part, i)) * rad * 0.75;
      stroke(c, cx + Math.cos(a) * d, cy + Math.sin(a) * d * 0.35, 0.08, 10 + r(90 + part, i) * 7, 4.5, ink('g1'), v * 50 + part * 9 + i);
    }
  }
  // Shade inside the crown, then each clump: body, lit side, a few bright tips
  if (part === 1) placed.forEach(([dx, dy, rad], i) => leaf(dx + 2, dy + 5, rad * 0.85, 0, 9, 11, 10 + i));
  sorted.forEach(([dx, dy, rad], i) => {
    if (part !== i + 2) return;
    const high = dy < -52 ? 1 : 0;
    leaf(dx, dy, rad * 0.86, 1, 11, 10, 20 + i);
    leaf(dx + rad * ax, dy + rad * ay, rad * 0.58, 2 + high * Number(r(5, i) < 0.5), 7, 9, 30 + i);
    leaf(dx + rad * bx, dy + rad * by, rad * 0.3, 3 + high, 3, 7, 40 + i);
  });
}

// Tall grass sits in the yellow end of the ramps, so it reads apart from both the ground and the tree crowns
export const GRASS_W = 40, GRASS_H = 36, GRASS_FOOT = 31, GRASS_KINDS = 4;
export function paintClump(c, v, bend) {
  const x = GRASS_W / 2, y = GRASS_FOOT, r = (a, b) => hash(a, b, 700 + v);
  for (let i = 0; i < 3; i++) stroke(c, x - 9 + i * 9, y - 1 + (i % 2) * 2, 0.05, 17, 6, ink('g1'), v * 30 + i);
  // A bent pose slides each row further the higher it is, so the foot never moves
  const lean = bend / (GRASS_FOOT - 12);
  c.save();
  c.transform(1, 0, -lean, 1, lean * y, 0);
  // Blades fan out from the foot: shaded ones behind, straw ones in front
  ;([['g3', 7, 17], ['g4', 8, 16], ['w2', 3, 19]] as [string, number, number][]).forEach(([tone, count, high], layer) => {
    for (let i = 0; i < count; i++) {
      const from = x + (r(layer, i) - 0.5) * 24, lean = (r(layer + 3, i) - 0.5) * 0.7 + (from - x) / 40, len = high * (0.7 + r(layer + 6, i) * 0.55);
      stroke(c, from + Math.sin(lean) * len / 2, y - Math.cos(lean) * len / 2, lean - 1.5708, len, layer === 2 ? 2.6 : 3.4, ink(tone), v * 200 + layer * 40 + i);
    }
  });
  c.restore();
}

export function plantTexture(kind, v, part = 0, sun = 1) {
  const name = kind + v + '.' + part + '.' + sun + (app.world.tinted ? 'c' : 'n');
  const [w, h, paintIt] = { tree: [TREE_W, TREE_H, paintTree], grass: [GRASS_W, GRASS_H, paintClump], house: [HOUSE_W, HOUSE_H, paintHouse], glow: [HOUSE_W, HOUSE_H, paintGlow] }[kind];
  if (!app.scene.textures.exists(name)) {
    const tex = app.scene.textures.createCanvas(name, w * 2, h * 2), c = tex.context;
    c.scale(2, 2);
    paintIt(c, v, part, sun);
    tex.refresh();
  }
  return name;
}

// Every spot a tree could ever take on this hill, best first. Density only decides how far down the list to go,
// so raising it adds trees and lowering it removes them; none of the others move
export const slotCache = new WeakMap();
export function treeSlots(item) {
  const gen = generated(item);
  if (slotCache.has(gen)) return slotCache.get(gen);
  const { extra, stairs, dirt } = gen, w = item.w, h = item.d, seed = item.cfg.seed, trail = new Set(dirt);
  const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : extra[y * w + x]);
  const free = (x, y) => {
    const k = at(x, y);
    if (!k) return false;
    // The wall of a terrace covers its two front rows, so a trunk needs two level rows below it
    const foot = 2 + Math.round(item.cfg['vary' + k] / 50); // taller cliffs cover more rows
    for (let dy = 0; dy <= foot; dy++) for (let dx = -1; dx <= 1; dx++) if (at(x + dx, y + dy) < k) return false;
    for (let dy = -3; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (stairs.has((x + dx) + ',' + (y + dy))) return false;
    for (let dy = -2; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (trail.has((y + dy) * w + x + dx)) return false;
    return true;
  };
  const all = [], rows = [...extra.keys()].filter(i => extra[i]).map(i => Math.floor(i / w));
  const back = rows.reduce((a, b) => Math.min(a, b), h), deep = Math.max(1, rows.reduce((a, b) => Math.max(a, b), 0) - back);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (free(x, y)) // the back of the hill is their favourite ground, not their only one
    all.push({ x, y, rank: fbm(x / 6, y / 6, seed + 50) + hash(x, y, seed + 21) * 0.35 + clamp(1 - (y - back) / deep, 0, 1) * 0.25 });
  all.sort((a, b) => b.rank - a.rank);
  const taken = new Set(), slots = [];
  for (const s of all) {
    if (DIRS4.some(([dx, dy]) => taken.has((s.x + dx) + ',' + (s.y + dy)))) continue;
    taken.add(s.x + ',' + s.y);
    slots.push(s);
  }
  slotCache.set(gen, slots);
  return slots;
}

// Is this tile really under the object? A boulder is round, so its corners stay free
export function painted(o, x, z) {
  const w = o.w || TYPES[o.type].w, d = o.d || TYPES[o.type].d;
  if (o.type === 'boulder') return ((x + 0.5 - o.x - w / 2) / (w / 2)) ** 2 + ((z + 0.5 - o.z - d / 2) / (d / 2)) ** 2 <= 0.7;
  return x >= o.x && x < o.x + w && z >= o.z && z < o.z + d;
}
// Tiles that hold a tree right now, as 'x,z'. Anything the user put down keeps its ground clear
app.trunks = new Set();
export function plant() {
  const items = shown(), list = [];
  items.forEach((item, order) => {
    if (item.type !== 'gen') return;
    const slots = treeSlots(item), count = Math.round(Math.min(slots.length, MAX_TREES) * item.cfg.trees / 100);
    for (const s of slots.slice(0, count)) {
      const x = item.x + s.x, z = item.z + s.y;
      // The crown reaches two tiles above the trunk, so look that far up as well
      const blockedBy = items.some((o, n) => {
        if (o.type === 'gen') return n > order && covers(o, x, z);
        if (o.type === 'land' || o.type === 'grass' || o.type === 'pond') return false;
        return painted(o, x, z);
      });
      const soaked = [-1, 0, 1].some(dz => [-1, 0, 1].some(dx => app.waterTiles.has((x + dx) + ',' + (z + dz))));
      if (!blockedBy && !soaked) list.push({ slot: item.id + ':' + x + ',' + z, x, z, seed: item.cfg.seed });
    }
  });
  return list;
}

// Every tile of a tall grass area that can hold it: not on a wall, stair, trail, path, field or boulder
export function meadows(at) {
  const items = shown(), bare = new Set(app.waterTiles), list = [], done = new Set();
  for (const o of items) {
    if (o.type === 'gen') {
      const { stairs, dirt } = generated(o);
      for (const key of stairs) { const [x, y] = key.split(',').map(Number); bare.add((o.x + x) + ',' + (o.z + y)); }
      for (const i of dirt) bare.add((o.x + i % o.w) + ',' + (o.z + Math.floor(i / o.w)));
    } else if (o.type === 'path' || o.type === 'field' || o.type === 'boulder') {
      for (let z = o.z; z < o.z + (o.d || 1); z++) for (let x = o.x; x < o.x + (o.w || 1); x++) bare.add(x + ',' + z);
    }
  }
  for (const h of homes) {
    for (let dx = 0; dx <= 1; dx++) bare.add((h.x + dx) + ',' + h.z);
  }
  for (const o of items) {
    if (o.type !== 'grass') continue;
    for (let z = o.z; z < o.z + o.d; z++) for (let x = o.x; x < o.x + o.w; x++) {
      const key = x + ',' + z, k = at(x, z);
      if (!k || done.has(key) || bare.has(key) || at(x, z + 1) < k || (k > 1 && at(x, z + 2) < k)) continue;
      done.add(key);
      list.push({ x, z });
    }
  }
  return list;
}
