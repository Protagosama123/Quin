// Temporary speed test: grass on flat land and on one hill terrace, painted as Quin does now and as the graphics card would
import { app } from './state';
import { T } from './world';
import { generated, outlines } from './terrain';
import { grassField, stroke, ink, pickFrom, G, fillShapes, clipped, trace, flowing, raise } from './paint';

const RES = 1.5, RUNS = 5, STAMP = { shapes: 8, len: 62, wid: 16, w: 84, h: 28 };
let shown = null, count = 0;

function drop() {
  if (!shown) return;
  const key = shown.texture.key;
  shown.destroy();
  app.scene.textures.remove(key);
  shown = null;
}
const PAD = 56;

// What both ways paint: a colour, grass in it, and for a hill the terrace outlines that cut it off
function landJob(land) {
  return { x: land.x * T, y: land.z * T, w: land.w * T, h: land.d * T, pad: 0, loops: null, color: ink('g2'),
    grass: (c, draw) => grassField(c, 0, 0, land.w * T, land.d * T, 2, 11, undefined, draw) };
}
// Level 1 of a hill: the same outline, colour and stroke list as paintHills
function hillJob(hill) {
  const { extra } = generated(hill), w = hill.w, h = hill.d, seed = hill.cfg.seed;
  const tops = outlines(extra, w, h, 1).map(l => raise(flowing(l.map(q => ({ x: q.x * T, y: q.y * T }))), seed, hill.cfg.vary1).top);
  if (!tops.length) return null;
  const xs = tops.flat().map(q => q.x), ys = tops.flat().map(q => q.y);
  const box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] as [number, number, number, number];
  const open = (px, py) => {
    const x = Math.floor(px / T), y = Math.floor(py / T);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (!(extra[(y + dy) * w + x + dx] > 1)) return true;
    return false;
  };
  return { x: hill.x * T, y: hill.z * T, w: w * T, h: h * T, pad: PAD, loops: tops, color: pickFrom(G, 2),
    grass: (c, draw) => grassField(c, ...box, 2, seed + 1, open, draw) };
}

function blank(job) {
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.ceil((job.w + job.pad * 2) * RES), height: Math.ceil((job.h + job.pad * 2) * RES) });
  const c = canvas.getContext('2d', { willReadFrequently: true });
  c.scale(RES, RES);
  c.translate(job.pad, job.pad);
  return { canvas, c };
}
const show = (job, key) => { shown = app.scene.add.image(job.x - job.pad, job.y - job.pad, key).setOrigin(0).setScale(1 / RES).setDepth(8e5); };

// Today: trace every stroke on a CPU canvas (cut off with clip), then upload it
function paintNow(job) {
  const { canvas, c } = blank(job), key = 'test' + count++;
  if (job.loops) fillShapes(c, job.loops, job.color);
  else { c.fillStyle = job.color; c.fillRect(0, 0, job.w, job.h); }
  const strokes = () => job.grass(c, stroke);
  if (job.loops) clipped(c, job.loops, strokes); else strokes();
  app.scene.textures.addImage(key, canvas);
  show(job, key);
}

// A sheet of ready-made strokes per colour, made once and kept on the card
function sheet(color) {
  const key = 'stamps' + color;
  if (app.scene.textures.exists(key)) return key;
  const canvas = Object.assign(document.createElement('canvas'), { width: STAMP.shapes * STAMP.w * RES, height: STAMP.h * RES });
  const c = canvas.getContext('2d');
  c.scale(RES, RES);
  for (let v = 0; v < STAMP.shapes; v++) stroke(c, (v + 0.5) * STAMP.w, STAMP.h / 2, 0, STAMP.len, STAMP.wid, color, v * 37 + 5);
  const texture = app.scene.textures.addImage(key, canvas);
  for (let v = 0; v < STAMP.shapes; v++) texture.add(v, 0, v * STAMP.w * RES, 0, STAMP.w * RES, STAMP.h * RES);
  return key;
}
// GPU: the same strokes as copies straight into a texture. clip() becomes "erase everything outside",
// on a layer of its own so that in a full hill it would not erase the level below
function paintGpu(job) {
  const key = 'test' + count++, textures = app.scene.textures, { canvas, c } = blank(job);
  const add = k => textures.addDynamicTexture(k, canvas.width, canvas.height);
  const layer = add(job.loops ? key + 'layer' : key);
  layer.fill(parseInt(job.color.slice(1), 16));
  let strokes = 0;
  job.grass(null, (_, x, y, rotation, len, wid, color, seed) => {
    strokes++;
    layer.stamp(sheet(color), seed % STAMP.shapes, (x + job.pad) * RES, (y + job.pad) * RES, { rotation, scaleX: len / STAMP.len });
  });
  if (job.loops) {
    // One path on a CPU canvas: everything except the terrace
    c.beginPath();
    c.rect(-job.pad, -job.pad, job.w + job.pad * 2, job.h + job.pad * 2);
    for (const l of job.loops) trace(c, l);
    c.fill('evenodd');
    textures.addImage(key + 'outside', canvas);
    layer.erase(key + 'outside', canvas.width / 2, canvas.height / 2); // a texture is placed by its middle
  }
  layer.render();
  if (job.loops) {
    const picture = add(key);
    picture.draw(key + 'layer', canvas.width / 2, canvas.height / 2).render();
    textures.remove(key + 'layer');
    textures.remove(key + 'outside');
  }
  show(job, key);
  return strokes;
}

// Time from the click until a frame holding the picture has come back from the card
const timed = work => new Promise<number>(done => {
  drop();
  const start = performance.now();
  work();
  app.scene.game.events.once('postrender', () => {
    const gl = app.scene.game.renderer.gl;
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    done(performance.now() - start);
  });
});
async function median(work) {
  const times = [];
  for (let i = 0; i < RUNS; i++) times.push(await timed(work));
  return Math.round(times.sort((a, b) => a - b)[RUNS >> 1]);
}

export function gpuTest() {
  const buttons = [...document.querySelectorAll<any>('#gputest button, #gputest2 button')], out = document.getElementById('gpums');
  for (const b of buttons) b.onclick = async () => {
    b.blur();
    if (b.dataset.m === 'hide') return drop();
    const hill = b.dataset.t === 'gen', item = app.world.items.find(i => i.type === b.dataset.t), job = item && (hill ? hillJob : landJob)(item);
    if (!job || !app.scene.game.renderer.gl) { out.textContent = 'Needs a ' + (hill ? 'Hills' : 'Land') + ' and WebGL.'; return; }
    for (const o of buttons) o.disabled = true;
    out.textContent = 'Timing…';
    let strokes = 0;
    const plain = await median(() => {});
    const ms = await median(b.dataset.m === 'gpu' ? () => { strokes = paintGpu(job); } : () => paintNow(job));
    out.textContent = (hill ? 'Hill, ' : 'Land, ') + b.textContent + ': ' + ms + ' ms (an empty frame: ' + plain + ' ms)' + (strokes ? ', ' + strokes + ' strokes' : '');
    for (const o of buttons) o.disabled = false;
  };
}
