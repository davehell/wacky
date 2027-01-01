import * as THREE from 'three';
import { rnd, clamp } from './util.js';
import { canvasTex, dataTex, normalTex } from './render.js';

/* ================= Surfaces ================= */
// Everything the circuits are paved, covered and fenced with, in several kinds: 'meadow', 'snow',
// 'desert', 'island', 'moon' and 'city'. All of it is painted here pixel by pixel, there are no image files.

/* ---------- Noise ---------- */
// Tileable value noise: `period` cells across, so a texture made of it repeats without a seam
const HASH = new Float32Array(65536).map(() => Math.random());
const smooth = (t) => t * t * (3 - 2 * t);
function noise(x, y, period, seed = 0) {
  const x0 = Math.floor(x), y0 = Math.floor(y), u = smooth(x - x0), v = smooth(y - y0);
  const w = (n) => ((n % period) + period) % period;
  const h = (i, j) => HASH[(w(i) * 193 + w(j) * 6151 + seed * 9277) & 65535];
  const a = h(x0, y0), b = h(x0 + 1, y0), c = h(x0, y0 + 1), d = h(x0 + 1, y0 + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
// several octaves, 0…1; x and y run 0…1 over one repetition
function fbm(x, y, period, octaves, seed = 0) {
  let s = 0, a = 0.5, n = 0;
  for (let o = 0; o < octaves; o++) { s += a * noise(x * period, y * period, period, seed + o); n += a; a *= 0.5; period *= 2; }
  return s / n;
}
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// Paints a texture from f(u, v, height) → [r, g, b] or [r, g, b, a]; the heights give it a relief as well
function painted(S, height, colour, strength, over) {
  const h = new Float32Array(S * S);
  for (let y = 0, i = 0; y < S; y++) for (let x = 0; x < S; x++, i++) h[i] = height(x / S, y / S, x, y);
  const map = canvasTex(S, S, (g) => {
    const im = g.createImageData(S, S), d = im.data;
    for (let y = 0, i = 0; y < S; y++) for (let x = 0; x < S; x++, i++) {
      const c = colour(x / S, y / S, h[i]);
      d[i * 4] = c[0]; d[i * 4 + 1] = c[1]; d[i * 4 + 2] = c[2]; d[i * 4 + 3] = c.length > 3 ? c[3] : 255;
    }
    g.putImageData(im, 0, 0);
    if (over) over(g, S);
  }, true);
  return { map, normalMap: normalTex(S, h, strength) };
}

/* ---------- Ground ---------- */
function meadowMap() {
  const S = 1024;
  return { map: canvasTex(S, S, (g) => {
    g.fillStyle = '#4b7330'; g.fillRect(0, 0, S, S);
    // thousands of short blades, the dark ones first, so the light ones lie on top
    const shades = ['#3f6426', '#476e2a', '#50782f', '#598234', '#628b39', '#6d943f', '#7d9d48'];
    g.lineCap = 'round';
    for (let i = 0; i < 26000; i++) {
      const f = i / 26000, x = Math.random() * S, y = Math.random() * S, a = rnd(-0.9, 0.9) - Math.PI / 2, l = rnd(6, 15);
      g.strokeStyle = shades[clamp(Math.floor(f * 5 + Math.random() * 2.4), 0, 6)];
      g.globalAlpha = 0.75; g.lineWidth = rnd(1, 2.2);
      const dx = Math.cos(a) * l, dy = Math.sin(a) * l;
      // drawn again on the other side when it runs over the edge, so the tile has no seam
      for (const ox of x < 24 ? [0, S] : x > S - 24 ? [0, -S] : [0]) for (const oy of y < 24 ? [0, S] : y > S - 24 ? [0, -S] : [0]) {
        g.beginPath(); g.moveTo(x + ox, y + oy); g.quadraticCurveTo(x + ox + dx * 0.4, y + oy + dy * 0.6, x + ox + dx, y + oy + dy); g.stroke();
      }
    }
    g.globalAlpha = 1;
  }, true) };
}
// wind-blown snow: soft drifts with a little sparkle
const snowMap = () => painted(512,
  (u, v) => fbm(u, v, 3, 5, 80) * 0.85 + Math.random() * 0.012,
  (u, v, h) => { const t = clamp((h - 0.3) * 2.6, 0, 1), k = Math.random() > 0.996 ? 14 : 0; return mix3([196, 210, 231], [238, 243, 250], t).map((c) => Math.min(255, c + k)); }, 26);
// sand with the ripples the wind leaves in it, `n` of them over the tile
const ripples = (n, seed) => (u, v) => {
  const warp = fbm(u, v, 4, 3, seed) * 3.2, calm = clamp(fbm(u, v, 5, 3, seed + 4) * 2.4 - 0.55, 0.08, 1);
  const s = Math.sin((v * n + warp) * Math.PI * 2);
  return 0.5 + (s * 0.5 + s * s * 0.2) * 0.4 * calm + (Math.random() - 0.5) * 0.1;
};
const sandMap = () => painted(512, ripples(26, 90), (u, v, h) => mix3([188, 141, 91], [233, 196, 143], clamp(h * 0.8 + (fbm(u, v, 6, 4, 95) - 0.5) * 1.1 + 0.1, 0, 1)), 2.2);

// the pale coral sand of a beach
const beachMap = () => painted(512, ripples(20, 150), (u, v, h) => { const k = Math.random() > 0.994 ? 22 : 0; return mix3([206, 178, 136], [247, 231, 196], clamp(h * 0.75 + (fbm(u, v, 6, 4, 155) - 0.5) * 0.9 + 0.2, 0, 1)).map((c) => Math.min(255, c + k)); }, 1.3);
// moon dust, pitted with little craters
function moonMap() {
  const pits = Array.from({ length: 46 }, () => [Math.random(), Math.random(), 0.008 + 0.05 * Math.random() ** 3]), wrap = (d) => d - Math.round(d);
  return painted(512, (u, v) => {
    let h = 0.35 + fbm(u, v, 5, 6, 200) * 0.3 + Math.random() * 0.05;
    for (const [x, y, r] of pits) { const dx = wrap(u - x), dy = wrap(v - y), d = Math.hypot(dx, dy) / r; if (d < 1.6) h += (d < 1 ? (d * d - 0.72) * 0.3 : 0.084 * (1.6 - d) / 0.6) * Math.min(1, r * 34); }
    return h;
  }, (u, v, h) => { const c = clamp(70 + h * 150 + (fbm(u, v, 9, 4, 205) - 0.5) * 50, 60, 205); return [c, c, c * 1.025]; }, 9);
}
// Square paving: n by n stones, each of its own shade. offset: every other row shifted by half a stone
function stones(n, offset, joint, round, seed) {
  const cell = (u, v) => { const y = Math.floor(v * n), x = u * n + (offset && y % 2 ? 0.5 : 0); return [x - Math.floor(x), v * n - y, noise(((Math.floor(x) % n) + n) % n, y, n, seed)]; };
  return (u, v) => { const [a, b, t] = cell(u, v), e = Math.min(a, 1 - a, b, 1 - b); return { t, h: smooth(clamp((e - joint) / round, 0, 1)) }; };
}
function pavingMap() {
  const s = stones(8, true, 0.02, 0.05, 320);
  return painted(512, (u, v) => s(u, v).h * 0.5 + fbm(u, v, 40, 3, 325) * 0.25, (u, v, h) => { const { t, h: k } = s(u, v), c = (168 + t * 40 + (h - 0.5) * 50) * (0.62 + 0.38 * k); return [c, c * 0.97, c * 0.92]; }, 2.2);
}

// Patches, so the ground is not the same everywhere: a tint of the dry places, a tint of the shady ones
// and how strong the fine mottling is
const PATCHES = {
  meadow: ['1.6, 1.22, 1.0', '0.66, 0.84, 0.72', '0.62 + 0.76'],
  snow: ['1.0, 1.0, 1.0', '0.8, 0.88, 1.0', '0.84 + 0.26'],
  desert: ['1.1, 0.98, 0.84', '0.84, 0.68, 0.56', '0.76 + 0.46'],
  island: ['1.06, 1.0, 0.92', '0.9, 0.84, 0.78', '0.8 + 0.34'],
  moon: ['1.14, 1.13, 1.1', '0.72, 0.73, 0.78', '0.72 + 0.54'],
  city: ['1.06, 1.02, 0.96', '0.88, 0.9, 0.94', '0.86 + 0.24'],
};
function groundMaterial(kind) {
  const t = { meadow: meadowMap, snow: snowMap, desert: sandMap, island: beachMap, moon: moonMap, city: pavingMap }[kind](), [dry, shady, mottle] = PATCHES[kind];
  t.map.repeat.set(400, 400);
  if (t.normalMap) t.normalMap.repeat.set(400, 400);
  const mat = new THREE.MeshStandardMaterial({ ...t, roughness: kind === 'snow' ? 0.75 : 1, envMapIntensity: 0.8, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 });
  // the same texture seen much larger hides its repetition, slow noise lays the patches over it
  const patches = dataTex(256, 256, (x, y) => [fbm(x, y, 4, 5, 3) * 255, fbm(x, y, 9, 4, 8) * 255, 0]);
  // the island has a lawn as well: the geometry says how far from the coast a place is and how grassy
  const isle = kind === 'island', lawn = isle && meadowMap().map;
  if (isle) lawn.repeat.set(400, 400);
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.patches = { value: patches };
    if (isle) {
      sh.uniforms.lawn = { value: lawn };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 land; varying vec2 vLand;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLand = land;');
      sh.fragmentShader = 'uniform sampler2D lawn; varying vec2 vLand;\n' + sh.fragmentShader;
    }
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D patches;')
      .replace('#include <map_fragment>', `
        vec3 g0 = mapTexelToLinear(texture2D(map, vUv)).rgb;
        vec3 g1 = mapTexelToLinear(texture2D(map, vUv * 0.173 + 0.31)).rgb;
        vec2 pn = vec2(texture2D(patches, vUv / 31.0).r, texture2D(patches, vUv / 7.3).g);
        vec3 gr = mix(g0, g1, 0.35);
        ${isle ? `float grassy = smoothstep(0.42, 0.62, vLand.y + (pn.y - 0.5) * 1.1);
        vec3 turf = mapTexelToLinear(texture2D(lawn, vUv)).rgb * vec3(0.9, 1.25, 0.72);
        gr = mix(gr, turf * 1.15, grassy);
        // wet and dark where the waves reach
        gr *= mix(vec3(0.62, 0.56, 0.5), vec3(1.0), smoothstep(-2.6, 0.4, vLand.x + (pn.y - 0.5) * 2.5));` : ''}
        gr *= mix(vec3(1.0), vec3(${dry}), smoothstep(0.46, 0.66, pn.x)) * mix(vec3(1.0), vec3(${shady}), smoothstep(0.52, 0.34, pn.x));
        diffuseColor.rgb *= gr * (${mottle} * pn.y);`);
  };
  // three.js would share one program between materials whose patch functions read the same
  mat.customProgramCacheKey = () => 'ground-' + kind;
  return mat;
}

/* ---------- Road, verge, curbs and fence ---------- */
// what drifts onto the road from its edges
const DRIFT = { snow: [232, 238, 247], desert: [214, 172, 120], island: [232, 212, 172], moon: [146, 146, 152] };
function roadMaterial(kind) {
  const S = 1024, h = new Float32Array(S * S);
  // stones of all sizes, worn smooth where the wheels run
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) h[y * S + x] = Math.random() * 0.55 + noise(x / 3, y / 3, 0x4000) * 0.45;
  const lanes = [0.2, 0.32, 0.68, 0.8];
  const wear = (u) => lanes.reduce((a, l) => a + Math.exp(-(((u - l) / 0.035) ** 2)), 0);
  const map = canvasTex(S, S, (g) => {
    const im = g.createImageData(S, S), d = im.data;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const i = y * S + x, u = x / S, v = y / S, big = fbm(u, v, 5, 4, 1);
      let c = 62 + h[i] * 46 + (big - 0.5) * 38 - wear(u + (big - 0.5) * 0.03) * 13;
      // a light stone here and there
      if (h[i] > 0.93) c += 34;
      d[i * 4] = c; d[i * 4 + 1] = c * 1.005; d[i * 4 + 2] = c * 1.03; d[i * 4 + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    // hairline cracks sealed with tar
    g.strokeStyle = 'rgba(34,34,38,0.4)'; g.lineWidth = 1.5; g.lineJoin = 'round';
    for (let n = 0; n < 3; n++) {
      let x = rnd(100, S - 100), y = rnd(60, S - 260); g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 14; k++) { x += rnd(-9, 9); y += rnd(5, 16); g.lineTo(x, y); }
      g.stroke();
    }
    // painted lines, worn through in places
    const paint = (x, y, w, l) => {
      g.fillStyle = 'rgba(236,236,228,0.92)'; g.fillRect(x, y, w, l);
      for (let k = 0; k < (w * l) / 45; k++) { g.fillStyle = 'rgba(90,90,96,0.35)'; g.fillRect(x + Math.random() * w, y + Math.random() * l, rnd(1, 4), rnd(1, 4)); }
    };
    paint(20, 0, 16, S); paint(S - 36, 0, 16, S); paint(S / 2 - 9, 0, 18, S / 2);
    if (DRIFT[kind]) {
      const c = DRIFT[kind], E = Math.floor(S * 0.17);
      const whole = g.getImageData(0, 0, S, S), p = whole.data;
      for (let y = 0; y < S; y++) for (let n = 0; n < E * 2; n++) {
        const x = n < E ? n : S - 1 - (n - E), e = (n % E) / E, i = (y * S + x) * 4;
        const a = clamp((0.42 - e) * 1.5 + (fbm(x / S, y / S, 9, 5, 30) - 0.5) * 2.4, 0, 0.88) * smooth(clamp((1 - e) * 3, 0, 1));
        for (let k = 0; k < 3; k++) p[i + k] += (c[k] - p[i + k]) * a;
      }
      g.putImageData(whole, 0, 0);
    }
  }, true);
  return new THREE.MeshStandardMaterial({ map, normalMap: normalTex(S, h, 1.1), normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.82, envMapIntensity: 0.7, side: THREE.DoubleSide });
}
// coarse sand and gravel beside the road, or snow pushed off it
const VERGE = { meadow: [[128, 104, 70], [216, 192, 146]], snow: [[166, 178, 198], [238, 242, 249]], desert: [[146, 88, 54], [218, 154, 102]], island: [[186, 158, 116], [244, 226, 188]], moon: [[92, 92, 98], [164, 164, 169]], city: [[138, 132, 124], [196, 190, 180]] };
function vergeMaterial(kind) {
  const [a, b] = VERGE[kind];
  return new THREE.MeshStandardMaterial({ ...painted(512, (u, v) => Math.random() * (kind === 'snow' ? 0.12 : 0.4) + fbm(u, v, kind === 'snow' ? 12 : 40, 3, 5) * 0.6,
    (u, v, h) => mix3(a, b, clamp(h * 1.1 + (fbm(u, v, 4, 3, 2) - 0.5) * 0.7 + (kind === 'snow' ? 0.2 : 0), 0, 1)), kind === 'snow' ? 5 : 2), roughness: 1, side: THREE.DoubleSide });
}
// the shortcut: trodden earth with two wheel ruts and pebbles, grassy, snowy or dusty by its surroundings
const EARTH = { meadow: [[74, 52, 34], [160, 122, 84]], snow: [[70, 54, 42], [140, 112, 86]], desert: [[112, 62, 38], [186, 118, 74]], island: [[176, 142, 98], [240, 216, 170]], moon: [[82, 82, 88], [156, 156, 162]], city: [[138, 112, 80], [212, 188, 148]] };
function dirtMaterial(kind) {
  const [a, b] = EARTH[kind];
  const rut = (u) => Math.exp(-(((u - 0.3) / 0.07) ** 2)) + Math.exp(-(((u - 0.7) / 0.07) ** 2));
  const t = painted(512, (u, v) => {
    const big = fbm(u, v, 5, 4, 12);
    return fbm(u, v, 64, 3, 15) * 0.6 + big * 0.5 + Math.random() * 0.12 - rut(u + (big - 0.5) * 0.06) * 0.35;
  }, (u, v, h) => {
    const c = mix3(a, b, clamp(h * 0.95, 0, 1));
    if (kind !== 'snow') return c;
    // snow stays between the ruts and along the edges
    const e = Math.min(u, 1 - u), s = clamp((fbm(u, v, 7, 4, 33) - 0.5) * 5 + 0.35 - rut(u) * 1.6 + (e < 0.12 ? (0.12 - e) * 12 : 0), 0, 0.92);
    return mix3(c, [228, 234, 244], s);
  }, 3, (g, S) => {
    for (let n = 0; n < 420; n++) { const v = Math.floor(rnd(95, 160)), r = rnd(0.8, 2.2); g.fillStyle = `rgb(${v},${v * 0.93},${v * 0.82})`; g.beginPath(); g.ellipse(Math.random() * S, Math.random() * S, r * 1.3, r, Math.random() * 3, 0, 7); g.fill(); }
    if (kind !== 'meadow') return;
    g.lineCap = 'round'; g.globalAlpha = 0.55;
    for (let n = 0; n < 600; n++) {
      // blades in the middle and along both edges
      const e = Math.random(), x = e < 0.4 ? S / 2 + rnd(-26, 26) : e < 0.7 ? rnd(0, 26) : S - rnd(0, 26), y = Math.random() * S;
      g.strokeStyle = ['#50782f', '#5f8a37', '#75803c'][n % 3]; g.lineWidth = rnd(0.7, 1.3);
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + rnd(-6, 6), y - rnd(4, 11)); g.stroke();
    }
    g.globalAlpha = 1;
  });
  return new THREE.MeshStandardMaterial({ ...t, roughness: 1, side: THREE.DoubleSide });
}
// straw, for the round bales
function strawMaterial() {
  const map = canvasTex(256, 256, (g) => {
    g.fillStyle = '#a8843c'; g.fillRect(0, 0, 256, 256);
    for (let n = 0; n < 5200; n++) {
      g.strokeStyle = ['#7d5f28', '#b8923f', '#cfab55', '#e0c270', '#efd78e'][clamp(Math.floor((n / 5200) * 4 + Math.random() * 1.6), 0, 4)];
      g.lineWidth = rnd(0.8, 1.8); const x = Math.random() * 256, y = Math.random() * 256, a = rnd(-0.5, 0.5), l = rnd(8, 26);
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
    }
  }, true);
  return new THREE.MeshStandardMaterial({ map, roughness: 1 });
}
// Red and white concrete blocks with rounded edges, joints and dirt. dirt: the colour splashed up from the
// ground, cap: snow lying on the top
function blockTex(w, h, colours, alongX, dirt, cap) {
  return canvasTex(w, h, (g) => {
    const L = alongX ? w : h, B = alongX ? h : w;
    const rect = (a, b, la, lb) => (alongX ? g.fillRect(a, b, la, lb) : g.fillRect(b, a, lb, la));
    colours.forEach((c, n) => {
      const a = (n * L) / colours.length, l = L / colours.length;
      g.fillStyle = c; rect(a, 0, l, B);
      g.fillStyle = 'rgba(20,16,14,0.5)'; rect(a, 0, 2, B);
      g.fillStyle = 'rgba(255,255,255,0.22)'; rect(a + 2, 0, 2, B);
    });
    for (let i = 0; i < 1600; i++) { g.fillStyle = `rgba(${Math.random() < 0.6 ? '60,48,38' : '255,255,255'},${rnd(0.03, 0.14)})`; g.fillRect(Math.random() * w, Math.random() * h, rnd(1, 5), rnd(1, 4)); }
    if (alongX) { const s = g.createLinearGradient(0, h, 0, h * 0.35); s.addColorStop(0, `rgba(${dirt},0.6)`); s.addColorStop(1, `rgba(${dirt},0)`); g.fillStyle = s; g.fillRect(0, 0, w, h); }
    if (cap) {
      g.fillStyle = '#f1f5fb';
      if (alongX) for (let x = 0; x < w; x++) g.fillRect(x, 0, 1, h * (0.1 + 0.26 * fbm(x / w, 0.3, 6, 3, 44)));
      else for (let y = 0; y < h; y++) { const k = fbm(0.4, y / h, 7, 4, 45); if (k > 0.42) { g.fillRect(0, y, w * (k - 0.42) * 2.2, 1); g.fillRect(w - w * (k - 0.42) * 1.4, y, w, 1); } }
    }
  }, true);
}
const SPLASH = { meadow: '70,58,38', snow: '214,224,238', desert: '204,150,98', island: '226,204,162', moon: '140,140,146', city: '96,92,88' };
// the two colours of the curbs and of the fence, red and white unless said otherwise
const CURB = { moon: ['#2a7fd8', '#e6e8ec'] }, FENCE = { moon: ['#e8852a', '#eceef2'] };
const curbMaterial = (kind) => new THREE.MeshStandardMaterial({ map: blockTex(64, 256, CURB[kind] || ['#c22f38', '#e4e1d8'], false, SPLASH[kind], kind === 'snow'), roughness: 0.7, side: THREE.DoubleSide });
const fenceMaterial = (kind) => new THREE.MeshStandardMaterial({ map: blockTex(256, 64, FENCE[kind] || ['#cf3b52', '#ece9e2'], true, SPLASH[kind], kind === 'snow'), roughness: 0.75, side: THREE.DoubleSide });

/* ---------- Patches lying on the road ---------- */
// their sides (u = 0 and 1) fray out over the road
const fray = (u, v) => 255 * smooth(clamp(Math.min(u, 1 - u) * 14 - fbm(0.2, v, 12, 4, 61) * 1.5 + 0.35, 0, 1));
// a frozen puddle: clear blue ice with milky clouds and cracks, mirroring the sky
function iceMaterial() {
  const t = painted(512, (u, v) => fbm(u, v, 4, 5, 70), (u, v, h) => [...mix3([112, 170, 205], [206, 232, 246], clamp((h - 0.3) * 2.3, 0, 1)), fray(u, v)], 3, (g, S) => {
    g.globalCompositeOperation = 'source-atop'; g.lineJoin = 'round';
    const crack = (x, y, a, l, w) => {
      g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < l; k++) { a += rnd(-0.35, 0.35); x += Math.cos(a) * 9; y += Math.sin(a) * 9; g.lineTo(x, y); if (w > 0.8 && Math.random() < 0.16) { g.stroke(); crack(x, y, a + (Math.random() < 0.5 ? -1 : 1) * rnd(0.5, 1.1), l * 0.5, w * 0.6); g.lineWidth = w; g.beginPath(); g.moveTo(x, y); } }
      g.lineWidth = w; g.stroke();
    };
    g.strokeStyle = 'rgba(250,253,255,0.75)';
    for (let n = 0; n < 11; n++) crack(Math.random() * S, Math.random() * S, Math.random() * 6.28, rnd(10, 34), rnd(1, 2.4));
    for (let n = 0; n < 240; n++) { g.fillStyle = `rgba(255,255,255,${rnd(0.15, 0.5)})`; g.beginPath(); g.arc(Math.random() * S, Math.random() * S, rnd(0.6, 2.4), 0, 7); g.fill(); }
  });
  return new THREE.MeshStandardMaterial({ ...t, roughness: 0.14, envMapIntensity: 1.1, transparent: true, opacity: 0.93, side: THREE.DoubleSide });
}
// a sand drift
const driftMaterial = () => new THREE.MeshStandardMaterial({ ...painted(512, ripples(16, 110), (u, v, h) => [...mix3([190, 130, 70], [240, 194, 124], clamp(h * 0.9 + 0.05, 0, 1)), fray(u, v)], 3), roughness: 1, transparent: true, side: THREE.DoubleSide });
// how deep inside a patch rounded off on all sides, with a ragged edge; negative outside
const shape = (u, v) => 1 - Math.pow(Math.abs(u * 2 - 1), 4) - Math.pow(Math.abs(v * 2 - 1), 3) - (fbm(u, v, 7, 4, 161) - 0.35) * 0.9;
// a shallow pool the sea left on the road
function puddleMaterial() {
  const t = painted(512, (u, v) => fbm(u, v, 6, 4, 160) * 0.5 + 0.5 * (1 - Math.abs(fbm(u, v, 9, 3, 165) * 2 - 1)),
    (u, v, h) => { const e = shape(u, v); return [...mix3([30, 92, 104], [96, 168, 172], clamp((h - 0.35) * 2.2, 0, 1)), 255 * smooth(clamp(e * 7, 0, 1)) * (0.5 + 0.22 * smooth(clamp(e * 2, 0, 1)))]; }, 2.2);
  return new THREE.MeshStandardMaterial({ ...t, roughness: 0.06, envMapIntensity: 1.2, transparent: true, side: THREE.DoubleSide });
}
// a drift of deep moon dust
const dustMaterial = () => new THREE.MeshStandardMaterial({ ...painted(512, ripples(11, 240), (u, v, h) => { const c = clamp(104 + h * 78, 0, 255); return [c, c, c * 1.03, 255 * smooth(clamp(shape(u, v) * 5, 0, 1))]; }, 3), roughness: 1, transparent: true, side: THREE.DoubleSide });
// a turbo pad: glowing arrows running forward; `run` moves them
function padMaterial() {
  const map = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#10204a'; g.fillRect(0, 0, w, h);
    g.lineCap = g.lineJoin = 'round'; g.shadowColor = '#38e1ff'; g.shadowBlur = 10;
    for (const y of [-34, 30, 94]) { g.beginPath(); g.moveTo(22, y + 44); g.lineTo(w / 2, y + 8); g.lineTo(w - 22, y + 44); g.strokeStyle = '#5ff0ff'; g.lineWidth = 13; g.stroke(); g.strokeStyle = '#e8feff'; g.lineWidth = 4; g.stroke(); }
    g.shadowBlur = 0; g.fillStyle = '#ffc93c'; g.fillRect(0, 0, 7, h); g.fillRect(w - 7, 0, 7, h);
  }, true);
  const m = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: new THREE.Color(0.75, 0.75, 0.75), roughness: 0.4, side: THREE.DoubleSide });
  m.userData.run = (t) => { map.offset.y = -(t * 1.3) % 1; };
  return m;
}
// cobbles laid across the whole road, its ends frayed by missing stones
function cobbleMaterial() {
  const s = stones(40, true, 0.06, 0.15, 330);
  const t = painted(1024, (u, v) => s(u, v).h * 0.75 + fbm(u, v, 60, 2, 335) * 0.25, (u, v, h) => { const { t: k, h: e } = s(u, v), c = (104 + k * 44 + (h - 0.5) * 36) * (0.55 + 0.45 * e); return [c * 1.05, c, c * 0.93]; }, 2);
  return new THREE.MeshStandardMaterial({ ...t, roughness: 0.72, envMapIntensity: 0.8, side: THREE.DoubleSide });
}

export { cobbleMaterial, dustMaterial, padMaterial, puddleMaterial, noise, fbm, smooth, mix3, groundMaterial, roadMaterial, vergeMaterial, curbMaterial, fenceMaterial, dirtMaterial, strawMaterial, iceMaterial, driftMaterial };
