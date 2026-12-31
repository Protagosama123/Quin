import { draw } from './pieces';
import { app } from './state';
import { icon, dropTool, syncTools } from './toolbox';
import { problem, $, sized, TYPES, clamp, MAX, level, LIMITS, SHADES, isTerrain } from './world';
import { commit, resize, move, toLevel, remove } from './edit';
import { slider, heading } from './terrain';
import { WATER } from './water';

// ---------- panels ----------
export function refresh() {
  drawPanels();
  draw();
}
export function layerRow(item) {
  const row = document.createElement('div'), grip = document.createElement('button'), name = document.createElement('button'), bin = document.createElement('button');
  row.className = item.id === app.selected ? 'row on' : 'row';
  row.draggable = true;
  grip.className = 'grip';
  grip.innerHTML = icon('drag');
  grip.title = 'Drag to reorder (or use arrow keys)';
  name.className = 'name';
  name.textContent = item.name + (problem(item) ? ' ⚠' : '');
  name.onclick = () => { dropTool(); app.selected = item.id; refresh(); };
  bin.className = 'bin';
  bin.innerHTML = icon('trash');
  bin.title = 'Delete ' + item.name;
  bin.setAttribute('aria-label', bin.title);
  bin.onclick = () => erase(item.id);
  const move = (id, to) => {
    const from = app.world.items.findIndex(i => i.id === id);
    if (from < 0 || to < 0 || to >= app.world.items.length || from === to) return;
    commit(() => { app.world.items.splice(to, 0, ...app.world.items.splice(from, 1)); });
  };
  grip.onkeydown = e => {
    const step = { ArrowUp: -1, ArrowDown: 1 }[e.code];
    if (step) { e.preventDefault(); e.stopPropagation(); move(item.id, app.world.items.indexOf(item) + step); }
  };
  row.ondragstart = e => e.dataTransfer.setData('layer', String(item.id));
  row.ondragover = e => { if (e.dataTransfer.types.includes('layer')) { e.preventDefault(); row.classList.add('over'); } };
  row.ondragleave = () => row.classList.remove('over');
  row.ondrop = e => { e.preventDefault(); move(Number(e.dataTransfer.getData('layer')), app.world.items.findIndex(i => i.id === item.id)); };
  row.append(grip, name, bin);
  return row;
}
export function erase(id) {
  if (app.playing) return;
  commit(() => { app.world.items = app.world.items.filter(i => i.id !== id); if (app.selected === id) app.selected = null; });
}
export function drawPanels() {
  const side = $('details').parentElement, scroll = side.scrollTop;
  queueMicrotask(() => { side.scrollTop = scroll; });
  syncTools();

  $('layers').replaceChildren(...app.world.items.map(layerRow));

  const box = $('details'), it = app.world.items.find(i => i.id === app.selected);
  if (!it) {
    box.innerHTML = '<p class="hint">Click something on the mountain or in Layers.</p>';
    return;
  }
  const land = sized(it);
  const field = (k, label) => '<label>' + label + '<input id="f-' + k + '" type="number"></label>';
  box.innerHTML = '<label>Name<input id="f-name"></label>' + field('x', 'X (left / right)') + field('z', 'Y (up / down)') +
    (it.type === 'land' || it.type === 'gen' || TYPES[it.type].area ? '' : field('up', land ? 'Z (height in levels)' : 'Z (level it stands on)')) +
    (land ? field('w', 'Width (X tiles)') + field('d', 'Length (Y tiles)') : '<label>Shade</label><div class="shades" id="f-shade"></div>') +
    '<p class="hint" id="f-info"></p><br><button id="f-del">Delete</button>';
  $('f-name').value = it.name;
  $('f-name').onchange = e => commit(() => { it.name = e.target.value.trim() || it.name; });
  for (const k of land ? ['x', 'z', 'w', 'd'] : ['x', 'z']) {
    $('f-' + k).value = it[k];
    $('f-' + k).onchange = e => {
      const v = Math.round(Number(e.target.value)) || 0;
      if (k === 'w' || k === 'd') resize(it, { [k]: clamp(v, 1, MAX) });
      else if (land) resize(it, { [k]: clamp(v, -500, 500) });
      else { move(it, k === 'x' ? v : it.x, k === 'z' ? v : it.z); drawPanels(); }
    };
  }
  if (it.type !== 'land' && it.type !== 'gen' && !TYPES[it.type].area) {
    $('f-up').value = land ? it.h || 1 : level(it.x, it.z);
    $('f-up').onchange = e => {
      const v = Math.round(Number(e.target.value)) || 1;
      if (land) resize(it, { h: clamp(v, 1, 5) }); else { toLevel(it, v); drawPanels(); }
    };
  }
  if (it.type === 'pond') $('f-info').before(slider('f-streams', 'River (0 = pond, 1 = river)', it.streams === undefined ? WATER.streams : it.streams, [0, 1, 1], null, v => resize(it, { streams: v })));
  if (it.type === 'gen') {
    const names = { trees: 'Tree density %', water: 'Water %', houses: 'Houses %', seed: 'Seed', levels: 'Hill levels', stairs: 'Stairs (0 = none)' };
    const tune = patch => resize(it, { cfg: { ...it.cfg, ...patch } });
    const reroll = document.createElement('button');
    reroll.textContent = 'Reroll';
    reroll.onclick = () => tune({ seed: it.cfg.seed % 99999 + 1 });
    $('f-info').before(reroll);
    const add = (k, label) => $('f-info').before(slider('f-gen-' + k, label, it.cfg[k], [...LIMITS[k], 1] as [number, number, number], null, v => tune({ [k]: v })));
    for (const k in names) if (k !== 'water') add(k, names[k]);
    for (let n = 1; n <= it.cfg.levels; n++) {
      $('f-info').before(heading('Level ' + n));
      add(n === 1 ? 'hills' : 'spread' + n, n === 1 ? 'Spread % of ground' : 'Spread % of room on level ' + (n - 1));
      add('vary' + n, 'Height variety %');
    }
  }
  if (it.type === 'field') {
    const b = document.createElement('button');
    b.textContent = 'Crop: ' + ['wheat', 'greens', 'vines'][it.crop || 0];
    b.onclick = () => resize(it, { crop: ((it.crop || 0) + 1) % 3 });
    $('f-del').before(b, ' ');
  }
  if (it.type === 'hill') {
    const b = document.createElement('button');
    b.textContent = it.round ? 'Shape: round' : 'Shape: square';
    b.onclick = () => resize(it, { round: !it.round });
    $('f-del').before(b, ' ');
  }
  if (!land) SHADES.forEach((c, k) => {
    const b = document.createElement('button');
    b.style.background = '#' + c.toString(16).padStart(6, '0');
    b.className = k === it.shade ? 'on' : '';
    b.setAttribute('aria-label', 'Shade ' + (k + 1));
    b.onclick = () => commit(() => { it.shade = k; });
    $('f-shade').append(b);
  });
  $('f-info').textContent = land ? (isTerrain(it) ? 'Z sets how many levels a hill rises. Stacked hills add up.' : 'Pull the handles to resize.') :
    problem(it) ? '⚠ ' + problem(it) : 'Level ' + level(it.x, it.z) + ' · ' + (TYPES[it.type].solid ? 'solid' : 'walkable');
  $('f-del').onclick = remove;
}
