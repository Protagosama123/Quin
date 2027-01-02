// World meter: how big the world is and what the last change cost, shown in the right panel
import { app } from './state';
import { $, shown, isTerrain } from './world';
import { water, WATER } from './water';
import { pending } from './pieces';

// [fine below, heavy from]: rough lines for a mid laptop, not measured limits
export const METER: Record<string, any> = { freezeMs: [100, 500], memoryMB: [500, 1000], lagFps: [10, 35], everyMs: 500 };
const edit = { start: 0, freeze: 0, done: 0, mb: 0, squares: 0, busy: false };
let due = 0, mark = 0, parts: Record<string, number> = {}; // mark is 0 when no change is being timed

// Called between the stages of a redraw: the time since the last call goes to this one
export function lap(name) {
  if (!mark) return;
  const now = performance.now();
  parts[name] = (parts[name] || 0) + now - mark;
  mark = now;
}
export const lapsDone = () => { mark = 0; };

export function worldCounts(items) {
  const ground = items.filter(isTerrain), ponds = items.filter(i => i.type === 'pond');
  const span = (at, size) => (ground.length ? Math.max(...ground.map(i => i[at] + i[size])) - Math.min(...ground.map(i => i[at])) : 0);
  return {
    wide: span('x', 'w'), long: span('z', 'd'),
    lands: items.filter(i => i.type === 'land').length, hills: items.filter(i => i.type === 'gen').length,
    ponds: ponds.length, rivers: ponds.filter(i => (i.streams === undefined ? WATER.streams : i.streams) >= 1).length
  };
}

const memoryMB = () => Object.values(app.scene.textures.list as Record<string, any>).reduce((sum, t) => sum + (t.source || []).reduce((a, s) => a + s.width * s.height * 4, 0), 0) / 1048576;

// Called when the ground is about to be worked out again
export function editStarted() {
  if (edit.busy) return; // a follow-up redraw belongs to the same change
  Object.assign(edit, { start: performance.now(), freeze: 0, done: 0, mb: memoryMB(), squares: water.parts.length, busy: true });
  mark = edit.start; parts = {};
  app.scene.game.events.once('postrender', () => { edit.freeze = performance.now() - edit.start; });
}

const dot = (value, [fine, heavy]) => '<i style="background:' + (value < fine ? '#16a34a' : value < heavy ? '#d97706' : '#dc2626') + '"></i>';
const row = (label, value, mark = '') => '<dt>' + label + '</dt><dd>' + value + mark + '</dd>';
const part = (name, ms) => '<dt class="sub">' + name + '</dt><dd class="sub">' + Math.round(ms) + ' ms</dd>';
const signed = n => (n > 0 ? '+' : '') + n;

export function meterTick() {
  const now = performance.now(), finished = edit.busy && edit.freeze && !pending.size;
  if (finished) { edit.done = now - edit.start; edit.busy = false; }
  if (now < due && !finished) return;
  due = now + METER.everyMs;
  const w = worldCounts(shown()), mb = memoryMB(), fps = Math.round(app.scene.game.loop.actualFps), squares = water.parts.length;
  $('meter').innerHTML =
    row('Map', w.wide + ' × ' + w.long + ' tiles') + row('Lands / hills', w.lands + ' / ' + w.hills) + row('Ponds / rivers', w.ponds + ' / ' + w.rivers) +
    row('Water squares', squares + ' (' + signed(squares - edit.squares) + ')') +
    row('Art memory', Math.round(mb) + ' MB (' + signed(Math.round(mb - edit.mb)) + ')', dot(mb, METER.memoryMB)) +
    row('Last freeze', Math.round(edit.freeze) + ' ms', dot(edit.freeze, METER.freezeMs)) +
    Object.entries(parts).map(([name, ms]) => part(name, ms)).join('') +
    (edit.freeze ? part('Screen and upload', Math.max(0, edit.freeze - Object.values(parts).reduce((a, b) => a + b, 0))) : '') +
    row('Fully painted', edit.busy ? 'painting…' : (edit.done / 1000).toFixed(1) + ' s') +
    row('FPS', fps, dot(60 - fps, METER.lagFps));
}
