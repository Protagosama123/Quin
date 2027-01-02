import { editStarted, lap, lapsDone } from './meter';
import { app } from './state';
import { record, replay } from './spread';
import { shown, isTerrain, covers, T, facing, TYPES, SHADES, problem, sized, clamp, itemAt } from './world';
import { generated, outlines, EDGE, shapeCfg, hash } from './terrain';
import { paintLand, paintMound, paintHills, paintField, paintBoulder, paintSteps, paintTrail, flowing as smooth, PALETTE, num } from './paint';
import { hillPonds, pondTiles, drawTrees } from './sky';
import { pondShape, planWater, waterSystem } from './water';
import { settle } from './houses';
import { canGpu, gpuLandBlock, gpuPicture } from './gpu';
import { canopy, shape, cottage, block, hue, view, box, bounds } from './draw';

// ---------- painted pieces: each thing is painted once onto its own canvas, then only moved ----------
export const MARGIN = 56, pieces = new Map(); // slot -> { key, img }
app.paintCount = 0;
export const pending = new Map(); // slot -> a big piece still being painted, a slice per frame
export const SPREAD_PX = 1e6; // repaints larger than this are spread over frames
// A picture's canvas covers `box` (piece coordinates): the whole piece plus margin, a given rectangle, or 'painted' for just what gets drawn
export function piece(slot, key, w, h, x, y, depth, fast, paint, box: any = null, turn = false) {
  const old = pieces.get(slot), job = pending.get(slot);
  if (old && old.key === key && (fast || !old.fast)) { cancel(slot); old.img.setPosition(x + old.dx, y + old.dy).setDepth(depth); return; }
  if (job && job.key === key && !fast) { Object.assign(job, { x, y, depth }); return; }
  cancel(slot);
  // Water dressing is many small paintings. Done all at once they freeze the screen, so each waits its turn
  if (box === 'painted' && !fast && !turn) {
    pending.set(slot, { slot, key, x, y, depth, whole: job => piece(slot, key, w, h, job.x, job.y, job.depth, fast, paint, box, true) });
    return;
  }
  const full = w + MARGIN * 2, tall = h + MARGIN * 2, res = Math.min(fast ? 0.7 : 1.5, (fast ? 1600 : 4000) / Math.max(full, tall));
  if (box === 'painted') box = paintedArea(w, h, paint);
  box = evenBox(box || { x0: -MARGIN, y0: -MARGIN, x1: w + MARGIN, y1: h + MARGIN });
  const name = 'piece' + app.paintCount++;
  if (paint.gpu) {
    // Painted straight into a texture on the card. A repaint still waits its turn, one piece a frame
    const next = { slot, key, name, canvas: null, x, y, depth, fast, res, left: box.x0 + MARGIN, top: box.y0 + MARGIN, step: () => (paint.gpu(name, box, res), true) };
    if (old && !fast) { pending.set(slot, next); return; }
    next.step();
    show(next);
    return;
  }
  const wide = Math.ceil((box.x1 - box.x0) * res), high = Math.ceil((box.y1 - box.y0) * res);
  // Ground is painted on the CPU: it traces thousands of small strokes faster than a modest graphics chip does.
  // The canvas is our own, and Phaser gets it once painted
  const canvas = Object.assign(document.createElement('canvas'), { width: wide, height: high }), c = canvas.getContext('2d', { willReadFrequently: true });
  c.scale(res, res);
  c.translate(-box.x0, -box.y0);
  const next = { slot, key, name, canvas, x, y, depth, fast, res, left: box.x0 + MARGIN, top: box.y0 + MARGIN, step: null };
  // Only a repaint can wait: the old picture stays up meanwhile. A first paint or a drag preview is needed now
  // Land blocks are small, but there are many of them, so they wait their turn too
  if (old && !fast && (wide * high > SPREAD_PX || String(slot).startsWith('land:'))) { next.step = replay(c, record(paint)); pending.set(slot, next); return; }
  paint(c);
  show(next);
}
// The box around every painted pixel, on a grid of `step`; a blank picture gives the smallest box
export function paintedBox(data, w, h, step = 3) {
  let x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3]) {
    if (x < x0) x0 = x;
    if (x >= x1) x1 = x + 1;
    if (y < y0) y0 = y;
    y1 = y + 1;
  }
  if (!x1) return { x: 0, y: 0, w: 1, h: 1 };
  const x = x0 - x0 % step, y = y0 - y0 % step;
  return { x, y, w: Math.ceil((x1 - x) / step) * step, h: Math.ceil((y1 - y) / step) * step };
}
// Most of a water layer is empty. Its size is found on a small CPU canvas first, so the big one is never read back
const PROBE = 0.25;
let probe = null;
function paintedArea(w, h, paint) {
  probe ||= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const wide = Math.ceil((w + MARGIN * 2) * PROBE), high = Math.ceil((h + MARGIN * 2) * PROBE);
  probe.canvas.width = wide; // also wipes it
  probe.canvas.height = high;
  probe.scale(PROBE, PROBE);
  probe.translate(MARGIN, MARGIN);
  paint(probe);
  const found = paintedBox(probe.getImageData(0, 0, wide, high).data, wide, high, 1);
  const at = v => v / PROBE - MARGIN, pad = 4;
  return { x0: at(found.x) - pad, y0: at(found.y) - pad, x1: at(found.x + found.w) + pad, y1: at(found.y + found.h) + pad };
}
// Even edges land on whole canvas pixels at every scale in use, so a smaller canvas paints the same picture
export function evenBox({ x0, y0, x1, y1 }) {
  return { x0: 2 * Math.floor(x0 / 2), y0: 2 * Math.floor(y0 / 2), x1: 2 * Math.ceil(x1 / 2), y1: 2 * Math.ceil(y1 / 2) };
}
export function show({ slot, key, name, canvas, x, y, depth, fast, res, left = 0, top = 0 }) {
  const old = pieces.get(slot);
  if (canvas) app.scene.textures.addImage(name, canvas); // uploads it to the card; one painted there is already in place
  const dx = left - MARGIN, dy = top - MARGIN, img = app.scene.add.image(x + dx, y + dy, name).setOrigin(0).setScale(1 / res).setDepth(depth);
  pieces.set(slot, { key, img, fast, dx, dy });
  if (!old) return;
  // New strokes fade in over the old ones; nothing pops
  if (fast) return drop(old.img);
  img.setAlpha(0);
  app.scene.tweens.add({ targets: img, alpha: 1, duration: 180, onComplete: () => drop(old.img) });
}
export function cancel(slot) {
  const job = pending.get(slot);
  if (!job) return;
  pending.delete(slot);
}
// Set while land that a hill will cover is still showing, waiting for that hill to be painted
let held = false;
export const SLICE_MS = 8;
// Called every frame: carry on with unfinished pieces for a few milliseconds
export function finishPieces() {
  const until = performance.now() + SLICE_MS;
  while (pending.size) {
    const job = pending.values().next().value;
    if (job.whole) { pending.delete(job.slot); job.whole(job); }
    else if (job.step()) { pending.delete(job.slot); show(job); }
    else return; // a big one, carried on next frame
    if (!pending.size && held) { paintedFrom = ''; draw(); } // now the land it covers can go
    if (performance.now() >= until) return;
  }
}
export function drop(img) {
  if (!img.scene) return;
  const name = img.texture.key;
  img.destroy();
  app.scene.textures.remove(name);
}

// What the ground was last painted from. Scrolls, selections and hovering leave it alone
export let paintedFrom = '';
// Land is painted in blocks, so that the ones buried under a hill need no texture
export const LAND_BLOCK_TILES = 8;
export function landBlocks(r, underHill) {
  const size = LAND_BLOCK_TILES * T, w = r.w * T, h = r.d * T, out = [];
  for (let bz = 0; bz * LAND_BLOCK_TILES < r.d; bz++) for (let bx = 0; bx * LAND_BLOCK_TILES < r.w; bx++) {
    const x = bx * size, y = bz * size, bw = Math.min(size, w - x), bh = Math.min(size, h - y);
    // Hidden only when every tile of the block, and the ring round it, stands under a hill
    let hidden = true;
    for (let tz = y / T - 1; hidden && tz <= (y + bh) / T; tz++)
      for (let tx = x / T - 1; hidden && tx <= (x + bw) / T; tx++) hidden = underHill(r.x + tx, r.z + tz);
    // Outer blocks also own what spills past the land's edge; inner ones overlap by a pixel against seams
    const clip = { x0: x ? x - 1 : -MARGIN, y0: y ? y - 1 : -MARGIN, x1: x + bw < w ? x + bw + 1 : w + MARGIN, y1: y + bh < h ? y + bh + 1 : h + MARGIN };
    out.push({ name: bx + ',' + bz, x, y, w: bw, h: bh, clip, hidden });
  }
  return out;
}
export function paintLandBlock(c, r, front, { x, y, clip }) {
  const reach = 48; // longest grass stroke, so one that starts next door still arrives
  c.translate(-x, -y);
  c.beginPath();
  c.rect(clip.x0, clip.y0, clip.x1 - clip.x0, clip.y1 - clip.y0);
  c.clip();
  paintLand(c, r, front, (px, py) => px > clip.x0 - reach && px < clip.x1 + reach && py > clip.y0 - reach && py < clip.y1 + reach);
}

export function drawGround() {
  // Mid-drag only outlines are drawn (drawThings). Working out the whole world on every mouse move froze big maps
  if (app.preview) return;
  const state = JSON.stringify([shown(), app.world.tinted, !!app.preview]);
  if (state === paintedFrom) return;
  editStarted();
  const rects = shown().filter(isTerrain), heights = new Map();
  for (const type of ['land', 'gen', 'hill']) for (const r of rects.filter(i => i.type === type)) {
    const extra = type === 'gen' && generated(r).extra; // once a hill, not once a tile: looking it up is slow
    for (let z = r.z; z < r.z + r.d; z++) for (let x = r.x; x < r.x + r.w; x++) {
      if (!covers(r, x, z)) continue;
      const k = x * 65536 + z; // a number: text keys were a large part of every redraw
      heights.set(k, type === 'land' ? 1 : type === 'gen' ? 1 + extra[(z - r.z) * r.w + x - r.x] : (heights.get(k) || 0) + (r.h || 1));
    }
  }
  const at = (x, z) => heights.get(x * 65536 + z) || 0;
  const landAt = (x, z) => +rects.some(r => (r.type === 'land' || r.type === 'gen') && covers(r, x, z));
  const fast = !!app.preview, look = JSON.stringify([app.world.tinted, EDGE]), used = new Set();
  held = false;
  let depth = 1;
  const add = (it, key, paint, w = it.w * T, h = it.d * T, z = depth++) => {
    used.add(it.id);
    piece(it.id, look + key, w, h, it.x * T, it.z * T, z, fast, paint);
  };
  // Land is laid first but painted last: which of it shows depends on the hills over it
  const lands = rects.filter(i => i.type === 'land').map(r => ({ r, z: depth++ }));
  // A hill is painted by the card where there is one; the same painter draws on a canvas otherwise
  const onCard = paint => canGpu() ? { gpu: (name, box, res) => gpuPicture(name, box, res, paint) } : paint;
  for (const r of rects.filter(i => i.type === 'hill').sort((a, b) => b.w * b.d - a.w * a.d)) {
    const tier = Math.max(0, at(r.x + (r.w >> 1), r.z + (r.d >> 1)) - 1);
    add(r, JSON.stringify(['hill', r.w, r.d, r.h, r.round, r.id, tier]), onCard(c => paintMound(c, r, tier)));
  }
  for (const r of rects.filter(i => i.type === 'gen')) add(r, JSON.stringify(['gen', r.w, r.d, shapeCfg(r.cfg)]), onCard(c => paintHills(c, r)));
  const hills = rects.filter(i => i.type === 'gen').map(g => ({ g, extra: generated(g).extra }));
  const underHill = (x, z) => hills.some(({ g, extra }) =>
    x >= g.x && z >= g.z && x < g.x + g.w && z < g.z + g.d && extra[(z - g.z) * g.w + x - g.x] > 0);
  for (const { r, z } of lands) {
    const front = [];
    for (let x = 0; x < r.w; x++) if (!landAt(r.x + x, r.z + r.d)) front.push(x);
    const key = look + JSON.stringify(['land', r.w, r.d, r.id, front]);
    for (const block of landBlocks(r, underHill)) {
      const slot = 'land:' + r.id + ':' + block.name;
      // While a hill is still being painted the old one is on screen, so nothing under it goes yet
      if (block.hidden && !(pending.size && pieces.has(slot))) continue;
      held ||= block.hidden;
      used.add(slot);
      const paint = canGpu() ? { gpu: (name, box, res) => gpuLandBlock(name, box, res, r, front, block) } : c => paintLandBlock(c, r, front, block);
      piece(slot, key, block.w, block.h, r.x * T + block.x, r.z * T + block.y, z, fast, paint,
        { x0: block.clip.x0 - block.x, y0: block.clip.y0 - block.y, x1: block.clip.x1 - block.x, y1: block.clip.y1 - block.y });
    }
  }
  for (const f of shown().filter(i => i.type === 'field')) {
    const open = [];
    for (let y = 0; y < f.d; y++) for (let x = 0; x < f.w; x++) if (at(f.x + x, f.z + y) && !facing(at, f.x + x, f.z + y)) open.push([x, y]);
    add(f, JSON.stringify(['field', f.crop, f.id, open]), c => paintField(c, f, open));
  }
  for (const b of shown().filter(i => i.type === 'boulder')) add(b, JSON.stringify(['rock', b.w, b.d, b.id]), c => paintBoulder(c, b), b.w * T, b.d * T, 1e5 + (b.z + b.d * 0.85) * T);
  const roads = new Set(shown().filter(i => i.type === 'path').map(i => i.x + ',' + i.z));
  for (const it of shown().filter(i => i.type === 'path')) {
    const joins = [[0, -1], [1, 0], [0, 1], [-1, 0]].filter(([dx, dz]) => roads.has(it.x + dx + ',' + (it.z + dz)));
    const face = facing(at, it.x, it.z), mid = { x: 16, y: 16 };
    add(it, JSON.stringify(['path', joins, face, it.x, it.z]), c => {
      if (face) return paintSteps(c, 16, 0, T, it.x + it.z * 7);
      if (!joins.length) paintTrail(c, { x: 10, y: 16 }, { x: 22, y: 16 }, it.x + it.z * 7);
      joins.forEach(([dx, dz], i) => paintTrail(c, mid, { x: 16 + dx * 15, y: 16 + dz * 15 }, it.x * 5 + it.z * 11 + i));
    }, T, T);
  }
  // Water lies over the ground and cliffs, under every shadow, tree and walker
  const bare = new Set();
  for (const o of shown()) if (o.type === 'path' || o.type === 'field' || o.type === 'boulder')
    for (let z = o.z; z < o.z + (o.d || 1); z++) for (let x = o.x; x < o.x + (o.w || 1); x++) bare.add(x + ',' + z);
  const pools = [];
  for (const r of [...shown().filter(i => i.type === 'pond'), ...hillPonds(at, bare)]) {
    const tiles = pondTiles(r, at, bare);
    pools.push({ it: r, tiles, shape: pondShape(r, tiles), key: JSON.stringify([r.x, r.z, r.w, r.d, r.id, tiles]) });
  }
  lap('Ground');
  const flowing = planWater(pools, at, bare, look);
  lap('River routes');
  waterSystem(pools, flowing, at, fast, used, look);
  app.waterTiles = flowing.wet;
  app.deepTiles = new Set(pools.flatMap(({ it, tiles }) => tiles.map(p => (it.x + p.x) + ',' + (it.z + p.y))));
  lap('Water');
  settle(at);
  lap('Houses');
  for (const [slot, p] of pieces) if (!used.has(slot)) {
    pieces.delete(slot);
    // Land leaves a moment late, so a hill fading in over it never shows bare paper
    if (String(slot).startsWith('land:') && !fast) app.scene.time.delayedCall(250, () => drop(p.img));
    else drop(p.img);
  }
  for (const slot of pending.keys()) if (!used.has(slot)) cancel(slot);
  lap('Ground');
  drawTrees(fast, at);
  lap('Trees');
  lapsDone();
  paintedFrom = state;
}

// The card can be reset (driver crash, long sleep). What was painted straight onto it is gone then
export function repaintAll() {
  for (const p of pieces.values()) p.key = '';
  paintedFrom = '';
  draw();
}

// Bare cream paper behind everything, with a little grain
export function makePaper() {
  const tex = app.scene.textures.createCanvas('paper', 256, 256), c = tex.context;
  c.fillStyle = PALETTE.paper;
  c.fillRect(0, 0, 256, 256);
  c.strokeStyle = PALETTE.grain;
  c.lineCap = 'round';
  for (let i = 0; i < 420; i++) {
    const x = 6 + hash(i, 1, 1) * 244, y = 6 + hash(i, 2, 1) * 244, a = hash(i, 3, 1) * 6.3, len = 1 + hash(i, 4, 1) * 5;
    c.lineWidth = 0.6 + hash(i, 5, 1);
    c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); c.stroke();
  }
  tex.refresh();
  return app.scene.add.tileSprite(0, 0, 256, 256, 'paper').setOrigin(0).setDepth(0);
}

// Resize handles sit on the corners and edge middles of the selected land or hill
export function handles(r) {
  const xs = { w: r.x * T, '': (r.x + r.w / 2) * T, e: (r.x + r.w) * T };
  const zs = { n: r.z * T, '': (r.z + r.d / 2) * T, s: (r.z + r.d) * T };
  const out = [];
  for (const v in zs) for (const h in xs) if (v + h) out.push({ dir: v + h, x: xs[h], y: zs[v] });
  return out;
}

export function dab(g, x, y, body, light, size = 1) {
  g.fillStyle(num(body)).fillEllipse(x, y, 17 * size, 15 * size);
  g.fillStyle(num(light)).fillEllipse(x - 3 * size, y - 3 * size, 6 * size, 3 * size);
}
export function drawThings() {
  app.things.clear();
  app.things.setDepth(1e6);
  const list = [];
  const push = (bottom, paint) => list.push({ bottom, paint });
  for (const it of shown()) {
    if (TYPES[it.type].terrain || it.type === 'path' || it.type === 'field' || it.type === 'grass' || it.type === 'pond' || it.type === 'boulder' || (app.playing && it.type === 'spawn')) continue;
    if (it.type === 'forest') {
      for (let z = it.z; z < it.z + it.d; z++) for (let x = it.x; x < it.x + it.w; x++) {
        const seed = Math.abs(x * 37 + z * 61);
        push((z + 1) * T, () => canopy(x * T + 12 + seed % 9, z * T + 12 + seed % 7, 17 + seed % 4, seed));
      }
      continue;
    }
    const s = shape(it);
    const jx = it.type === 'hut' ? (it.id * 7) % 9 - 4 : 0, jy = it.type === 'hut' ? (it.id * 5) % 7 - 3 : 0;
    push(s.bottom + jy, () => {
      // The neutral view keeps plain boxes
      if (app.world.tinted && it.type === 'house') cottage(s.x, s.w, s.bottom, 30, 28, it.shade);
      else if (app.world.tinted && it.type === 'hut') cottage(s.x + jx, s.w, s.bottom + jy, 18, 17, it.shade);
      else if (app.world.tinted && it.type === 'tree') canopy(s.x + 8, s.bottom - 20, 14, it.id);
      else if (it.type === 'spawn') dab(app.things, s.x + s.w / 2, (it.z + 0.5) * T, 'mark', 'w2');
      else {
        app.things.fillStyle(0x000000, 0.2).fillRect(s.x + 4, s.bottom - 4, s.w, 7);
        block(app.things, it.type === 'rock' ? hue(SHADES[it.shade], 0xc9c6bb) : SHADES[it.shade], s.x, s.bottom, s.w, s.top, s.front);
      }
    });
  }
  app.hero.setVisible(!!app.player);
  if (app.player) {
    const x = app.player.x * T + T / 2, y = app.player.z * T + T / 2 + 6;
    app.hero.setPosition(x, y).setDepth(1e5 + y); // sorts by her feet, like the trees
  }
  // Nearer things are drawn over farther ones
  list.sort((a, b) => a.bottom - b.bottom).forEach(i => i.paint());
  if (app.playing) return;
  const sel = shown().find(i => i.id === app.selected);
  const outline = (it, color) => {
    const t = TYPES[it.type];
    app.things.lineStyle(2 / view.zoom, color).strokeRect(it.x * T, it.z * T, (it.w || t.w) * T, (it.d || t.d) * T);
  };
  // Anything left hanging by a terrain change is marked in red
  for (const i of shown()) if (problem(i)) outline(i, 0xb91c1c);
  if (sel) outline(sel, 0x18181b);
  if (sel && sized(sel)) {
    const size = 10 / view.zoom;
    for (const h of handles(sel)) {
      box(app.things, 0xffffff, h.x - size / 2, h.y - size / 2, size, size);
      app.things.lineStyle(1.5 / view.zoom, 0x18181b).strokeRect(h.x - size / 2, h.y - size / 2, size, size);
    }
  }
  if (app.preview) drawOutlines();
  if (app.ghost && !sized(app.ghost)) {
    const bad = problem(app.ghost);
    const s = shape(app.ghost);
    app.things.fillStyle(bad ? 0x18181b : 0xffffff, 0.55).fillRect(s.x, s.bottom - s.top - s.front, s.w, s.top + s.front);
    outline(app.ghost, bad ? 0x18181b : 0xffffff);
  }
}

// Ground is only painted on release, so a dragged thing shows as its outline
function drawOutlines() {
  app.things.lineStyle(3 / view.zoom, 0x18181b);
  for (const it of app.preview) {
    if (!sized(it) || app.world.items.includes(it)) continue;
    const x = it.x * T, y = it.z * T;
    if (it.type === 'pond') app.things.fillStyle(num('q2'), 0.7).fillEllipse(x + it.w * T / 2, y + it.d * T / 2, it.w * T * 0.86, it.d * T * 0.82);
    // A moved hill keeps its shape, so its base can be shown. A new size would have to be generated on every step
    else if (it.type === 'gen' && app.drag?.mode === 'move')
      for (const loop of outlines(generated(it).extra, it.w, it.d, 1))
        app.things.strokePoints(smooth(loop.map(q => ({ x: x + q.x * T, y: y + q.y * T }))), true, true);
    else app.things.strokeRect(x, y, it.w * T, it.d * T);
  }
}

export function draw() {
  if (!app.scene) return;
  drawGround();
  drawThings();
}

// The camera follows the player in Play, and is free to pan and zoom otherwise
export function aim() {
  const cam = app.scene.cameras.main;
  cam.setZoom(app.player ? 2 : view.zoom);
  if (app.player) cam.centerOn(app.player.x * T + T / 2, app.player.z * T + T / 2);
  else cam.centerOn(view.x, view.y);
}
export function fit() {
  const { x0, z0, x1, z1 } = bounds();
  view.x = (x0 + x1) * T / 2;
  view.y = (z0 + z1) * T / 2;
  view.zoom = fitZoom();
}
// The zoom at which the whole world fits the screen
export function fitZoom() {
  const { x0, z0, x1, z1 } = bounds();
  return clamp(Math.min(app.scene.scale.width / ((x1 - x0 + 2) * T), app.scene.scale.height / ((z1 - z0 + 3) * T)), 0.2, 2);
}

// Where the pointer is, in the world's pixels
export function point(e) {
  const r = app.scene.game.canvas.getBoundingClientRect();
  return { px: view.x + (e.clientX - r.left - r.width / 2) / view.zoom, py: view.y + (e.clientY - r.top - r.height / 2) / view.zoom };
}
export function pick(e) {
  const { px, py } = point(e);
  const x = Math.floor(px / T), z = Math.floor(py / T);
  // Frontmost drawn block under the pointer wins, then the tile, then the smallest hill or land
  const front = app.world.items.filter(i => !sized(i) && i.type !== 'path').sort((a, b) => shape(b).bottom - shape(a).bottom).find(i => {
    const s = shape(i);
    return px >= s.x && px <= s.x + s.w && py >= s.bottom - s.top - s.front && py <= s.bottom;
  });
  const rank = i => i.type === 'land' || i.type === 'gen' ? 2 : i.type === 'hill' ? 1 : 0;
  const under = app.world.items.filter(i => sized(i) && covers(i, x, z))
    .sort((a, b) => rank(a) - rank(b) || a.w * a.d - b.w * b.d)[0];
  return { cell: [x, z], px, py, item: front || itemAt(x, z) || under || null };
}
