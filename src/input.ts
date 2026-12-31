import { app } from './state';
import { TYPES, sized, terrainItem, say, HELP, MAX, T, clamp } from './world';
import { draw, pick, handles, point } from './pieces';
import { view } from './draw';
import { erase, refresh } from './panels';
import { place, changed, addTerrain, resize, move, STICKY } from './edit';

// ---------- mouse and touch on the canvas ----------
app.drag = null;
export function wireCanvas(canvas) {
  const showGhost = (type, x, z, id = -1) => {
    if (app.ghost && app.ghost.x === x && app.ghost.z === z && app.ghost.type === type) return;
    const t = TYPES[type];
    app.ghost = sized({ type }) ? terrainItem(id, type, x - (t.w >> 1), z - (t.d >> 1), t.w, t.d) : { id, type, x, z, shade: t.shade, name: '' };
    // Terrain previews as real terrain
    if (sized(app.ghost)) app.preview = [...app.world.items, app.ghost];
    draw();
  };
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('pointerdown', e => {
    if (app.playing) return;
    canvas.setPointerCapture(e.pointerId);
    const pan = { mode: 'pan', sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y };
    if (e.button) { app.drag = pan; return; }
    const { cell, item, px, py } = pick(e);
    app.ghost = app.preview = null;
    if (app.tool === 'hand') { app.drag = pan; return; }
    if (app.tool === 'erase') { app.tool = 'select'; say(HELP); if (item) erase(item.id); else refresh(); return; }
    if (app.armed) {
      if (sized({ type: app.armed })) app.drag = { mode: 'draw', type: app.armed, from: cell, to: cell };
      else place(app.armed, ...(cell as [any, any]));
      return draw();
    }
    const sel = app.world.items.find(i => i.id === app.selected);
    const handle = sel && sized(sel) && handles(sel).find(h => Math.hypot(h.x - px, h.y - py) <= 10 / view.zoom);
    if (handle) { app.drag = { mode: 'size', item: sel, dir: handle.dir }; return; }
    app.selected = item ? item.id : null;
    // Remember where inside the object it was grabbed
    app.drag = item ? { mode: 'move', item, dx: cell[0] - item.x, dz: cell[1] - item.z } : pan;
    refresh();
  });
  canvas.addEventListener('pointermove', e => {
    if (app.playing) return;
    if (!app.drag) {
      if (app.armed) showGhost(app.armed, ...(pick(e).cell as [any, any]));
      return;
    }
    if (app.drag.mode === 'pan') {
      view.x = app.drag.vx - (e.clientX - app.drag.sx) / view.zoom;
      view.y = app.drag.vy - (e.clientY - app.drag.sy) / view.zoom;
      return;
    }
    const { cell, px, py } = pick(e);
    if (app.drag.mode === 'draw') {
      app.drag.to = cell;
      const [ax, az] = app.drag.from;
      app.preview = [...app.world.items, terrainItem(-1, app.drag.type, Math.min(ax, cell[0]), Math.min(az, cell[1]),
        Math.min(MAX, Math.abs(cell[0] - ax) + 1), Math.min(MAX, Math.abs(cell[1] - az) + 1))];
    } else if (app.drag.mode === 'size') {
      const { item, dir } = app.drag;
      let x0 = item.x, z0 = item.z, x1 = item.x + item.w, z1 = item.z + item.d;
      const gx = Math.round(px / T), gz = Math.round(py / T);
      if (dir.includes('w')) x0 = clamp(gx, x1 - MAX, x1 - 1);
      if (dir.includes('e')) x1 = clamp(gx, x0 + 1, x0 + MAX);
      if (dir.includes('n')) z0 = clamp(gz, z1 - MAX, z1 - 1);
      if (dir.includes('s')) z1 = clamp(gz, z0 + 1, z0 + MAX);
      app.drag.patch = { x: x0, z: z0, w: x1 - x0, d: z1 - z0 };
      app.preview = changed(item, app.drag.patch);
    } else {
      const x = cell[0] - app.drag.dx, z = cell[1] - app.drag.dz;
      const moved = x !== app.drag.item.x || z !== app.drag.item.z;
      app.drag.patch = moved ? { x, z } : null;
      if (sized(app.drag.item)) app.preview = moved ? changed(app.drag.item, app.drag.patch) : null;
      else app.ghost = moved ? { ...app.drag.item, x, z } : null;
    }
    draw();
  });
  const release = () => {
    const d = app.drag, next = app.preview;
    app.drag = null; app.preview = null; app.ghost = null;
    if (d?.mode === 'draw') {
      const made = next && next.at(-1);
      if (made) addTerrain(d.type, made.x, made.z, made.w, made.d); else place(d.type, ...(d.from as [any, any]));
    } else if (d?.mode === 'size' && d.patch) resize(d.item, d.patch);
    else if (d?.mode === 'move' && d.patch) move(d.item, d.patch.x, d.patch.z);
    draw();
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointerleave', () => { if (!app.drag && app.armed) { app.ghost = app.preview = null; draw(); } });
  canvas.addEventListener('pointercancel', () => { app.drag = null; app.preview = null; app.ghost = null; draw(); });
  canvas.addEventListener('dragover', e => {
    if (app.playing || !app.armed) return;
    e.preventDefault();
    const { cell } = pick(e);
    showGhost(app.armed, ...(cell as [any, any]));
  });
  canvas.addEventListener('dragleave', () => { app.ghost = app.preview = null; draw(); });
  canvas.addEventListener('drop', e => {
    e.preventDefault();
    const type = app.armed, { cell } = pick(e);
    app.armed = STICKY.has(type) ? type : null; app.ghost = app.preview = null;
    if (type) place(type, ...(cell as [any, any]));
    refresh();
  });
  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    if (app.playing) return;
    // Zoom about the pointer, so the spot under it stays put
    const { px, py } = point(e), old = view.zoom;
    view.zoom = clamp(old * (e.deltaY > 0 ? 0.9 : 1.1), 0.2, 3);
    view.x = px - (px - view.x) * old / view.zoom;
    view.y = py - (py - view.y) * old / view.zoom;
    draw();
  }, { passive: false });
}
