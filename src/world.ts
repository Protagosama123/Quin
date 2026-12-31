import { app } from './state';
import { generated, genStair } from './terrain';

export const T = 32, MAX = 100, KEY = 'mountain-village-2d-v2', OLD_KEY = 'mountain-village-2d-v1';
// Land and hills are resizable rectangles; everything else has a fixed footprint
export const TYPES = {
  land:  { label: 'Land', w: 16, d: 12, terrain: true, shade: 0 },
  hill:  { label: 'Hill', w: 8, d: 6, terrain: true, shade: 0, legacy: true },
  gen:     { label: 'Hills', w: 36, d: 30, terrain: true, shade: 0 },
  field:   { label: 'Field', w: 6, d: 4, area: true, shade: 0 },
  grass:   { label: 'Tall grass', w: 6, d: 4, area: true, shade: 0 },
  pond:    { label: 'Pond', w: 7, d: 5, area: true, shade: 0 },
  forest:  { legacy: true, label: 'Forest', w: 5, d: 4, area: true, solid: true, shade: 3 },
  boulder: { label: 'Boulder', w: 4, d: 3, area: true, solid: true, shade: 1 },
  hut:   { legacy: true, label: 'Hut', w: 1, d: 1, solid: true, shade: 2 },
  house: { legacy: true, label: 'House', w: 2, d: 2, solid: true, shade: 2 },
  tree:  { legacy: true, label: 'Tree',  w: 1, d: 1, solid: true, shade: 3 },
  rock:  { legacy: true, label: 'Cube',  w: 1, d: 1, solid: true, shade: 1 },
  path:  { label: 'Path / stairs', w: 1, d: 1, solid: false, shade: 0 },
  spawn: { label: 'Spawn', w: 1, d: 1, solid: false, shade: 4 }
};
export const SHADES = [0xfafafa, 0xa1a1aa, 0x71717a, 0x3f3f46, 0x18181b];

export const GEN = { seed: 7, scale: 29, hills: 50, levels: 3, peak: 12, ridge: 0, zone: 0, spread2: 75, spread3: 75, spread4: 75, vary1: 0, vary2: 0, vary3: 0, vary4: 0, edge: 40, hillMin: 12, stairs: 1, trees: 35, water: 50, houses: 40 };
export const LIMITS = { seed: [1, 99999], scale: [3, 60], hills: [0, 80], levels: [1, 4], peak: [0, 40], ridge: [0, 100], zone: [0, 100], spread2: [0, 100], spread3: [0, 100], spread4: [0, 100], vary1: [0, 100], vary2: [0, 100], vary3: [0, 100], vary4: [0, 100], edge: [0, 100], hillMin: [0, 200], stairs: [0, 1], trees: [0, 100], water: [0, 100], houses: [0, 100] };
app.preview = null; // the items as they would be, while something is being dragged // the items as they would be, while something is being dragged
export const shown = () => app.preview || app.world.items;
export const isTerrain = i => TYPES[i.type].terrain;
// Land, hills, fields, forests and boulders are stretched; the rest are placed
export const sized = i => !!(TYPES[i.type].terrain || TYPES[i.type].area);
export const covers = (r, x, z) => x >= r.x && x < r.x + r.w && z >= r.z && z < r.z + r.d &&
  (!r.round || ((x + 0.5 - r.x - r.w / 2) / (r.w / 2)) ** 2 + ((z + 0.5 - r.z - r.d / 2) / (r.d / 2)) ** 2 <= 1.05);
// Height = 1 if there is land, plus 1 for every hill stacked on the tile
export function level(x, z) {
  let land = 0, hills = 0;
  for (const i of shown()) {
    if (i.type === 'land' && covers(i, x, z)) land = 1;
    else if (i.type === 'hill' && covers(i, x, z)) hills += i.h || 1;
    else if (i.type === 'gen' && covers(i, x, z)) { land = 1; hills += generated(i).extra[(z - i.z) * i.w + x - i.x]; }
  }
  return land + hills;
}
// A drop of N levels at the front shows a cliff face N rows tall
export const facing = (at, x, z) => {
  const h = at(x, z);
  for (let k = 1; k <= h; k++) if (h - at(x, z + k) >= k) return true;
  return false;
};
export const isFace = (x, z) => facing(level, x, z);

export const terrainItem = (id, type, x, z, w, d) => ({ id, type, x, z, w, d, shade: 0, name: TYPES[type].label + ' ' + id, ...(type === 'gen' && { cfg: { ...GEN } }) });
export const baseTerrain = from => [['land', 0, 0, 19, 15], ['hill', 3, 2, 13, 10], ['hill', 6, 4, 7, 5]]
  .map((t, k) => terrainItem(from + k, ...(t as [any, any, any, any, any])));

export function starter() {
  return { next: 4, tinted: true, items: [
    terrainItem(1, 'land', 0, 0, 46, 42), { ...terrainItem(2, 'gen', 1, 0, 44, 39), cfg: { ...GEN, hills: 70 } },
    { id: 3, type: 'spawn', x: 23, z: 40, shade: TYPES.spawn.shade, name: 'Spawn 3' }
  ] };
}

export const cells = it => {
  const out: [number, number][] = [], t = TYPES[it.type];
  for (let dx = 0; dx < t.w; dx++) for (let dz = 0; dz < t.d; dz++) out.push([it.x + dx, it.z + dz]);
  return out;
};
export const itemAt = (x, z) => app.world.items.find(i => !sized(i) && cells(i).some(c => c[0] === x && c[1] === z));

// Returns why an object can't be there, or '' if it can
export function problem(it, list = shown()) {
  if (sized(it)) return '';
  if (it.type !== 'spawn' && it.type !== 'path' && cells(it).some(p => genStair(...(p as [any, any])))) return 'Stairs are there';
  const wall = list.find(o => TYPES[o.type].area && TYPES[o.type].solid && cells(it).some(p => covers(o, ...(p as [any, any]))));
  if (wall) return 'Space is taken by ' + wall.name;
  const c = cells(it), h = level(...(c[0] as [any, any]));
  if (c.some(p => !level(...(p as [any, any])))) return 'There is no land there';
  if (c.some(p => level(...(p as [any, any])) !== h)) return 'It must sit on a single level';
  if (it.type !== 'path' && c.some(p => isFace(...(p as [any, any])))) return 'That is a cliff face. Only paths (stairs) go there';
  // A spawn may share a tile with a path
  const shares = o => [o.type, it.type].sort().join() === 'path,spawn';
  const hit = list.find(o => o.id !== it.id && !sized(o) && !shares(o) && cells(o).some(a => c.some(b => a[0] === b[0] && a[1] === b[1])));
  return hit ? 'Space is taken by ' + hit.name : '';
}

// Objects may stop fitting after the terrain changes, so loading only checks the data's shape
export function valid(data) {
  if (!data || !Array.isArray(data.items)) return false;
  const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
  const ok = data.items.every(i => i && Object.hasOwn(TYPES, i.type) && Number.isInteger(i.id) &&
    int(i.x, -500, 500) && int(i.z, -500, 500) && typeof i.name === 'string' && SHADES[i.shade] !== undefined &&
    (i.type !== 'gen' || (i.cfg && Object.keys(LIMITS).every(k => int(i.cfg[k], ...(LIMITS[k] as [any, any]))))) && (!sized(i) || (int(i.w, 1, MAX) && int(i.d, 1, MAX) && (i.h === undefined || int(i.h, 1, 5)))));
  if (ok) data.next = 1 + Math.max(0, ...data.items.map(i => i.id));
  return ok;
}
// Saves from before terrain was editable get the old fixed mountain added
export function perLevel(old) {
  const out = {}, hills = Math.max(1, old.hills ?? GEN.hills), levels = Math.min(old.levels ?? GEN.levels, LIMITS.levels[1]);
  const ratio = levels > 1 ? Math.round(100 * (Math.min(GEN.peak, hills) / hills) ** (1 / (levels - 1))) : GEN.spread2;
  for (let k = 1; k <= 4; k++) { out['vary' + k] = old.hillVary || 0; if (k > 1) out['spread' + k] = ratio; }
  return out;
}
export function fillDefaults(data) {
  // Noise hills saved before a setting existed get its default
  for (const i of (data && Array.isArray(data.items) && data.items) || []) if (i && i.type === 'gen') { i.cfg = { ...perLevel(i.cfg || {}), ...i.cfg }; i.cfg = { ...GEN, ...i.cfg, zone: 0, scale: GEN.scale, ridge: GEN.ridge, edge: GEN.edge, peak: GEN.peak, hillMin: GEN.hillMin }; i.cfg.levels = Math.min(i.cfg.levels, LIMITS.levels[1]); if (typeof i.name === 'string') i.name = i.name.replace(/^Noise hills /, 'Hills '); }
  for (const i of (data && Array.isArray(data.items) && data.items) || []) if (i && i.type === 'pond' && i.streams > 1) i.streams = 1;
  return data;
}
export function upgrade(data) {
  fillDefaults(data);
  if (!data || !Array.isArray(data.items) || data.items.some(i => ['land', 'hill', 'gen'].includes(i.type))) return data;
  const from = 1 + Math.max(0, ...data.items.map(i => i.id));
  data.items.unshift(...baseTerrain(from));
  return data;
}


app.world = starter(); app.saveWarning = ''; export let loadNotice = ''; export let keepOld = false;
export let stored = null, loaded = false;
try {
  stored = localStorage.getItem(KEY);
  const saved = stored ? fillDefaults(JSON.parse(stored)) : upgrade(JSON.parse(localStorage.getItem(OLD_KEY)));
  if (valid(saved)) { app.world = saved; loaded = true; }
} catch (e) {}
// An unreadable save is copied aside, or the next edit would write over it
// shortcut: the copy has no button to get it back, add one if this ever happens
if (stored && !loaded) try {
  let n = 1;
  while (![null, stored].includes(localStorage.getItem(KEY + '-unreadable-' + n))) n++;
  localStorage.setItem(KEY + '-unreadable-' + n, stored);
  loadNotice = 'Your saved village could not be read. A copy was kept, and this is a fresh map.';
} catch (e) {
  keepOld = true;
  app.saveWarning = 'Your saved village could not be read. It is left as it was, so nothing here is being saved.';
}

app.selected = null; app.armed = null; app.ghost = null; app.playing = false; app.scene = null;
export const past = [], future = [];
export const $ = (id: string): any => document.getElementById(id);
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
// Messages are toasts that leave after 15s; the general help shows only once
export let toastTimer = 0, helped = false;
export const say = text => {
  const msg = $('msg');
  clearTimeout(toastTimer);
  if (text === HELP && app.saveWarning) text = app.saveWarning;
  if (text === HELP && loadNotice) { text = loadNotice; loadNotice = ''; }
  if (text === HELP && helped) return msg.classList.add('off');
  if (text === HELP) helped = true;
  msg.textContent = text;
  msg.classList.remove('off');
  toastTimer = setTimeout(() => msg.classList.add('off'), 15000);
};
export const HELP = 'Drag to move. Pull the handles to resize. Scroll to zoom, drag empty space to pan.';
