import { hash, generated, fbm } from './terrain';
import { ink, stroke } from './paint';
import { clamp, shown, covers } from './world';
import { treeSlots, MAX_TREES, painted } from './trees';
import { app } from './state';

// ---------- civilization: houses settle on hill terraces near water and fit around whatever is there ----------
export const MAX_HOUSES = 14; // per Hills layer, at 100%
export const HOUSE_W = 88, HOUSE_H = 84, HOUSE_FOOT = 72, HOUSE_KINDS = 6;
export const WINDOWS = [[[25, 57], [55, 57]], [[24, 56], [56, 56]]]; // by shape, so the night glow lines up

export function paintHouse(c, v) {
  const gable = v < 3, [lit, dim] = [['mark', 'e0'], ['s1', 's0'], ['w1', 'w0']][v % 3], wall = v % 2 ? 's3' : 'e2', r = n => hash(v, n, 1200);
  const shape = (tone, pts) => { c.fillStyle = ink(tone); c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.fill(); };
  const dab = (x, y, a, len, wid, tone, n) => stroke(c, x, y, a, len, wid, ink(tone), v * 300 + n);
  for (let i = 0; i < 4; i++) dab(52 + i * 7, 71 + (i % 2) * 3, 0.06, 26 - i * 3, 8, 'g1', i); // shadow to the lower right
  const eave = gable ? 46 : 48;
  shape(wall, [[17, eave], [71, eave], [70, 72], [18, 72]]);
  shape('e1', [[60, eave], [71, eave], [70, 72], [60, 72]]);       // the side away from the light
  for (let i = 0; i < 5; i++) dab(24 + i * 9, eave + 7 + r(i) * 14, 0.02, 12, 3, wall, 10 + i);
  dab(44, 71, 0, 56, 5, 's1', 20);                                  // stone footing
  if (gable) {
    shape(wall, [[18, 47], [44, 25], [70, 47]]);
    shape(lit, [[10, 48], [44, 15], [44, 26], [17, 52]]);
    shape(dim, [[78, 48], [44, 15], [44, 26], [71, 52]]);
    for (let i = 0; i < 4; i++) {
      dab(17 + i * 8, 44 - i * 7.8, -0.77, 14, 5, lit, 30 + i);
      dab(71 - i * 8, 44 - i * 7.8, 0.77, 14, 5, dim, 40 + i);
    }
  } else {
    shape(lit, [[20, 20], [68, 20], [76, 38], [12, 38]]);           // far slope catches the sun
    shape(dim, [[12, 38], [76, 38], [80, 52], [8, 52]]);
    for (let row = 0; row < 2; row++) for (let i = 0; i < 5; i++) {
      dab(20 + i * 12 + row * 4, 25 + row * 8, 0.03, 13, 5, lit, 30 + row * 5 + i);
      dab(16 + i * 13 + row * 4, 42 + row * 6, 0.02, 14, 5, dim, 50 + row * 5 + i);
    }
    dab(44, 38, 0, 62, 3.5, 's3', 60);                              // ridge
    shape('s1', [[56, 10], [65, 10], [65, 24], [56, 24]]);
    dab(60, 10, 0, 13, 4, 's3', 61);
  }
  shape('e0', [[39, 56], [50, 56], [50, 72], [39, 72]]);
  dab(47.5, 64, 1.57, 3, 3, 'w1', 62);
  for (const [x, y] of WINDOWS[gable ? 0 : 1]) {
    shape('s0', [[x, y], [x + 9, y], [x + 9, y + 9], [x, y + 9]]);
    dab(x + 4.5, y + 10, 0, 12, 2.6, 'e0', 63 + x);
  }
}
export function paintGlow(c, v) {
  c.fillStyle = ink('w2');
  for (const [x, y] of WINDOWS[v < 3 ? 0 : 1]) c.fillRect(x + 1, y + 1, 7, 7);
}
export const lamp = h => clamp(Math.max(h - 17.5, 6.5 - h), 0, 1); // windows light up at dusk and go out after dawn

// Where the houses of each Hills layer stand right now, in world tiles. Spots come from the terrain and its
// trees alone, so adding something never reshuffles them: only a house painted over goes away
export let homes = [];
export function settle(at) {
  const items = shown(), list = [];
  items.forEach((item, order) => {
    if (item.type !== 'gen') return;
    const want = Math.round(MAX_HOUSES * item.cfg.houses / 100);
    if (!want) return;
    const { stairs, dirt } = generated(item), trail = new Set(dirt);
    const lx = x => x - item.x, lz = z => z - item.z;
    const worn = (x, z) => lx(x) >= 0 && lx(x) < item.w && lz(z) >= 0 && trail.has(lz(z) * item.w + lx(x));
    const stair = (x, z) => stairs.has(lx(x) + ',' + lz(z));
    const taken = (x, z) => items.some((o, n) => o.type === 'gen' ? n > order && covers(o, x, z) : o.type === 'hill' && covers(o, x, z));
    const slots = treeSlots(item), trees = new Set(slots.slice(0, Math.round(Math.min(slots.length, MAX_TREES) * item.cfg.trees / 100)).map(s => (item.x + s.x) + ',' + (item.z + s.y)));
    const tree = (x, z) => trees.has(x + ',' + z);
    const spots = [];
    for (let z = item.z; z < item.z + item.d; z++) for (let x = item.x; x < item.x + item.w; x++) {
      const k = at(x, z);
      if (k < 2 || !covers(item, x, z)) continue; // level 1 is the flat land
      let fits = true;
      // Just the house and its doorstep, on one level
      for (let dz = 0; dz <= 1 && fits; dz++) for (let dx = 0; dx <= 1 && fits; dx++) {
        const X = x + dx, Z = z + dz;
        fits = at(X, Z) === k && at(X, Z + 1) >= k && at(X, Z + 2) >= k && at(X, Z + 2 + Math.round(item.cfg['vary' + (k - 1)] / 50)) >= k && !stair(X, Z) && !stair(X, Z - 1) && !worn(X, Z) && !worn(X, Z - 1) && !taken(X, Z) && !tree(X, z) && !tree(X, z - 1) && !app.waterTiles.has(X + ',' + Z) && !app.waterTiles.has(X + ',' + (Z + 1));
      }
      if (!fits) continue;
      // Trees behind a house frame it; trees right in front would hide it
      let hidden = 0, road = 0;
      for (let dx = -1; dx <= 2; dx++) for (let dz = 1; dz <= 3; dz++) if (tree(x + dx, z + dz)) hidden = 1;
      for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 4; dx++) if (worn(x + dx, z + dz)) road = 1;
      spots.push({ x, z, k, rank: road * 1.5 - hidden * 3 + fbm(x / 7, z / 7, item.cfg.seed + 130) * 3 + hash(x, z, item.cfg.seed + 131) });
    }
    // Take turns between the terrace levels
    const levels = [...new Set(spots.map(s => s.k))].sort(), chosen = [];
    let misses = 0;
    for (let turn = 0; chosen.length < want && misses < levels.length; turn++) {
      const k = levels[turn % levels.length];
      let best = null;
      for (const s of spots) {
        if (s.k !== k || chosen.concat(list).some(o => Math.abs(o.x - s.x) < 4 && Math.abs(o.z - s.z) < 3)) continue;
        if (!best || s.rank > best.rank) best = s;
      }
      if (!best) { misses++; continue; }
      misses = 0;
      chosen.push(best);
      list.push({ x: best.x, z: best.z, k, item: item.id, v: Math.floor(hash(best.x, best.z, item.cfg.seed + 132) * HOUSE_KINDS) });
    }
  });
  const covered = h => [0, 1].some(dx => app.waterTiles.has((h.x + dx) + ',' + h.z) || app.waterTiles.has((h.x + dx) + ',' + (h.z + 1)) ||
    items.some(o => !['land', 'gen', 'hill', 'grass', 'pond'].includes(o.type) && (painted(o, h.x + dx, h.z) || painted(o, h.x + dx, h.z - 1))));
  homes = list.filter(h => !covered(h));
}
