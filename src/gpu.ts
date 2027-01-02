// Flat ground painted by the graphics card: strokes are copies of ready-made ones, so nothing is traced or uploaded
import { app } from './state';
import { T } from './world';
import { stroke, ink, grassField, resample, landEdge, paintFront, trace } from './paint';

const STAMP = { shapes: 8, len: 62, wid: 16, w: 84, h: 28, res: 1.5 };
export const canGpu = () => !!app.scene.game.renderer.gl; // without it the land is painted on a canvas, as before

// A sheet of ready-made strokes per colour, made once
function sheet(color) {
  const key = 'stamps' + color, { shapes, len, wid, w, h, res } = STAMP;
  if (app.scene.textures.exists(key)) return key;
  const canvas = Object.assign(document.createElement('canvas'), { width: shapes * w * res, height: h * res });
  const c = canvas.getContext('2d');
  c.scale(res, res);
  for (let v = 0; v < shapes; v++) stroke(c, (v + 0.5) * w, h / 2, 0, len, wid, color, v * 37 + 5);
  const texture = app.scene.textures.addImage(key, canvas);
  for (let v = 0; v < shapes; v++) texture.add(v, 0, v * w * res, 0, w * res, h * res);
  return key;
}

// Same as stroke(), onto a texture whose top left corner shows `box`
const stamper = (picture, box, res) => (_, x, y, rotation, len, wid, color, seed) =>
  picture.stamp(sheet(color), seed % STAMP.shapes, (x - box.x0) * res, (y - box.y0) * res,
    { rotation, scaleX: len / STAMP.len * res / STAMP.res, scaleY: wid / STAMP.wid * res / STAMP.res });

// Rubs out what spilled past the ragged edge: one strip outside each of the four sides
function eraseOutside(picture, edge, w, h, box, res) {
  const far = 64, corners = [[-far, -far], [w + far, -far], [w + far, h + far], [-far, h + far]];
  const g = app.scene.make.graphics({}, false), at = (x, y) => ({ x: (x - box.x0) * res, y: (y - box.y0) * res });
  g.fillStyle(0xffffff);
  let from = 0;
  edge.sides.forEach((to, side) => {
    const line = edge.pts.slice(from, to + 1).map(p => at(p.x, p.y));
    if (side === 3) line.push(at(0, 0));
    g.fillPoints([...line, at(...(corners[(side + 1) % 4] as [number, number])), at(...(corners[side] as [number, number]))], true);
    from = to;
  });
  picture.erase(g).render();
  g.destroy();
}

// The stone lip needs fills and clipping, so it is still traced, on a strip just big enough for it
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
  const w = r.w * T, h = r.d * T, edge = landEdge(r);
  const area = { x0: box.x0 + block.x, y0: box.y0 + block.y, x1: box.x1 + block.x, y1: box.y1 + block.y };
  const picture = app.scene.textures.addDynamicTexture(name, Math.ceil((box.x1 - box.x0) * res), Math.ceil((box.y1 - box.y0) * res));
  const draw = stamper(picture, area, res), reach = 48; // longest grass stroke
  const near = (x, y) => x > area.x0 - reach && x < area.x1 + reach && y > area.y0 - reach && y < area.y1 + reach;
  picture.fill(parseInt(ink('g2').slice(1), 16));
  grassField(null, 0, 0, w, h, 2, 11, near, draw);
  picture.render();
  // A block in the middle of the land has no edge to cut or trim
  if (area.x0 > 8 && area.y0 > 8 && area.x1 < w - 8 && area.y1 < h - 48) return;
  eraseOutside(picture, edge, w, h, area, res);
  resample(edge.pts, edge.pts, 14).forEach((q, i) => { if (near(q.top.x, q.top.y)) draw(null, q.top.x, q.top.y, Math.atan2(q.nx, -q.ny), 24, 7, ink(i % 3 ? 'g1' : 'g2'), i); });
  picture.render();
  addFront(picture, name + 'front', r, front, area, res);
}
