import { app } from './state';
import { plantTexture, TREE_PARTS, crown, plant, TREE_KINDS, TREE_FOOT, TREE_H, meadows, GRASS_KINDS, GRASS_FOOT, GRASS_H } from './trees';
import { lamp, homes, HOUSE_FOOT, HOUSE_H } from './houses';
import { clamp, T, shown, covers } from './world';
import { PALETTE, stroke, ink } from './paint';
import { gustAt, WIND, weights, clumpPose, breezeAt, phaseAt } from './wind';
import { hash, generated, fbm } from './terrain';
import { flowWater } from './water';

// ---------- day and night ----------
// The wash laid over everything, by hour. White leaves the paint exactly as it is
export const SKY = [[0, 0x5a6aa8], [4.5, 0x5f6ca6], [6, 0xffc4a0], [7.5, 0xffe9cf], [9, 0xffffff], [15, 0xffffff], [17, 0xffdfb0], [18.3, 0xf59a6b], [19.5, 0x7b75ad], [21, 0x5a6aa8], [24, 0x5a6aa8]];
export function skyAt(h) {
  const i = Math.max(1, SKY.findIndex(k => k[0] >= h)), [h0, a] = SKY[i - 1], [h1, b] = SKY[i], t = (h - h0) / (h1 - h0);
  return [16, 8, 0].reduce((out, bit) => out | Math.round(((a >> bit) & 255) * (1 - t) + ((b >> bit) & 255) * t) << bit, 0);
}
// from/to: the two sun paintings being blended by mix. reach: how far the shadow falls to the right
export function sunAt(h) {
  const day = p => ({ reach: 20 * Math.cos(p * Math.PI), stretch: 1 + 0.9 * Math.max(0, 0.707 - Math.sin(p * Math.PI)) });
  const night = { reach: 14, stretch: 1 };
  if (h >= 6 && h <= 18) {
    const f = (h - 6) / 3, from = Math.min(Math.floor(f), 3);
    return { from, to: from + 1, mix: f - from, shade: 1, ...day((h - 6) / 12) };
  }
  // Twilight: the old shadow fades out before the new one fades in
  if (h > 18 && h < 19.5) {
    const t = (h - 18) / 1.5;
    return { from: 4, to: 1, mix: t, ...(t < 0.5 ? { ...day(1), shade: 1 - t * 2 } : { ...night, shade: (t - 0.5) * 0.7 }) };
  }
  if (h > 4.5 && h < 6) {
    const t = (h - 4.5) / 1.5;
    return { from: 1, to: 0, mix: t, ...(t < 0.5 ? { ...night, shade: 0.35 * (1 - t * 2) } : { ...day(0), shade: t * 2 - 1 }) };
  }
  return { from: 1, to: 1, mix: 0, shade: 0.35, ...night };
}

export let hour = 9; export let cycle = 0; export let dayLength = 30; app.dusk = null; // cycle: seconds for a whole day, 0 while paused // cycle: seconds for a whole day, 0 while paused
export let sunNow = sunAt(hour);
// Give one tree its light: two paintings per clump cross-faded, and its shadow swung away from the sun
export function light(obj) {
  const { from, to, mix, reach, stretch, shade } = sunNow, size = obj.scaleX * 2;
  obj.list.forEach((img, n) => {
    if (n < 2) return img.setTexture(plantTexture('tree', obj.v, n));
    const part = 2 + ((n - 2) >> 1), over = n & 1;
    img.setTexture(plantTexture('tree', obj.v, part, over ? to : from)).setAlpha(over ? mix : 1);
  });
  obj.shade.list.forEach((img, i) => img.setTexture(plantTexture('tree', obj.v, TREE_PARTS + i)).setAlpha(shade));
  obj.shade.setPosition(obj.x + (reach - 14 * stretch) * size, obj.y).setScale(size / 2 * stretch, size / 2);
}
export function setHour(h) {
  hour = ((h % 24) + 24) % 24;
  sunNow = sunAt(hour);
  if (app.dusk) app.dusk.setFillStyle(overcast(skyAt(hour)));
  for (const obj of groves.values()) if (obj.kind === 'tree') light(obj); else if (obj.glow) obj.glow.setAlpha(lamp(hour));
  const input = document.getElementById('hour'), text = document.getElementById('clock');
  if (!input) return;
  (input as any).value = hour;
  text.textContent = String(Math.floor(hour)).padStart(2, '0') + ':' + String(Math.floor(hour % 1 * 60)).padStart(2, '0');
}
export function skyPanel() {
  const box = document.getElementById('sky'), input = document.getElementById('hour'), run = document.getElementById('run'), lengths = [...document.querySelectorAll<any>('#daylength button')];
  const show = () => { run.textContent = cycle ? 'Pause' : 'Play day'; };
  input.oninput = () => { cycle = 0; show(); setHour(Number((input as any).value) % 24); };
  input.onchange = () => input.blur(); // so the arrow keys go back to walking
  run.onclick = () => { cycle = cycle ? 0 : dayLength; show(); run.blur(); }; // blur, so Space and arrows stay with the walker
  for (const b of lengths) b.onclick = () => {
    dayLength = Number(b.dataset.s);
    if (cycle) cycle = dayLength;
    for (const o of lengths) o.classList.toggle('on', o === b);
    b.blur();
  };
  const modes = [...document.querySelectorAll<any>('#rainmode button')];
  for (const b of modes) b.onclick = () => {
    rain.mode = b.dataset.m;
    for (const o of modes) o.classList.toggle('on', o === b);
    b.blur();
  };
  const wet = document.getElementById('rainrun');
  wet.onclick = () => { rain.paused = !rain.paused; wet.textContent = rain.paused ? 'Play rain' : 'Pause rain'; wet.blur(); };
  box.hidden = false;
  show();
  setHour(hour);
}

// ---------- rain: it never stops in this world, it only changes strength ----------
export const RAIN = {
  light: 0.15, medium: 0.45, heavy: 1,   // 1 fills the screen with `drops`
  drops: 700, splashes: 90,
  calm: [90, 240],                       // real seconds between downpours
  storm: [20, 40],                       // and how long one lasts
  ease: 0.35                             // how fast it builds up or dies down, per second
};
export const between = ([a, b]: number[]) => a + Math.random() * (b - a);
// Light by day, medium by night, sliding over two hours at dawn and dusk
export function nightness(h) {
  if (h >= 7 && h <= 17) return 0;
  if (h >= 19 || h <= 5) return 1;
  return h > 12 ? (h - 17) / 2 : (7 - h) / 2;
}
export const rain = { paused: true, mode: 'auto', amount: 0, storm: false, wait: between(RAIN.calm), drops: [], splashes: [], painted: 0 };
export function rainTarget() {
  if (rain.paused) return 0;
  if (rain.mode !== 'auto') return RAIN[rain.mode];
  return rain.storm ? RAIN.heavy : RAIN.light + (RAIN.medium - RAIN.light) * nightness(hour);
}
export const rainName = a => (a < 0.3 ? 'Light' : a < 0.7 ? 'Medium' : 'Heavy');
// A downpour takes some of the light with it
export function overcast(color) {
  const k = clamp((rain.amount - 0.3) / 0.7, 0, 1);
  return [[16, 0x8f], [8, 0x9b], [0, 0xb5]].reduce((out, [bit, grey]) => out | Math.round(((color >> bit) & 255) * (1 - k + k * grey / 255)) << bit, 0);
}
export function rainTextures() {
  if (app.scene.textures.exists('drop')) return;
  const paint = (name, w, h, draw) => {
    const tex = app.scene.textures.createCanvas(name, w, h), c = tex.context;
    c.fillStyle = PALETTE.paper;
    c.beginPath();
    draw(c);
    c.fill();
    tex.refresh();
  };
  // A thin tapered stroke, and a pair of flat flicks where it lands
  paint('drop', 4, 36, c => { c.moveTo(2, 0); c.lineTo(3.4, 30); c.lineTo(2, 36); c.lineTo(0.8, 30); });
  paint('splash', 20, 8, c => { c.ellipse(4, 4, 4, 1.6, 0.4, 0, 6.3); c.ellipse(15, 3, 4, 1.4, -0.4, 0, 6.3); });
}
export function pour(dt) {
  rainTextures();
  if (!rain.paused) rain.wait -= dt;
  if (rain.wait <= 0) { rain.storm = !rain.storm; rain.wait = between(rain.storm ? RAIN.storm : RAIN.calm); }
  const step = (rain.paused ? 2 : RAIN.ease) * dt;
  rain.amount += clamp(rainTarget() - rain.amount, -step, step);

  const cam = app.scene.cameras.main, view = cam.worldView, zoom = cam.zoom;
  const W = app.scene.scale.width, H = app.scene.scale.height;
  const count = rain.amount * RAIN.drops * clamp(W * H / 1e6, 0.3, 1.5);
  const slant = 0.12 + 0.18 * Math.min(gustAt(view.x + view.width / 2, view.y + view.height / 2, windTime), 1.2);
  while (rain.drops.length < count) rain.drops.push({ x: Math.random() * W, y: Math.random() * H, far: Math.random(), img: app.scene.add.image(0, 0, 'drop').setDepth(8e5) });
  rain.drops.forEach((d, i) => {
    // The last drop fades with the fraction, so the rain thickens and thins without popping
    const show = clamp(count - i, 0, 1);
    d.img.setVisible(show > 0);
    if (!show) return;
    const speed = 620 + d.far * 420;
    d.x = (d.x + speed * slant * dt) % W;
    d.y += speed * dt;
    if (d.y > H + 20) { d.y = -20; d.x = Math.random() * W; }
    d.img.setPosition(view.x + d.x / zoom, view.y + d.y / zoom).setRotation(-Math.atan(slant)).setScale((0.55 + d.far * 0.55) / zoom).setAlpha(show * (0.25 + d.far * 0.3));
  });

  // Splashes stay where they landed on the ground, so they don't slide when the view moves
  const hits = Math.round(rain.amount * RAIN.splashes);
  while (rain.splashes.length < hits) rain.splashes.push({ life: Math.random() * 0.3, x: 0, y: 0, img: app.scene.add.image(0, 0, 'splash').setDepth(8e5).setAlpha(0) });
  rain.splashes.forEach((p, i) => {
    p.life -= dt;
    if (p.life <= 0) {
      p.live = i < hits;
      p.life = 0.22 + Math.random() * 0.15;
      p.x = view.x + Math.random() * view.width;
      p.y = view.y + Math.random() * view.height;
    }
    const age = clamp(1 - p.life / 0.37, 0, 1);
    p.img.setVisible(!!p.live).setPosition(p.x, p.y).setScale((0.3 + age * 0.45)).setAlpha(0.6 * (1 - age));
  });

  if (app.dusk) app.dusk.setFillStyle(overcast(skyAt(hour)));
  const text = document.getElementById('rainnow');
  if (text) text.textContent = rain.paused ? 'Paused' : rainName(rain.amount);
}

export let windTime = 0, poseClock = 0;
export function blow(dt) {
  windTime += dt;
  poseClock += dt;
  const tick = poseClock >= WIND.tick;
  if (tick) poseClock %= WIND.tick;
  const k = 2 * Math.PI / WIND.period, view = app.scene.cameras.main.worldView;
  for (const obj of groves.values()) {
    if (obj.kind === 'tree') { // the whole tree is one spring that the gust pushes
      obj.speed += (k * k * (WIND.push * (1 + Math.max(0, rain.amount - 0.2)) * gustAt(obj.x, obj.y, windTime) - obj.lean) - 2 * WIND.damping * k * obj.speed) * dt;
      obj.lean += obj.speed * dt;
    }
    if (!tick || obj.x < view.x - 60 || obj.x > view.right + 60 || obj.y < view.y - 20 || obj.y > view.bottom + 110) continue;
    if (obj.kind === 'tree') {
      const size = obj.scaleX, w = weights(obj.v), { sorted } = crown(obj.v);
      sorted.forEach(([dx, dy], i) => {
        const x = obj.x + dx * size * 2, y = obj.y + dy * size * 2;
        const p = clumpPose(w[i], obj.lean, breezeAt(x, y, windTime), gustAt(x, y, windTime), phaseAt(x, y, windTime));
        obj.list[2 + i * 2].setPosition(p.x / size, p.y / size);
        obj.list[3 + i * 2].setPosition(p.x / size, p.y / size);
        obj.shade.list[i].setPosition(p.x / obj.shade.scaleX, p.y / size);
      });
    } else if (obj.kind === 'grass') {
      const gust = gustAt(obj.x, obj.y, windTime), breeze = breezeAt(obj.x, obj.y, windTime);
      const swing = 0.5 - 0.5 * Math.cos(phaseAt(obj.x, obj.y, windTime));
      const bend = clamp(Math.round(gust + (0.9 * breeze + 1.8 * gust) * swing), 0, 3);
      if (bend !== obj.bend) obj.setTexture(plantTexture('grass', obj.v, obj.bend = bend));
    }
  }
}

export const groves = new Map(); // slot -> a tree (container of layers) or a grass clump (image)
export function fade(img, alpha, done?) {
  app.scene.tweens.killTweensOf(img);
  app.scene.tweens.add({ targets: img, alpha, duration: 180, onComplete: done });
}
export function drawTrees(fast, at) {
  const used = new Set();
  const put = (slot, kind, v, px, py, size, foot) => {
    used.add(slot);
    let obj = groves.get(slot);
    if (obj && kind === 'tree' && obj.v !== v) { obj.shade.destroy(); obj.destroy(); obj = null; }
    const fresh = !obj;
    if (fresh) {
      if (kind === 'tree') {
        obj = app.scene.add.container(px, py);
        for (let n = 0; n < 2 + (TREE_PARTS - 2) * 2; n++) obj.add(app.scene.add.image(0, 0, plantTexture(kind, v, n < 2 ? n : 2 + ((n - 2) >> 1))).setOrigin(0.5, foot));
        // Shadows live in their own layer on the ground, beneath every tree, clump and walker
        const shade = app.scene.add.container(px, py);
        for (let i = 0; i < TREE_PARTS - 2; i++) shade.add(app.scene.add.image(0, 0, plantTexture(kind, v, TREE_PARTS + i)).setOrigin(0.5, foot));
        Object.assign(obj, { lean: 0, speed: 0, shade: shade.setAlpha(fast ? 1 : 0) });
      } else obj = app.scene.add.image(px, py, plantTexture(kind, v)).setOrigin(0.5, foot);
      Object.assign(obj, { kind, v, bend: 0 }).setAlpha(fast ? 1 : 0);
      groves.set(slot, obj);
    }
    // The tint may have been switched since these were made
    if (kind === 'tree') {
      obj.setPosition(px, py).setScale(size / 2);
      light(obj);
      obj.shade.setDepth(1e4 + py);
      if (fast) obj.shade.setAlpha(1); else if (obj.shade.alpha < 1) fade(obj.shade, 1);
    }
    else { obj.v = v; obj.setTexture(plantTexture(kind, v, obj.bend)); }
    // Depth follows the foot, so whatever stands farther south is drawn in front
    obj.setPosition(px, py).setScale(size / 2).setDepth(1e5 + py);
    if (fast) obj.setAlpha(1); else if (obj.alpha < 1) fade(obj, 1);
  };
  app.reflectStale = true;
  app.trunks = new Set();
  for (const t of plant()) {
    const r = n => hash(t.x, t.z, t.seed + n);
    app.trunks.add(t.x + ',' + t.z);
    put(t.slot, 'tree', Math.floor(r(61) * TREE_KINDS), (t.x + 0.5) * T + (r(62) - 0.5) * 8, (t.z + 0.75) * T + (r(63) - 0.5) * 6, 0.85 + r(64) * 0.3, TREE_FOOT / TREE_H);
  }
  // Two staggered clumps a tile, so someone walking through is hidden to the knees
  for (const g of meadows(at)) for (let n = 0; n < 2; n++) {
    const r = m => hash(g.x * 2 + n, g.z, 800 + m);
    put('g:' + g.x + ',' + g.z + ':' + n, 'grass', Math.floor(r(1) * GRASS_KINDS), (g.x + 0.28 + n * 0.44) * T + (r(2) - 0.5) * 6, (g.z + 0.45 + n * 0.45) * T + (r(3) - 0.5) * 4, 0.9 + r(4) * 0.25, GRASS_FOOT / GRASS_H);
  }
  for (const h of homes) {
    const slot = 'h:' + h.x + ',' + h.z, px = (h.x + 1) * T, py = (h.z + 0.85) * T;
    put(slot, 'house', h.v, px, py, 1, HOUSE_FOOT / HOUSE_H);
    const obj = groves.get(slot);
    if (!obj.glow) obj.glow = app.scene.add.image(px, py, plantTexture('glow', h.v)).setOrigin(0.5, HOUSE_FOOT / HOUSE_H);
    obj.glow.setTexture(plantTexture('glow', h.v)).setPosition(px, py).setScale(0.5).setDepth(9.5e5).setAlpha(lamp(hour));
    // A few tufts against the corners, so the walls don't sit on the ground like a sticker
    [[-2, 0.9], [2 * T + 2, 0.95]].forEach(([dx, dz], n) => put(slot + ':' + n, 'grass', (h.x + n) % GRASS_KINDS, h.x * T + dx, (h.z + dz) * T, 0.55, GRASS_FOOT / GRASS_H));
  }
  for (const [slot, img] of groves) if (!used.has(slot)) {
    groves.delete(slot);
    if (img.glow) img.glow.destroy();
    for (const part of [img, img.shade]) if (part) { if (fast) part.destroy(); else fade(part, 0, () => part.destroy()); }
  }
}

// A pond the user drags out, on land or on a hill: a rounded pool that stays off the cliff faces
export function pondTiles(it, at, bare) {
  const list = [], level = at(it.x + (it.w >> 1), it.z + (it.d >> 1));
  for (let y = 0; y < it.d; y++) for (let x = 0; x < it.w; x++) {
    const X = it.x + x, Z = it.z + y, k = at(X, Z);
    if (((x + 0.5 - it.w / 2) / (it.w / 2)) ** 2 + ((y + 0.5 - it.d / 2) / (it.d / 2)) ** 2 > 1.1) continue;
    if (!k || k !== level || bare.has(X + ',' + Z) || at(X, Z + 1) < k || (k > 1 && at(X, Z + 2) < k) || at(X, Z - 1) > k) continue; // never up against a cliff face
    list.push({ x, y });
  }
  return list;
}

app.waterTiles = new Set();
app.deepTiles = new Set(); // pond tiles, too deep to walk through; streams can be waded // pond tiles, too deep to walk through; streams can be waded

// Every hill brings two ponds: a still one on its top (level 3 or 4), and one low down (level 1, less often 2) that may send out a stream
export const HILL_PONDS = [[7, 5], [6, 4], [5, 4], [4, 3]], STREAM_CHANCE = { 1: 0.6, 2: 0.3 };
export function hillPonds(at, bare) {
  const made = [], taken = new Set(bare);
  const claim = (x, z) => { for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) taken.add((x + dx) + ',' + (z + dz)); };
  for (const o of shown()) if (o.type === 'pond') for (let z = o.z; z < o.z + o.d; z++) for (let x = o.x; x < o.x + o.w; x++) claim(x, z);
  for (const hill of shown().filter(i => i.type === 'gen')) {
    const { extra, stairs, dirt } = generated(hill), seed = hill.cfg.seed, top = extra.reduce((a, b) => Math.max(a, b), 0);
    for (const k of stairs) { const [x, y] = k.split(',').map(Number); claim(hill.x + x, hill.z + y); }
    for (const i of dirt) claim(hill.x + i % hill.w, hill.z + Math.floor(i / hill.w));
    const dig = (level, n) => {
      for (const [w, d] of HILL_PONDS) {
        let best = null;
        for (let z = hill.z; z <= hill.z + hill.d - d; z++) for (let x = hill.x; x <= hill.x + hill.w - w; x++) {
          const cx = x + (w >> 1), cz = z + (d >> 1);
          if (at(cx, cz) !== level + 1) continue; // at() counts the flat land as 1
          const pond = { id: 100000 + hill.id * 10 + n, type: 'pond', x, z, w, d, streams: 0 };
          const tiles = pondTiles(pond, at, taken);
          let full = 0;
          for (let b = 0; b < d; b++) for (let a = 0; a < w; a++) if (((a + 0.5 - w / 2) / (w / 2)) ** 2 + ((b + 0.5 - d / 2) / (d / 2)) ** 2 <= 1.1) full++;
          if (tiles.length < full || !tiles.every(t => covers(hill, x + t.x, z + t.y))) continue;
          const rank = fbm(x / 9, z / 9, seed + 610 + n) + hash(x, z, seed + 612) * 0.15;
          if (!best || rank > best.rank) best = { pond, tiles, rank };
        }
        if (!best) continue;
        for (const t of best.tiles) claim(best.pond.x + t.x, best.pond.z + t.y);
        made.push(best.pond);
        return best.pond;
      }
    };
    if (top >= 3) dig(top, 0);
    const first = hash(seed, 1, 611) < 0.7 ? 1 : 2;
    for (const level of [first, 3 - first]) {
      if (level > top || (top >= 3 && level === top)) continue;
      const low = dig(level, 1);
      if (!low) continue;
      low.streams = hash(seed, 2, 611) < STREAM_CHANCE[level] ? 1 : 0;
      break;
    }
  }
  return made;
}

app.reflectStale = true; export let waterClock = 0;

// One brush mark per colour, painted once, then moved and faded to make the water live
export function mark(tone) {
  const name = 'mark-' + tone + (app.world.tinted ? 'c' : 'n');
  if (!app.scene.textures.exists(name)) {
    const tex = app.scene.textures.createCanvas(name, 96, 28), c = tex.context;
    c.scale(2, 2);
    stroke(c, 24, 7, 0, 40, 8, ink(tone), 41);
    tex.refresh();
  }
  return name;
}


export function flow(dt) {
  waterClock += dt;
  flowWater(waterClock);
  app.reflectStale = false;
}
