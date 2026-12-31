// src/ -> dist/index.html, one self-contained page (Phaser still comes from the CDN)
const fs = require('fs'), esbuild = require('esbuild');

// Bundle the modules into one plain script
const bundle = input => esbuild.buildSync({ ...input, banner: { js: "'use strict';" }, bundle: true, format: 'iife', write: false, charset: 'utf8', logLevel: 'warning' }).outputFiles[0].text;

// For tests: the same code with every module's exports, and the shared state, reachable by name
function exposed() {
  const modules = fs.readdirSync(__dirname + '/src').filter(f => f.endsWith('.ts') && !f.endsWith('.d.ts') && f !== 'main.ts').map(f => f.slice(0, -3));
  const contents = "import './main';\n" + modules.map(m => `import * as ${m} from './${m}';`).join('\n') + `
    for (const m of [${modules}]) for (const k in m) Object.defineProperty(globalThis, k, { get: () => m[k], configurable: true });
    for (const k of Object.keys(state.app)) Object.defineProperty(globalThis, k, { get: () => state.app[k], set: v => { state.app[k] = v; }, configurable: true });`;
  return bundle({ stdin: { contents, resolveDir: __dirname + '/src', loader: 'ts' } });
}

function build() {
  const page = fs.readFileSync(__dirname + '/src/index.html', 'utf8');
  return page.replace('/* SCRIPT */\n', () => bundle({ entryPoints: [__dirname + '/src/main.ts'] }));
}

module.exports = { build, exposed };
if (require.main === module) {
  fs.mkdirSync(__dirname + '/dist', { recursive: true });
  fs.writeFileSync(__dirname + '/dist/index.html', build());
}
