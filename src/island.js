import * as THREE from 'three';
import { rnd, clamp, col } from './util.js';
import { canvasTex, dataTex, normalTex, std, mesh, airTint } from './render.js';
import { noise, fbm, smooth, mix3, groundMaterial } from './surfaces.js';
import { RANGES, plant, leafyCrown, leafCards, foliage, leafShadow, boulder, rockMaterial } from './nature.js';
import { time, eye, addMover, dye, join, ball, furry, circling, flock } from './life.js';
import { puff } from './particles.js';

/* ================= The tropical island ================= */
// The coast and the sea around it, palms, beaches and who lives there: crabs walking sideways, dolphins
// jumping out of the sea, gulls, and fireflies in the evening.

const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
const SEA = -0.45;

/* ---------- The coast ---------- */
// The island is the land around the road and the shortcut. inland(x, z): metres to the coast, negative out at
// sea; the waterline lies a little further out, where the beach has sunk to the level of the sea.
function makeCoast(P, cutPts, nearestFull, N) {
  const inland = (x, z) => {
    const { i, d } = nearestFull(x, z, 4), start = smooth(clamp((Math.min(i, N - i) - 70) / 50, 0, 1));
    // beaches of all widths, a broad one around the start, where the stands are
    const wide = 46 + (1 - start) * 16 + start * (noise(x / 75 + 40, z / 75 + 40, 0x4000, 7) - 0.35) * 42 + noise(x / 13 + 40, z / 13 + 40, 0x4000, 8) * 5;
    let c = Infinity;
    for (const p of cutPts) c = Math.min(c, Math.hypot(p.x - x, p.z - z));
    return Math.max(wide - d, 12 + noise(x / 11 + 40, z / 11 + 40, 0x4000, 9) * 7 - c);
  };
  return { inland, height: (k) => (k > 0 ? 0 : Math.max(-9, k * 0.13)) };
}
const LAWN = (k, x, z) => smooth(clamp((k - 9) / 7, 0, 1)) * clamp(noise(x / 26 + 50, z / 26 + 50, 0x4000, 11) * 1.7 - 0.05, 0, 1);

// the land itself: flat where anything drives or stands, sloping into the sea
function buildGround(coast, [minX, maxX, minZ, maxZ], add) {
  const step = 5, X = Math.ceil((maxX - minX) / step), Z = Math.ceil((maxZ - minZ) / step), pos = [], uv = [], land = [], idx = [];
  for (let j = 0; j <= Z; j++) for (let i = 0; i <= X; i++) {
    const x = minX + i * step, z = minZ + j * step, k = coast.inland(x, z);
    pos.push(x, coast.height(k), z); uv.push(x / 3200, -z / 3200); land.push(k, LAWN(k, x, z));
  }
  for (let j = 0; j < Z; j++) for (let i = 0; i < X; i++) { const a = j * (X + 1) + i, b = a + X + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('land', new THREE.Float32BufferAttribute(land, 2)); g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, groundMaterial('island'));
  m.receiveShadow = true; add(m);
}

/* ---------- The sea ---------- */
// Clear over the sand, turquoise in the shallows and blue further out, with ripples that mirror the sky
// and waves that run up to the beach and break into foam there.
function buildSea(coast, [minX, maxX, minZ, maxZ], add) {
  const S = 256, W = maxX - minX, H = maxZ - minZ;
  // how far out at sea a place is, 0…64 m in one byte
  const off = dataTex(S, S, (u, v) => { const k = clamp(-3.4 - coast.inland(minX + u * W, minZ + v * H), -4, 60); return [((k + 4) / 64) * 255, 0, 0]; });
  off.wrapS = off.wrapT = THREE.ClampToEdgeWrapping; off.generateMipmaps = false; off.minFilter = THREE.LinearFilter;
  const h = new Float32Array(S * S), f = [];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { h[y * S + x] = fbm(x / S, y / S, 7, 4, 130) * 0.7 + 0.3 * (1 - Math.abs(fbm(x / S, y / S, 5, 3, 135) * 2 - 1)); f.push(fbm(x / S, y / S, 14, 4, 140)); }
  const waves = normalTex(S, h, 7), froth = dataTex(S, S, (u, v) => { const c = f[Math.round(v * S) * S + Math.round(u * S)] * 255; return [c, c, c]; });
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.16, envMapIntensity: 0.55, transparent: true });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { time, off: { value: off }, waves: { value: waves }, froth: { value: froth }, area: { value: new THREE.Vector4(minX, minZ, W, H) } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vSea;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSea = position.xz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vSea; uniform float time; uniform sampler2D off; uniform sampler2D waves; uniform sampler2D froth; uniform vec4 area;')
      .replace('#include <map_fragment>', `
        vec2 at = (vSea - area.xy) / area.zw;
        float out1 = texture2D(off, clamp(at, 0.0, 1.0)).r * 64.0 - 4.0;
        // beyond the map it is the open sea
        out1 = mix(out1, 60.0, smoothstep(0.0, 0.03, max(max(-at.x, at.x - 1.0), max(-at.y, at.y - 1.0))));
        float big = texture2D(froth, vSea / 260.0).r;
        vec3 sea = mix(vec3(0.2, 0.72, 0.62), vec3(0.015, 0.42, 0.5), smoothstep(1.0, 19.0, out1 + (big - 0.5) * 9.0));
        sea = mix(sea, vec3(0.008, 0.13, 0.33), smoothstep(16.0, 56.0, out1 + (big - 0.5) * 22.0));
        float f0 = texture2D(froth, vSea / 9.0 + time * 0.012).r, f1 = texture2D(froth, vSea / 23.0 - time * 0.008).r;
        // the edge of the water breathes up and down the sand, rows of waves come in behind it
        float edge = out1 + 1.1 * sin(time * 0.7 + vSea.x * 0.05 + vSea.y * 0.04) + (f1 - 0.5) * 2.0;
        float row = fract(out1 / 8.0 + time * 0.1 + (f1 - 0.5) * 0.9);
        float foam = smoothstep(1.7, 0.1, edge) * smoothstep(0.3, 0.55, f0 + 0.15) + smoothstep(0.84, 0.97, row) * smoothstep(1.0, 0.985, row) * smoothstep(17.0, 3.0, out1) * smoothstep(0.38, 0.62, f0) * 0.85;
        foam = clamp(foam, 0.0, 1.0);
        diffuseColor.rgb = mix(sea, vec3(0.95, 0.98, 1.0), foam);
        diffuseColor.a = max(smoothstep(-1.4, 0.2, edge) * mix(0.42, 0.97, smoothstep(0.0, 13.0, out1)), foam * smoothstep(-1.4, -0.6, edge));`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, 0.9, foam);')
      .replace('#include <normal_fragment_maps>', `
        vec3 wn = texture2D(waves, vSea / 17.0 + vec2(time * 0.021, time * 0.013)).xyz + texture2D(waves, vSea / 41.0 - vec2(time * 0.009, -time * 0.012)).xyz - 1.0;
        normal = normalize((viewMatrix * vec4(normalize(vec3(wn.x * 0.3, 1.0, wn.y * 0.3)), 0.0)).xyz);`);
  };
  const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2, m = new THREE.Mesh(new THREE.PlaneGeometry(4700, 4700, 60, 60).rotateX(-Math.PI / 2).translate(cx, SEA, cz), mat);
  m.receiveShadow = true; m.renderOrder = -1; add(m);
}

/* ---------- Palms and flowers ---------- */
// a feathery leaf, its stalk at the bottom of the picture
function frondTex() {
  return canvasTex(128, 512, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.lineCap = 'round';
    for (let i = 0; i < 92; i++) for (const s of [-1, 1]) {
      const f = i / 92, y = h - 24 - f * (h - 60), len = w * 0.52 * Math.pow(Math.sin(Math.min(1, f * 0.9 + 0.12) * Math.PI), 0.6) * rnd(0.85, 1), v = rnd(140, 235);
      g.strokeStyle = `rgb(${v * 0.86},${v},${v * 0.6})`; g.lineWidth = rnd(4, 6.5);
      g.beginPath(); g.moveTo(w / 2, y); g.quadraticCurveTo(w / 2 + s * len * 0.6, y - len * 0.35, w / 2 + s * len, y - len * 0.25 + rnd(-4, 8)); g.stroke();
    }
    g.strokeStyle = '#d9d69a'; g.lineWidth = 6; g.beginPath(); g.moveTo(w / 2, h); g.lineTo(w / 2, 30); g.stroke();
  });
}
// leaves arching out from the top of a trunk. rings: [count, length, how high they start to rise, droop]
function frondCrown(top, lean, rings, wide = 1.5) {
  const pos = [], nor = [], uv = [], colr = [], idx = [], SEG = 6;
  for (const [n, len, rise, droop] of rings) for (let k = 0; k < n; k++) {
    const a = ((k + rnd(-0.25, 0.25)) / n) * Math.PI * 2 + rise, c = Math.cos(a), s = Math.sin(a), L = len * rnd(0.9, 1.1), b = pos.length / 3, shade = rnd(0.82, 1.08);
    for (let i = 0; i <= SEG; i++) {
      const t = i / SEG, out = L * (t - 0.12 * t * t), y = top + L * (rise * t - droop * t * t), w = wide * (0.75 + 0.25 * Math.sin(t * Math.PI));
      // folded along the midrib like a roof, so it catches the light on one half
      for (const e of [-1, 0, 1]) {
        pos.push(lean + c * out - s * e * w * 0.5, y - Math.abs(e) * 0.22 * w, s * out + c * e * w * 0.5);
        nor.push(c * 0.35 - s * e * 0.5, 0.85, s * 0.35 + c * e * 0.5); uv.push(0.5 + e * 0.5, t); const q = shade * (0.62 + 0.45 * t); colr.push(q, q, q);
      }
      if (i) for (const e of [0, 1]) { const p = b + (i - 1) * 3 + e, r = p + 3; idx.push(p, r, p + 1, p + 1, r, r + 1); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3)); g.setIndex(idx);
  return g;
}
// a bowed trunk with the rings old leaves leave on it, and nuts under the crown
function palmTrunk(h, lean) {
  const R = 16, g = new THREE.CylinderGeometry(1, 1, h, 7, R, true).translate(0, h / 2, 0), p = g.attributes.position, c = [];
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) / h, k = Math.round(t * R), r = (0.27 - 0.1 * t + 0.16 * Math.exp(-t * 14)) * (k % 2 ? 1.1 : 0.94), q = k % 2 ? 1.05 : 0.72;
    p.setX(i, p.getX(i) * r + lean * t * t); p.setZ(i, p.getZ(i) * r); c.push(0.42 * q, 0.33 * q, 0.24 * q);
  }
  g.computeVertexNormals(); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  return join(g, [0, 2.1, 4.2].map((a) => ball(0x7a4a22, lean + Math.cos(a) * 0.36, h - 0.25, Math.sin(a) * 0.36, 0.24, 0.27, 0.24, 6)));
}
// little five-petal flowers scattered over a bush
function blossoms(n, r, y) {
  const pos = [], nor = [], idx = [];
  for (let k = 0; k < n; k++) {
    const a = k * 2.4, e = rnd(0.15, 1.1), d = v3(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)), p = d.clone().multiplyScalar(r).add(v3(0, y, 0)), u = v3(0, 1, 0.01).cross(d).normalize(), w = d.clone().cross(u), b = pos.length / 3, s = rnd(0.22, 0.32);
    pos.push(...p.toArray()); nor.push(...d.toArray());
    for (let i = 0; i <= 10; i++) { const t = (i / 10) * 6.283, q = i % 2 ? s * 0.5 : s, o = p.clone().addScaledVector(u, Math.cos(t) * q).addScaledVector(w, Math.sin(t) * q).addScaledVector(d, 0.06); pos.push(...o.toArray()); nor.push(...d.toArray()); if (i) idx.push(b, b + i, b + i + 1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
  return g;
}
function plantIsland(spots, coast, add) {
  const share = (a, b, k) => spots.filter((s) => s[3] >= a && s[3] < b && coast.inland(s[0], s[1]) > k);
  const t = frondTex(), frond = { mat: foliage(t), shadow: leafShadow(t) }, bark = std(0xffffff, { vertexColors: true, roughness: 0.95 });
  const palm = (h, lean) => [{ geo: palmTrunk(h, lean), mat: bark }, { geo: frondCrown(h, lean, [[7, 3.9, 0.62, 0.95], [7, 4.1, 0.25, 0.85], [4, 2.7, 1.05, 0.9]]), ...frond, tint: [0x5d9a34, 0x6ea63a, 0x528f3a], bright: 2.1 }];
  plant(add, share(0, 0.3, 3), palm(8.2, 2.1)); plant(add, share(0.3, 0.52, 3), palm(6.4, 1.2)); plant(add, share(0.52, 0.6, 3), palm(9.6, 0.5));
  // ferns on the grass, hibiscus bushes in three colours and black rocks left by the volcano
  plant(add, share(0.6, 0.72, 9), [{ geo: frondCrown(0.1, 0, [[9, 2, 0.95, 0.85], [6, 1.5, 1.5, 1]], 0.85), ...frond, tint: [0x4f9a3a, 0x3f8a3a], bright: 2 }]);
  const bush = leafyCrown([[0, 0.9, 0, 1.1], [0.8, 0.7, 0.3, 0.75], [-0.7, 0.65, -0.3, 0.75]], 44), leaf = leafCards();
  [0xff3d6e, 0xffb31f, 0xfff0f4].forEach((hue, n) => plant(add, share(0.72 + n * 0.07, 0.79 + n * 0.07, 7), [{ geo: bush, ...leaf, tint: [0x3f7f33, 0x4c8c38], bright: 2.3 }, { geo: blossoms(15, 1.25, 0.72), mat: new THREE.MeshStandardMaterial({ color: col(hue), side: THREE.DoubleSide, roughness: 0.7 }) }]));
  const lava = (ny) => (ny > 0.7 ? [0.5, 0.47, 0.45] : [0.24, 0.22, 0.23]);
  plant(add, share(0.93, 1, -2), [{ geo: boulder(1.8, 1.3, 1.5, 6, lava), mat: rockMaterial() }]);
}

/* ---------- On the beach ---------- */
const striped = (g, a, b, n) => {
  const h = g.toNonIndexed(), p = h.attributes.position, c = new Float32Array(p.count * 3), A = col(a), B = col(b);
  for (let i = 0; i < p.count; i += 3) {
    const x = p.getX(i) + p.getX(i + 1) + p.getX(i + 2), z = p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2), q = Math.floor(((Math.atan2(z, x) / (Math.PI * 2) + 1) % 1) * n) % 2 ? A : B;
    for (let k = 0; k < 3; k++) c.set([q.r, q.g, q.b], (i + k) * 3);
  }
  h.setAttribute('color', new THREE.BufferAttribute(c, 3)); h.computeVertexNormals();
  return h;
};
const block = (hex, w, h, d, x, y, z, rx = 0) => dye(new THREE.BoxGeometry(w, h, d).rotateX(rx).translate(x, y, z), hex);
// a parasol with a deckchair, a towel, a bucket and a ball
function beachSet(c1, c2) {
  const top = new THREE.ConeGeometry(2.3, 0.95, 16, 1, true).translate(0, 3.05, 0), chair = (x) => [block(c1, 0.9, 0.1, 1.5, x, 0.45, 0.4), block(c1, 0.9, 0.1, 1.15, x, 0.84, -0.72, 0.8), ...[-1, 1].flatMap((s) => [block(0xf4f1ea, 0.07, 0.45, 0.07, x + s * 0.4, 0.22, 1), block(0xf4f1ea, 0.07, 0.45, 0.07, x + s * 0.4, 0.22, -0.25)])];
  return join(striped(top, c1, c2, 8), dye(new THREE.CylinderGeometry(0.05, 0.06, 3.4, 8).translate(0, 1.7, 0), 0xf4f1ea), ball(c2, 0, 3.55, 0, 0.1), chair(-1.35), chair(1.35),
    block(c2, 1.1, 0.03, 2, 3.2, 0.03, 0.5), dye(new THREE.CylinderGeometry(0.26, 0.19, 0.42, 12).translate(-2.9, 0.21, 1), 0xef476f), striped(new THREE.SphereGeometry(0.42, 18, 12).translate(0, 0, 0), 0xffc93c, 0x3a86ff, 6).translate(-3, 0.42, -0.6));
}
const SANDCASTLE = () => join([[0, 0, 0.9, 1.3], [1.15, 1.15, 0.45, 0.95], [-1.15, 1.15, 0.45, 0.95], [1.15, -1.15, 0.45, 0.95], [-1.15, -1.15, 0.45, 0.95]].flatMap(([x, z, r, h]) => [dye(new THREE.CylinderGeometry(r * 0.9, r * 1.1, h, 14).translate(x, h / 2, z), 0xd9b57c), dye(new THREE.ConeGeometry(r * 0.8, r * 1.3, 14).translate(x, h + r * 0.65, z), 0xcda66b)]),
  [[0, 1.1, 2.3, 0.3], [0, -1.1, 2.3, 0.3], [1.1, 0, 0.3, 2.3], [-1.1, 0, 0.3, 2.3]].map(([x, z, w, d]) => block(0xd9b57c, w, 0.6, d, x, 0.3, z)), dye(new THREE.CylinderGeometry(0.03, 0.03, 0.8, 5).translate(0, 2.8, 0), 0xf4f1ea), block(0xef476f, 0.5, 0.3, 0.03, 0.26, 3.05, 0));
function surfboards() {
  return join([[0xffc93c, -0.8, 0.1], [0x06b6a4, 0, 0], [0xef476f, 0.8, -0.1]].map(([c, x, t]) => dye(new THREE.SphereGeometry(1, 16, 12).scale(0.36, 1.5, 0.07).rotateZ(t).translate(x, 1.35, 0), c)), block(0x8a5a30, 2.6, 0.12, 0.12, 0, 0.9, -0.14), block(0x8a5a30, 0.12, 1, 0.12, -1.2, 0.5, -0.14), block(0x8a5a30, 0.12, 1, 0.12, 1.2, 0.5, -0.14));
}
// red and white, on a mound of rock; its light turns round in the evening
function lighthouse(x, z, root, evenings) {
  const ring = (r0, r1, y, h, hex) => dye(new THREE.CylinderGeometry(r1, r0, h, 26).translate(0, y + h / 2, 0), hex), R = (y) => 3.1 - y * 0.075;
  const bands = Array.from({ length: 6 }, (_, i) => ring(R(i * 3), R(i * 3 + 3), i * 3, 3, i % 2 ? 0xf6f3ec : 0xdd2f45));
  const m = mesh(join(bands, ring(2.6, 2.6, 18, 0.35, 0x27365c), ring(1.3, 1.3, 18.3, 2.1, 0xffe9a8), ring(1.9, 0.15, 20.4, 1.5, 0xdd2f45), ball(0xf6f3ec, 0, 22, 0, 0.25), block(0x8a5a30, 1.3, 2.3, 0.3, 0, 1.15, 2.95),
    [5, 11].map((y) => block(0x27365c, 0.8, 1.1, 0.3, 0, y, R(y) - 0.1)), Array.from({ length: 14 }, (_, i) => block(0xf6f3ec, 0.08, 0.9, 0.08, Math.cos(i * 0.449) * 2.5, 18.8, Math.sin(i * 0.449) * 2.5)), dye(new THREE.TorusGeometry(2.5, 0.06, 6, 30).rotateX(Math.PI / 2).translate(0, 19.25, 0), 0xf6f3ec)), std(0xffffff, { vertexColors: true, roughness: 0.6 }));
  m.position.set(x, 0, z); m.castShadow = true; root.add(m);
  const beam = canvasTex(128, 64, (g, w, h) => { const im = g.createImageData(w, h); for (let j = 0, i = 0; j < h; j++) for (let k = 0; k < w; k++, i += 4) { const t = k / w, e = (Math.abs(j / h - 0.5) * 2) / (0.12 + 0.88 * t), a = Math.max(0, 1 - e * e) * Math.pow(1 - t, 1.3) * 0.55; im.data[i] = 255; im.data[i + 1] = 236; im.data[i + 2] = 180; im.data[i + 3] = 255 * a; } g.putImageData(im, 0, 0); });
  const b = new THREE.Mesh(join([0, Math.PI].flatMap((a) => [0, Math.PI / 2].map((tilt) => new THREE.PlaneGeometry(90, 16).translate(45, 0, 0).rotateX(tilt).rotateY(a)))), new THREE.MeshBasicMaterial({ map: beam, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
  b.position.set(x, 19.4, z); b.renderOrder = 4; evenings.add(b);
  addMover(root, (t) => { b.rotation.y = t * 0.6; });
}

/* ---------- Who lives here ---------- */
const CRAB = join(ball(0xe8442e, 0, 0.5, 0, 0.62, 0.36, 0.45, 16), ball(0xf7b48a, 0, 0.4, 0.06, 0.5, 0.26, 0.42),
  [-1, 1].flatMap((s) => [dye(new THREE.CylinderGeometry(0.045, 0.045, 0.34, 6).translate(s * 0.19, 0.95, 0.26), 0xe8442e), ball(0xffffff, s * 0.19, 1.16, 0.28, 0.15), ball(0x15151c, s * 0.19, 1.17, 0.4, 0.075, 0.085, 0.05, 8)]), dye(new THREE.TorusGeometry(0.14, 0.03, 6, 10, Math.PI).rotateZ(Math.PI).translate(0, 0.52, 0.47), 0x7a1c12));
const CLAW = (s) => join(dye(new THREE.CylinderGeometry(0.07, 0.07, 0.5, 7).rotateZ(-s * 0.9).translate(s * 0.2, 0.1, 0), 0xd63a26), ball(0xf0563c, s * 0.5, 0.36, 0.06, 0.24, 0.27, 0.16), dye(new THREE.ConeGeometry(0.09, 0.32, 7).rotateZ(-s * 0.3).translate(s * 0.64, 0.66, 0.06), 0xf0563c), dye(new THREE.ConeGeometry(0.09, 0.32, 7).rotateZ(s * 0.35).translate(s * 0.38, 0.66, 0.06), 0xf0563c));
const LEGS = (s) => join([-0.22, 0, 0.22].map((z) => dye(new THREE.CylinderGeometry(0.045, 0.03, 0.6, 5).rotateZ(s * 0.8).translate(s * 0.72, 0.24, z), 0xc8341f)));
// walks sideways along the fence, stops and waves its claws
function crab(x, z, h, root) {
  const g = new THREE.Group(), claws = [-1, 1].map((s) => { const c = mesh(CLAW(s), furry()); c.position.set(s * 0.52, 0.5, 0.25); return c; }), legs = [-1, 1].map((s) => mesh(LEGS(s), furry()));
  g.add(mesh(CRAB, furry()), ...claws, ...legs); g.scale.setScalar(rnd(1.25, 1.6)); g.rotation.y = h; root.add(g);
  const p = rnd(0, 9), c = Math.cos(h), s = Math.sin(h);
  addMover(root, (t) => {
    // far away it would not be seen anyway
    if (!(g.visible = Math.hypot(x - eye.value.x, z - eye.value.z) < 120)) return;
    const w = t * 0.45 + p, k = Math.sin(w) * 3.4 + Math.sin(w * 2) * 1.2, busy = Math.min(1, Math.abs(Math.cos(w) * 3.4 + Math.cos(w * 2) * 2.4) / 2);
    g.position.set(x + c * k, Math.abs(Math.sin(t * 15 + p)) * 0.07 * busy, z - s * k);
    legs.forEach((l, i) => { l.rotation.z = Math.sin(t * 17 + i * 3 + p) * 0.22 * busy; });
    claws.forEach((l, i) => { l.rotation.z = (i ? 1 : -1) * (0.15 + (1 - busy) * (0.35 + 0.35 * Math.sin(t * 7 + p))); });
  });
}
const DOLPHIN = (() => {
  // a spindle bent like a banana, pale underneath, nose towards +z
  const g = new THREE.SphereGeometry(1, 22, 16).rotateX(Math.PI / 2).scale(0.42, 0.46, 1.7), p = g.attributes.position, c = [], a = col(0x4f86a8), b = col(0xe9f2f6);
  for (let i = 0; i < p.count; i++) { const z = p.getZ(i), t = z < 0 ? 1 + z * 0.33 : 1, y = p.getY(i) * t; p.setXYZ(i, p.getX(i) * t, y - z * z * 0.13, z); const q = y < -0.08 ? b : a; c.push(q.r, q.g, q.b); }
  g.computeVertexNormals(); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  return join(g, ball(0x4f86a8, 0, -0.32, 1.72, 0.14, 0.11, 0.36), dye(new THREE.ConeGeometry(0.3, 0.75, 8).scale(0.22, 1, 1).rotateX(-0.6).translate(0, 0.6, -0.25), 0x3f7292),
    [-1, 1].flatMap((s) => [ball(0x15151c, s * 0.33, -0.1, 1.15, 0.055), ball(0x3f7292, s * 0.55, -0.42, 0.45, 0.42, 0.06, 0.2), ball(0x3f7292, s * 0.34, -0.5, -1.75, 0.42, 0.06, 0.24)]));
})();
// three in a row leap out of the sea in an arc, over and over, each splash a puff of spray
function dolphins(x, z, h, root) {
  const sx = Math.sin(h), sz = Math.cos(h), T = 1.9;
  [0, 1, 2].forEach((n) => {
    const m = mesh(DOLPHIN, furry()), p = n * 0.42; m.scale.setScalar(n === 2 ? 1.15 : 1.6); m.castShadow = false; root.add(m);
    let was = false;
    addMover(root, (t) => {
      const u = ((t + p * -1 + 60) % 5.2) / T, up = u < 1, d = (u - 0.5) * 15, ox = x + sx * d + sz * (n - 1) * 3.2, oz = z + sz * d - sx * (n - 1) * 3.2;
      m.visible = up;
      if (up) { m.position.set(ox, SEA - 1.5 + 4 * 4.6 * u * (1 - u) * 0.95, oz); m.rotation.set(Math.cos(u * Math.PI) * -1.05, h, 0, 'YXZ'); }
      if (up !== was && Math.hypot(x - eye.value.x, z - eye.value.z) < 260) for (let k = 0; k < 9; k++) { const a = k * 0.7; puff(ox + Math.cos(a), SEA + 0.2, oz + Math.sin(a), Math.cos(a) * 2.6, rnd(2, 5), Math.sin(a) * 2.6, 0.93, 0.98, 1, 0.8, 0.8, 2.6, rnd(0.6, 1)); }
      was = up;
    });
  });
}
function sailboats(list, root) {
  for (const [x, z, c] of list) {
    const sail = new THREE.Shape(); sail.moveTo(0, 0); sail.quadraticCurveTo(2.6, 1.4, 3.1, 0.1); sail.lineTo(0, 7); sail.lineTo(0, 0);
    const jib = new THREE.Shape(); jib.moveTo(0, 0); jib.lineTo(-2.3, 0.1); jib.lineTo(0, 5.6);
    const hull = new THREE.SphereGeometry(1, 18, 10, 0, 6.3, Math.PI / 2, Math.PI / 2).scale(3.6, 1.25, 1.15), side = (s) => dye(new THREE.ShapeGeometry(s, 6).translate(0, 1.6, 0), s === sail ? 0xfaf7ef : c);
    const m = mesh(join(dye(hull.translate(0, 0.8, 0), c), block(0xd9b57c, 6.4, 0.12, 1.9, 0, 0.78, 0), dye(new THREE.CylinderGeometry(0.07, 0.09, 8.4, 7).translate(0, 4.9, 0), 0x8a5a30), side(sail), side(jib)), std(0xffffff, { vertexColors: true, side: THREE.DoubleSide, roughness: 0.6 }));
    m.scale.setScalar(1.7); m.castShadow = false; root.add(m);
    const p = rnd(0, 6);
    addMover(root, (t) => { const a = t * 0.022 + p; m.position.set(x + Math.cos(a) * 26, SEA + Math.sin(t * 0.9 + p) * 0.18, z + Math.sin(a) * 26); m.rotation.set(Math.sin(t * 0.8 + p) * 0.06 + 0.06, -a + Math.PI / 2, Math.sin(t * 1.1 + p) * 0.03); });
  }
}
// smoke rising from the crater
function volcanoSmoke(x, y, z, root) {
  const tex = canvasTex(128, 128, (g) => { for (let n = 0; n < 40; n++) { const a = Math.random() * 6.28, d = Math.sqrt(Math.random()) * 32, r = rnd(14, 28), px = 64 + Math.cos(a) * d, py = 64 + Math.sin(a) * d, s = g.createRadialGradient(px, py, 0, px, py, r); s.addColorStop(0, 'rgba(255,255,255,0.22)'); s.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = s; g.fillRect(0, 0, 128, 128); } });
  for (let n = 0; n < 9; n++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false, rotation: n })); root.add(s);
    addMover(root, (t) => { const u = (t * 0.028 + n / 9) % 1; s.position.set(x + u * u * 130, y + u * 130, z + Math.sin(u * 4 + n) * 9); s.scale.setScalar(46 + u * 120); s.material.opacity = 0.6 * Math.min(1, u * 8) * (1 - u) ** 1.2; s.material.color.copy(airTint.value).multiplyScalar(0.93); });
  }
}
// they blink in the bushes as soon as it gets dark
function fireflies(spots, evenings) {
  const n = spots.length, pos = new Float32Array(n * 3), ph = new Float32Array(n);
  spots.forEach(([x, z], i) => { pos.set([x + rnd(-3, 3), rnd(0.6, 2.8), z + rnd(-3, 3)], i * 3); ph[i] = rnd(0, 6.28); });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('ph', new THREE.BufferAttribute(ph, 1));
  const m = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { time },
    vertexShader: `attribute float ph; uniform float time; varying float vA; void main(){ vec3 p = position + vec3(sin(time * 0.7 + ph * 3.0), sin(time * 1.1 + ph * 5.0) * 0.5, cos(time * 0.6 + ph * 2.0)) * 1.3;
      vec4 mv = modelViewMatrix * vec4(p, 1.0); vA = smoothstep(0.1, 0.9, sin(time * 2.1 + ph * 7.0)) * smoothstep(110.0, 50.0, -mv.z); gl_Position = projectionMatrix * mv; gl_PointSize = clamp(330.0 / -mv.z, 3.0, 26.0); }`,
    fragmentShader: 'varying float vA; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vec3(0.85, 1.0, 0.35) * (pow(max(0.0, 1.0 - d), 2.5) + smoothstep(0.25, 0.1, d)) * vA, 1.0); }',
  }));
  m.frustumCulled = false; m.renderOrder = 4; evenings.add(m);
}

// land as in venue.js, and coast; evenings: a group shown only in the evening
function buildIsland({ N, LIM, place, free, clear, add, middle: [cx, cz], reach }, coast, evenings) {
  const root = add(new THREE.Group()), sets = [[0xef476f, 0xf7f3ea], [0x06b6a4, 0xf7f3ea], [0xffb020, 0xf7f3ea], [0x3a86ff, 0xffe08a]], paint = () => std(0xffffff, { vertexColors: true, roughness: 0.75, side: THREE.DoubleSide });
  let n = 0, crabs = 0;
  const things = [];
  // beach holidays all round the island, looking out to sea
  for (let i = 75; i < N - 60; i += 17) for (const s of [1, -1]) {
    const far = LIM + rnd(6, 9), [x, z, h] = place(i, s * far);
    if (!free(x, z, 4) || coast.inland(x, z) > 17) continue;
    clear(x, z, 5);
    const k = n++ % 6, g = k === 4 ? SANDCASTLE() : k === 5 ? surfboards() : beachSet(...sets[k]);
    things.push(g.rotateY(h + (k === 5 ? -s : s) * (Math.PI / 2) + rnd(-0.3, 0.3)).translate(x, 0, z));
  }
  if (things.length) root.add(mesh(join(things), paint()));
  for (let i = 30; i < N && crabs < 15; i += 29) { const s = crabs % 2 ? 1 : -1, [x, z, h] = place(i, s * (LIM + 2.6)); if (free(x, z, 1)) { crab(x, z, h - (s * Math.PI) / 2, root); crabs++; } }
  // the first places along the road with open water of the right depth
  const sea = (from, step, lats, deep, gap, count) => {
    const out = [];
    for (let i = from; i < from + N && out.length < count; i += step) for (const lat of lats) { const [x, z, h] = place(i % N, lat); if (out.length < count && coast.inland(x, z) < -deep && !out.some((o) => Math.hypot(o[0] - x, o[1] - z) < gap)) out.push([x, z, h]); }
    return out;
  };
  for (const [x, z, h] of sea(60, 7, [LIM + 50, -LIM - 50, LIM + 38, -LIM - 38], 11, 130, 7)) dolphins(x, z, h, root);
  sailboats(sea(20, 31, [LIM + 150, -LIM - 150], 60, 240, 5).map(([x, z], i) => [x, z, [0xef476f, 0x3a86ff, 0xffc93c, 0x06b6a4, 0x8338ec][i]]), root);
  // the lighthouse stands on a headland of its own in the shallows
  const head = sea(190, 5, [LIM + 46, -LIM - 46], 6, 1, 1)[0];
  if (head) { const [x, z] = head, rock = mesh(boulder(9, 3.4, 9, 6, (ny) => (ny > 0.7 ? [0.62, 0.56, 0.48] : [0.3, 0.27, 0.27])), rockMaterial()); rock.position.set(x, -1.2, z); root.add(rock); const g = new THREE.Group(); g.position.y = 1.2; root.add(g); lighthouse(x, z, g, evenings); }
  const [vx, vy, vz] = VOLCANO.top(cx, cz, reach); volcanoSmoke(vx, vy, vz, root);
  root.add(circling(12, flock(cx, 26, cz, 95, [0xfafcff, 0xe4eaf2], 1.7, 0.17, 6)), circling(8, flock(cx + 90, 19, cz - 60, 45, [0xfafcff, 0xdfe7f0], 1.6, -0.22, 6)));
  const dark = [];
  for (let i = 0; i < N; i += 5) { const s = i % 2 ? 1 : -1, [x, z] = place(i, s * (LIM + rnd(2, 12))); if (free(x, z, 1)) dark.push([x, z], [x, z]); }
  fireflies(dark, evenings);
}

/* ---------- On the horizon ---------- */
// Small green islands all round and one big volcano. a: 0…1 round the ring, t: 0…1 outwards, as in nature.js
const VOLCANO = {
  at: 0.975, t: 0.5, high: 235,
  top(cx, cz, r0) { const r = r0 + (1500 - r0) * Math.pow(this.t, 1.25), a = this.at * Math.PI * 2; return [cx + Math.cos(a) * r, this.high * 0.74, cz + Math.sin(a) * r]; },
};
function islets(x, t) {
  const round = ((x - VOLCANO.at + 1.5) % 1) - 0.5, dx = round / 0.066, dt = (t - VOLCANO.t) / 0.36, d = Math.hypot(dx, dt);
  let h = -14;
  if (d < 1.25) {
    // gullies run down its sides from the crater
    const gully = 1 - Math.abs(noise(Math.atan2(dt, dx) * 3.8 + 40, d * 3, 0x4000, 51) * 2 - 1);
    h = VOLCANO.high * Math.pow(Math.max(0, 1 - d / 1.05), 1.7) * (0.84 + 0.32 * gully) + 16 * smooth(clamp((1.22 - d) * 4, 0, 1)) - 14;
    if (d < 0.16) h = Math.min(h, VOLCANO.high * (0.6 + d * 0.9));
  }
  const isle = noise(x * 19, t * 3.4, 19, 47) * 0.75 + noise(x * 60, t * 11, 60, 48) * 0.25, k = clamp((isle - 0.68) * 5, 0, 1) * smooth(clamp(t * 5 - 1, 0, 1)) * smooth(clamp((0.95 - t) * 6, 0, 1));
  return Math.max(h, k > 0 ? -14 + 74 * Math.pow(k, 0.7) * (0.6 + 0.8 * noise(x * 90, t * 20, 90, 49)) : -14);
}
RANGES.island = {
  cols: 420, rows: 40, height: islets, grain: '0.5 + 1.0 * gn',
  // sand at the water, jungle above it and dark lava near the crater
  colour(h, steep, n) {
    const c = mix3([0.72, 0.58, 0.38], mix3([0.09, 0.22, 0.05], [0.035, 0.1, 0.035], smooth(clamp((n - 0.36) * 5, 0, 1))), clamp((h - 2) / 5, 0, 1));
    return mix3(c, [0.12, 0.085, 0.075], smooth(clamp((h - 92 + (n - 0.5) * 90) / 45, 0, 1)));
  },
};

export { makeCoast, LAWN, buildGround, buildSea, plantIsland, buildIsland };
