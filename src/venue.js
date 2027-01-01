import * as THREE from 'three';
import { BufferGeometryUtils } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { col, rnd } from './util.js';
import { canvasTex, std, mesh } from './render.js';
import { saucer } from './moon.js';

/* ================= The venue ================= */
// What people built and brought to the race: the start gantry, the grandstand with its cheering crowd, flags,
// tents and hot-air balloons. Things of one material are joined into one mesh or drawn as instances.

const time = { value: 0 };
const at = (g, x, y, z, rx = 0, ry = 0, rz = 0) => g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z));
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
// paints a whole shape one colour, so shapes of many colours can be joined
function dye(g, hex) {
  const c = col(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
function join(...parts) {
  return BufferGeometryUtils.mergeBufferGeometries(parts.flat(3).map((p) => { const g = p.index ? p.toNonIndexed() : p; g.clearGroups(); return g; }));
}
// a tube between two points
function strut(a, b, r = 0.07, seg = 6) {
  const d = b.clone().sub(a), g = new THREE.CylinderGeometry(r, r, d.length(), seg, 1, true);
  return g.applyMatrix4(new THREE.Matrix4().compose(a.clone().lerp(b, 0.5), new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), d.normalize()), v3(1, 1, 1)));
}
// a square lattice girder from a to b, s wide, with u and w across it
function truss(a, b, s, u, w) {
  const out = [], len = a.distanceTo(b), n = Math.max(2, Math.round(len / (s * 1.3)));
  const corner = (t, i) => a.clone().lerp(b, t).addScaledVector(u, (i === 0 || i === 3 ? -s : s) / 2).addScaledVector(w, (i < 2 ? -s : s) / 2);
  for (let i = 0; i < 4; i++) {
    out.push(strut(corner(0, i), corner(1, i), 0.08));
    for (let k = 0; k < n; k++) out.push(strut(corner(k / n, k % 2 ? i : (i + 1) % 4), corner((k + 1) / n, k % 2 ? (i + 1) % 4 : i), 0.04, 5));
  }
  return out;
}
const steel = () => std(0xcfd5dc, { metalness: 0.85, roughness: 0.38, envMapIntensity: 0.9 });
const painted = () => std(0xffffff, { vertexColors: true, roughness: 0.6 });

/* ---------- Start gantry ---------- */
const checks = canvasTex(256, 64, (g) => { for (let x = 0; x < 16; x++) for (let y = 0; y < 4; y++) { g.fillStyle = (x + y) % 2 ? '#15151c' : '#f6f4ee'; g.fillRect(x * 16, y * 16, 16, 16); } }, true);
const bannerTex = canvasTex(2048, 192, (c, w, h) => {
  const b = c.createLinearGradient(0, 0, 0, h); b.addColorStop(0, '#1d2f57'); b.addColorStop(1, '#111b33');
  c.fillStyle = b; c.fillRect(0, 0, w, h);
  // chequered ends that dissolve towards the middle
  for (let x = 0; x < 14; x++) for (let y = 0; y < 6; y++) if ((x + y) % 2 === 0) { c.fillStyle = `rgba(255,255,255,${0.95 * (1 - x / 14)})`; c.fillRect(x * 32, y * 32, 32, 32); c.fillRect(w - (x + 1) * 32, y * 32, 32, 32); }
  c.fillStyle = '#ffc93c'; c.font = '118px Bungee, Impact, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText('DIVOKÁ KOLA', w / 2, h / 2 + 8);
}, false, true);
function gantry(half) {
  const g = new THREE.Group(), X = v3(1, 0, 0), Y = v3(0, 1, 0), Z = v3(0, 0, 1), top = 9.6;
  g.add(mesh(join([-1, 1].map((s) => truss(v3(s * half, 0, 0), v3(s * half, top, 0), 1, X, Z)), truss(v3(-half, top, 0), v3(half, top, 0), 1, Y, Z)), steel()));
  // padded feet and caps
  g.add(mesh(join([-1, 1].map((s) => [dye(box(1.7, 1.5, 1.7, s * half, 0.75, 0), 0xe03a50), dye(box(1.74, 0.35, 1.74, s * half, 1.05, 0), 0xf6f4ee), dye(box(1.3, 0.3, 1.3, s * half, top + 0.6, 0), 0xffc93c)])), painted()));
  const m = new THREE.MeshStandardMaterial({ map: bannerTex, roughness: 0.55 }), side = std(0x14213d);
  const banner = mesh(new THREE.BoxGeometry(half * 2 - 1.2, 2.5, 0.35), [side, side, side, side, m, m]);
  banner.position.y = top - 0.2; banner.position.z = 0; banner.scale.z = 3.6;
  g.add(banner);
  return g;
}

/* ---------- People ---------- */
// One figure drawn many times. Its parts take the colours of each person's shirt, skin, hair and trousers,
// and everyone jumps and waves in a rhythm of their own.
const PERSON = (() => {
  const mark = (g, id) => { const h = g.index ? g.toNonIndexed() : g; h.setAttribute('aPart', new THREE.Float32BufferAttribute(new Float32Array(h.attributes.position.count).fill(id), 1)); h.deleteAttribute('uv'); return h; };
  const ball = (r, x, y, z, sx = 1, sy = 1, sz = 1) => new THREE.SphereGeometry(r, 8, 6).scale(sx, sy, sz).translate(x, y, z);
  const arm = (s) => { const g = new THREE.CylinderGeometry(0.075, 0.1, 0.72, 6).translate(0, 0.36, 0); return at(g, s * 0.3, 1.12, 0.04, 0.1, 0, -s * 0.38); };
  return BufferGeometryUtils.mergeBufferGeometries([
    mark(new THREE.CylinderGeometry(0.27, 0.24, 0.62, 9).translate(0, 0.31, 0), 3),
    mark(new THREE.CylinderGeometry(0.24, 0.33, 0.68, 10).translate(0, 0.92, 0), 0),
    mark(ball(0.25, 0, 1.24, 0, 1.12, 0.6, 0.9), 0),
    mark(ball(0.29, 0, 1.6, 0.02), 1),
    mark(ball(0.31, 0, 1.68, -0.05, 1, 0.92, 0.95), 2),
    mark(arm(-1), 4), mark(arm(1), 4),
    mark(ball(0.1, -0.6, 1.83, 0.1), 5), mark(ball(0.1, 0.6, 1.83, 0.1), 5),
  ]);
})();
const personMat = new THREE.MeshStandardMaterial({ roughness: 0.75, envMapIntensity: 0.7 });
const moves = (sh) => {
  sh.uniforms.time = time;
  sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
    attribute float aPart; attribute vec3 iShirt; attribute vec3 iSkin; attribute vec3 iHair; attribute vec3 iMove; uniform float time; varying vec3 vPart;`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      vPart = aPart > 5.5 ? vec3(1.0) : aPart < 0.5 || aPart == 4.0 ? iShirt : aPart == 1.0 || aPart == 5.0 ? iSkin : aPart == 2.0 ? iHair : iHair * 0.35 + vec3(0.03, 0.05, 0.1);
      float beat = time * iMove.y + iMove.x, up = max(0.0, transformed.y - 1.1);
      if (aPart > 3.5 && aPart < 5.5) { transformed.x += sin(beat * 2.0) * 0.42 * up * iMove.z; transformed.y -= up * (1.0 - iMove.z) * 1.25; transformed.z += up * (1.0 - iMove.z) * 0.7; }
      transformed.x += sin(beat) * 0.05 * transformed.y;
      transformed.y += abs(sin(beat)) * 0.26 * iMove.z;`);
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vPart;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vPart;');
};
personMat.onBeforeCompile = moves;
// on the Moon everybody wears a helmet
const HELMET = new THREE.SphereGeometry(0.46, 14, 10).translate(0, 1.64, 0);
HELMET.setAttribute('aPart', new THREE.Float32BufferAttribute(new Float32Array(HELMET.attributes.position.count).fill(6), 1));
const helmetMat = new THREE.MeshStandardMaterial({ color: col(0xcfeaff), transparent: true, opacity: 0.34, roughness: 0.05, envMapIntensity: 1.8, depthWrite: false });
helmetMat.onBeforeCompile = moves;
const SHIRTS = [0xe8405f, 0xffc02e, 0x0ab09e, 0x3a80f5, 0x7c3fe0, 0xf7662a, 0xf4f2ec, 0x58b04a, 0xff8fb4], SKINS = [0xf1c27d, 0xe0ac69, 0xc68642, 0x8d5524, 0xffdbac], HAIR = [0x2b1b12, 0x5a3620, 0x9a6a34, 0xd9b15a, 0x15151a, 0xa8432a, 0xe03a50, 0x3a80f5];
// one crowd standing near together; people: [x, y, z, turn]
function crowd(people, helmets) {
  const n = people.length, geo = new THREE.InstancedBufferGeometry().copy(PERSON), m = new THREE.InstancedMesh(geo, personMat, n);
  const put = (name, f, k = 3) => { const a = new Float32Array(n * k); for (let i = 0; i < n; i++) a.set(f(i), i * k); geo.setAttribute(name, new THREE.InstancedBufferAttribute(a, k)); };
  const pick = (list) => () => col(list[Math.floor(Math.random() * list.length)]).toArray();
  put('iShirt', pick(SHIRTS)); put('iSkin', pick(SKINS)); put('iHair', pick(HAIR));
  // the rhythm, its pace and how excited the person is
  put('iMove', () => [rnd(0, 6.28), rnd(2.6, 5), Math.random() < 0.65 ? rnd(0.75, 1) : rnd(0, 0.25)]);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = v3(0, 1, 0);
  people.forEach(([x, y, z, turn], i) => { const s = rnd(0.88, 1.12); m.setMatrixAt(i, m4.compose(v3(x, y, z), q.setFromAxisAngle(Y, turn), v3(s, s * rnd(0.93, 1.07), s))); });
  m.receiveShadow = true;
  // the bounds of all of them together, so a crowd out of sight is not drawn
  geo.boundingSphere = new THREE.Box3().setFromPoints(people.map((p) => v3(p[0], p[1] + 1, p[2]))).getBoundingSphere(new THREE.Sphere());
  geo.boundingSphere.radius += 2;
  if (helmets) {
    const g = new THREE.InstancedBufferGeometry().copy(HELMET), h = new THREE.InstancedMesh(g, helmetMat, n);
    for (const a of ['iShirt', 'iSkin', 'iHair', 'iMove']) g.setAttribute(a, geo.attributes[a]);
    h.instanceMatrix = m.instanceMatrix; g.boundingSphere = geo.boundingSphere; h.renderOrder = 2; m.add(h);
  }
  return m;
}

/* ---------- Grandstand ---------- */
const ROWS = 6, DEEP = 2, RISE = 1, LEN = 36;
const roofTex = canvasTex(64, 512, (g, w, h) => { for (let n = 0; n < 16; n++) { g.fillStyle = n % 2 ? '#f4f1ea' : '#e0344c'; g.fillRect(0, (n * h) / 16, w, h / 16 + 1); } });
// stands with its front at x = 0 and rises towards +x, along z
function grandstand() {
  const g = new THREE.Group(), body = [], back = ROWS * DEEP, seats = [];
  for (let k = 0; k < ROWS; k++) {
    body.push(dye(box(DEEP, (k + 1) * RISE, LEN, k * DEEP + DEEP / 2, ((k + 1) * RISE) / 2, 0), k % 2 ? 0xb9bec6 : 0xc6cad1));
    for (let z = -LEN / 2 + 1.2; z < LEN / 2 - 1; z += 1.1) {
      if (Math.abs(z % 12) < 0.6) continue;
      const c = Math.abs(z) < 6 ? 0xffc02e : k % 2 ? 0x2f6fe0 : 0x2560c8, x = k * DEEP + 1.35, y = (k + 1) * RISE;
      seats.push(dye(box(0.6, 0.12, 0.86, x, y + 0.42, z), c), dye(box(0.12, 0.62, 0.86, x + 0.3, y + 0.72, z), c));
    }
  }
  // the parapet with a checked band, side walls and the back wall
  body.push(dye(box(0.25, 1.5, LEN, -0.1, 0.75, 0), 0xf0eee8), dye(box(0.3, ROWS + 2.2, LEN, back + 0.1, (ROWS + 2.2) / 2, 0), 0x27365c));
  g.add(mesh(join(body), std(0xffffff, { vertexColors: true, roughness: 0.9 })), mesh(join(seats), std(0xffffff, { vertexColors: true, roughness: 0.4 })));
  const band = checks.clone(); band.needsUpdate = true; band.repeat.set(9, 1);
  const strip = mesh(new THREE.PlaneGeometry(LEN, 0.9).rotateY(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: band, roughness: 0.6 }));
  strip.position.set(-0.24, 0.85, 0); g.add(strip);
  // a cantilevered roof, bowed like a wing, on steel ribs
  const bow = (x) => 10.6 + 1.6 * Math.sin(((x + 2) / (back + 3)) * 2.2) - x * 0.06;
  const roof = new THREE.BoxGeometry(back + 3, 0.22, LEN + 2, 12, 1, 1).translate((back + 3) / 2 - 2, 0, 0), p = roof.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + bow(p.getX(i)));
  roof.computeVertexNormals();
  // seen from below, the canvas lets some light through instead of taking the colour of the ground
  const top = new THREE.MeshStandardMaterial({ map: roofTex, roughness: 0.6 }), under = new THREE.MeshBasicMaterial({ map: roofTex, color: col(0xa4a8b4) });
  g.add(mesh(roof, [top, top, top, under, top, top]));
  const ribs = [];
  for (let n = 0; n < 5; n++) {
    const z = (n / 4 - 0.5) * (LEN - 1), foot = v3(back + 0.7, 0, z), head = v3(back + 0.7, bow(back) + 1.2, z);
    ribs.push(strut(foot, head, 0.2, 10), strut(head, v3(-1.2, bow(-1.2) + 0.15, z), 0.09, 8), strut(v3(back + 0.7, 7, z), v3(back - 5, bow(back - 5) - 0.1, z), 0.11, 8));
  }
  g.add(mesh(join(ribs), steel()));
  return g;
}
// where its audience sits, in the same coordinates
function audience(n) {
  return Array.from({ length: n }, (_, i) => { const k = i % ROWS; return [k * DEEP + 0.95 + rnd(-0.12, 0.12), (k + 1) * RISE, rnd(-LEN / 2 + 1, LEN / 2 - 1), -Math.PI / 2 + rnd(-0.35, 0.35)]; });
}

/* ---------- Flags ---------- */
// cloth fluttering from the pole at x = 0; the wave grows towards its free end
const CLOTH = new THREE.PlaneGeometry(2.7, 1.6, 14, 1).translate(1.35, 0, 0);
const POLE = join(new THREE.CylinderGeometry(0.05, 0.08, 8, 8).translate(0, 4, 0), new THREE.SphereGeometry(0.13, 8, 6).translate(0, 8.05, 0));
const clothMat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.7, map: canvasTex(128, 76, (g, w, h) => {
  // light folds, a hem and a pale disc with a wheel; the colour comes from each flag
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 7; g.beginPath(); g.arc(w / 2, h / 2, 20, 0, 7); g.stroke();
  g.lineWidth = 3; for (let n = 0; n < 5; n++) { const a = n * 1.2566; g.beginPath(); g.moveTo(w / 2, h / 2); g.lineTo(w / 2 + Math.cos(a) * 19, h / 2 + Math.sin(a) * 19); g.stroke(); }
}) });
clothMat.onBeforeCompile = (sh) => {
  sh.uniforms.time = time;
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float time;')
    .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
      float phase = instanceMatrix[3].x * 0.7 + instanceMatrix[3].z, w = position.x * 2.6 - time * 7.0 + phase + position.y * 0.5, k = position.x / 2.7;
      objectNormal = normalize(vec3(-cos(w) * 0.62 * k, 0.0, 1.0));`)
    .replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed.z += sin(w) * 0.24 * k; transformed.x -= 0.18 * k; transformed.y -= 0.16 * k * k;');
};
const FLAGS = [0xef476f, 0xffc93c, 0x06b6a4, 0x3a86ff, 0x8338ec, 0xfb5607];
// spots: [x, y, z]
function flags(spots, add) {
  const poles = new THREE.InstancedMesh(POLE, steel(), spots.length), cloth = new THREE.InstancedMesh(CLOTH, clothMat, spots.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion().setFromAxisAngle(v3(0, 1, 0), -0.5), one = v3(1, 1, 1);
  spots.forEach(([x, y, z], i) => {
    poles.setMatrixAt(i, m4.makeTranslation(x, y, z));
    cloth.setMatrixAt(i, m4.compose(v3(x, y + 7.1, z), q, one)); cloth.setColorAt(i, col(FLAGS[i % FLAGS.length]));
  });
  poles.castShadow = true;
  for (const m of [poles, cloth]) { m.frustumCulled = false; add(m); }
}

/* ---------- Tents ---------- */
// a square marquee with a swept pointed roof in two colours
function tent(c1, c2) {
  const roof = new THREE.LatheGeometry([[3.7, 2.7], [3.7, 3.05], [2.2, 3.7], [1.1, 4.7], [0.35, 5.9], [0, 6.3]].map(([r, y]) => new THREE.Vector2(r, y)), 16);
  // sixteen steps round pulled out into a square
  const p = roof.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z), k = r ? r / Math.max(Math.abs(x), Math.abs(z)) : 1, s = 1 + (k - 1) * Math.min(1, r / 3.7); p.setX(i, x * s * 0.88); p.setZ(i, z * s * 0.88); }
  const g = roof.toNonIndexed(), n = g.attributes.position.count, colr = new Float32Array(n * 3), a = col(c1), b = col(c2);
  for (let i = 0; i < n; i += 3) {
    const u = (g.attributes.uv.getX(i) + g.attributes.uv.getX(i + 1) + g.attributes.uv.getX(i + 2)) / 3, c = Math.floor(u * 16) % 2 ? a : b;
    for (let k = 0; k < 3; k++) colr.set([c.r, c.g, c.b], (i + k) * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colr, 3));
  g.computeVertexNormals();
  const posts = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]) => dye(new THREE.CylinderGeometry(0.09, 0.09, 2.8, 8).translate(x * 3.1, 1.4, z * 3.1), 0xe8eaee));
  // a counter with crates, and a back wall
  return join(g, posts, dye(box(4.6, 1.05, 0.9, 0, 0.52, 1.9), c1), dye(box(4.8, 0.1, 1.1, 0, 1.1, 1.9), 0xf4f1ea), dye(box(6.2, 2.7, 0.08, 0, 1.35, -3.05), c2),
    dye(box(1, 0.8, 0.9, -1.6, 0.4, -2.2), 0xb98a52), dye(box(0.9, 0.7, 0.8, -0.4, 0.35, -2.3), 0xa87a45));
}

/* ---------- Hot-air balloons ---------- */
const floating = [];
function balloon(c1, c2, c3) {
  const pts = [];
  for (let n = 0; n <= 16; n++) { const t = n / 16, a = t * Math.PI; pts.push(new THREE.Vector2(Math.max(0.0, Math.sin(a) * 9 * (t < 0.5 ? 0.55 + 0.45 * Math.sin(t * Math.PI) : 1)) + (n === 0 ? 1.5 : 0), 10 - Math.cos(a) * 11)); }
  const e = new THREE.LatheGeometry(pts, 32).toNonIndexed(), n = e.attributes.position.count, colr = new Float32Array(n * 3), cs = [col(c1), col(c2), col(c3)];
  for (let i = 0; i < n; i += 3) {
    let u = 0, v = 0;
    for (let k = 0; k < 3; k++) { u += e.attributes.uv.getX(i + k) / 3; v += e.attributes.uv.getY(i + k) / 3; }
    const c = v > 0.5 && v < 0.63 ? cs[2] : cs[Math.floor(u * 16) % 2];
    for (let k = 0; k < 3; k++) colr.set([c.r, c.g, c.b], (i + k) * 3);
  }
  e.setAttribute('color', new THREE.BufferAttribute(colr, 3));
  const ropes = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]) => dye(strut(v3(x * 0.9, -3.4, z * 0.9), v3(x * 1.05, -0.8, z * 1.05), 0.05, 4), 0x4a3a2a));
  return mesh(join(e, ropes, dye(box(2.1, 1.5, 2.1, 0, -4.1, 0), 0x9a6a3a), dye(box(2.3, 0.22, 2.3, 0, -3.35, 0), 0x6b4526)), painted());
}

/* ---------- Everything in its place ---------- */
// place(i, lat): a point beside the road [x, z, heading]; free(x, z, r): nothing else within r metres;
// clear(x, z, r): keep trees and grass away from there; frame(i, lat): a group standing there;
// glows: points that shine in the evening
function buildVenue({ N, W, LIM, place, free, clear, frame, add, middle, glows, kind }) {
  const moon = kind === 'moon';
  frame(0, 0).add(gantry(W + 2.4));
  const seated = [], visitors = [], poles = [];
  const spin = new THREE.Matrix4();
  let side = 0;
  for (const s of [1, -1]) {
    const [x, z] = place(N - 40, s * (LIM + 9));
    if (side || !free(x, z, 8)) continue;
    side = s;
    clear(x, z, 25);
    const g = frame(N - 40, s * (LIM + 3)), stand = grandstand();
    // on the right-hand side of the road it is simply turned round
    if (s < 0) stand.rotation.y = Math.PI;
    g.add(stand);
    const h = place(N - 40, 0)[2] + (s < 0 ? Math.PI : 0);
    spin.makeRotationY(h).setPosition(g.position);
    for (const a of audience(170)) { const p = v3(a[0], a[1], a[2]).applyMatrix4(spin); seated.push([p.x, p.y, p.z, a[3] + h]); }
    for (let n = 0; n < 4; n++) { const p = v3(ROWS * DEEP + 0.7, 9.6, (n / 3 - 0.5) * (LEN - 4)).applyMatrix4(spin); poles.push([p.x, p.y, p.z]); }
    for (let n = 0; n < 7; n++) { const p = v3(-1.6, 11, (n / 6 - 0.5) * (LEN - 2)).applyMatrix4(spin); glows.push([p.x, p.y, p.z]); }
  }
  // tents and their visitors on the other side of the start
  const colours = [[0xe0344c, 0xf4f1ea], [0x2f6fe0, 0xf4f1ea], [0xffc02e, 0xf4f1ea], [0x0ab09e, 0xf4f1ea], [0xf7662a, 0xf4f1ea]];
  for (let n = 0; n < 5; n++) {
    const i = (N - 34 + n * 7) % N, s = side ? -side : 1, [x, z, h] = place(i, s * (LIM + 9.5));
    if (!free(x, z, 5)) continue;
    clear(x, z, 8);
    const t = mesh(tent(...colours[n]), painted()), face = h - s * Math.PI / 2;
    t.position.set(x, 0, z); t.rotation.y = face; add(t);
    const f = [Math.sin(face), Math.cos(face)];
    for (let k = 0; k < 4; k++) { const d = rnd(4, 6.4), w = rnd(-3.6, 3.6); visitors.push([x + f[0] * d + f[1] * w, 0, z + f[1] * d - f[0] * w, face + rnd(-0.6, 0.6)]); }
  }
  // flags along the start straight and little groups of fans behind the fence all round the circuit
  for (let i = -56; i <= 64; i += 12) for (const s of [-1, 1]) { const [x, z] = place((i + N) % N, s * (LIM + 2.2)); if (free(x, z, 1.5)) poles.push([x, 0, z]); }
  for (let n = 1; n < 12; n++) {
    const i = Math.round((n / 12) * N), s = n % 2 ? 1 : -1, [x, z, h] = place(i, s * (LIM + 3.4));
    if (!free(x, z, 2)) continue;
    clear(x, z, 6);
    const fans = [];
    for (let k = 0; k < 7; k++) { const [px, pz] = place((i + k - 3 + N) % N, s * (LIM + rnd(2, 4.6))); fans.push([px, 0, pz, h - s * Math.PI / 2 + rnd(-0.4, 0.4)]); }
    add(crowd(fans, moon));
    const [fx, fz] = place((i + 5) % N, s * (LIM + 3)); if (free(fx, fz, 1.5)) poles.push([fx, 0, fz]);
  }
  for (const c of [seated, visitors]) if (c.length) add(crowd(c, moon));
  flags(poles, add);
  // balloons drifting over the middle of the circuit
  [[-70, 46, 20, 0xef476f, 0xffc93c, 0xf4f1ea], [85, 62, -45, 0x3a86ff, 0xf4f1ea, 0xffc93c], [10, 78, 95, 0x06b6a4, 0xffe08a, 0xef476f], [-150, 70, -80, 0x8338ec, 0xff9ec0, 0xf4f1ea]].forEach(([x, y, z, ...c], n) => {
    const b = moon ? saucer(c[0]) : balloon(...c); b.castShadow = false;
    add(b); floating.push({ b, x: middle[0] + x, y: moon ? y * 0.55 : y, z: middle[1] + z, p: n * 1.7, fast: moon ? 7 : 1 });
  });
}
function updateVenue(dt) {
  time.value += dt;
  const t = time.value;
  for (const { b, x, y, z, p, fast } of floating) {
    b.position.set(x + Math.sin(t * 0.05 * fast + p) * 22, y + Math.sin(t * 0.21 + p) * 3, z + Math.cos(t * 0.04 * fast + p) * 22);
    b.rotation.y = t * 0.05 * fast * fast * 0.5 + p; b.rotation.z = Math.sin(t * 0.3 * fast + p) * 0.02 * fast;
  }
}

export { buildVenue, updateVenue };
