import { app } from './state';
import { refresh } from './panels';
import { $, say, HELP, sized, starter, TYPES, past, future, upgrade, valid } from './world';
import { fit } from './pieces';
import { save, commit, STICKY, travel, remove } from './edit';
import { togglePlay } from './play';
import { chara } from './character';
import { keys } from './draw';

// ---------- toolbox ----------
export const ICONS = {"pond":"<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\"><ellipse cx=\"12\" cy=\"12\" rx=\"9\" ry=\"6\"/><path d=\"M8 11h5\"/><path d=\"M11 14h5\"/></svg>","grass":"<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 20H21\"/><path d=\"M7 20Q7 14 4 10\"/><path d=\"M11 20Q11 11 9 5\"/><path d=\"M13 20Q13 12 17 7\"/><path d=\"M17 20Q17 15 20 12\"/></svg>","hand":"<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M8 12.5V5.5A1.5 1.5 0 0 1 11 5.5V4A1.5 1.5 0 0 1 14 4V5.5A1.5 1.5 0 0 1 17 5.5V7.5A1.5 1.5 0 0 1 20 7.5V14.5C20 18.5 17.3 21.25 13.5 21.25C10.8 21.25 9 20 7.6 17.9L4.3 13C3.7 12.1 3.9 11.2 4.7 10.8C5.4 10.4 6.2 10.6 6.8 11.3Z\" fill=\"currentColor\" fill-opacity=\"0.2\"/><path d=\"M11 5.5V11\"/><path d=\"M14 5.5V11\"/><path d=\"M17 7.5V12\"/></svg>","fit-screen":"<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M8 9.5A1 1 0 0 1 9 8.5H15A1 1 0 0 1 16 9.5V14.5A1 1 0 0 1 15 15.5H9A1 1 0 0 1 8 14.5Z\" fill=\"currentColor\" fill-opacity=\"0.2\"/><path d=\"M3 8V6A2 2 0 0 1 5 4H7\"/><path d=\"M17 4H19A2 2 0 0 1 21 6V8\"/><path d=\"M21 16V18A2 2 0 0 1 19 20H17\"/><path d=\"M7 20H5A2 2 0 0 1 3 18V16\"/></svg>","land":"<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 9L12 4.5L21 9L12 13.5Z\" fill=\"currentColor\" fill-opacity=\"0.2\"/><path d=\"M3 9V14L12 18.5L21 14V9L12 13.5Z\" fill=\"currentColor\" fill-opacity=\"0.12\"/><path d=\"M12 13.5V18.5\"/></svg>","hills":"<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M2.75 19.25C5 19 6.5 8 10 8C12.5 8 13.5 12.5 14.5 13.5C15.500 12 16.3 11 17.5 11C19.5 11 20 17 21.25 19.25Z\" fill=\"currentColor\" fill-opacity=\"0.2\"/><path d=\"M7.5 12Q9 13.5 10 12Q11 13.5 12.3 11.7\"/></svg>","field":"<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 6A2 2 0 0 1 6 4H18A2 2 0 0 1 20 6V18A2 2 0 0 1 18 20H6A2 2 0 0 1 4 18Z\" fill=\"currentColor\" fill-opacity=\"0.2\"/><path d=\"M8 8V16\"/><path d=\"M12 8V16\"/><path d=\"M16 8V16\"/></svg>","boulder":"<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3.5 17.5L5.5 11L10 6.5L15.5 8L19.5 12L20.5 17.5C20 18.7 19 19.25 17.5 19.25H6.5C5 19.25 4 18.7 3.5 17.5Z\" fill=\"currentColor\" fill-opacity=\"0.2\"/><path d=\"M10 6.5L11.5 11.5L9 15\"/><path d=\"M11.5 11.5L16 12.5\"/></svg>","path":"<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M7.5 3.5H12.5V8.5H16.5V13.5H20.5V20.5H3.5V13.5H7.5Z\" fill=\"currentColor\" fill-opacity=\"0.2\"/><path d=\"M7.5 13.5H16.5\"/><path d=\"M7.5 8.5H12.5\"/></svg>","spawn":"<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M12 2.75A7 7 0 0 1 19 9.75C19 14.5 12 21.25 12 21.25C12 21.25 5 14.5 5 9.75A7 7 0 0 1 12 2.75Z\" fill=\"currentColor\" fill-opacity=\"0.2\"/><path d=\"M9.75 9.75A2.25 2.25 0 0 1 14.25 9.75A2.25 2.25 0 0 1 9.75 9.75Z\"/></svg>","undo":"<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M8.5 5L4 9.5L8.5 14\"/><path d=\"M4 9.5H14.5A5.25 5.25 0 0 1 14.5 20H8\"/></svg>","redo":"<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M15.5 5L20 9.5L15.5 14\"/><path d=\"M20 9.5H9.5A5.25 5.25 0 0 0 9.5 20H16\"/></svg>","reset":"<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M5 12A7 7 0 0 1 19 12A7 7 0 0 1 5 12Z\" fill=\"currentColor\" fill-opacity=\"0.2\" stroke=\"none\"/><path d=\"M4 12A8 8 0 1 0 6.5 6.2\"/><path d=\"M4 3.5V8.5H9\"/></svg>","save":"<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 6A2 2 0 0 1 6 4H16.5L20 7.5V18A2 2 0 0 1 18 20H6A2 2 0 0 1 4 18Z\" fill=\"currentColor\" fill-opacity=\"0.2\"/><path d=\"M8 4V8.5H15V4\"/><path d=\"M8 20V14H16V20\"/></svg>","play":"<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 12A9 9 0 0 1 21 12A9 9 0 0 1 3 12Z\" fill=\"currentColor\" fill-opacity=\"0.2\" stroke=\"none\"/><path d=\"M2.75 12A9.25 9.25 0 0 1 21.25 12A9.25 9.25 0 0 1 2.75 12Z\"/><path d=\"M10 8.5L15.5 12L10 15.500Z\"/></svg>","neutral":"<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 6A2 2 0 0 1 6 4H18A2 2 0 0 1 20 6V18A2 2 0 0 1 18 20H6A2 2 0 0 1 4 18Z\" fill=\"currentColor\" fill-opacity=\"0.2\"/><path d=\"M5 19L19 5V18A1 1 0 0 1 18 19Z\" fill=\"currentColor\" stroke=\"none\"/><path d=\"M4.5 19.5L19.5 4.5\"/></svg>","color":"<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M5 4.5H19V13A1.5 1.5 0 0 1 17.500 14.500H14.5V19A2.500 2.500 0 0 1 9.500 19V14.5H6.5A1.500 1.500 0 0 1 5 13Z\" fill=\"currentColor\" fill-opacity=\"0.2\"/><path d=\"M5 10.5H19\"/><path d=\"M9 4.5V7\"/><path d=\"M13 4.5V8\"/></svg>","eraser":"<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3.6 14.4L13.4 4.6A2 2 0 0 1 16.2 4.6L20.4 8.8A2 2 0 0 1 20.4 11.6L12 20H8L3.6 17.2A2 2 0 0 1 3.6 14.4Z\" fill=\"currentColor\" fill-opacity=\"0.2\"/><path d=\"M8.5 9.5L15.5 16.500\"/><path d=\"M12 20H21\"/></svg>","trash":"<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M6 7H18L17 19.25A2 2 0 0 1 15 21H9A2 2 0 0 1 7 19.25Z\" fill=\"currentColor\" fill-opacity=\"0.2\"/><path d=\"M4 7H20\"/><path d=\"M9 7V4.500A1 1 0 0 1 10 3.500H14A1 1 0 0 1 15 4.500V7\"/><path d=\"M10 11V17\"/><path d=\"M14 11V17\"/></svg>","drag":"<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M7.5 6a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0 -3 0ZM7.5 12a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0 -3 0ZM7.5 18a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0 -3 0ZM13.5 6a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0 -3 0ZM13.5 12a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0 -3 0ZM13.5 18a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0 -3 0Z\" fill=\"currentColor\" stroke=\"none\"/></svg>","stop":"<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 12A9 9 0 0 1 21 12A9 9 0 0 1 3 12Z\" fill=\"currentColor\" fill-opacity=\"0.2\" stroke=\"none\"/><path d=\"M2.75 12A9.25 9.25 0 0 1 21.25 12A9.25 9.25 0 0 1 2.75 12Z\"/><path d=\"M9 9H15V15H9Z\"/></svg>","check":"<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M5 12.5L10 17L19 7\"/></svg>","chevron":"<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M7 10L12 15L17 10\"/></svg>","sliders":"<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 7H13\"/><path d=\"M17 7H20\"/><path d=\"M4 17H7\"/><path d=\"M11 17H20\"/><path d=\"M13 5V9\"/><path d=\"M7 15V19\"/></svg>"};
export function icon(name) { return ICONS[name].replace('<svg', '<svg class="ico" aria-hidden="true"'); }

app.tool = 'select'; export let picked = 'land'; export let resetArmed = 0;
export const el = (tag, props = {}) => Object.assign(document.createElement(tag), props);
export function closeMenus() { for (const m of document.querySelectorAll<any>('.menu')) m.hidden = true; }
export function button(name, title, onclick, parent) {
  const b = el('button', { innerHTML: icon(name), title, onclick });
  b.setAttribute('aria-label', title);
  parent.append(b);
  return b;
}
export function menuItem(menu, name, label, key, onclick) {
  const b = el('button', { onclick: () => { closeMenus(); onclick(); syncTools(); } });
  b.innerHTML = '<span class="tick"></span>' + icon(name) + '<span>' + label + '</span>' + (key ? '<kbd>' + key + '</kbd>' : '');
  menu.append(b);
  return b;
}
// A toolbar button with a chevron that opens a menu above it
export function group(name, title, main?) {
  const wrap = el('div', { className: 'group' }), menu = el('div', { className: 'menu', hidden: true });
  const toggle = () => { const open = menu.hidden; closeMenus(); menu.hidden = !open; if (open && !app.playing) { dropTool(); refresh(); } };
  const b = button(name, title, main || toggle, wrap);
  const chev = button('chevron', title + ' menu', toggle, wrap);
  chev.className = 'chev';
  wrap.append(menu);
  $('tools').append(wrap);
  return { b, menu };
}
export function dropTool() { app.tool = 'select'; app.armed = app.ghost = app.preview = app.drag = null; }
export function setTool(next) {
  if (app.playing) return;
  app.tool = app.tool === next ? 'select' : next;
  app.armed = app.ghost = app.preview = app.drag = null;
  if (app.tool !== 'select') app.selected = null;
  refresh();
  say(app.tool === 'erase' ? 'Click anything on the map to delete it. Undo brings it back.' : HELP);
}
export function arm(type) {
  if (app.playing) return;
  app.tool = 'select';
  app.armed = picked = type;
  app.ghost = null;
  refresh();
  say(sized({ type }) ? 'Drag on the canvas to draw it, or click for the default size. Esc stops.' : 'Click to place. Esc stops.');
}
export const fitView = () => { if (!app.playing) { dropTool(); fit(); refresh(); } };
export const setTint = on => { dropTool(); app.world.tinted = on; save(); refresh(); };
export function reset() {
  if (app.playing) return;
  dropTool();
  refresh();
  if (Date.now() - resetArmed > 4000) { resetArmed = Date.now(); return say('Choose Reset again to restore the starter map (Undo still works)'); }
  resetArmed = 0;
  commit(() => { app.world = starter(); app.selected = null; });
  fit();
}
export function openSave() { if (app.playing) togglePlay(); dropTool(); refresh(); $('json').value = JSON.stringify(app.world); $('dlg').showModal(); }

export const handButton = button('hand', 'Move the view (H)', () => { closeMenus(); setTool('hand'); }, $('tools'));
button('fit-screen', 'Fit screen (Shift+1)', () => { closeMenus(); fitView(); }, $('tools'));
export const create = group('land', 'Create');
export const CREATE = { land: 'land', gen: 'hills', field: 'field', grass: 'grass', pond: 'pond', boulder: 'boulder', path: 'path', spawn: 'spawn' };
export const createItems = Object.entries(CREATE).map(([type, name]) => {
  const b = menuItem(create.menu, name, TYPES[type].label, '', () => arm(type));
  b.dataset.type = type;
  b.draggable = true;
  b.ondragstart = e => { app.tool = 'select'; app.armed = picked = type; e.dataTransfer.setData('text/plain', type); };
  b.ondragend = () => { app.armed = STICKY.has(type) ? type : null; app.ghost = app.preview = null; closeMenus(); refresh(); };
  return b;
});
export let lastHistory = 'undo', lastPlay = 'play';
export const step = name => { dropTool(); lastHistory = name; if (name === 'undo') travel(past, future); else travel(future, past); refresh(); };
export const history = group('undo', 'Undo', () => { closeMenus(); step(lastHistory); });
export const undoItem = menuItem(history.menu, 'undo', 'Undo', 'Ctrl+Z', () => step('undo'));
export const redoItem = menuItem(history.menu, 'redo', 'Redo', 'Ctrl+Shift+Z', () => step('redo'));
menuItem(history.menu, 'reset', 'Reset', '', reset);
export const paintGroup = group('color', 'View colors');
export const neutralItem = menuItem(paintGroup.menu, 'neutral', 'Neutral', '', () => setTint(false));
export const colorItem = menuItem(paintGroup.menu, 'color', 'Color', '', () => setTint(true));
export const save_ = () => { lastPlay = 'save'; openSave(); }, play_ = () => { lastPlay = 'play'; togglePlay(); };
export const playGroup = group('play', 'Play', () => { closeMenus(); if (!app.playing && lastPlay === 'save') save_(); else play_(); syncTools(); });
menuItem(playGroup.menu, 'save', 'Save / Load', '', save_);
export const playItem = menuItem(playGroup.menu, 'play', 'Play', '', play_);
export const eraserButton = button('eraser', 'Eraser (E)', () => { closeMenus(); setTool('erase'); }, $('tools'));

export function syncTools() {
  handButton.classList.toggle('on', app.tool === 'hand');
  eraserButton.classList.toggle('on', app.tool === 'erase');
  create.b.classList.toggle('on', !!app.armed);
  create.b.innerHTML = icon(CREATE[app.armed || picked] || 'land');
  const face = (b, name, title) => { b.innerHTML = icon(name); b.title = title; b.setAttribute('aria-label', title); };
  face(playGroup.b, app.playing ? 'stop' : lastPlay, app.playing ? 'Stop' : lastPlay === 'save' ? 'Save / Load' : 'Play');
  if (lastHistory === 'redo' && !future.length) lastHistory = 'undo';
  face(history.b, lastHistory, lastHistory === 'undo' ? 'Undo' : 'Redo');
  face(paintGroup.b, app.world.tinted ? 'color' : 'neutral', app.world.tinted ? 'View: Color' : 'View: Neutral');
  playItem.lastElementChild.textContent = app.playing ? 'Stop' : 'Play';
  $('game').style.cursor = app.tool === 'hand' ? 'grab' : app.tool === 'erase' || app.armed ? 'crosshair' : 'default';
  history.b.disabled = app.playing || !(lastHistory === 'undo' ? past : future).length;
  undoItem.disabled = !past.length || app.playing;
  redoItem.disabled = !future.length || app.playing;
  const tick = (b, on) => { b.firstElementChild.textContent = on ? '✓' : ''; };
  for (const b of createItems) tick(b, b.dataset.type === app.armed);
  tick(neutralItem, !app.world.tinted);
  tick(colorItem, !!app.world.tinted);
}
addEventListener('pointerdown', e => { if (!(e.target as any).closest('#tools')) closeMenus(); }, true);
$('close').onclick = () => $('dlg').close();
$('copy').onclick = () => {
  $('json').select();
  navigator.clipboard.writeText($('json').value).then(() => { $('copy').textContent = 'Copied'; }, () => { $('copy').textContent = 'Press Ctrl+C'; });
};
$('load').onclick = () => {
  let data;
  try { data = upgrade(JSON.parse($('json').value)); } catch (e) {}
  if (!valid(data)) { $('json').value = 'That text is not a valid village.'; return; }
  commit(() => { app.world = upgrade(data); app.selected = null; });
  fit();
  $('dlg').close();
};

addEventListener('keydown', e => {
  if ($('dlg').open || (e.target as any).matches('input,textarea')) return;
  if (chara.on) return; // world shortcuts stay off in the character view
  if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') { e.preventDefault(); return e.shiftKey ? travel(future, past) : travel(past, future); }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (!app.playing && e.code === 'KeyH') setTool('hand');
  if (!app.playing && e.code === 'KeyE') setTool('erase');
  if (e.shiftKey && e.code === 'Digit1') fitView();
  if (e.code === 'Escape') { if (app.playing) togglePlay(); else { closeMenus(); app.tool = 'select'; app.armed = app.ghost = app.preview = app.drag = null; app.selected = null; refresh(); say(HELP); } }
  if (e.code === 'Delete' || e.code === 'Backspace') remove();
  if (app.playing) { keys.add(e.code); if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault(); }
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
