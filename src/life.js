import * as THREE from 'three';
import { BufferGeometryUtils } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { col, rnd } from './util.js';
import { std, mesh, airTint } from './render.js';
import { iceMaterial, fbm } from './surfaces.js';

/* ================= Life in the landscape ================= */
// Small things that move around the circuits just for the joy of it; nothing here touches the race.
// Meadow: birds, butterflies and grazing sheep. Snow: a frozen pond with skating penguins and birds.
// Desert: tumbleweeds, dust devils and big birds circling high above the canyon.

// shared with the circuits that have a module of their own (island.js and the like)
const time = { value: 0 }, eye = { value: new THREE.Vector3() };
function dye(g, hex) {
  const c = col(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
const join = (...p) => BufferGeometryUtils.mergeBufferGeometries(p.flat(3).map((g) => { const h = g.index ? g.toNonIndexed() : g; h.clearGroups(); return h; }));
const ball = (hex, x, y, z, sx, sy = sx, sz = sx, seg = 12) => dye(new THREE.SphereGeometry(1, seg, Math.round(seg * 0.7)).scale(sx, sy, sz).translate(x, y, z), hex);
const furry = () => std(0xffffff, { vertexColors: true, roughness: 0.85 });

/* ---------- Wings: birds and butterflies ---------- */
// a flat shape of triangles; x is across, z forward, so the wings can beat by how far they are from x = 0
function flat(tris) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(tris.flat(2), 3));
  return g;
}
const BIRD = [
  [[-0.09, 0, -0.5], [0.09, 0, -0.5], [0, 0, 0.55]], [[-0.16, 0, -0.75], [0.16, 0, -0.75], [0, 0, -0.35]],
  ...[-1, 1].flatMap((s) => [[[0, 0, 0.28], [s * 0.75, 0, 0.32], [0, 0, -0.22]], [[s * 0.75, 0, 0.32], [s * 0.7, 0, -0.1], [0, 0, -0.22]], [[s * 0.75, 0, 0.32], [s * 1.55, 0, -0.12], [s * 0.7, 0, -0.1]]]),
];
const BUTTERFLY = [-1, 1].flatMap((s) => [[[0, 0, 0.1], [s * 0.9, 0, 0.8], [s * 0.95, 0, 0.1]], [[0, 0, 0.1], [s * 0.95, 0, 0.1], [0, 0, -0.2]], [[0, 0, 0], [s * 0.7, 0, -0.1], [s * 0.45, 0, -0.75]]]);
function winged(shape, n, vertex, put) {
  const g = flat(shape);
  g.instanceCount = n;
  const a = new Float32Array(n * 4), b = new Float32Array(n * 4), c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const [p, q, hue] = put(i); a.set(p, i * 4); b.set(q, i * 4); c.set(new THREE.Color(hue).toArray(), i * 3); }
  g.setAttribute('iA', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('iB', new THREE.InstancedBufferAttribute(b, 4)); g.setAttribute('iC', new THREE.InstancedBufferAttribute(c, 3));
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { time, eye, air: airTint },
    vertexShader: `attribute vec4 iA; attribute vec4 iB; attribute vec3 iC; uniform float time; uniform vec3 eye; varying vec3 vC;
      void main(){ vec3 p = position; float side = abs(p.x); vC = iC; vec3 w; ${vertex} gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }`,
    fragmentShader: 'varying vec3 vC; uniform vec3 air; void main(){ gl_FragColor = vec4(vC * air, 1.0); }',
  }));
  m.frustumCulled = false;
  return m;
}
// iA: middle of the circle and its radius, iB: where on it, how fast, the size and the beat of the wings
const circling = (n, put) => winged(BIRD, n, `
  float a = iB.x + time * iB.y, glide = smoothstep(-0.3, 0.5, sin(time * 0.7 + iB.x * 5.0));
  p.y += (sin(time * iB.w + iB.x * 9.0) * 0.55 * glide + 0.16) * side * side;
  p *= iB.z; float d = sign(iB.y), s = sin(a), c = cos(a);
  p.y += p.x * d * 0.28;
  w = vec3(iA.x + c * iA.w + p.x * c * d - p.z * s * d, iA.y + sin(time * 0.3 + iB.x * 3.0) * 2.5 + p.y, iA.z + s * iA.w + p.x * s * d + p.z * c * d);
  vC = mix(iC, iC * 1.5, step(0.0, p.y) * 0.4);`, put);
// butterflies live in a square that moves along with the camera; iA: place in it and height, iB: rhythm
const butterflies = (n) => winged(BUTTERFLY, n, `
  float R = 46.0; vec2 h = iA.xz * R + vec2(sin(time * iB.y + iB.x), cos(time * iB.y * 0.8 + iB.x * 2.0)) * 2.4;
  h = mod(h - eye.xz + R * 0.5, R) - R * 0.5; float far = max(abs(h.x), abs(h.y)) / (R * 0.5);
  float beat = sin(time * iB.w + iB.x * 7.0); p.y = side * beat * 0.95; p.x *= 1.0 - 0.45 * abs(beat);
  p *= iB.z * (1.0 - smoothstep(0.75, 1.0, far));
  float a = time * iB.y + iB.x, s = sin(a), c = cos(a);
  w = vec3(eye.x + h.x + p.x * c + p.z * s, iA.y + sin(time * 1.9 + iB.x) * 0.35 + p.y, eye.z + h.y - p.x * s + p.z * c);
  vC = iC * (0.75 + 0.25 * smoothstep(0.0, 0.6, side));`, () => [[Math.random(), rnd(0.7, 1.7), Math.random(), 0], [rnd(0, 6.28), rnd(0.5, 1), rnd(0.13, 0.2), rnd(14, 22)], [0xff9f1c, 0xffffff, 0xffe14d, 0x6fb7ff, 0xf25c78][Math.floor(Math.random() * 5)]]);
const flock = (cx, cy, cz, r, hues, size, speed, beat) => () => [[cx + rnd(-9, 9), cy + rnd(-5, 5), cz + rnd(-9, 9), r + rnd(-8, 8)], [rnd(0, 0.9), speed * rnd(0.96, 1.04), size * rnd(0.85, 1.15), beat * rnd(0.9, 1.1)], hues[Math.floor(Math.random() * hues.length)]];

/* ---------- Things that are moved one by one ---------- */
// each runs only while its circuit is the one being driven: { root, step(t, dt) }
const movers = [];
const addMover = (root, step) => movers.push({ root, step });

const SHEEP = (dark) => join(
  [[0, 0.95, 0, 0.62, 0.52, 0.85], [0.28, 1.15, -0.35, 0.36, 0.33, 0.38], [-0.28, 1.15, -0.3, 0.36, 0.33, 0.38], [0.2, 1.2, 0.3, 0.38, 0.32, 0.38], [-0.22, 1.18, 0.34, 0.36, 0.32, 0.38], [0, 1, -0.8, 0.2, 0.2, 0.2]].map((b) => ball(dark ? 0x57483e : 0xf1ece0, ...b)),
  [-1, 1].flatMap((x) => [-1, 1].map((z) => dye(new THREE.CylinderGeometry(0.09, 0.08, 0.62, 7).translate(x * 0.3, 0.31, z * 0.48), 0x2b2522))),
);
const SHEEP_HEAD = join(ball(0x2b2522, 0, 0, 0.18, 0.2, 0.22, 0.32), ball(0xf1ece0, 0, 0.17, 0.04, 0.2, 0.13, 0.17), [-1, 1].map((s) => ball(0x2b2522, s * 0.27, 0.04, 0.05, 0.14, 0.06, 0.08, 8)), [-1, 1].map((s) => ball(0xffffff, s * 0.12, 0.08, 0.38, 0.06, 0.06, 0.05, 8)), [-1, 1].map((s) => ball(0x111111, s * 0.13, 0.08, 0.42, 0.035, 0.035, 0.03, 6)));
function sheep(x, z, turn, root, dark) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = turn;
  const head = mesh(SHEEP_HEAD, furry()); head.position.set(0, 1.15, 0.85);
  g.add(mesh(SHEEP(dark), furry()), head); root.add(g);
  const p = rnd(0, 20);
  // grazing, and now and then a look around
  movers.push({ root, step(t) { const up = THREE.MathUtils.smoothstep(Math.sin(t * 0.35 + p), 0.1, 0.4); head.position.y = 0.55 + up * 0.75; head.rotation.x = 0.75 * (1 - up) + Math.sin(t * 5 + p) * 0.06 * (1 - up); head.rotation.y = Math.sin(t * 0.8 + p) * 0.6 * up; } });
}

const PENGUIN = (scarf) => join(
  ball(0x23293a, 0, 0.85, 0, 0.46, 0.68, 0.42, 16), ball(0xf7f8fa, 0, 0.78, 0.1, 0.37, 0.56, 0.36, 16), ball(0x23293a, 0, 1.52, 0.02, 0.34, 0.33, 0.33, 16),
  [-1, 1].flatMap((s) => [ball(0xf7f8fa, s * 0.13, 1.52, 0.2, 0.15, 0.18, 0.16), ball(0x111418, s * 0.13, 1.57, 0.345, 0.045, 0.055, 0.03, 8), ball(0xf39a2b, s * 0.18, 0.12, 0.12, 0.16, 0.07, 0.24, 8), dye(new THREE.SphereGeometry(1, 10, 7).scale(0.09, 0.4, 0.2).rotateZ(s * 0.75).translate(s * 0.58, 1.0, 0), 0x23293a)]),
  dye(new THREE.ConeGeometry(0.09, 0.26, 8).rotateX(Math.PI / 2).translate(0, 1.47, 0.42), 0xf39a2b),
  dye(new THREE.TorusGeometry(0.3, 0.09, 8, 18).rotateX(Math.PI / 2).translate(0, 1.27, 0.02), scarf), dye(new THREE.BoxGeometry(0.16, 0.42, 0.08).translate(0.16, 1.05, 0.36), scarf),
);
function pond(x, z, r, root) {
  const n = 48, pos = [0, 0, 0], uv = [0.5, 0.5], idx = [], edge = (i) => r * (0.84 + 0.32 * fbm((i % n) / n, 0.3, 5, 2, 77));
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), q = edge(i);
    pos.push(c * q, 0, s * q); uv.push(0.5 + (c * q * 0.36) / r, 0.5 + (s * q * 0.36) / r);
    if (i) idx.push(0, i + 1, i);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const ice = new THREE.Mesh(g, iceMaterial()); ice.position.set(x, 0.03, z); ice.receiveShadow = true;
  // a bank of snow shovelled to the edge
  const bank = new THREE.TorusGeometry(1, 0.1, 8, 96), p = bank.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const px = p.getX(i), py = p.getY(i), a = Math.atan2(py, px), k = ((a / (Math.PI * 2) + 1) % 1) * n, i0 = Math.floor(k), q = edge(i0) + (edge(i0 + 1) - edge(i0)) * (k - i0), d = Math.hypot(px, py) - 1, fat = 6 + 9 * fbm(k / n, 0.6, 14, 3, 78);
    p.setXYZ(i, Math.cos(a) * (q + 0.7 + d * 12), p.getZ(i) * fat - 0.12, Math.sin(a) * (q + 0.7 + d * 12));
  }
  bank.computeVertexNormals();
  const snow = mesh(bank, new THREE.MeshStandardMaterial({ color: col(0xe9eff8), roughness: 0.8, side: THREE.DoubleSide })); snow.position.copy(ice.position);
  root.add(ice, snow);
  [0xef476f, 0xffc93c, 0x06b6a4, 0x8338ec, 0xfb5607].forEach((c, i) => {
    const m = mesh(PENGUIN(c), furry()), k = i % 2 ? -1 : 1, d = r * (0.24 + 0.115 * i), ph = i * 2.1, sp = rnd(3.4, 4.6) / d; root.add(m);
    // gliding round, leaning into the bend and pushing off from side to side; one keeps pirouetting
    movers.push({ root, step(t) {
      const a = ph + t * sp * k;
      if (i === 0) { m.position.set(x + Math.cos(t * 0.3) * 1.5, 0.03, z + Math.sin(t * 0.3) * 1.5); m.rotation.y = t * 7 * (0.6 + 0.4 * Math.sin(t * 0.6)); return; }
      m.position.set(x + Math.cos(a) * d, 0.03, z + Math.sin(a) * d);
      m.rotation.set(0, -a + (k > 0 ? 0 : Math.PI) + Math.sin(t * 3.2 + ph) * 0.28, k * -0.16 + Math.sin(t * 3.2 + ph) * 0.13);
    } });
  });
}

const WEED = () => join(Array.from({ length: 26 }, (_, i) => {
  const r = 0.25 + 0.7 * Math.sqrt((i + 1) / 26);
  return dye(new THREE.TorusGeometry(r, 0.022, 3, 13, rnd(2.5, 5)).applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rnd(0, 6), rnd(0, 6), rnd(0, 6)))), [0x9b7a46, 0x7d5f35, 0xb8965c][i % 3]);
}));
// path: points it bounces along from the first to the last, then again
function tumbleweed(geo, path, root) {
  const m = mesh(geo, furry()), len = path.length - 1, size = rnd(0.8, 1.25), pace = rnd(1.5, 2.6); let s = rnd(0, len), spin = 0;
  m.scale.setScalar(size); root.add(m);
  movers.push({ root, step(t, dt) {
    const gust = 0.55 + 0.45 * Math.sin(t * 0.5 + pace * 9);
    s += dt * pace * gust; if (s >= len) s = 0;
    const i = Math.floor(s), f = s - i, a = path[i], b = path[i + 1], x = a[0] + (b[0] - a[0]) * f, z = a[1] + (b[1] - a[1]) * f, dir = Math.atan2(b[0] - a[0], b[1] - a[1]);
    spin += dt * pace * gust * 3;
    // it grows out of the ground at one end and is gone at the other
    m.scale.setScalar(size * Math.min(1, s * 0.5, (len - s) * 0.5));
    m.position.set(x, size * 0.9 + Math.abs(Math.sin(s * 1.7)) * 0.9 * gust, z);
    m.rotation.set(spin, dir, 0, 'YXZ');
  } });
}

// a whirl of dust: a funnel of torn veils turning at different speeds
const FUNNEL = (() => {
  const g = new THREE.CylinderGeometry(1, 1, 1, 28, 20, true).translate(0, 0.5, 0), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i), r = 0.045 + 0.1 * y + 0.06 * y * y; p.setX(i, p.getX(i) * r); p.setZ(i, p.getZ(i) * r); }
  return g;
})();
function dustDevil(x, z, root) {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { time, air: airTint },
    vertexShader: `uniform float time; varying vec2 vU; varying float vN;
      void main(){ vU = uv; vec3 p = position; p.x += sin(time * 1.3 + p.y * 5.0) * 0.07 * p.y; p.z += cos(time * 1.1 + p.y * 4.0) * 0.07 * p.y;
        vec4 mv = modelViewMatrix * vec4(p, 1.0); vN = abs(normalize(normalMatrix * vec3(position.x, 0.0, position.z)).z); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float time; uniform vec3 air; varying vec2 vU; varying float vN;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p, float w){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h(vec2(mod(i.x, w), i.y)), h(vec2(mod(i.x + 1.0, w), i.y)), f.x), mix(h(vec2(mod(i.x, w), i.y + 1.0)), h(vec2(mod(i.x + 1.0, w), i.y + 1.0)), f.x), f.y); }
      void main(){ float s = vU.x + vU.y * 1.6 - time * 0.9;
        float v = n(vec2(s * 6.0, vU.y * 5.0 - time * 1.2), 6.0) * 0.6 + n(vec2(s * 14.0, vU.y * 13.0 - time * 2.0), 14.0) * 0.4;
        float a = smoothstep(0.12, 0.62, v) * smoothstep(1.0, 0.3, vU.y) * smoothstep(0.0, 0.05, vU.y) * smoothstep(0.0, 0.8, vN);
        gl_FragColor = vec4(mix(vec3(0.72, 0.5, 0.32), vec3(0.93, 0.76, 0.54), v) * air, a * 0.8); }`,
  });
  const m = new THREE.Mesh(FUNNEL, mat), p = rnd(0, 6); m.scale.set(16, 20, 16); root.add(m);
  movers.push({ root, step(t) { m.position.set(x + Math.sin(t * 0.13 + p) * 14, 0, z + Math.cos(t * 0.17 + p) * 14); } });
}

/* ---------- Who lives where ---------- */
// place, free and clear as in venue.js
function populate(kind, { N, LIM, place, free, clear, add, middle: [cx, cz] }) {
  const root = add(new THREE.Group());
  // spots of the given radius beside the road, spread round the circuit
  const spots = (r, gap, count, from = 70) => {
    const out = [];
    for (let i = from; i < N && out.length < count; i += 9) for (const s of [1, -1]) {
      const [x, z, h] = place(i, s * (LIM + gap + r));
      if (out.length < count && free(x, z, r) && !out.some((o) => Math.hypot(o.x - x, o.z - z) < N / (count + 1))) out.push({ x, z, h, s });
    }
    return out;
  };
  if (kind === 'meadow') {
    for (const { x, z } of spots(12, 3, 3)) {
      clear(x, z, 11);
      for (let k = 0; k < 5; k++) { const a = k * 1.2566 + rnd(-0.3, 0.3), d = rnd(4, 9); sheep(x + Math.cos(a) * d, z + Math.sin(a) * d, rnd(0, 6.28), root, k === 4); }
    }
    root.add(butterflies(46), circling(13, flock(cx + 40, 44, cz, 85, [0x39404c, 0x4a5262], 1.5, 0.16, 9)), circling(9, flock(cx - 110, 34, cz + 30, 60, [0xe9edf2, 0xd5dbe4], 1.4, -0.2, 8)));
  } else if (kind === 'snow') {
    for (const { x, z } of spots(17, 3, 2, 90)) { clear(x, z, 19); pond(x, z, 15, root); }
    root.add(circling(12, flock(cx, 42, cz, 80, [0x2f3542, 0x444c5c], 1.4, 0.16, 8)));
  } else if (kind === 'desert') {
    const weed = WEED();
    for (let n = 0; n < 9; n++) {
      const s = n % 2 ? 1 : -1, lat = s * (LIM + rnd(4, 13)), path = [];
      for (let i = Math.floor((n / 9) * N) + 20, k = 0; k < 80; k++, i++) { const [x, z] = place(i % N, lat); if (!free(x, z, 2)) break; path.push([x, z]); }
      if (path.length > 14) tumbleweed(weed, path, root);
    }
    for (const { x, z } of spots(22, 14, 3)) dustDevil(x, z, root);
    root.add(circling(7, flock(cx + 30, 66, cz, 45, [0x2a211c, 0x3a2d24], 2.8, 0.1, 3)));
  }
}
// on the circuit being driven, and not waiting for the evening
function shown(o) { while (o) { if (!o.visible) return false; o = o.parent; } return true; }
function updateLife(dt, cam) {
  time.value += dt; eye.value.copy(cam);
  for (const m of movers) if (shown(m.root)) m.step(time.value, dt);
}

export { populate, updateLife, time, eye, addMover, dye, join, ball, furry, circling, flock };
