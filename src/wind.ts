import { crown } from './trees';

// ---------- wind ----------
// Gust patches cross the map on a repeating schedule, with still air between them. All distances are world pixels.
// [second it enters on the left, speed px/s, centre y, half height (0 = everywhere), length px, strength]
export const GUSTS = [
  [18.6, 65, 0, 0, 44, 1.25], [19.8, 65, 0, 0, 26, 0.5],   // the big one and its tail
  [1.5, 60, 190, 90, 30, 0.6], [6, 55, 300, 120, 34, 0.75],
  [7.3, 55, 290, 130, 30, 0.9], [8.5, 50, 100, 110, 30, 0.55]
];
export const WIND = {
  loop: 20,          // seconds before the gust pattern repeats
  lanes: 420,        // local gusts repeat every this many pixels going south
  wave: 1.54,        // seconds for a leaf clump to go round once
  crest: 69,         // pixels between two waves
  push: 2.2,         // pixels a full gust leans a tree
  period: 2.2,       // seconds per swing
  damping: 0.35,     // higher settles sooner
  inner: 0.35,       // how much the middle of a crown moves compared with its edge
  tick: 0.1          // leaves change pose ten times a second
};
export const wrap = (d, span) => ((d + span / 2) % span + span) % span - span / 2;
export const along = (x, y) => x + 0.25 * y;
export function windField(x, y, t, spread) {
  let total = 0;
  for (const [enter, speed, cy, half, len, strength] of GUSTS) {
    const d = wrap(along(x, y) - speed * (t - enter), speed * WIND.loop);
    let a = strength * Math.exp(-((d / (len * spread)) ** 2));
    if (half) a *= Math.exp(-((wrap(y - cy, WIND.lanes) / (half * (spread > 1 ? 1.6 : 1))) ** 2));
    total += a;
  }
  return total;
}
export const gustAt = (x, y, t) => windField(x, y, t, 1);
export const breezeAt = (x, y, t) => Math.min(1.6 * windField(x, y, t, 2.2), 1);
export const phaseAt = (x, y, t) => 2 * Math.PI * (t / WIND.wave - along(x, y) / WIND.crest);
// Where a clump sits: rest, up, up and right, right, back. Whole pixels only
export function clumpPose(w, lean, breeze, gust, a) {
  return {
    x: Math.round(lean * w + w * (0.9 * breeze + 1.3 * gust) * (0.5 - 0.5 * Math.cos(a))),
    y: Math.round(-w * (0.75 * breeze + 0.5 * gust) * Math.max(Math.sin(a), 0))
  };
}
// Clumps at the edge of a crown are loose, the middle ones stiff
export const looseness = new Map();
export function weights(v) {
  if (!looseness.has(v)) {
    const { sorted } = crown(v), xs = sorted.map(c => c[0]), ys = sorted.map(c => c[1]);
    const mx = (Math.min(...xs) + Math.max(...xs)) / 2, my = (Math.min(...ys) + Math.max(...ys)) / 2;
    const hx = Math.max((Math.max(...xs) - Math.min(...xs)) / 2, 1), hy = Math.max((Math.max(...ys) - Math.min(...ys)) / 2, 1);
    looseness.set(v, sorted.map(([x, y]) => WIND.inner + (1 - WIND.inner) * Math.min(Math.hypot((x - mx) / hx, (y - my) / hy), 1)));
  }
  return looseness.get(v);
}
