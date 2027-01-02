// Run: npm test   (bundles src/ and loads it with a stub page)
const fs = require('fs'), vm = require('vm'), assert = require('assert'), crypto = require('crypto');
const src = require('./build').exposed();

function load(store = {}, full = false) {
  const el = () => new Proxy({ style: {}, classList: { toggle() {}, add() {}, remove() {} }, children: [], value: '', dataset: {} },
    { get: (t, k) => k in t ? t[k] : ['parentElement', 'firstElementChild', 'lastElementChild'].includes(k) ? el() : () => el() });
  const els = {};
  const ctx = { console, setTimeout: () => 0, clearTimeout() {}, queueMicrotask() {}, addEventListener() {}, navigator: {},
    localStorage: { getItem: k => k in store ? store[k] : null, setItem: (k, v) => { if (full) throw new Error('quota'); store[k] = v; } },
    document: { getElementById: i => els[i] || (els[i] = el()), createElement: el, querySelectorAll: () => [], body: el(), activeElement: el() },
    Phaser: { Scene: class {}, AUTO: 0, Scale: {}, BlendModes: {}, Game: class {} }, window: { Phaser: true } };
  vm.createContext(ctx);
  vm.runInContext(src, ctx);
  return { run: s => vm.runInContext(s, ctx), els, store };
}

// Hills: the same seed and settings must keep giving the same hill
const hills = load().run(`JSON.stringify([[7,44,39,70],[1234,20,18,50],[99,30,25,80]].map(([seed,w,d,h]) => {
  const g = generated({ type: 'gen', x: 0, z: 0, w, d, cfg: { ...GEN, seed, hills: h, levels: 4 } });
  return [[...g.extra].join(''), [...g.stairs].sort(), [...g.dirt].sort()];
}))`);
const hash = crypto.createHash('sha1').update(hills).digest('hex');
if (process.argv.includes('--hash')) { console.log(hash); process.exit(); }
assert.strictEqual(hash, 'ee48c3c4eae2d78047fa45ae1fc55c47a8667df7', 'hill shapes changed');

// The world meter counts the ground it spans and the ponds that send a river
assert.strictEqual(load().run(`JSON.stringify(worldCounts([{ type: 'land', x: -10, z: 0, w: 20, d: 10 }, { type: 'gen', x: 20, z: 5, w: 10, d: 10 }, { type: 'pond', x: 99, z: 99, w: 5, d: 5, streams: 1 }, { type: 'pond', x: 0, z: 0, w: 5, d: 5 }]))`),
  '{"wide":40,"long":15,"lands":1,"hills":1,"ponds":2,"rivers":1}');

// Rivers join: a later one ends on an earlier one, and the oldest keeps the course it has on its own
const rivers = load().run(`
  const at = (x, z) => (x >= 0 && x < 60 && z >= 0 && z < 60 ? 1 : 0), ways = { stair: () => false, trail: () => false };
  const pools = [[5, 5], [45, 5], [5, 45], [45, 45], [25, 5], [25, 45]].map(([x, z], i) => ({ it: { id: i + 1, x, z, w: 7, d: 5, streams: 1 } }));
  const all = joinedStreams(pools, at, new Set(), ways), alone = joinedStreams(pools.slice(0, 1), at, new Set(), ways);
  const joins = (l, i) => { const e = l.pts[l.pts.length - 1]; return all.slice(0, i).some(o => o.pts.some(q => Math.hypot(q.x - e.x, q.y - e.y) < 6)); };
  JSON.stringify({ joined: all.filter(joins).length, oldestSame: JSON.stringify(all[0]) === JSON.stringify(alone[0]) })`);
assert.ok(JSON.parse(rivers).joined > 0 && JSON.parse(rivers).oldestSame, rivers);

// A kept river route is thrown away when a tile on it changes, and kept when one far off does
const kept = load().run(`
  const at = (x, z) => (x >= 0 && x < 60 && z >= 0 && z < 60 ? 1 : 0), ways = { stair: () => false, trail: () => false };
  const it = { id: 1, x: 5, z: 5, w: 7, d: 5, streams: 1 };
  const first = keptPaths(it, at, new Set(), ways), far = keptPaths(it, at, new Set(['500,500']), ways);
  const mid = first[0][first[0].length >> 1], bare = new Set([mid.x + ',' + mid.z]), moved = keptPaths(it, at, bare, ways);
  JSON.stringify([first === far, moved === first, JSON.stringify(moved) === JSON.stringify(streamPaths(it, at, bare, ways))])`);
assert.strictEqual(kept, '[true,false,true]');

// A water square borrows its rim from its neighbours, and is rebuilt only when one of them changes
assert.strictEqual(load().run(`
  const size = WATER.chunk / WATER.cell, square = n => ({ cx: n, cy: 0, d: new Float32Array(size * size).fill(n + 1), f: new Float32Array(size * size), u: new Float32Array(size * size), v: new Float32Array(size * size) });
  const chunks = new Map([['0,0', square(0)], ['1,0', square(1)]]), memo = new Map();
  const first = squareGrid(chunks.get('0,0'), chunks, new Map(), memo), same = squareGrid(chunks.get('0,0'), chunks, memo, new Map());
  chunks.set('1,0', square(1));
  JSON.stringify([first.d[2 * first.size + 2], first.d[2 * first.size + size + 2], first.d[0], first === same, squareGrid(chunks.get('0,0'), chunks, memo, new Map()) === first])`),
  '[1,2,-99,true,false]');

// A save that cannot be read is copied aside before anything can write over it
const KEY = load().run('KEY');
for (const bad of ['{not json', '{"items":[{"type":"nope"}]}']) {
  const game = load({ [KEY]: bad });
  game.run('save()');
  assert.strictEqual(game.store[KEY + '-unreadable-1'], bad);
}
// If even the copy cannot be stored, the old save is left alone
const stuck = load({ [KEY]: '{not json' }, true);
stuck.run('save()');
assert.strictEqual(stuck.store[KEY], '{not json');

// A save that fails is said out loud, and the help line does not cover it
const full = load({}, true);
full.run('save(); say(HELP)');
assert.match(full.els.msg.textContent, /Could not save/);

// The warning goes away once saving works again; the load notice shows once
full.run('localStorage.setItem = () => {}; save(); say("x"); say(HELP)');
assert.doesNotMatch(full.els.msg.textContent, /Could not save/);
const once = load({ [KEY]: '{bad' });
once.run('say(HELP)');
assert.match(once.els.msg.textContent, /could not be read/);
once.run('say("x"); say(HELP)');
assert.doesNotMatch(once.els.msg.textContent, /could not be read/);

// Ponds stop her; streams and bridges-by-path do not; standing in water lets her wade out
const walk = load();
walk.run("world.items = [terrainItem(1, 'land', 0, 0, 20, 20)]; player = { x: 4, z: 5 }; deepTiles = new Set(['5,5', '6,5'])");
assert.strictEqual(walk.run('canStand(5, 5)'), false);
assert.strictEqual(walk.run('canStand(3, 5)'), true);
walk.run("world.items.push({ id: 2, type: 'path', x: 5, z: 5 })");
assert.strictEqual(walk.run('canStand(5, 5)'), true);
walk.run('world.items.pop(); player = { x: 5, z: 5 }');
assert.strictEqual(walk.run('canStand(6, 5)'), true);
// Water chunks are reused only when they would paint the same
const keys = load().run(`(() => {
  const make = () => ({ chunk: { cx: 0, cy: 1 }, grid: { d: new Float32Array(4), f: new Float32Array(4), u: new Float32Array(4), v: new Float32Array(4) }, silt: [], sunk: [], dry: [], tufts: [] });
  const a = make(), b = make(), c = make(), d = make();
  c.grid.d[3] = 1; d.dry.push({ x: 1 });
  return [a, b, c, d].map(p => chunkKey('look', p));
})()`);
assert.strictEqual(keys[0], keys[1]);
assert.strictEqual(new Set(keys).size, 3);
// A recorded painting replayed in slices makes the same calls in the same order
const spread = load().run(`(() => {
  const paint = c => { c.fillStyle = 'a'; for (let i = 0; i < 1000; i++) c.lineTo(i, i); c.fillStyle = 'b'; c.fill(); };
  const log = [], canvas = new Proxy({}, { get: (_, n) => (...a) => n === 'getImageData' || log.push(n + a), set: (_, n, v) => { log.push(n + '=' + v); return true; } });
  const direct = (paint(canvas), log.splice(0));
  let clock = 0, steps = 0;
  const step = replay(canvas, record(paint), () => (clock += 5));
  while (!step()) steps++;
  return { same: JSON.stringify(log) === JSON.stringify(direct), steps };
})()`);
assert.ok(spread.same);
assert.ok(spread.steps > 0);
// The shader reads back from the packed picture the depth and distance that went in
const packed = load().run(`packGrid({ size: 2, d: [-99, 0, 12.34, 60], f: [14, 14, 14, 14], u: [-500.25, 0, 1, 3000], v: [1, 2, 3, 4] })`);
const read = i => (packed[i * 4] * 256 + packed[i * 4 + 1]) - 32768;
assert.strictEqual(read(2) / 100, 12.34);
assert.strictEqual(read(4) / 4, -500.25);
assert.strictEqual(packed[3], 255);
// Trimming keeps every painted pixel and drops the blank border
const box = load().run(`(() => { const d = new Uint8Array(12 * 12 * 4); d[(4 * 12 + 5) * 4 + 3] = 9; d[(7 * 12 + 10) * 4 + 3] = 9;
  return JSON.stringify([paintedBox(d, 12, 12), paintedBox(new Uint8Array(16), 2, 2)]); })()`);
assert.strictEqual(box, '[{"x":3,"y":3,"w":9,"h":6},{"x":0,"y":0,"w":1,"h":1}]');
// Only land blocks wholly under a hill, ring included, are left unpainted
const blocks = load().run(`JSON.stringify(landBlocks({ x: 0, z: 0, w: 20, d: 20 }, (x, z) => x >= 2 && x < 18 && z >= 2 && z < 18).filter(b => b.hidden).map(b => b.name))`);
assert.strictEqual(blocks, '["1,1"]');
// A canvas is cut on even pixels, never tighter than what was asked for
assert.strictEqual(load().run(`JSON.stringify(evenBox({ x0: -1, y0: 3, x1: 7.5, y1: 10 }))`), '{"x0":-2,"y0":2,"x1":8,"y1":10}');
// Map distance: never at the fitted view, and water and wind wake only after the view stays close
const map = load().run(`(() => {
  let s = { mix: 0, calm: WAKE_S };
  s = mapStep(s, true, 1); const out = [s.mix, s.calm];
  s = mapStep(s, false, 0.1); out.push(s.calm < WAKE_S);
  s = mapStep(s, false, 1); out.push(s.mix, s.calm === WAKE_S, isFar(0.3, 0.9), isFar(0.3, 0.3), isFar(0.5, 2));
  return JSON.stringify(out);
})()`);
assert.strictEqual(map, '[1,0,true,0,true,true,false,false]');
// A drag works nothing out and repaints nothing: the ground waits for the release
assert.ok(load().run(`(() => { const before = paintedFrom; app.preview = app.world.items.map(i => ({ ...i, x: i.x + 1 })); drawGround(); return paintedFrom === before; })()`));
// The GPU eraser cuts the land's outline by side, so each side must end where it says
const lip = load().run(`(() => { const { pts, sides } = landEdge({ w: 5, d: 3, id: 1 }); return JSON.stringify([sides[3] === pts.length, pts[sides[0]], pts[sides[1]], pts[sides[2]]]); })()`);
assert.strictEqual(lip, '[true,{"x":160,"y":0},{"x":160,"y":96},{"x":0,"y":96}]');
// Loops inside loops: a ring has one hole, and an island in the hole is filled again
const nested = load().run(`(() => { const sq = (a, b) => [{ x: a, y: a }, { x: b, y: a }, { x: b, y: b }, { x: a, y: b }];
  return JSON.stringify(nest([sq(0, 10), sq(2, 8), sq(4, 6), sq(20, 30)]).map(f => [f.outer[0].x, f.holes.map(h => h[0].x)])); })()`);
assert.strictEqual(nested, '[[0,[2]],[4,[]],[20,[]]]');
console.log('all tests passed');
