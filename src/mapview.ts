// Zoomed far out, the world is shown as one flat map picture and nothing in it moves
import { app } from './state';
import { T, clamp, shown } from './world';
import { generated, outlines } from './terrain';
import { ink, fillShapes, flowing, raise } from './paint';
import { bounds } from './draw';
import { fitZoom, paintedFrom } from './pieces';
import { homes } from './houses';

export const MAP_ZOOM = 0.4;   // further out than this is map distance
export const WAKE_S = 0.5;     // close again this long before water and wind move
const FADE_S = 0.2, MAP_DEPTH = 7e5, OVER_MAP = 9e5; // the day/night wash and the markers stay above the map
const RES = 0.5, SIDE_MAX = 2048;
const state = { mix: 0, calm: WAKE_S, hidden: false, from: '', img: null as any, count: 0 };

// A small world fits the screen below MAP_ZOOM, and the fitted view must stay detailed
export const isFar = (zoom, fitted) => zoom < Math.min(MAP_ZOOM, fitted * 0.8);
// How much map shows (0 to 1), and for how long the view has been close
export function mapStep({ mix, calm }, far, dt) {
  return { mix: clamp(mix + (far ? dt : -dt) / FADE_S, 0, 1), calm: far ? 0 : Math.min(WAKE_S, calm + dt) };
}

// Once a frame. Says whether water and wind should move
export function frameMap(dt) {
  const cam = app.scene.cameras.main;
  Object.assign(state, mapStep(state, isFar(cam.zoom, fitZoom()), dt));
  if (state.mix > 0 && paintedFrom && state.from !== paintedFrom) paintMap();
  state.img?.setAlpha(state.mix).setVisible(state.mix > 0);
  // Under a fully faded-in map the detail is not drawn at all, so its shaders stop costing anything
  const hide = state.mix >= 1;
  if (hide || state.hidden) for (const o of app.scene.children.list as any[])
    o.cameraFilter = hide && o !== state.img && o !== app.hero && o !== app.scene.paper && o.depth < OVER_MAP ? cam.id : 0;
  state.hidden = hide;
  return state.calm >= WAKE_S;
}

function paintMap() {
  const { x0, z0, x1, z1 } = bounds(), left = (x0 - 1) * T, top = (z0 - 1) * T;
  const w = (x1 - x0 + 2) * T, h = (z1 - z0 + 2) * T, res = Math.min(RES, SIDE_MAX / Math.max(w, h));
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.ceil(w * res), height: Math.ceil(h * res) });
  const c = canvas.getContext('2d');
  c.scale(res, res);
  c.translate(-left, -top);
  paintFlat(c);
  const old = state.img, name = 'map' + state.count++;
  app.scene.textures.addImage(name, canvas);
  state.img = app.scene.add.image(left, top, name).setOrigin(0).setScale(1 / res).setDepth(MAP_DEPTH);
  state.from = paintedFrom;
  if (old) { const key = old.texture.key; old.destroy(); app.scene.textures.remove(key); }
}

// Flat colours only: ground, raised levels with their cliffs, paths, water, trees, roofs
function paintFlat(c) {
  const items = shown(), of = type => items.filter(i => i.type === type);
  const box = (i, color) => { c.fillStyle = ink(color); c.fillRect(i.x * T, i.z * T, (i.w || 1) * T, (i.d || 1) * T); };
  for (const i of of('land')) box(i, 'g1');
  for (const i of of('hill')) box(i, 'g2');
  for (const g of of('gen')) paintFlatHill(c, g);
  for (const i of of('field')) box(i, 'g3');
  for (const i of of('path')) box(i, 'e2');
  const dot = (key, r, color) => {
    const [x, z] = key.split(',').map(Number);
    c.fillStyle = ink(color);
    c.beginPath(); c.arc((x + 0.5) * T, (z + 0.5) * T, r, 0, 7); c.fill();
  };
  for (const key of app.waterTiles || []) dot(key, T * 0.72, 'q1');
  for (const i of of('boulder')) box(i, 's1');
  for (const key of app.trunks || []) dot(key, T * 0.53, 'g0');
  for (const house of homes) {
    const x = (house.x + 1) * T, y = (house.z + 0.5) * T;
    c.fillStyle = ink('e0'); c.beginPath(); c.moveTo(x - 30, y); c.lineTo(x, y - 26); c.lineTo(x + 30, y); c.fill();
    c.fillStyle = ink('s3'); c.fillRect(x - 22, y, 44, 20);
  }
}

function paintFlatHill(c, g) {
  const { extra, dirt } = generated(g), levels = Math.max(0, ...extra), tones = ['g2', 'g3', 'g4', 'g4'];
  c.save();
  c.translate(g.x * T, g.z * T);
  for (let k = 1; k <= levels; k++) {
    const shapes = outlines(extra, g.w, g.d, k).map(o => flowing(o.map(q => ({ x: q.x * T, y: q.y * T })))).map(o => raise(o, g.cfg.seed, g.cfg['vary' + k]));
    fillShapes(c, shapes.map(s => s.base), ink('s1'), 14, 6); // the cliff under the level
    fillShapes(c, shapes.map(s => s.top), ink('g0'), 6, 6);
    fillShapes(c, shapes.map(s => s.top), ink(tones[k - 1]));
  }
  // The trail is a list of tiles; join the ones that touch
  c.strokeStyle = ink('e2'); c.lineWidth = 14; c.lineCap = c.lineJoin = 'round';
  c.beginPath();
  dirt.forEach((i, n) => {
    const x = i % g.w, z = Math.floor(i / g.w), prev = dirt[n - 1];
    const near = prev !== undefined && Math.abs(prev % g.w - x) + Math.abs(Math.floor(prev / g.w) - z) <= 2;
    c[near ? 'lineTo' : 'moveTo']((x + 0.5) * T, (z + 0.5) * T);
  });
  c.stroke();
  c.restore();
}
