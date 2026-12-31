import { app } from './state';
import { SHADES, T, TYPES, shown, isTerrain } from './world';

// ---------- 2D drawing: 32px tiles seen from a 3/4 angle ----------
export const view = { x: 0, y: 0, zoom: 1 };
app.things = undefined; app.hero = undefined; app.player = null;
export const keys = new Set();
export const box = (g, color, x, y, w, h) => g.fillStyle(color).fillRect(x, y, w, h);
export const darker = c => ((c >> 1) & 0x7f7f7f) + ((c >> 2) & 0x3f3f3f);
// A block in 3/4 view: a lit top face above a darker front face
export function block(g, color, x, bottom, w, top, front) {
  box(g, color, x, bottom - front - top, w, top);
  box(g, darker(color), x, bottom - front, w, front);
  g.lineStyle(1, 0x27272a).strokeRect(x, bottom - front - top, w, top + front);
}

// Neutral by default; "Color" swaps in the second value
export const hue = (neutral, color) => app.world.tinted ? color : neutral;
export const dot = (x, y, r, color) => app.things.fillStyle(color).fillCircle(x, y, r);
export function canopy(x, y, r, seed) {
  app.things.fillStyle(0x000000, 0.18).fillEllipse(x, y + r * 0.9, r * 1.8, r * 0.8);
  dot(x, y, r, hue(0x3f3f46, [0x2f6b2a, 0x3d7d2c, 0x4e8f2f][seed % 3]));
  dot(x - r * 0.25, y - r * 0.3, r * 0.6, hue(0x52525b, [0x418532, 0x529a36, 0x68aa3a][seed % 3]));
}
export function cottage(x, w, bottom, wall, roof, shade) {
  app.things.fillStyle(0x000000, 0.22).fillRect(x + 4, bottom - 4, w, 7);
  box(app.things, hue(SHADES[shade], 0xf4ead2), x, bottom - wall, w, wall);
  box(app.things, hue(0x27272a, 0x6fb7d6), x + w * 0.6, bottom - wall + 4, 5, 6);
  box(app.things, hue(0x18181b, 0x6b4a2f), x + w * 0.2, bottom - wall * 0.6, 6, wall * 0.6);
  const top = bottom - wall - roof;
  app.things.fillStyle(hue(darker(SHADES[shade]), 0xa0713f));
  app.things.fillTriangle(x - 3, bottom - wall, x + w * 0.3, top, x + w * 0.7, top);
  app.things.fillTriangle(x - 3, bottom - wall, x + w * 0.7, top, x + w + 3, bottom - wall);
  box(app.things, hue(0x27272a, 0x6e4a2a), x + w * 0.3, top, w * 0.4, 3);
}
export function boulder(r) {
  const x = r.x * T, y = r.z * T, w = r.w * T, h = r.d * T;
  app.things.fillStyle(0x000000, 0.2).fillEllipse(x + w / 2, y + h * 0.85, w, h * 0.35);
  app.things.fillStyle(hue(0x71717a, 0xa9a69c)).fillEllipse(x + w / 2, y + h * 0.55, w, h * 0.9);
  app.things.fillStyle(hue(0xa1a1aa, 0xdedbd0)).fillEllipse(x + w * 0.42, y + h * 0.42, w * 0.75, h * 0.65);
  app.things.fillStyle(hue(0x8a8a93, 0x93bd3f)).fillEllipse(x + w * 0.62, y + h * 0.22, w * 0.45, h * 0.22);
}

// Screen rectangle of an object, used for both drawing and clicking
export function shape(it) {
  const t = TYPES[it.type], x = it.x * T, bottom = (it.z + t.d) * T;
  if (it.type === 'hut') return { x: x + 4, w: 24, bottom: bottom - 4, top: 16, front: 18 };
  if (it.type === 'house') return { x: x + 4, w: 56, bottom: bottom - 3, top: 40, front: 30 };
  if (it.type === 'tree') return { x: x + 8, w: 16, bottom: bottom - 6, top: 14, front: 24 };
  if (it.type === 'rock') return { x: x + 3, w: 26, bottom: bottom - 3, top: 22, front: 16 };
  return { x: x + 8, w: 16, bottom: bottom - 8, top: 10, front: 8 };
}

// The rectangle of tiles that holds all the terrain
export function bounds() {
  const r = shown().filter(isTerrain);
  if (!r.length) return { x0: 0, z0: 0, x1: 16, z1: 12 };
  return { x0: Math.min(...r.map(i => i.x)), z0: Math.min(...r.map(i => i.z)),
    x1: Math.max(...r.map(i => i.x + i.w)), z1: Math.max(...r.map(i => i.z + i.d)) };
}

// Hills are drawn as smooth rock mounds; the tiles underneath still decide walking and placing
export const mix = (a, b, t) => [16, 8, 0].reduce((out, k) => out | Math.round((a >> k & 255) * (1 - t) + (b >> k & 255) * t) << k, 0);
