import { keepOld, say, KEY, past, future, sized, TYPES, problem, HELP, terrainItem, clamp, MAX, level, isTerrain } from './world';
import { app } from './state';
import { refresh } from './panels';
import { pondTiles } from './sky';
import { bounds } from './draw';

export function save() {
  if (keepOld) return say(app.saveWarning);
  try { localStorage.setItem(KEY, JSON.stringify(app.world)); app.saveWarning = ''; } catch (e) {
    app.saveWarning = 'Could not save here. Use Save / Load to copy your village.';
    say(app.saveWarning);
  }
}

// Every edit goes through here, so undo, save and all panels stay in step
export function commit(change) {
  past.push(JSON.stringify(app.world));
  if (past.length > 100) past.shift();
  future.length = 0;
  change();
  save();
  refresh();
}
export function travel(from, to) {
  if (app.playing || !from.length) return;
  to.push(JSON.stringify(app.world));
  app.world = JSON.parse(from.pop());
  save();
  refresh();
}

export const STICKY = new Set(['grass', 'pond', 'boulder', 'path']); // stay armed after placing
export function place(type, x, z) {
  if (sized({ type })) {
    const { w, d } = TYPES[type];
    return addTerrain(type, x - (w >> 1), z - (d >> 1), w, d);
  }
  const old = type === 'spawn' && app.world.items.find(i => i.type === 'spawn');
  const item = old ? { ...old, x, z } :
    { id: app.world.next, type, x, z, shade: TYPES[type].shade, name: TYPES[type].label + ' ' + app.world.next };
  const why = problem(item);
  if (why) return say(why);
  if (!STICKY.has(type)) app.armed = null;
  commit(() => {
    if (old) Object.assign(old, item); else { app.world.items.push(item); app.world.next++; }
    app.selected = item.id;
  });
  say(HELP);
}
export function addTerrain(type, x, z, w, d) {
  if (!STICKY.has(type)) app.armed = null;
  commit(() => {
    app.selected = app.world.next;
    app.world.items.push(terrainItem(app.world.next++, type, x, z, clamp(w, 1, MAX), clamp(d, 1, MAX)));
  });
  const made = app.world.items.at(-1);
  say(type === 'pond' && !pondTiles(made, level, new Set()).length ? 'No flat ground for a pond here. Move it away from cliffs.' : app.armed ? 'Add more, or press Esc to stop.' : HELP);
}
// The items after changing one thing. Moving terrain carries whatever stands on it
export function changed(item, patch) {
  const next = { ...item, ...patch };
  const dx = next.x - item.x, dz = next.z - item.z;
  const carry = isTerrain(item) && next.w === item.w && next.d === item.d;
  return app.world.items.map(i => {
    if (i.id === item.id) return next;
    const rides = carry && cells_inside(i, item) && (!isTerrain(i) || (i.type === 'hill' && i.w * i.d < item.w * item.d));
    return rides ? { ...i, x: i.x + dx, z: i.z + dz } : i;
  });
}
export function cells_inside(i, r) {
  const w = i.w || TYPES[i.type].w, d = i.d || TYPES[i.type].d;
  return i.x >= r.x && i.z >= r.z && i.x + w <= r.x + r.w && i.z + d <= r.z + r.d;
}
export function move(item, x, z) {
  if (item.x === x && item.z === z) return;
  const why = problem({ ...item, x, z });
  if (why) return say(why);
  const items = changed(item, { x, z });
  commit(() => { app.world.items = items; });
  say(HELP);
}
export function resize(item, patch) {
  const items = changed(item, patch);
  commit(() => { app.world.items = items; });
}
// Changing an object's Z moves it to the closest free spot on that level
export function toLevel(item, want) {
  if (level(item.x, item.z) === want && !problem(item)) return;
  const { x0, z0, x1, z1 } = bounds();
  let best = null, near = Infinity;
  for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) {
    const far = Math.hypot(x - item.x, z - item.z);
    if (far < near && level(x, z) === want && !problem({ ...item, x, z })) { best = [x, z]; near = far; }
  }
  if (!best) return say('No free spot on level ' + want);
  move(item, ...(best as [any, any]));
}
export function remove() {
  if (app.playing || app.selected === null) return;
  commit(() => { app.world.items = app.world.items.filter(i => i.id !== app.selected); app.selected = null; });
}
