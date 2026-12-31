import { clamp, $ } from './world';
import { ink, stroke, PALETTE } from './paint';
import { hash } from './terrain';
import { hairWind } from './play';
import { dropTool, closeMenus } from './toolbox';
import { keys } from './draw';

// ---------- Phaser ----------
// ---------- character view: a 2D cut-out girl, each part painted once per facing and posed by its joint ----------
export const chara = { on: false, view: 0, walk: false, hold: false, face: 0, toss: -1, t: 0, raf: 0, last: 0, dt: 0 };
export const FACES = ['happy', 'laughing', 'shy', 'angry', 'tired'];
export const TOSS = 1.5, RELEASE = 0.5; // seconds a throw lasts, and when the apple leaves the hand
export const UPPER = 19, FORE = 21;     // arm bone lengths
export const lerp = (a, b, t) => a + (b - a) * clamp(t, 0, 1);
// Shoulder and elbow angles of the throwing arm: wind up, whip over the top, settle back
export function tossPose(t, side, rest) {
  const wind = side ? [2.3, -1.4] : [2.4, 0.9], out = side ? [4.6, -0.2] : [1.5, -0.2];
  const home = side ? [rest + 2 * Math.PI, 0] : [rest, 0];
  const mix = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k)];
  if (t < 0.35) return mix([rest, 0], wind, t / 0.35);
  if (t < 0.6) return mix(wind, out, (t - 0.35) / 0.25);
  return mix(out, home, (t - 0.8) / 0.6);
}
// view: 0 front, 1 facing right, 2 back, 3 facing left. Origin is between her feet
// wind: how far loose hair leans, positive toward the right of the screen
export function paintGirl(c, view, t, walk, hold, face = 'happy', toss = -1, wind = 0) {
  if (view === 3) { c.save(); c.scale(-1, 1); paintGirl(c, 1, t, walk, hold, face, toss, -wind); c.restore(); return; }
  // Hair is pinned at the pivot height and leans more the further it hangs below, strokes and all
  const sway = (pivot, amount, paint) => { const lean = wind * amount; c.save(); c.transform(1, 0, lean, 1, -lean * pivot, 0); paint(); c.restore(); };
  const side = view === 1, back = view === 2;
  // A flat shape with a few brush pulls kept inside it, so the strokes ride along with the part
  const part = (path, base, pulls = []) => {
    c.save();
    c.beginPath(); path(); c.fillStyle = ink(base); c.fill();
    c.clip();
    pulls.forEach(([x, y, a, len, wid, tone], i) => stroke(c, x, y, a, len, wid, ink(tone), 4100 + i * 7 + len));
    c.restore();
  };
  const oval = (x, y, rx, ry) => () => c.ellipse(x, y, rx, ry, 0, 0, 7);
  const poly = pts => () => { c.moveTo(...pts[0]); for (const p of pts.slice(1)) c.quadraticCurveTo(...p); c.closePath(); };
  const joint = (x, y, a, paint) => { c.save(); c.translate(x, y); c.rotate(a); paint(); c.restore(); };
  const edge = (path, w = 2.4) => { c.beginPath(); path(); c.lineWidth = w; c.lineJoin = 'round'; c.strokeStyle = ink('h0'); c.stroke(); };
  const lock = (pts, pulls) => { part(poly(pts), 'h1', pulls); edge(poly(pts)); };
  const swing = walk ? Math.sin(t * 8) : 0, bob = walk ? Math.abs(Math.cos(t * 8)) * 3 : Math.sin(t * 2.2) * 1.2;

  stroke(c, 8, 2, 0.02, 92, 17, ink('g1'), 41); // ground shadow
  const leg = (x, hip, knee) => joint(x, -34, hip, () => {
    part(() => c.roundRect(-6, -2, 12, 17, 5), 's3', [[2, 8, 1.57, 18, 5, 's2']]);
    joint(0, 13, knee, () => {
      part(() => c.roundRect(-5.5, -3, 11, 15, 5), 's3', [[2, 6, 1.57, 14, 4, 's2']]);
      part(oval(side ? 3 : 0, 15, side ? 13 : 10, 8), 'e0', [[-2, 12, 0, 14, 4, 'e1']]);
    });
  });
  const step = sign => [sign * swing * 0.5, walk ? Math.max(0, sign * Math.cos(t * 8)) * 0.9 : 0];
  if (side) { leg(-3, ...(step(-1) as [any, any])); leg(3, ...(step(1) as [any, any])); }
  else for (const sign of [1, -1]) { c.save(); c.translate(0, -Math.max(0, sign * swing) * 5); leg(-12 * sign, 0, 0); c.restore(); }

  c.save(); c.translate(0, -bob);
  const arm = (x, a, e, held) => joint(x, -86, a, () => {
    part(poly([[-7, -2], [0, -8, 7, -2], [9, 12, 7, UPPER + 2], [0, UPPER + 6, -7, UPPER + 2], [-9, 12, -7, -2]]), 'mark', [[-3, 8, 1.5, 22, 5, 'e0'], [3, 6, 1.55, 16, 4, 'bloom']]);
    joint(0, UPPER, e, () => {
      part(poly([[-7, -2], [0, -6, 7, -2], [9, 12, 8, FORE - 6], [0, FORE - 1, -8, FORE - 6], [-9, 12, -7, -2]]), 'mark', [[-3, 7, 1.5, 20, 4, 'e0'], [3, 5, 1.55, 14, 3, 'bloom']]);
      part(oval(0, FORE, 6.5, 7), 's3', [[1, FORE + 2, 0.3, 9, 4, 'e2']]);
      if (held) { c.translate(0, FORE); c.rotate(-a - e); held(); } // hangs upright whatever the arm does
    });
  });
  const apple = () => {
    part(oval(0, 0, 8, 7.5), 'mark', [[-3, -3, -0.5, 8, 3, 'bloom'], [3, 3, 0.3, 9, 4, 'e0']]);
    stroke(c, 2, -9, -1, 7, 3, ink('g1'), 66);
  };
  const basket = () => {
    c.translate(0, 4);
    c.lineWidth = 4; c.strokeStyle = ink('e0'); c.beginPath(); c.arc(0, 12, 13, Math.PI, 0); c.stroke();
    for (const dx of [-8, 2, 10]) part(oval(dx, 11, 6, 6), 'mark', [[dx - 2, 8, -0.5, 6, 3, 'bloom']]);
    part(poly([[-18, 12], [0, 16, 18, 12], [15, 32, 8, 34], [0, 37, -8, 34], [-15, 32, -18, 12]]), 'e2',
      [[0, 18, 0, 36, 3.5, 'e1'], [0, 25, 0.04, 32, 3.5, 'e1'], [0, 31, -0.03, 26, 3, 'e0'], [-6, 22, 0, 14, 2.5, 'w2']]);
  };
  // Side view throws with the near arm, front and back with the one on the left; the basket takes the other
  const throwing = toss >= 0, inHand = throwing && toss < RELEASE ? apple : null;
  const armA = side ? -swing * 0.6 : 0.18 + swing * 0.12, armB = side ? swing * 0.6 : -0.18 + swing * 0.12;
  const bend = side ? (walk ? -0.45 : -0.12) : 0;
  const thrower = side ? armB : armA, [ta, te] = throwing ? tossPose(toss, side, thrower) : [thrower, bend];
  const shoulder = side ? 3 : -20;
  if (side) arm(-2, armA, bend, hold && throwing ? basket : null);
  else { if (!throwing || back) arm(-20, ta, te, inHand); arm(20, armB, bend, hold ? basket : null); }
  // long wavy hair behind the body
  if (!back) sway(-150, 1, () => lock(side
    ? [[-10, -166], [-52, -150, -46, -112], [-58, -92, -44, -80], [-56, -66, -36, -62], [-28, -52, -16, -68], [-2, -70, -6, -96], [10, -140, -10, -166]]
    : [[-36, -138], [0, -184, 36, -138], [52, -112, 42, -94], [56, -76, 40, -70], [42, -54, 24, -66], [10, -58, 0, -70], [-10, -58, -24, -66], [-42, -54, -40, -70], [-56, -76, -42, -94], [-52, -112, -36, -138]],
    [[-34, -96, 1.9, 52, 9, 'h0'], [34, -96, 1.25, 52, 9, 'h0'], [-42, -100, 1.75, 34, 5, 'h2'], [42, -86, 1.4, 30, 5, 'h2']]));
  // dress and apron
  const skirt = side ? [[-13, -90], [0, -96, 13, -90], [18, -60, 30 + swing * 3, -28], [0, -20, -28 + swing * 3, -28], [-18, -60, -13, -90]]
    : [[-17, -90], [0, -96, 17, -90], [22, -60, 34 + swing * 2, -28], [0, -18, -34 + swing * 2, -28], [-22, -60, -17, -90]];
  part(poly(skirt), 'mark', [[-18, -48, 1.85, 48, 9, 'e0'], [20, -44, 1.3, 40, 7, 'e0'], [-6, -52, 1.65, 44, 5, 'bloom'], [2, -28, 0.02, 70, 6, 'e0']]);
  if (!back) part(poly(side ? [[4, -74], [10, -76, 15, -72], [20, -50, 26, -34], [14, -30, 4, -33], [2, -55, 4, -74]]
    : [[-14, -72], [0, -76, 14, -72], [18, -50, 21, -34], [0, -28, -21, -34], [-18, -50, -14, -72]]), 's3',
    [[-8, -52, 1.7, 36, 7, 'paper'], [10, -48, 1.4, 30, 5, 's2'], [0, -35, 0, 40, 3, 's2']]);
  else part(() => c.rect(-18, -76, 36, 6), 's3', []);
  if (side && !throwing) arm(3, ta, te, hold ? basket : null);

  // head
  c.save(); c.translate(side ? 3 : 0, -bob * 0.4);
  if (back) {
    sway(-150, 1, () => lock([[-38, -136], [0, -186, 38, -136], [54, -108, 40, -92], [56, -70, 34, -68], [26, -52, 10, -66], [0, -56, -12, -64], [-30, -50, -36, -70], [-58, -72, -40, -94], [-54, -108, -38, -136]],
      [[-22, -104, 1.8, 76, 10, 'h0'], [8, -100, 1.5, 80, 9, 'h2'], [30, -108, 1.35, 66, 9, 'h0'], [-4, -152, 0.1, 40, 6, 'h2']]));
  } else {
    const cx = side ? 5 : 0, face0 = oval(cx, -123, 32, 30);
    part(face0, 'k0'); edge(face0, 2);
    const line = (w, pts, tone = 'e0') => { c.lineWidth = w; c.lineCap = 'round'; c.strokeStyle = ink(tone); c.beginPath(); c.moveTo(pts[0], pts[1]); c.quadraticCurveTo(pts[2], pts[3], pts[4], pts[5]); c.stroke(); };
    const eyes = side ? [23] : [-13, 13], mouth = side ? 27 : 0, ey = -120 + (face === 'shy' ? 3 : 0);
    for (const x of eyes) {
      if (face === 'laughing') line(3.4, [x - 7, -117, x, -129, x + 7, -117]);
      else if (face === 'tired') { part(oval(x, -117, 6, 4.5), 'q0'); line(3, [x - 8, -120, x, -122, x + 8, -120]); }
      else {
        part(oval(x, ey, 6.5, 9), 'q0', [[x, ey + 5, 0, 12, 5, 'q1']]);
        part(oval(x - 2, ey - 3.5, 2.6, 3), 'paper'); part(oval(x + 2.5, ey + 4, 1.3, 1.5), 'paper');
        line(3, [x - 8, ey - 6, x, ey - 12.5, x + 8, ey - 7]);
      }
      if (face === 'angry') { const d = side ? -1 : x < 0 ? 1 : -1; line(3, [x - 7, -136 - 3 * d, x, -133, x + 7, -136 + 3 * d]); }
    }
    for (const x of side ? [15] : [-22, 22]) stroke(c, x, -108, 0.05, face === 'shy' ? 17 : 12, face === 'shy' ? 8 : 6, ink('bloom'), 90 + x);
    if (side) { part(oval(36, -115, 3.5, 3), 'k0'); }
    if (face === 'laughing') part(poly([[mouth - 7, -109], [mouth, -107, mouth + 7, -109], [mouth, -95, mouth - 7, -109]]), 'e0', [[mouth, -101, 0, 8, 4, 'mark']]);
    else if (face === 'angry') line(2.4, [mouth - 5, -101, mouth, -108, mouth + 5, -101]);
    else if (face === 'tired') line(2.2, [mouth - 4, -103, mouth, -104, mouth + 4, -103]);
    else line(2.4, [mouth - 5, -106, mouth, -99, mouth + 5, -106]);
    // fringe and the locks framing her face
    sway(-168, 0.4, () => lock(side
      ? [[-38, -122], [-36, -170, 4, -168], [40, -166, 40, -134], [30, -140, 24, -138], [22, -150, 16, -142], [8, -136, 4, -140], [8, -112, -2, -92], [-16, -110, -12, -126], [-30, -100, -38, -122]]
      : [[-36, -120], [-40, -168, 0, -168], [40, -168, 36, -120], [30, -130, 22, -137], [16, -146, 10, -134], [2, -148, -2, -136], [-12, -150, -18, -133], [-30, -138, -36, -120]],
      [[-14, -156, 2.5, 34, 8, 'h2'], [12, -158, 0.7, 30, 7, 'h2'], [-28, -144, 2, 26, 6, 'h0']]));
    if (!side) for (const d of [-1, 1]) sway(-140, 0.8, () => lock([[d * 31, -140], [d * 44, -124, d * 37, -104], [d * 44, -90, d * 34, -80], [d * 34, -94, d * 30, -102], [d * 25, -124, d * 31, -140]], [[d * 35, -112, 1.57, 36, 4, 'h2']]));
  }
  if (face === 'angry') { stroke(c, 40, -172, 0.78, 16, 4, ink('mark'), 71); stroke(c, 40, -172, -0.78, 16, 4, ink('mark'), 72); }
  c.restore();
  if (throwing && !back) arm(side ? 3 : -20, ta, te, inHand); // a raised arm passes in front of the head
  c.restore();

  // Once let go, the apple flies from where the hand was, then bounces and rests
  if (toss >= RELEASE) {
    const [a, e] = tossPose(RELEASE, side, thrower), age = toss - RELEASE;
    const x0 = shoulder - UPPER * Math.sin(a) - FORE * Math.sin(a + e), y0 = -86 - bob + UPPER * Math.cos(a) + FORE * Math.cos(a + e);
    const [vx, vy, floor, grow] = side ? [190, -130, -2, 0] : back ? [-25, -200, -70, -0.35] : [-30, -120, 46, 0.8];
    const g = 520, land = (-vy + Math.sqrt(vy * vy + 2 * g * (floor - y0))) / g;
    const hop = age > land ? Math.abs(Math.sin((age - land) * 11)) * 18 * Math.max(0, 1 - (age - land) * 2.2) : 0;
    const x = x0 + vx * (Math.min(age, land) + Math.max(0, age - land) * 0.3);
    const y = age < land ? y0 + vy * age + g * age * age / 2 : floor - hop;
    c.save(); c.translate(x, y); c.scale(1 + grow * Math.min(age / land, 1), 1 + grow * Math.min(age / land, 1)); c.rotate(age < land ? age * 9 : 0);
    apple(); c.restore();
  }
}

export function drawChara(now) {
  if (!chara.on) return;
  chara.raf = requestAnimationFrame(drawChara);
  chara.dt = (now - chara.last) / 1000 || 0;
  chara.t += Math.min(0.1, chara.dt);
  chara.last = now;
  if (chara.toss >= 0 && (chara.toss += Math.min(0.1, chara.dt)) > TOSS) chara.toss = -1;
  const cv = $('chara'), c = cv.getContext('2d'), W = cv.clientWidth, H = cv.clientHeight, dpr = devicePixelRatio || 1;
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.fillStyle = PALETTE.paper;
  c.fillRect(0, 0, W, H);
  const k = Math.min(W / 320, H / 340);
  c.translate(W / 2, H / 2 + 80 * k);
  c.scale(k, k);
  for (let i = 0; i < 46; i++) { // her patch of grass
    const a = hash(i, 1, 61) * 7, d = Math.sqrt(hash(i, 2, 61));
    stroke(c, Math.cos(a) * d * 80, 6 + Math.sin(a) * d * 22, (hash(i, 3, 61) - 0.5) * 0.2, 34, 11, ink(['g2', 'g3', 'g2', 'g1'][i % 4]), 500 + i);
  }
  paintGirl(c, chara.view, chara.t, chara.walk, chara.hold, FACES[chara.face], chara.toss, hairWind(0, 0, chara.t));
}
export function showTab(name) {
  const on = name === 'character';
  if (on === chara.on) return;
  if (on) { dropTool(); closeMenus(); keys.clear(); }
  chara.on = on;
  document.body.classList.toggle('chara', on);
  $('chara').hidden = $('charabar').hidden = !on;
  for (const b of document.querySelectorAll<any>('#tabs button')) b.classList.toggle('on', b.dataset.tab === name);
  cancelAnimationFrame(chara.raf);
  if (on) { chara.last = 0; chara.raf = requestAnimationFrame(drawChara); }
}
for (const b of document.querySelectorAll<any>('#tabs button')) b.onclick = () => { showTab(b.dataset.tab); b.blur(); };
for (const b of document.querySelectorAll<any>('#charabar button')) b.onclick = () => {
  const act = b.dataset.act;
  if (act === 'left') chara.view = (chara.view + 3) % 4;
  else if (act === 'right') chara.view = (chara.view + 1) % 4;
  else if (act === 'face') { chara.face = (chara.face + 1) % FACES.length; b.textContent = 'Face: ' + FACES[chara.face]; }
  else if (act === 'toss') { if (chara.toss < 0) chara.toss = 0; }
  else { chara[act] = !chara[act]; b.classList.toggle('on', chara[act]); }
  b.blur();
};
