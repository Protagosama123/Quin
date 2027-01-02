// Ground painted by the graphics card: strokes are copies of ready-made ones and shapes are triangles, so nothing is traced or uploaded
import { app } from './state';
import { T } from './world';
import { stroke, ink, grassField, resample, landEdge, paintFront, bristles } from './paint';

const STAMP = { shapes: 8, len: 62, res: 1.5 };
export const canGpu = () => !!app.scene.game.renderer.gl; // without it the ground is painted on a canvas, as before

// A sheet of ready-made strokes per colour and bristle count, made once
function sheet(color, n) {
  const key = 'stamps' + color + n, { shapes, len, res } = STAMP, wid = n * 2.8, w = 84, h = wid + 12;
  if (app.scene.textures.exists(key)) return key;
  const canvas = Object.assign(document.createElement('canvas'), { width: shapes * w * res, height: Math.ceil(h * res) });
  const c = canvas.getContext('2d');
  c.scale(res, res);
  for (let v = 0; v < shapes; v++) stroke(c, (v + 0.5) * w, h / 2, 0, len, wid, color, v * 37 + 5);
  const texture = app.scene.textures.addImage(key, canvas);
  for (let v = 0; v < shapes; v++) texture.add(v, 0, v * w * res, 0, w * res, Math.ceil(h * res));
  return key;
}

// Splits outline loops into filled shapes and the holes in them, the way an 'evenodd' fill reads them
export function nest(loops) {
  const inside = (p, loop) => loop.reduce((odd, a, i) => {
    const b = loop[(i + 1) % loop.length];
    return (a.y > p.y) !== (b.y > p.y) && p.x < a.x + (p.y - a.y) / (b.y - a.y) * (b.x - a.x) ? !odd : odd;
  }, false);
  const around = loops.map(l => loops.filter(o => o !== l && inside(l[0], o)));
  return loops.flatMap((outer, i) => around[i].length % 2 ? [] :
    [{ outer, holes: loops.filter((_, k) => around[k].length === around[i].length + 1 && around[k].includes(outer)) }]);
}

// Stands in for a canvas context: the ground painters see `gpu` and call these instead of tracing paths.
// `box` is the part of the painter's coordinates that the texture shows
export function brush(picture, box, res) {
  const g = app.scene.make.graphics({}, false);
  const X = x => (x - box.x0) * res, Y = y => (y - box.y0) * res;
  let shapes = 0;
  const b = {
    gpu: true, target: picture,
    // Shapes collect in one Graphics and are put down before anything that must lie on top of them
    flush(erase = false) {
      if (!shapes) return;
      b.target[erase ? 'erase' : 'draw'](g).render();
      g.clear();
      shapes = 0;
    },
    stamp(x, y, rotation, len, wid, color, seed) {
      b.flush();
      const n = bristles(wid);
      b.target.stamp(sheet(color, n), seed % STAMP.shapes, X(x), Y(y),
        { rotation, scaleX: len / STAMP.len * res / STAMP.res, scaleY: wid / (n * 2.8) * res / STAMP.res });
    },
    triangles(outer, holes = []) {
      const flat = [], starts = [];
      for (const loop of [outer, ...holes]) {
        if (flat.length) starts.push(flat.length / 2);
        for (const p of loop) flat.push(X(p.x), Y(p.y));
      }
      const at = Phaser.Geom.Polygon.Earcut(flat, starts);
      for (let i = 0; i < at.length; i += 3) {
        const [p, q, r] = [at[i] * 2, at[i + 1] * 2, at[i + 2] * 2];
        g.fillTriangle(flat[p], flat[p + 1], flat[q], flat[q + 1], flat[r], flat[r + 1]);
      }
      shapes++;
    },
    fill(loops, color, dx = 0, dy = 0) {
      g.fillStyle(parseInt(color.slice(1), 16));
      for (const { outer, holes } of nest(dx || dy ? loops.map(l => l.map(p => ({ x: p.x + dx, y: p.y + dy }))) : loops)) b.triangles(outer, holes);
    },
    // What canvas does with clip(): paint on a spare layer, rub out everything outside the loops, lay it on the picture
    clip(loops, inside) {
      b.flush();
      b.target.render();
      const key = picture.key + 'layer', layer = app.scene.textures.addDynamicTexture(key, picture.width, picture.height);
      b.target = layer;
      inside();
      b.flush();
      layer.render();
      // The rectangle must hold the loops as well as the texture: a loop sticking out of it would not count as a hole
      const pts = [...loops.flat(), { x: box.x0, y: box.y0 }, { x: box.x0 + picture.width / res, y: box.y0 + picture.height / res }];
      const xs = pts.map(p => p.x), ys = pts.map(p => p.y), x0 = Math.min(...xs) - 64, y0 = Math.min(...ys) - 64, x1 = Math.max(...xs) + 64, y1 = Math.max(...ys) + 64;
      const all = [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
      g.fillStyle(0xffffff);
      const found = nest(loops);
      b.triangles(all, found.map(f => f.outer));
      for (const f of found) for (const hole of f.holes) b.triangles(hole);
      b.flush(true);
      b.target = picture;
      picture.stamp(key, null, 0, 0, { originX: 0, originY: 0 }).render();
      app.scene.textures.remove(key);
    },
    done() {
      b.flush();
      b.target.render();
      g.destroy();
    }
  };
  return b;
}

// A texture for the piece called `name`, painted by `paint` through a brush
export function gpuPicture(name, box, res, paint) {
  const picture = app.scene.textures.addDynamicTexture(name, Math.ceil((box.x1 - box.x0) * res), Math.ceil((box.y1 - box.y0) * res));
  const b = brush(picture, box, res);
  paint(b);
  b.done();
  return picture;
}

// The stone lip of the land is still traced, on a strip just big enough for it
function addFront(picture, key, r, front, box, res) {
  const h = r.d * T, top = Math.max(box.y0, h - 48);
  if (!front.length || box.y1 <= top) return;
  const canvas = Object.assign(document.createElement('canvas'), { width: picture.width, height: Math.ceil((box.y1 - top) * res) });
  const c = canvas.getContext('2d', { willReadFrequently: true });
  c.scale(res, res);
  c.translate(-box.x0, -top);
  paintFront(c, r, front);
  app.scene.textures.addImage(key, canvas);
  picture.stamp(key, null, 0, (top - box.y0) * res, { originX: 0, originY: 0 }).render();
  app.scene.textures.remove(key);
}

// One block of land. `box` is in the block's own coordinates, `block` says where that block is on the land
export function gpuLandBlock(name, box, res, r, front, block) {
  const w = r.w * T, h = r.d * T, edge = landEdge(r).pts;
  const area = { x0: box.x0 + block.x, y0: box.y0 + block.y, x1: box.x1 + block.x, y1: box.y1 + block.y };
  const reach = 48; // longest grass stroke
  const near = (x, y) => x > area.x0 - reach && x < area.x1 + reach && y > area.y0 - reach && y < area.y1 + reach;
  // A block in the middle of the land has no edge to cut or trim
  const inner = area.x0 > 8 && area.y0 > 8 && area.x1 < w - 8 && area.y1 < h - 48;
  const picture = gpuPicture(name, area, res, b => {
    const ground = () => grassField(b, 0, 0, w, h, 2, 11, near);
    if (inner) {
      b.fill([[{ x: area.x0, y: area.y0 }, { x: area.x1, y: area.y0 }, { x: area.x1, y: area.y1 }, { x: area.x0, y: area.y1 }]], ink('g2'));
      return ground();
    }
    b.fill([edge], ink('g2'));
    b.clip([edge], ground); // a lone layer here: the block is small
    resample(edge, edge, 14).forEach((q, i) => { if (near(q.top.x, q.top.y)) stroke(b, q.top.x, q.top.y, Math.atan2(q.nx, -q.ny), 24, 7, ink(i % 3 ? 'g1' : 'g2'), i); });
  });
  if (!inner) addFront(picture, name + 'front', r, front, area, res);
}
