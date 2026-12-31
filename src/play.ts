import { genStair } from './terrain';
import { app } from './state';
import { level, isFace, TYPES, sized, covers, cells, say, problem, HELP, T } from './world';
import { homes } from './houses';
import { keys } from './draw';
import { refresh } from './panels';
import { breezeAt, gustAt, phaseAt } from './wind';
import { windTime } from './sky';
import { paintGirl, chara, FACES } from './character';

// ---------- play mode ----------
export const isPath = (x, z) => genStair(x, z) || app.world.items.some(i => i.type === 'path' && i.x === x && i.z === z);
export const blocked = (x, z) => !level(x, z) || (isFace(x, z) && !isPath(x, z)) ||
  app.world.items.some(i => TYPES[i.type].solid && (sized(i) ? covers(i, x, z) : cells(i).some(c => c[0] === x && c[1] === z)));

export const atTrunk = (x, z) => [-1, 0, 1].some(dz => [-1, 0, 1].some(dx => {
  const i = Math.round(x) + dx, k = Math.round(z) + dz;
  return app.trunks.has(i + ',' + k) && Math.hypot(x - i, z - k - 0.25) < 0.3;
}));
export function canStand(x, z) {
  if (atTrunk(x, z) || homes.some(h => x > h.x - 0.7 && x < h.x + 1.7 && z > h.z - 0.5 && z < h.z + 0.4)) return false;
  for (const ox of [-0.2, 0.2]) for (const oz of [-0.2, 0.2]) {
    if (blocked(Math.round(x + ox), Math.round(z + oz))) return false;
  }
  const ax = Math.round(app.player.x), az = Math.round(app.player.z), bx = Math.round(x), bz = Math.round(z);
  // Changing terrace is only allowed up or down a staircase
  // Someone already in a pond (spawned, or one was put on her) may still wade out
  const deep = (x, z) => app.deepTiles.has(x + ',' + z) && !isPath(x, z);
  if (deep(bx, bz) && !deep(ax, az)) return false;
  return level(ax, az) === level(bx, bz) || (ax === bx && isPath(ax, az) && isPath(bx, bz));
}

export function togglePlay() {
  app.tool = 'select';
  if (!app.playing) {
    const spawn = app.world.items.find(i => i.type === 'spawn');
    if (!spawn) return say('Drop a Spawn first, then press Play');
    if (problem(spawn)) return say('Move the Spawn: ' + problem(spawn));
    app.player = { x: spawn.x, z: spawn.z };
    Object.assign(HERO, { view: 0, moving: false, wait: 0 });
    paintHero();
  } else app.player = null;
  app.playing = !app.playing;
  app.armed = app.ghost = app.drag = app.preview = null;
  keys.clear();
  document.body.classList.toggle('playing', app.playing);
  (document.activeElement as HTMLElement).blur();
  if (app.playing) app.tool = 'select';
  say(app.playing ? 'WASD or arrows to walk. Climb terraces on the stairs. Esc stops.' : HELP);
  refresh();
}

// Her body in the world: the same cut-out as the Character tab, repainted as she moves
export const HERO = { view: 0, t: 0, wait: 0, moving: false, res: 0.6, size: 0.26 }; // canvas px and world px per paint unit
// Lean of loose hair at a spot in the world right now
export const hairWind = (x, y, t) => 0.035 * Math.sin(t * 2.4) + (0.12 * breezeAt(x, y, t) + 0.22 * gustAt(x, y, t)) * (0.65 - 0.35 * Math.cos(phaseAt(x, y, t)));
export function paintHero() {
  const tex = app.scene.textures.get('girl'), c = tex.context;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, 220 * HERO.res, 225 * HERO.res);
  c.setTransform(HERO.res, 0, 0, HERO.res, 110 * HERO.res, 200 * HERO.res);
  const wind = app.player ? hairWind(app.player.x * T, app.player.z * T, windTime) : 0;
  paintGirl(c, HERO.view, HERO.t, HERO.moving, chara.hold, FACES[chara.face], -1, wind);
  tex.refresh();
}
export function animateHero(dt) {
  HERO.t += dt;
  HERO.wait -= dt;
  if (HERO.wait > 0) return;
  HERO.wait = 0.07;
  paintHero();
}

export function walk(dt) {
  const down = (...k) => k.some(c => keys.has(c)) ? 1 : 0;
  const side = down('KeyD', 'ArrowRight') - down('KeyA', 'ArrowLeft');
  const fwd = down('KeyW', 'ArrowUp') - down('KeyS', 'ArrowDown');
  const from = app.player.x + ',' + app.player.z;
  if (side || fwd) {
    HERO.view = side ? (side > 0 ? 1 : 3) : fwd > 0 ? 2 : 0;
    const len = Math.hypot(side, fwd), s = 3.2 * dt / len;
    // One axis at a time, so you slide along walls
    if (canStand(app.player.x + side * s, app.player.z)) app.player.x += side * s;
    if (canStand(app.player.x, app.player.z - fwd * s)) app.player.z -= fwd * s;
  }
  HERO.moving = from !== app.player.x + ',' + app.player.z; // no walking on the spot against a wall
}
