import * as THREE from 'three';
import { rnd, clamp, col } from './util.js';
import { canvasTex, std, mesh } from './render.js';
import { noise, fbm, smooth, mix3 } from './surfaces.js';
import { RANGES, plant, leafyCrown, leafCards, boulder, rockMaterial } from './nature.js';
import { time, eye, addMover, dye, join, ball, furry } from './life.js';
import { puff } from './particles.js';

/* ================= The Moon ================= */
// The Earth and the stars over a grey plain with craters, a base with greenhouses, a rocket that flies away
// and comes back, rovers, flying saucers and little aliens who look out of their craters and wave.

const v2 = (x, y) => new THREE.Vector2(x, y);
const paint = (o) => std(0xffffff, { vertexColors: true, roughness: 0.45, ...o });
const box = (hex, w, h, d, x, y, z) => dye(new THREE.BoxGeometry(w, h, d).translate(x, y, z), hex);
const tube = (hex, r0, r1, h, x, y, z, seg = 16) => dye(new THREE.CylinderGeometry(r1, r0, h, seg).translate(x, y + h / 2, z), hex);

/* ---------- The sky: stars, the Milky Way and the Earth ---------- */
const AWAY = 2050, EARTH_AT = new THREE.Vector3(0.9, 0.36, -0.3).normalize(), EARTH_R = 215;
function stars() {
  const n = 1900, pos = [], colr = [], size = [], axis = new THREE.Vector3(0.5, 0.62, 0.6).normalize(), d = new THREE.Vector3();
  while (pos.length < n * 3) {
    d.set(rnd(-1, 1), rnd(-0.05, 1), rnd(-1, 1));
    if (d.length() > 1 || d.length() < 0.1) continue;
    d.normalize();
    // denser along the Milky Way; none in front of the Earth
    if (Math.random() > 0.35 + Math.exp(-((d.dot(axis) * 5) ** 2)) || d.angleTo(EARTH_AT) < 0.115) continue;
    const b = Math.pow(Math.random(), 3), t = Math.random(), c = t < 0.2 ? [0.7, 0.82, 1] : t > 0.85 ? [1, 0.85, 0.68] : [1, 1, 1];
    pos.push(d.x * AWAY, d.y * AWAY, d.z * AWAY); colr.push(...c.map((v) => v * (0.35 + 0.65 * b))); size.push(1.4 + b * 2.6);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3)); g.setAttribute('size', new THREE.Float32BufferAttribute(size, 1));
  const m = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { time },
    vertexShader: 'attribute vec3 color; attribute float size; uniform float time; varying vec3 vC; void main(){ vC = color * (0.85 + 0.15 * sin(time * 2.0 + position.x)); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_PointSize = size * 1.5; }',
    fragmentShader: 'varying vec3 vC; void main(){ gl_FragColor = vec4(vC * smoothstep(1.0, 0.2, length(gl_PointCoord - 0.5) * 2.0), 1.0); }',
  }));
  m.frustumCulled = false; m.renderOrder = -3;
  return m;
}
// The sun shines on it half from behind us, so most of it is in the light and a part of it in the night
function earth() {
  const lit = new THREE.Vector3().crossVectors(EARTH_AT, new THREE.Vector3(0, 1, 0)).normalize().addScaledVector(EARTH_AT, -0.62).add(new THREE.Vector3(0, 0.35, 0));
  const W = 1024, H = 512, px = (f) => canvasTex(W, H, (g) => { const im = g.createImageData(W, H), d = im.data; for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i += 4) { const c = f(x / W, y / H); d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255; } g.putImageData(im, 0, 0); }, true);
  const ground = px((u, v) => {
    const h = fbm(u, v * 0.5, 7, 6, 210), cold = Math.abs(v - 0.5) * 2 + (h - 0.5) * 0.3, dry = fbm(u, v * 0.5, 9, 3, 215);
    let c = h > 0.515 ? mix3(mix3([58, 128, 52], [196, 168, 104], smooth(clamp((dry - 0.46) * 7, 0, 1))), [120, 96, 70], smooth(clamp((h - 0.62) * 8, 0, 1))) : mix3([16, 62, 138], [44, 140, 190], smooth(clamp((h - 0.42) * 10, 0, 1)));
    return mix3(c, [240, 246, 252], smooth(clamp((cold - 0.8) * 9, 0, 1)));
  });
  const clouds = px((u, v) => { const w = fbm(u, v * 0.5, 5, 3, 221) * 0.35, k = smooth(clamp((fbm(u + w, v * 0.5 + w * 0.3, 8, 6, 225) - 0.5) * 5.5, 0, 1)) * 255; return [k, k, k]; });
  const m = new THREE.Mesh(new THREE.SphereGeometry(EARTH_R, 48, 32), new THREE.ShaderMaterial({
    fog: false, uniforms: { time, ground: { value: ground }, clouds: { value: clouds }, lit: { value: lit.clone().normalize() } },
    vertexShader: 'varying vec2 vU; varying vec3 vN; varying vec3 vE; void main(){ vU = uv; vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.0); vE = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `uniform sampler2D ground; uniform sampler2D clouds; uniform vec3 lit; uniform float time; varying vec2 vU; varying vec3 vN; varying vec3 vE;
      void main(){ vec2 u = vU + vec2(time * 0.0012, 0.0); vec3 c = texture2D(ground, u).rgb; c = mix(c, vec3(1.0), texture2D(clouds, u + vec2(time * 0.0008, 0.0)).r * 0.92);
        float l = dot(normalize(vN), lit), rim = pow(1.0 - max(0.0, dot(normalize(vN), vE)), 2.6);
        float day = smoothstep(-0.12, 0.45, l);
        gl_FragColor = vec4(c * (0.05 + 1.02 * day) + vec3(0.3, 0.62, 1.0) * rim * (0.12 + 0.9 * day), 1.0); }`,
  }));
  m.position.copy(EARTH_AT).multiplyScalar(AWAY - 40); m.rotation.set(0.4, 2.2, 0.3); m.renderOrder = -2;
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: canvasTex(256, 256, (g) => { const r = g.createRadialGradient(128, 128, 60, 128, 128, 128); r.addColorStop(0, 'rgba(90,165,255,0.75)'); r.addColorStop(0.25, 'rgba(80,150,255,0.25)'); r.addColorStop(1, 'rgba(60,120,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 256, 256); }),
    transparent: true, depthWrite: false, fog: false, toneMapped: false, blending: THREE.AdditiveBlending,
  }));
  glow.position.copy(EARTH_AT).multiplyScalar(AWAY - 20); glow.scale.setScalar(EARTH_R * 3.5); glow.renderOrder = -3;
  return [m, glow];
}
// now and then a shooting star
function meteor(root) {
  const tex = canvasTex(256, 16, (g, w, h) => { const im = g.createImageData(w, h); for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) { const t = x / w, e = Math.abs(y / (h - 1) - 0.5) * 2; im.data[i] = im.data[i + 1] = im.data[i + 2] = 255; im.data[i + 3] = 255 * t * t * Math.max(0, 1 - e / (0.15 + 0.85 * t)); } g.putImageData(im, 0, 0); });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(230, 9).translate(-115, 0, 0), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
  m.renderOrder = -2; root.add(m);
  let n = -1, a = 0, y = 0, s = 1;
  addMover(root, (t) => {
    const k = Math.floor(t / 7), u = (t % 7) / 1.1;
    if (k !== n) { n = k; a = rnd(0, 6.28); y = rnd(0.35, 0.75); s = Math.random() < 0.5 ? -1 : 1; }
    m.visible = u < 1; if (!m.visible) return;
    const b = a + s * u * 0.5, r = Math.sqrt(1 - y * y) * (AWAY - 90);
    m.position.set(Math.cos(b) * r, (y - u * 0.16) * (AWAY - 90), Math.sin(b) * r);
    m.lookAt(m.parent.position); m.rotateZ(s > 0 ? Math.PI - 0.32 : 0.32); m.material.opacity = Math.sin(u * Math.PI);
  });
}

/* ---------- The ground ---------- */
// a ring of thrown-out rock round a dark flat bottom
function crater(x, z, R, seed) {
  const g = new THREE.LatheGeometry([v2(0.001, 0.03), v2(0.7, 0.04), v2(0.84, 0.1 + 0.06 * R), v2(0.95, 0.24 + 0.13 * R), v2(1.03, 0.26 + 0.135 * R), v2(1.14, 0.17 + 0.08 * R), v2(1.34, 0.07 + 0.02 * R), v2(1.62, -0.06)].map((p) => v2(p.x * R, p.y)), 40);
  const p = g.attributes.position, uv = g.attributes.uv, c = [];
  for (let i = 0; i < p.count; i++) {
    const px = p.getX(i), pz = p.getZ(i), r = Math.hypot(px, pz) / R, a = Math.atan2(pz, px), k = 1 + (noise(Math.cos(a) * 2 + 9, Math.sin(a) * 2 + 9, 0x4000, seed) - 0.5) * 0.35;
    p.setXYZ(i, px * k, p.getY(i) * (r > 0.8 ? 0.75 + 0.5 * noise(Math.cos(a) * 2.5 + 9, Math.sin(a) * 2.5 + 9, 0x4000, seed + 1) : 1), pz * k);
    uv.setXY(i, (px + x) / 9, (pz + z) / 9); const q = r < 0.8 ? 0.5 : r < 1 ? 0.68 : 0.9; c.push(q, q, q * 1.03);
  }
  g.computeVertexNormals(); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  return g.translate(x, 0, z);
}
RANGES.moon = {
  cols: 300, rows: 36, grain: '0.72 + 0.56 * gn',
  // old round mountains, worn smooth, with the rims of giant craters between them
  height(x, t) {
    const n = noise(x * 13, t * 5, 13, 230) * 0.62 + noise(x * 29, t * 11, 29, 231) * 0.28 + noise(x * 80, t * 30, 80, 232) * 0.1, rim = 1 - Math.abs(noise(x * 9, t * 3, 9, 233) * 2 - 1);
    return smooth(clamp(t * 2.6, 0, 1)) * (Math.pow(n, 1.7) * 210 + Math.pow(rim, 5) * 46 - 18);
  },
  colour: (h, steep, n) => mix3([0.3, 0.3, 0.325], [0.15, 0.15, 0.17], clamp(n * 1.5 - 0.35 + steep * 0.5, 0, 1)),
};

/* ---------- The base ---------- */
// a greenhouse: a glass dome on a white ring with little trees inside
const glass = () => new THREE.MeshStandardMaterial({ color: col(0xbfe4ff), transparent: true, opacity: 0.22, roughness: 0.04, envMapIntensity: 1.6, depthWrite: false, side: THREE.DoubleSide });
function dome(x, z, turn, R, root, evenings) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = turn; root.add(g);
  const ribs = [];
  for (let i = 0; i < 8; i++) ribs.push(dye(new THREE.TorusGeometry(R, 0.1, 6, 24, Math.PI).rotateY((i / 8) * Math.PI), 0xf2f4f7));
  for (const e of [0.5, 0.95]) ribs.push(dye(new THREE.TorusGeometry(R * Math.cos(e), 0.09, 6, 40).rotateX(Math.PI / 2).translate(0, R * Math.sin(e), 0), 0xf2f4f7));
  const ring = dye(new THREE.CylinderGeometry(R + 0.3, R + 0.6, 1.3, 40, 1, true).translate(0, 0.65, 0), 0xf2f4f7), band = dye(new THREE.CylinderGeometry(R + 0.48, R + 0.52, 0.28, 40, 1, true).translate(0, 0.75, 0), 0xf08a24);
  // an airlock towards the road
  const lock = [dye(new THREE.CylinderGeometry(1.7, 1.7, 3.4, 20, 1, false, 0, Math.PI * 2).rotateX(Math.PI / 2).translate(0, 1.5, R + 1.2), 0xe2e6ec), dye(new THREE.CylinderGeometry(1.25, 1.25, 0.2, 20).rotateX(Math.PI / 2).translate(0, 1.5, R + 2.95), 0x3a86ff), dye(new THREE.TorusGeometry(1.5, 0.16, 8, 24).translate(0, 1.5, R + 2.9), 0xf08a24)];
  g.add(mesh(join(ribs, ring, band, lock, dye(new THREE.CylinderGeometry(R, R, 0.5, 40).translate(0, 0.9, 0), 0x6a4a30)), paint({ side: THREE.DoubleSide })));
  const grow = new THREE.Group(); grow.position.y = 1.1; g.add(grow);
  const list = [[0, 0, 0.8]]; for (let i = 0; i < 6; i++) { const a = i * 1.05 + rnd(-0.2, 0.2); list.push([Math.cos(a) * R * 0.62, Math.sin(a) * R * 0.62, rnd(0.38, 0.55)]); }
  const leaf = leafCards();
  plant((o) => grow.add(o), list, [{ geo: dye(new THREE.CylinderGeometry(0.16, 0.26, 3.4, 8).translate(0, 1.7, 0), 0x7a5a3c), mat: paint({ roughness: 0.9 }) }, { geo: leafyCrown([[0, 4.5, 0, 1.9], [0.9, 3.8, 0.5, 1.2], [-0.8, 3.7, -0.5, 1.2]], 60), ...leaf, tint: [0x5f9a2f, 0x74aa3a], bright: 2.5 }]);
  const shell = mesh(new THREE.SphereGeometry(R, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), glass()); shell.position.y = 0.02; shell.castShadow = false; shell.renderOrder = 2; g.add(shell);
  // lit from inside in the evening
  const inside = new THREE.Mesh(new THREE.SphereGeometry(R * 0.97, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshBasicMaterial({ color: col(0xffd98a), transparent: true, opacity: 0.2, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending }));
  inside.position.set(x, 0.6, z); inside.renderOrder = 3; evenings.add(inside);
}
function dish(x, z, turn, root) {
  const bowl = new THREE.LatheGeometry(Array.from({ length: 9 }, (_, i) => { const r = (i / 8) * 4.2; return v2(r + 0.001, r * r * 0.075); }), 32).toNonIndexed();
  const head = mesh(join(dye(bowl, 0xf2f4f7), [0, 2.1, 4.2].map((a) => dye(new THREE.CylinderGeometry(0.05, 0.05, 3.9, 5).translate(0, 1.95, 0).rotateZ(0.55).rotateY(a).translate(Math.cos(a) * 2.1, 0.5, -Math.sin(a) * 2.1), 0xaab2bd)), ball(0xef476f, 0, 3.6, 0, 0.35)), paint({ side: THREE.DoubleSide }));
  const foot = mesh(join(tube(0xe2e6ec, 1.3, 0.7, 3.8, 0, 0, 0), tube(0xf08a24, 1.36, 1.3, 0.3, 0, 0.3, 0)), paint()), g = new THREE.Group();
  head.position.y = 4.4; g.add(foot, head); g.position.set(x, 0, z); g.rotation.y = turn; root.add(g);
  addMover(root, (t) => { head.rotation.set(0.75, Math.sin(t * 0.14 + x) * 1.6, 0, 'YXZ'); });
}
const panelTex = () => canvasTex(128, 128, (g) => { g.fillStyle = '#dfe5ec'; g.fillRect(0, 0, 128, 128); for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { const s = g.createLinearGradient(x * 32, y * 32, x * 32 + 32, y * 32 + 32); s.addColorStop(0, '#12307e'); s.addColorStop(1, '#3f78d8'); g.fillStyle = s; g.fillRect(x * 32 + 2, y * 32 + 2, 28, 28); } }, true);
function solar(x, z, turn, root) {
  const cells = panelTex(); cells.repeat.set(3, 2);
  const blue = new THREE.MeshStandardMaterial({ map: cells, roughness: 0.16, metalness: 0.3, envMapIntensity: 1.2 }), legs = [], g = new THREE.Group();
  for (const n of [-1, 0, 1]) { const p = mesh(new THREE.BoxGeometry(6, 0.14, 4), blue); p.position.set(n * 7, 2.5, 0); p.rotation.x = 0.7; g.add(p); legs.push(tube(0xaab2bd, 0.12, 0.12, 2.4, n * 7, 0, 0, 8), box(0xaab2bd, 1.6, 0.14, 1.6, n * 7, 0.07, 0)); }
  g.add(mesh(join(legs), paint())); g.position.set(x, 0, z); g.rotation.y = turn; root.add(g);
}
// the landing stage wrapped in gold foil, and a flag held out by a rod
function lander(x, z, turn, root) {
  const leg = (a) => { const c = Math.cos(a), s = Math.sin(a), rod = new THREE.CylinderGeometry(0.09, 0.09, 3.1, 7).rotateZ(0.75).translate(2.5, 1.25, 0).rotateY(-a); return [dye(rod, 0xcfd5dc), tube(0xcfd5dc, 0.5, 0.5, 0.12, c * 3.55, 0, s * 3.55, 12)]; };
  const g = mesh(join(dye(new THREE.CylinderGeometry(2.1, 2.1, 1.5, 8).translate(0, 2.1, 0), 0xe0a92e), dye(new THREE.CylinderGeometry(1.25, 1.75, 1.9, 8).translate(0, 3.8, 0), 0xe6eaef), ball(0xe6eaef, 0, 4.7, 0, 1.2, 0.6, 1.2), box(0x27365c, 0.9, 0.7, 0.1, 0, 4, 1.5), tube(0x8a929e, 0.9, 0.4, 0.9, 0, 0.6, 0), [0.785, 2.356, 3.927, 5.498].map(leg),
    tube(0xcfd5dc, 0.05, 0.05, 1.6, 0.6, 5, 0, 6), ball(0xef476f, 0.6, 6.6, 0, 0.14), box(0xcfd5dc, 0.5, 2.3, 0.08, 0, 1.1, 2.35)), paint({ roughness: 0.35, metalness: 0.15 }));
  g.position.set(x, 0, z); g.rotation.y = turn; root.add(g);
}
// The rocket: waits on its pad, flies up on a column of fire and after a while lands again, tail first.
function rocket(x, z, root) {
  const body = new THREE.LatheGeometry([[0.9, 0], [1.5, 0.4], [1.95, 3], [2.05, 6], [1.8, 9], [1.2, 11.6], [0.55, 13.4], [0.001, 14.3]].map(([r, y]) => v2(r, y)), 28).toNonIndexed(), p = body.attributes.position, c = [], red = col(0xe5344c), white = col(0xf7f5ef);
  for (let i = 0; i < p.count; i += 3) { const y = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3, q = y > 9 || y < 0.4 ? red : white; for (let k = 0; k < 3; k++) c.push(q.r, q.g, q.b); }
  body.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  const fin = new THREE.Shape(); fin.moveTo(1.4, 4); fin.quadraticCurveTo(3.6, 2.6, 3.5, -1.5); fin.quadraticCurveTo(2.6, 0.2, 1.3, 0.4);
  const fins = [0, 2.094, 4.189].map((a) => dye(new THREE.ExtrudeGeometry(fin, { depth: 0.3, bevelEnabled: false, curveSegments: 8 }).translate(0, 0, -0.15).rotateY(a), 0xe5344c));
  const windows = [5.2, 7.4].flatMap((y) => [0.5, 2.6, 4.7].flatMap((a) => [dye(new THREE.TorusGeometry(0.55, 0.13, 8, 20).translate(0, y, 2.02 - (y > 6 ? 0.07 : 0)).rotateY(a), 0xffc93c), dye(new THREE.CircleGeometry(0.52, 20).translate(0, y, 2.05 - (y > 6 ? 0.07 : 0)).rotateY(a), 0x5fc3f0)]));
  const ship = new THREE.Group(); ship.add(mesh(join(body, fins, windows, tube(0x8a929e, 1.1, 0.7, 0.7, 0, -0.6, 0)), paint({ roughness: 0.35 })));
  const fire = [[0xffb02e, 1, 1], [0xfff2c0, 0.55, 0.62]].map(([h, r, l]) => { const f = new THREE.Mesh(new THREE.ConeGeometry(r, 7 * l, 16, 1, true).rotateX(Math.PI).translate(0, -3.5 * l - 0.5, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(h), transparent: true, opacity: 0.85, depthWrite: false, fog: false, toneMapped: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })); f.renderOrder = 4; ship.add(f); return f; });
  ship.position.set(x, 2.1, z); root.add(ship);
  const pad = mesh(join(tube(0x59606c, 6.5, 6, 0.5, 0, 0, 0, 36), dye(new THREE.RingGeometry(4.2, 4.8, 36).rotateX(-Math.PI / 2).translate(0, 0.52, 0), 0xffc93c), [0.5, 2.6, 4.7].map((a) => box(0xaab2bd, 0.4, 4, 0.4, Math.cos(a) * 3.9, 2, Math.sin(a) * 3.9)), Array.from({ length: 9 }, (_, i) => [box(0xf08a24, 0.18, 2.1, 2.4, -6.3, 1.5 + i * 1.5, (i % 2) * 0.01)]), box(0xaab2bd, 0.35, 15, 0.35, -6.3, 7.5, -1.1), box(0xaab2bd, 0.35, 15, 0.35, -6.3, 7.5, 1.1), box(0xaab2bd, 3.8, 0.3, 1, -4.4, 11, 0)), paint({ side: THREE.DoubleSide }));
  pad.position.set(x, 0, z); root.add(pad);
  let smoke = 0;
  addMover(root, (t, dt) => {
    // on the pad, up, away, down again
    const s = (t + 16) % 52, up = clamp((s - 20) / 11, 0, 1), down = clamp((s - 39) / 11, 0, 1), y = s < 35 ? Math.pow(up, 2.4) * 420 : Math.pow(1 - down, 2) * 420, on = (s > 18.6 && s < 31.5) || (s > 39 && s < 50);
    ship.visible = s < 31.5 || s > 39;
    ship.position.set(x + (s > 18.6 && s < 21 ? Math.sin(t * 60) * 0.05 : 0), 2.1 + y, z);
    fire.forEach((f, i) => { f.visible = on; f.scale.set(1, (0.8 + 0.2 * Math.sin(t * 47 + i)) * (1 + up * 0.5), 1); });
    smoke += dt;
    if (on && y < 45 && smoke > 0.07 && Math.hypot(x - eye.value.x, z - eye.value.z) < 320) { smoke = 0; const a = rnd(0, 6.28), v = rnd(7, 15); puff(x + Math.cos(a) * 2, 0.9, z + Math.sin(a) * 2, Math.cos(a) * v, rnd(0.5, 3), Math.sin(a) * v, 0.9, 0.9, 0.93, 0.75, 2.5, rnd(7, 11), rnd(1.4, 2.4)); }
  });
}

/* ---------- Who lives here ---------- */
// eyes: how many; a different number for each colour
function alien(hue, eyes) {
  const at = eyes === 1 ? [[0, 1.75, 0.36]] : eyes === 2 ? [[-0.24, 1.78, 0.28], [0.24, 1.78, 0.28]] : [[-0.34, 1.68, 0.24], [0, 1.9, 0.24], [0.34, 1.68, 0.24]];
  return join(ball(hue, 0, 0.65, 0, 0.5, 0.75, 0.42, 16), ball(hue, 0, 1.65, 0, 0.68, 0.58, 0.55, 18), at.flatMap(([x, y, d]) => [ball(0xffffff, x, y, d + 0.08, [0, 0.34, 0.24, 0.21][eyes]), ball(0x15151c, x, y, d + [0, 0.33, 0.24, 0.2][eyes], [0, 0.17, 0.12, 0.1][eyes], [0, 0.19, 0.14, 0.12][eyes], 0.1)]),
    [-1, 1].flatMap((s) => [dye(new THREE.CylinderGeometry(0.035, 0.05, 0.6, 6).translate(0, 0.3, 0).rotateZ(-s * 0.4).translate(s * 0.25, 2.1, 0), hue), ball(0xffc93c, s * 0.49, 2.68, 0, 0.13)]), dye(new THREE.TorusGeometry(0.2, 0.045, 6, 12, Math.PI).rotateZ(Math.PI).translate(0, 1.42, 0.5), 0x3a1830));
}
const ARM = (hue) => join(dye(new THREE.CylinderGeometry(0.09, 0.11, 0.8, 8).translate(0, 0.4, 0), hue), ball(hue, 0, 0.88, 0, 0.18), ball(hue, 0.15, 1.02, 0, 0.08), ball(hue, -0.15, 1.02, 0, 0.08), ball(hue, 0, 1.1, 0, 0.08));
function hideAndSeek(x, z, turn, n, root) {
  const hue = [0x62c93f, 0xff8ad0, 0x4fb9f0, 0xb07cf0, 0xffa53a][n % 5], g = new THREE.Group(), body = mesh(alien(hue, 1 + (n % 3)), furry()), arms = [-1, 1].map((s) => { const a = mesh(ARM(hue), furry()); a.position.set(s * 0.42, 1, 0); return a; });
  g.add(body, ...arms); g.scale.setScalar(1.35); g.position.set(x, 0, z); g.rotation.y = turn; root.add(g);
  const p = n * 1.9;
  addMover(root, (t) => {
    const near = Math.hypot(x - eye.value.x, z - eye.value.z) < 130, up = THREE.MathUtils.smoothstep(Math.sin(t * 0.8 + p), -0.55, -0.1);
    g.visible = near && up > 0.02;
    if (!g.visible) return;
    g.position.y = -3.9 * (1 - up) + Math.abs(Math.sin(t * 5 + p)) * 0.18 * up; g.rotation.z = Math.sin(t * 2.5 + p) * 0.08;
    arms.forEach((a, i) => { a.rotation.z = (i ? -1 : 1) * (0.65 + 0.4 * Math.sin(t * 9 + i * 1.5 + p)); });
  });
}
const ROVER = join(box(0xf2f4f7, 1.9, 0.5, 2.9, 0, 1.05, 0), box(0xe0a92e, 1.5, 0.35, 1.5, 0, 1.45, -0.5), box(0x1d4aa8, 2.7, 0.07, 1.5, 0, 1.78, -0.6), tube(0xcfd5dc, 0.07, 0.07, 1.3, 0, 1.3, 1, 8),
  ball(0xf2f4f7, 0, 2.75, 1, 0.5, 0.34, 0.34, 14), [-1, 1].flatMap((s) => [ball(0xffffff, s * 0.22, 2.77, 1.24, 0.19), ball(0x15151c, s * 0.22, 2.77, 1.4, 0.09)]), tube(0xcfd5dc, 0.04, 0.04, 1.2, -0.7, 1.7, -1.1, 6), ball(0xef476f, -0.7, 3, -1.1, 0.12));
const ROVER_WHEEL = join(dye(new THREE.CylinderGeometry(0.48, 0.48, 0.42, 14).rotateZ(Math.PI / 2), 0x4a505c), dye(new THREE.CylinderGeometry(0.22, 0.22, 0.46, 10).rotateZ(Math.PI / 2), 0xf08a24), Array.from({ length: 8 }, (_, i) => box(0x2f343e, 0.44, 0.1, 0.1, 0, Math.cos(i * 0.785) * 0.48, Math.sin(i * 0.785) * 0.48)));
// drives along a path and back again, looking around
function rover(path, root) {
  const g = new THREE.Group(), wheels = []; g.add(mesh(ROVER, paint()));
  for (const x of [-1.1, 1.1]) for (const z of [-1.1, 0, 1.1]) { const w = mesh(ROVER_WHEEL, paint({ roughness: 0.8 })); w.position.set(x, 0.48, z); g.add(w); wheels.push(w); }
  g.scale.setScalar(1.25); root.add(g);
  const len = path.length - 1; let s = rnd(1, len - 1), dir = 1, turn = null;
  addMover(root, (t, dt) => {
    s += dir * dt * 1.5; if (s >= len - 0.01) { s = len - 0.01; dir = -1; } else if (s <= 0.01) { s = 0.01; dir = 1; }
    const i = Math.floor(s), f = s - i, a = path[i], b = path[i + 1], want = Math.atan2((b[0] - a[0]) * dir, (b[1] - a[1]) * dir);
    if (turn === null) turn = want;
    const d = Math.atan2(Math.sin(want - turn), Math.cos(want - turn)); turn += d * Math.min(1, dt * 2);
    g.position.set(a[0] + (b[0] - a[0]) * f, Math.abs(Math.sin(t * 5)) * 0.06, a[1] + (b[1] - a[1]) * f); g.rotation.set(Math.sin(t * 4.3) * 0.02, turn, Math.sin(t * 3.1) * 0.025);
    for (const w of wheels) w.rotation.x += dt * 5;
  });
}

// land as in venue.js
function buildMoon({ N, LIM, place, free, clear, add, frame }, spots, evenings) {
  const root = add(new THREE.Group()), heaven = new THREE.Group(); add(heaven);
  heaven.add(stars(), ...earth()); meteor(heaven);
  addMover(heaven, () => heaven.position.copy(eye.value));
  const find = (r, gap, count, from, apart) => {
    const out = [];
    for (let i = from; i < from + N && out.length < count; i += 7) for (const s of [1, -1]) { const [x, z, h] = place(i % N, s * (LIM + gap + r)); if (out.length < count && free(x, z, r) && !out.some((o) => Math.hypot(o.x - x, o.z - z) < apart)) { out.push({ x, z, face: h - (s * Math.PI) / 2 }); clear(x, z, r); } }
    return out;
  };
  // the big things first, where there is room for them
  for (const { x, z } of find(9, 12, 1, 88, 1)) rocket(x, z, root);
  find(13, 2, 3, 120, 170).forEach(({ x, z, face }, n) => dome(x, z, face, [10, 8.5, 9][n], root, evenings));
  for (const { x, z, face } of find(6, 1, 3, 200, 190)) dish(x, z, face, root);
  for (const { x, z } of find(10, 1, 3, 60, 200)) solar(x, z, 0.4, root);
  for (const { x, z, face } of find(5, 1, 2, 260, 260)) lander(x, z, face + 0.5, root);
  // aliens behind the fence, then craters of all sizes
  const holes = [], stone = rockMaterial();
  find(3, 0.8, 16, 40, 62).forEach(({ x, z, face }, n) => { holes.push(crater(x, z, 1.9, n)); hideAndSeek(x, z, face, n, root); });
  for (const [x, z, s, r] of spots) { if (r < 0.26 && free(x, z, s * 5)) { holes.push(crater(x, z, s * s * 3.4, 40 + Math.floor(r * 400))); clear(x, z, s * s * 4.5); } }
  root.add(mesh(join(holes), stone));
  const grey = (ny) => (ny > 0.6 ? [0.66, 0.66, 0.69] : [0.4, 0.4, 0.43]), pick = (a, b) => spots.filter((s) => s[3] >= a && s[3] < b && free(s[0], s[1], 2));
  plant(add, pick(0.3, 0.55), [{ geo: boulder(1.5, 1, 1.3, 7, grey), mat: stone }], { stretch: 0.3 });
  plant(add, pick(0.55, 0.68), [{ geo: boulder(2.6, 2.1, 2.2, 8, grey), mat: stone }]);
  for (let n = 0, made = 0; n < 24 && made < 3; n++) {
    const s = n % 2 ? 1 : -1, path = [];
    for (let i = 140 + n * 31, k = 0; k < 26; k++, i += 2) { const [x, z] = place(i % N, s * (LIM + 4)); if (!free(x, z, 2.5)) break; path.push([x, z]); }
    if (path.length > 14) { rover(path, root); for (const [x, z] of path) clear(x, z, 2.5); made++; n += 6; }
  }
  // the flag
  { const g = frame(70, LIM + 3.5); g.add(mesh(join(tube(0xcfd5dc, 0.06, 0.06, 5, 0, 0, 0, 8), box(0xcfd5dc, 0.06, 0.06, 2.9, 0, 4.9, 1.4), box(0xffc93c, 0.05, 1.7, 2.7, 0, 4, 1.42), box(0xef476f, 0.07, 0.5, 2.7, 0, 4, 1.42)), paint())); }
}

/* ---------- Flying saucers ---------- */
// used by venue.js instead of the balloons
function saucer(hue) {
  const hull = new THREE.LatheGeometry([[0.001, -1.1], [2.2, -0.95], [4.6, -0.2], [5.2, 0.1], [4.4, 0.55], [2.4, 1.05], [1.9, 1.15]].map(([r, y]) => v2(r, y)), 36), lights = Array.from({ length: 10 }, (_, i) => ball([0xffe14d, 0xff6b8b, 0x6ef0ff][i % 3], Math.cos(i * 0.628) * 4.55, 0.32, Math.sin(i * 0.628) * 4.55, 0.32));
  const g = mesh(join(dye(hull, hue), dye(new THREE.TorusGeometry(5.1, 0.16, 8, 40).rotateX(Math.PI / 2).translate(0, 0.1, 0), 0xe6ebf2)), paint({ metalness: 0.55, roughness: 0.28, envMapIntensity: 1.1 }));
  const pilot = mesh(alien(0x62c93f, 2), furry()), cap = mesh(new THREE.SphereGeometry(2.1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), glass());
  pilot.position.y = 0.2; pilot.scale.setScalar(0.85); cap.position.y = 1; cap.castShadow = false; cap.renderOrder = 2;
  g.add(pilot, cap, new THREE.Mesh(join(lights), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false })));
  return g;
}

export { buildMoon, saucer };
