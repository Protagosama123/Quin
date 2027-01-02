// Golden Shallows drawn by the graphics card: colour bands, glints and reflections worked out per pixel.
// The painted water is only the fallback
import { app } from './state';
import { WATER, mirrorWater } from './water';
import { greyed } from './paint';
import { clamp } from './world';

export const shaderWater = { on: false, time: 0 };
export const canShade = () => !!(app.scene.game.renderer as any)?.gl;

// d, f, u and v of one chunk as an opaque picture, three grids stacked; d, u and v take two channels each
export function packGrid({ size: G, d, f, u, v }) {
  const out = new Uint8ClampedArray(G * G * 3 * 4);
  const put = (layer, i, value, extra = 0) => {
    const p = (layer * G * G + i) * 4, n = clamp(Math.round(value), 0, 65535);
    out[p] = n >> 8; out[p + 1] = n & 255; out[p + 2] = extra; out[p + 3] = 255;
  };
  for (let i = 0; i < G * G; i++) {
    put(0, i, d[i] * 100 + 32768, clamp(Math.round(f[i] * 6), 0, 255));
    put(1, i, u[i] * 4 + 32768);
    put(2, i, v[i] * 4 + 32768);
  }
  return out;
}

const vec = hex => [1, 3, 5].map(n => (parseInt(hex.slice(n, n + 2), 16) / 255).toFixed(4)).join(', ');
// The same band tables the painted water reads, written out as GLSL
const bands = (name, list) => `vec4 ${name}(float at) { vec4 c = vec4(0.0);\n` +
  list.map(([from, hex, a]) => `  if (at >= ${from.toFixed(2)}) c = vec4(${vec(app.world.tinted ? hex : greyed(hex))}, ${a.toFixed(2)});\n`).join('') + '  return vec4(c.rgb * c.a, c.a); }\n';

export const fragment = () => `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D uData, uMirror;
uniform float uTime, uPass, uSize;
uniform vec2 uOrigin;
varying vec2 outTexCoord;

float hash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p), s = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), s.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), s.x), s.y);
}
float fbm(vec2 p) { return (noise(p) * 4.0 + noise(p * 2.0 + 19.0) * 2.0 + noise(p * 4.0 + 47.0)) / 7.0; }
vec4 cell(vec2 c, float layer) { return texture2D(uData, vec2((c.x + 0.5) / uSize, 1.0 - (c.y + layer * uSize + 0.5) / (uSize * 3.0))); }
float wide(vec4 t) { return t.r * 65280.0 + t.g * 255.0 - 32768.0; }
float deep(vec2 c) { return wide(cell(c, 0.0)) / 100.0; }
float glint(float u, float v) {
  float n = noise(vec2(u / 17.0, v / 4.5)) * 0.65 + noise(vec2(u / 8.0, v / 3.0)) * 0.35;
  return clamp((n - 0.57) * 5.0, 0.0, 1.0) * 255.0;
}
${bands('mud', WATER.mud)}${bands('tint', WATER.tint)}
// a broken line lapping at the shore, and thin rings moving in from it. s is how far in from the shelf lip, in px
// shortcut: the painted fallback has neither, add them there if a device without shaders matters
vec4 foam(vec4 col, float s, float u, float v, vec2 world) {
  float lap = sin(uTime * 1.7 + noise(world / 55.0) * 6.28) * 2.2;
  float solid = abs(s + 3.0 - lap) < 1.5 && noise(vec2(u / 13.0, v / 7.0) + 9.0) > 0.3 ? 0.95 : 0.0;
  float ring = (s - lap * 0.4) / 13.0 - uTime * 0.4;
  if (s > 2.0 && s < 30.0 && fract(ring) < 0.13 && noise(vec2(u / 19.0, v / 9.0) + floor(ring) * 7.0) > 0.47) solid = max(solid, s < 16.0 ? 0.65 : 0.38);
  return vec4(vec3(${vec(app.world.tinted ? WATER.foam : greyed(WATER.foam))}) * solid, solid) + col * (1.0 - solid);
}
void main() {
  vec2 local = vec2(outTexCoord.x, 1.0 - outTexCoord.y) * ${WATER.chunk.toFixed(1)}, world = uOrigin + local;
  vec2 g = local / ${WATER.cell.toFixed(1)} + 2.0, c = floor(g), t = g - c;
  float d00 = deep(c), d10 = deep(c + vec2(1, 0)), d01 = deep(c + vec2(0, 1)), d11 = deep(c + vec2(1, 1));
  if (d00 < -9.0 && d10 < -9.0 && d01 < -9.0 && d11 < -9.0) { gl_FragColor = vec4(0.0); return; }
  float d = mix(mix(d00, d10, t.x), mix(d01, d11, t.x), t.y), f = cell(c, 0.0).b * 255.0 / 6.0;
  float u0 = wide(cell(c, 1.0)) / 4.0, v0 = wide(cell(c, 2.0)) / 4.0;
  float u = mix(u0, wide(cell(c + vec2(1, 0), 1.0)) / 4.0, t.x), v = mix(v0, wide(cell(c + vec2(0, 1), 2.0)) / 4.0, t.y);
  // noise stretched along the current drags the band edges out like brush strokes
  float drag = (noise(vec2(u / 17.0, v / 2.8)) - 0.5) * 5.0 + (noise(vec2(u / 6.0, v / 2.2)) - 0.5) * 1.5;

  if (uPass < 0.5) { // the bed
    float at = d < 0.5 ? (d + drag * 0.7) / max(6.0, f) - 0.01 : (d + drag) / max(6.0, f) + (fbm(world / 24.0) - 0.5) * 0.8;
    vec4 bed = mud(at);
    float silt = noise(vec2(u / 21.0, v / 4.0) + 71.0); // stands in for the painted strokes of silt and sand
    bed.rgb *= silt > 0.68 ? 1.09 : silt < 0.3 ? 0.92 : 1.0;
    gl_FragColor = min(bed, vec4(bed.a));
    return;
  }
  vec4 col = tint(d < 4.0 ? -99.0 : d - f + drag + (fbm(vec2(world.x / 26.0, world.y / 17.0) + 53.0) - 0.5) * 9.0);
  if (d - f >= -11.0 && d >= 4.0) { // reflection and light, only ever on water
    float mask = clamp((d - f + 13.0) / 14.0, 0.25, 1.0), row = floor(local.y) + 1.0;
    float sway = sin((row + uOrigin.y - 1.0) * 0.23 + uTime * 2.1) * 1.6 + (noise(vec2((row + uOrigin.y - 1.0) / 7.0, uTime * 1.3)) - 0.5) * 3.0;
    vec2 size = vec2(${(WATER.chunk + 18).toFixed(1)}, ${(WATER.chunk + 2).toFixed(1)});
    vec4 top = texture2D(uMirror, vec2((local.x + 9.0 - sway) / size.x, 1.0 - (local.y + 1.0) / size.y)) * 0.34;
    float a = glint(u - uTime * 22.0, v), b = glint(u - uTime * 8.0 + 47.0, v + 61.0);
    float light = (a > 150.0 && b > 60.0 ? 130.0 : a > 110.0 ? 62.0 : 0.0) / 255.0;
    top = vec4(vec3(${vec(app.world.tinted ? WATER.light : greyed(WATER.light))}) * light, light) + top * (1.0 - light);
    col = top * mask + col * (1.0 - top.a * mask);
  }
  if (d >= 3.0 && d - f > -14.0) col = foam(col, d - f + drag * 0.6, u, v, world);
  gl_FragColor = col;
}`;

// One chunk: a bed under the sunk stones and a surface over them, fed by one data picture and the mirror
export function shadedChunk(part, ox, oy) {
  const span = WATER.chunk, G = part.grid.size, name = 'shade' + app.paintCount++, names = [name, name + 'mirror'];
  const data = app.scene.textures.createCanvas(names[0], G, G * 3);
  data.context.putImageData(new ImageData(packGrid(part.grid), G, G * 3), 0, 0);
  data.refresh();
  data.setFilter(1); // nearest: the numbers must not be blended
  const mirror = app.scene.textures.createCanvas(names[1], span + 18, span + 2);
  const layers = [0, 1].map(pass => (app.scene.add as any).shader({
    name: 'water', fragmentSource: fragment(),
    setupUniforms: set => {
      set('uData', 0); set('uMirror', 1); set('uPass', pass); set('uSize', G); set('uOrigin', [ox, oy]); set('uTime', shaderWater.time);
    }
  }, ox, oy, span, span, names).setOrigin(0).setDepth(pass ? 5000.2 : 5000));
  const img = { destroy: () => layers.forEach(l => l.destroy()) };
  return { shaded: true, names, mirror, img, x: ox - 1, y: oy - 1, W: span + 2, H: span + 2, stale: true, due: 0 };
}

// The shaders animate themselves; only the reflections still need the processor, when something changes
export function flowShaded(w, stones) {
  mirrorWater(w, stones);
  w.mirror.refresh();
}
