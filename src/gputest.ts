// Temporary speed test: the flat land's grass, painted as Quin does now and as the graphics card would
import { app } from './state';
import { T } from './world';
import { grassField, stroke, ink } from './paint';

const RES = 1.5, RUNS = 5, STAMP = { shapes: 8, len: 62, wid: 16, w: 84, h: 28 };
let shown = null, count = 0;

function drop() {
  if (!shown) return;
  const key = shown.texture.key;
  shown.destroy();
  app.scene.textures.remove(key);
  shown = null;
}
const show = (land, key) => { shown = app.scene.add.image(land.x * T, land.z * T, key).setOrigin(0).setScale(1 / RES).setDepth(8e5); };
const grass = (c, land, draw) => grassField(c, 0, 0, land.w * T, land.d * T, 2, 11, undefined, draw);

// Today: trace every stroke on a CPU canvas, then upload it
function paintNow(land) {
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.ceil(land.w * T * RES), height: Math.ceil(land.d * T * RES) });
  const c = canvas.getContext('2d', { willReadFrequently: true }), key = 'test' + count++;
  c.scale(RES, RES);
  c.fillStyle = ink('g2');
  c.fillRect(0, 0, land.w * T, land.d * T);
  grass(c, land, stroke);
  app.scene.textures.addImage(key, canvas);
  show(land, key);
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
// GPU: the same strokes in the same places, drawn as copies straight into a texture
function paintGpu(land) {
  const key = 'test' + count++;
  const picture = app.scene.textures.addDynamicTexture(key, Math.ceil(land.w * T * RES), Math.ceil(land.d * T * RES));
  picture.fill(parseInt(ink('g2').slice(1), 16));
  let strokes = 0;
  grass(null, land, (c, x, y, rotation, len, wid, color, seed) => {
    strokes++;
    picture.stamp(sheet(color), seed % STAMP.shapes, x * RES, y * RES, { rotation, scaleX: len / STAMP.len });
  });
  picture.render();
  show(land, key);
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
  const buttons = [...document.querySelectorAll<any>('#gputest button')], out = document.getElementById('gpums');
  for (const b of buttons) b.onclick = async () => {
    b.blur();
    const land = app.world.items.find(i => i.type === 'land');
    if (b.dataset.m === 'hide') return drop();
    if (!land || !app.scene.game.renderer.gl) { out.textContent = 'Needs a Land and WebGL.'; return; }
    for (const o of buttons) o.disabled = true;
    out.textContent = 'Timing…';
    let strokes = 0;
    const plain = await median(() => {});
    const ms = await median(b.dataset.m === 'gpu' ? () => { strokes = paintGpu(land); } : () => paintNow(land));
    out.textContent = b.textContent + ': ' + ms + ' ms (an empty frame: ' + plain + ' ms)' + (strokes ? ', ' + strokes + ' strokes' : '');
    for (const o of buttons) o.disabled = false;
  };
}
