import * as THREE from 'three';
import { col, rnd } from './util.js';
import { scene, canvasTex, std, mesh, setSkyTheme, updateSky } from './render.js';
import { groundMaterial, roadMaterial, vergeMaterial, curbMaterial, fenceMaterial, dirtMaterial, strawMaterial, iceMaterial, driftMaterial } from './surfaces.js';
import { plantAll, mountains, standingGrass, updateNature } from './nature.js';

/* ================= Tracks ================= */
const N = 900, W = 15, LIM = W + 13, LAPS = 3;
// half width of the dirt shortcut
const CUT_W = 7;

// Surfaces a kart can be on: how fast it may go, how well it grips and what it kicks up
const SURF = {
  road: { speed: 1, grip: 1, rumble: 0, dust: null },
  off: { speed: 0.48, grip: 0.5, rumble: 1, dust: [0.32, 0.27, 0.16] },
  dirt: { speed: 0.58, grip: 0.75, rumble: 0.5, dust: [0.45, 0.33, 0.2] },
  ice: { speed: 1, grip: 0.3, rumble: 0, dust: [0.75, 0.9, 1] },
  sand: { speed: 0.72, grip: 0.8, rumble: 0.6, dust: [0.85, 0.66, 0.4] },
};

// ctrl: the circuit's control points; cut: a dirt shortcut from road index a to b; ramps: jumps on the road (index and the half width they cover); zones: ice or sand patches
// theme: sky from the top down to the horizon, the light, `bounce` the colour of the light coming back up from the
// ground, `clouds` more or fewer of them, `scenery` the kind of nature (nature.js, surfaces.js)
const TRACKS = [
  {
    id: 'sunny', name: 'Slunečný okruh', in: 'na Slunečném okruhu',
    ctrl: [[0, 0], [150, 0], [230, 40], [252, 130], [200, 202], [110, 192], [62, 132], [0, 160], [-80, 222], [-172, 192], [-204, 100], [-152, 28], [-80, -10]],
    cut: { a: 385, b: 520 },
    ramps: [{ i: 772, half: 7 }],
    zones: [],
    theme: {
      sky: [0x2f78cf, 0x7db8ec, 0xc9dfee], fog: [180, 2100], hemi: [0xe4f0ff, 0x5d7f3c, 0.4], sun: [0xfff0d8, 1.7],
      bounce: 0x4f6b32, clouds: 0, scenery: 'meadow', swatch: ['#5cb84a', '#9fd6fb'],
    },
  },
  {
    id: 'snow', name: 'Zasněžené údolí', in: 'v Zasněženém údolí',
    ctrl: [[0, 0], [140, 0], [210, -40], [270, 10], [260, 110], [190, 150], [120, 130], [70, 180], [70, 250], [-10, 290], [-110, 260], [-165, 185], [-120, 110], [-150, 40], [-80, -10]],
    cut: { a: 745, b: 868 },
    ramps: [{ i: 600, half: 7 }],
    zones: [{ a: 175, b: 235, lat: [-W, W], s: 'ice' }, { a: 505, b: 560, lat: [-W, W], s: 'ice' }, { a: 30, b: 60, lat: [0, W], s: 'ice' }],
    theme: {
      sky: [0x3f7cc4, 0x9cc4e8, 0xdce8f2], fog: [160, 1900], hemi: [0xe6f1ff, 0x9aa9bf, 0.3], sun: [0xfff0dc, 1.2],
      bounce: 0x8c9db5, clouds: 0.04, scenery: 'snow', swatch: ['#eef4fa', '#6f9fd8'],
    },
  },
  {
    id: 'desert', name: 'Pouštní kaňon', in: 'v Pouštním kaňonu',
    ctrl: [[0, 0], [170, 0], [240, -60], [320, -20], [330, 80], [260, 130], [180, 110], [130, 170], [40, 230], [-60, 200], [-60, 120], [-140, 90], [-190, 20], [-120, -20]],
    cut: { a: 235, b: 390 },
    ramps: [{ i: 478, half: 7 }],
    zones: [{ a: 200, b: 226, lat: [1, W], s: 'sand' }, { a: 555, b: 585, lat: [-W, -1], s: 'sand' }, { a: 700, b: 728, lat: [1, W], s: 'sand' }, { a: 90, b: 112, lat: [-W, -2], s: 'sand' }],
    theme: {
      sky: [0x2c6fc0, 0x82b8e2, 0xeadbc3], fog: [260, 2400], hemi: [0xfff1d9, 0xb07a45, 0.35], sun: [0xffe8c8, 1.7],
      bounce: 0x8f6238, clouds: -0.09, scenery: 'desert', swatch: ['#e6c48a', '#c8693a'],
    },
  },
];

// The current circuit. The arrays are filled in place and the numbers are live bindings, so every
// module that imports them sees the track that is loaded right now.
const P = [], T = [], S = [];
let TL = 0, SEG = 0, track = TRACKS[0];
// the shortcut's centre line (world points), and the jumps as world-space wedges
const cutPts = [];
const ramps = [];
const headingAt = (i) => Math.atan2(T[i].x, T[i].z);

function nearestFull(x, z, step = 1) {
  let best = 0, bd = Infinity;
  for (let i = 0; i < N; i += step) { const dx = P[i].x - x, dz = P[i].z - z, d = dx * dx + dz * dz; if (d < bd) { bd = d; best = i; } }
  return { i: best, d: Math.sqrt(bd) };
}
function nearest(x, z, hint) {
  let best = hint, bd = Infinity, edge = false;
  for (let o = -28; o <= 28; o++) {
    const i = (hint + o + N) % N, dx = P[i].x - x, dz = P[i].z - z, d = dx * dx + dz * dz;
    if (d < bd) { bd = d; best = i; edge = Math.abs(o) === 28; }
  }
  return edge ? nearestFull(x, z).i : best;
}
const circDist = (a, b) => { const d = Math.abs(a - b) % N; return Math.min(d, N - d); };
const inRange = (i, a, b) => (a <= b ? i >= a && i <= b : i >= a || i <= b);

// Where a point is relative to the shortcut: distance from its centre line and the direction away from it
function cutAt(x, z) {
  if (!cutPts.length) return null;
  let best = null;
  for (let n = 0; n < cutPts.length - 1; n++) {
    const a = cutPts[n], b = cutPts[n + 1], ex = b.x - a.x, ez = b.z - a.z, l2 = ex * ex + ez * ez;
    const t = ((x - a.x) * ex + (z - a.z) * ez) / l2;
    if ((t < 0 && n > 0) || (t > 1 && n < cutPts.length - 2)) continue;
    const u = Math.min(1, Math.max(0, t)), px = a.x + ex * u, pz = a.z + ez * u, d = Math.hypot(x - px, z - pz);
    if (t < -0.02 || t > 1.02) continue;
    if (!best || d < best.d) best = { d, nx: (x - px) / (d || 1), nz: (z - pz) / (d || 1), n, t: u };
  }
  return best;
}
// Height of a jump's surface under a point (0 when there is none)
function rampLift(x, z) {
  for (const r of ramps) {
    const dx = x - r.x, dz = z - r.z, u = dx * r.fx + dz * r.fz, v = dx * r.fz - dz * r.fx;
    if (u >= 0 && u <= r.len && Math.abs(v) <= r.half) return (r.h * u) / r.len;
  }
  return 0;
}
// What a kart is driving on
function surfaceAt(idx, lat, x, z) {
  if (Math.abs(lat) > W + 1.2) { const c = cutAt(x, z); return c && c.d < CUT_W + 0.5 ? SURF.dirt : SURF.off; }
  for (const zn of track.zones) if (inRange(idx, zn.a, zn.b) && lat >= zn.lat[0] && lat <= zn.lat[1]) return SURF[zn.s];
  return SURF.road;
}

/* ---------- Building ---------- */
let root = null;
const built = new Map();
const add = (o) => { root.add(o); return o; };

function ribbonFrom(pts, sides, inner, outer, y, vScale, mat, closed) {
  const pos = [], uv = [], idx = [], n = pts.length, count = closed ? n + 1 : n;
  let d = 0;
  for (let i = 0; i < count; i++) {
    const k = i % n, p = pts[k], s = sides[k];
    if (i > 0) d += p.distanceTo(pts[(i - 1) % n]);
    pos.push(p.x + s.x * inner, y, p.z + s.z * inner, p.x + s.x * outer, y, p.z + s.z * outer);
    uv.push(0, d / vScale, 1, d / vScale);
    if (i < count - 1) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat);
  m.receiveShadow = true;
  return add(m);
}
const ribbon = (inner, outer, y, vScale, mat) => ribbonFrom(P, S, inner, outer, y, vScale, mat, true);
// a stretch of road between two indices
function patch(a, b, inner, outer, y, vScale, mat) {
  const pts = [], sides = [];
  for (let i = a; ; i = (i + 1) % N) { pts.push(P[i]); sides.push(S[i]); if (i === b) break; }
  return ribbonFrom(pts, sides, inner, outer, y, vScale, mat, false);
}

const checkTex = canvasTex(160, 32, (g) => { for (let x = 0; x < 20; x++) for (let y = 0; y < 4; y++) { g.fillStyle = (x + y) % 2 ? '#111' : '#fff'; g.fillRect(x * 8, y * 8, 8, 8); } });
checkTex.magFilter = THREE.NearestFilter;
const bannerTex = canvasTex(1024, 128, (c, w, h) => {
  c.fillStyle = '#14213d'; c.fillRect(0, 0, w, h);
  c.fillStyle = '#ffc93c'; c.font = '72px Bungee, Impact, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText('DIVOKÁ KOLA', w / 2, h / 2 + 4);
  c.fillStyle = '#ef476f'; c.fillRect(0, 0, w, 8); c.fillRect(0, h - 8, w, 8);
}, false, true);
// yellow and black chevrons on the jumps
const rampTex = canvasTex(128, 128, (g, w, h) => {
  g.fillStyle = '#ffc93c'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#14213d';
  for (let n = -1; n < 3; n++) { g.beginPath(); const y = n * 48 + 20; g.moveTo(0, y + 30); g.lineTo(w / 2, y); g.lineTo(w, y + 30); g.lineTo(w, y + 52); g.lineTo(w / 2, y + 22); g.lineTo(0, y + 52); g.fill(); }
}, true);
const signTex = canvasTex(256, 96, (g, w, h) => {
  g.fillStyle = '#c98b4c'; g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(120,76,40,0.5)'; for (let y = 10; y < h; y += 18) g.fillRect(0, y, w, 3);
  g.fillStyle = '#fff8e6'; g.font = '44px Bungee, Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('ZKRATKA', w / 2, h / 2 + 3);
}, false, true);

// an arrow pointing up the texture, laid flat on the road with its tip towards local +z
const arrowTex = canvasTex(128, 256, (g, w, h) => {
  g.beginPath();
  g.moveTo(w / 2, 8); g.lineTo(w - 8, h * 0.42); g.lineTo(w * 0.7, h * 0.42); g.lineTo(w * 0.7, h - 8);
  g.lineTo(w * 0.3, h - 8); g.lineTo(w * 0.3, h * 0.42); g.lineTo(8, h * 0.42); g.closePath();
  g.fillStyle = '#ffc93c'; g.fill();
  g.lineWidth = 7; g.lineJoin = 'round'; g.strokeStyle = '#14213d'; g.stroke();
});
const arrowMat = new THREE.MeshStandardMaterial({ map: arrowTex, roughness: 0.6, alphaTest: 0.5 });
const ARROW_GEO = new THREE.PlaneGeometry(6.5, 13).rotateX(-Math.PI / 2).rotateY(Math.PI);
// the roadside board before a shortcut: a dark arrow on yellow, pointing left or right
const boardTex = (dir) => canvasTex(256, 128, (g, w, h) => {
  g.fillStyle = '#ffc93c'; g.fillRect(0, 0, w, h);
  g.lineWidth = 10; g.strokeStyle = '#14213d'; g.strokeRect(5, 5, w - 10, h - 10);
  g.save(); g.translate(w / 2, h / 2); g.scale(dir, 1);
  g.beginPath(); g.moveTo(95, 0); g.lineTo(25, -48); g.lineTo(25, -20); g.lineTo(-95, -20); g.lineTo(-95, 20); g.lineTo(25, 20); g.lineTo(25, 48); g.closePath();
  g.fillStyle = '#14213d'; g.fill();
  g.restore();
});
const boardTexL = boardTex(-1), boardTexR = boardTex(1);

function trackFrame(i, lat = 0) {
  const g = new THREE.Group();
  g.position.set(P[i].x + S[i].x * lat, 0, P[i].z + S[i].z * lat);
  g.rotation.y = headingAt(i);
  return add(g);
}
const nearCut = (x, z, r) => { const c = cutAt(x, z); return c && c.d < r; };

// Tyre-wall fence where it does not cross another part of the circuit, with a gap for the shortcut
function fence(side, mat) {
  const pos = [], uv = [], idx = [];
  let d = 0, lastOk = false, count = 0, px = 0, pz = 0;
  const off = side * (LIM + 0.8);
  for (let i = 0; i <= N; i++) {
    const k = i % N, x = P[k].x + S[k].x * off, z = P[k].z + S[k].z * off;
    const nf = nearestFull(x, z, 2);
    const ok = circDist(nf.i, k) < 40 && nf.d > LIM - 1 && !nearCut(x, z, CUT_W + 1.5);
    if (ok) {
      if (lastOk) d += Math.hypot(x - px, z - pz);
      pos.push(x, 0, z, x, 1.2, z);
      uv.push(d / 3, 0, d / 3, 1);
      if (lastOk) { const v = count * 2; idx.push(v - 2, v, v - 1, v - 1, v, v + 1); }
      count++; px = x; pz = z;
    }
    lastOk = ok;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat);
  m.castShadow = true; m.receiveShadow = true;
  add(m);
}

function buildShortcut() {
  // leaves and rejoins the road in the direction of travel, so there is no sharp turn at either end
  const kind = track.theme.scenery, { a, b } = track.cut, A = P[a], B = P[b], L = A.distanceTo(B) * 0.25;
  const curve = new THREE.CubicBezierCurve3(A, A.clone().addScaledVector(T[a], L), B.clone().addScaledVector(T[b], -L), B);
  const len = curve.getLength(), n = Math.max(8, Math.round(len / 3));
  cutPts.push(...curve.getSpacedPoints(n));
  const sides = cutPts.map((p, k) => {
    const q = cutPts[Math.min(k + 1, n)], o = cutPts[Math.max(k - 1, 0)], t = q.clone().sub(o).normalize();
    return new THREE.Vector3(t.z, 0, -t.x);
  });
  // above the ground but under the verge and the road, so where they overlap at the ends the road stays on
  // top. Only the height decides: a polygon offset made the ground win at a flat view, and the dirt then
  // popped up in pieces while driving along it
  ribbonFrom(cutPts, sides, -CUT_W, CUT_W, 0.012, 14, dirtMaterial(kind), false);
  // hay bales along both edges, off the road
  const bale = new THREE.CylinderGeometry(0.8, 0.8, 1.6, 24).rotateZ(Math.PI / 2), baleM = strawMaterial();
  for (let k = 0; k <= n; k += 2) {
    const p = cutPts[k], s = sides[k];
    for (const sd of [-1, 1]) {
      const x = p.x + s.x * sd * (CUT_W + 1.6), z = p.z + s.z * sd * (CUT_W + 1.6);
      if (nearestFull(x, z, 2).d < LIM + 1.5) continue;
      const m = mesh(bale, baleM);
      m.position.set(x, 0.8, z); m.rotation.y = Math.atan2(s.x, s.z);
      add(m);
    }
  }
  // a wooden arrow sign at the entrance, on the side the shortcut leaves the road
  let k0 = 0;
  while (k0 < n && nearestFull(cutPts[k0].x, cutPts[k0].z, 2).d < LIM + 2) k0++;
  const e = cutPts[Math.max(0, k0 - 4)], dir = cutPts[k0 + 2].clone().sub(e).normalize();
  const side = new THREE.Vector3(dir.z, 0, -dir.x);
  const sign = new THREE.Group();
  sign.position.set(e.x + side.x * (CUT_W + 3), 0, e.z + side.z * (CUT_W + 3));
  sign.rotation.y = Math.atan2(-dir.x, -dir.z);
  const post = mesh(new THREE.BoxGeometry(0.35, 3.4, 0.35), std(0x7a5234)); post.position.y = 1.7; sign.add(post);
  const sm = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.8 }), brown = std(0xa0703f);
  const board = mesh(new THREE.BoxGeometry(4.2, 1.5, 0.2), [brown, brown, brown, brown, sm, sm]); board.position.set(0, 3.2, 0.2); sign.add(board);
  add(sign);
  // big yellow arrows painted on the road before the entrance, stepping over to the side the shortcut
  // leaves on and pointing into it, so it is seen well in advance
  const ex = cutPts[k0], ie = nearestFull(ex.x, ex.z).i;
  const sd = Math.sign((ex.x - P[ie].x) * S[ie].x + (ex.z - P[ie].z) * S[ie].z) || 1;
  for (const [back, lat, turn] of [[46, 1.5, 0.2], [34, 4.5, 0.35], [22, 7.5, 0.5], [10, 10.5, 0.65]]) {
    const i = (ie - back + N) % N, g = trackFrame(i, sd * lat);
    const m = mesh(ARROW_GEO, arrowMat);
    m.position.y = 0.05; m.rotation.y = sd * turn; m.castShadow = false;
    g.add(m);
  }
  // and a big yellow board at the roadside before it, facing the drivers, with an arrow pointing into it
  {
    const g = trackFrame((ie - 30 + N) % N, sd * (W + 4));
    const face = new THREE.MeshStandardMaterial({ map: sd > 0 ? boardTexL : boardTexR, roughness: 0.6 }), dark = std(0x14213d);
    const board = mesh(new THREE.BoxGeometry(6, 3, 0.25), [dark, dark, dark, dark, dark, face]);
    board.position.y = 4.4; board.rotation.y = -sd * 0.35;
    g.add(board);
    for (const x of [-2, 2]) { const post = mesh(new THREE.BoxGeometry(0.3, 3.2, 0.3), dark); post.position.set(x, 1.6, 0.2); post.rotation.y = board.rotation.y; g.add(post); }
  }
  // a jump in the middle of the shortcut
  const mk = Math.round(n * 0.5), p = cutPts[mk], t = cutPts[mk + 1].clone().sub(cutPts[mk - 1]).normalize();
  addRamp(p.x - t.x * 3.5, p.z - t.z * 3.5, t.x, t.z, CUT_W - 1);
}

function addRamp(x, z, fx, fz, half) {
  const r = { x, z, fx, fz, len: 7, half, h: 1.5 };
  ramps.push(r);
  // a wedge: flat underneath, rising towards +z
  const shape = new THREE.Shape();
  shape.moveTo(0, 0); shape.lineTo(r.len, 0); shape.lineTo(r.len, r.h); shape.lineTo(0, 0.02);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: half * 2, bevelEnabled: false });
  geo.translate(0, 0, -half); geo.rotateY(-Math.PI / 2);
  // after rotating, x of the shape runs along +z and the extrusion along x
  // the extruded faces (slope, back and underside) get the chevrons, the two triangular ends stay plain
  const side = std(0x14213d, { roughness: 0.6 });
  const top = new THREE.MeshStandardMaterial({ map: rampTex, roughness: 0.6 });
  rampTex.repeat.set(0.25, 0.14);
  const m = mesh(geo, [side, top]);
  m.position.set(x, 0.02, z);
  m.rotation.y = Math.atan2(fx, fz);
  add(m);
}

// Standing grass everywhere but on the road with its verges, on the shortcut and under the grandstand
function plantGrass(kind, bb) {
  const S = 1024, x0 = bb.minX - 60, z0 = bb.minZ - 60, w = bb.maxX - bb.minX + 120, h = bb.maxZ - bb.minZ + 120;
  const mask = canvasTex(S, S, (g) => {
    g.fillStyle = '#fff'; g.fillRect(0, 0, S, S);
    g.scale(S / w, S / h); g.translate(-x0, -z0);
    g.lineJoin = 'round';
    const line = (pts, width, closed) => { g.beginPath(); for (const p of pts) g.lineTo(p.x, p.z); if (closed) g.closePath(); g.lineWidth = width; g.stroke(); };
    line(P, (W + 5.4) * 2, true);
    if (cutPts.length) line(cutPts, (CUT_W + 0.6) * 2, false);
    if (standPos) { g.beginPath(); g.arc(standPos.x, standPos.z, 19, 0, 7); g.fillStyle = '#000'; g.fill(); }
  });
  mask.flipY = false; mask.generateMipmaps = false; mask.minFilter = THREE.LinearFilter;
  standingGrass(kind, mask, new THREE.Vector4(x0, z0, w, h), add);
}

function buildScenery(th) {
  const bb = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
  for (const p of P) { bb.minX = Math.min(bb.minX, p.x); bb.maxX = Math.max(bb.maxX, p.x); bb.minZ = Math.min(bb.minZ, p.z); bb.maxZ = Math.max(bb.maxZ, p.z); }
  const free = (x, z, r) => nearestFull(x, z, 3).d > LIM + r && !nearCut(x, z, CUT_W + r) && !(standPos && Math.hypot(x - standPos.x, z - standPos.z) < 30);
  const spots = [];
  let guard = 0;
  while (spots.length < 520 && guard++ < 20000) {
    const x = rnd(bb.minX - 160, bb.maxX + 160), z = rnd(bb.minZ - 160, bb.maxZ + 160);
    if (free(x, z, 5)) spots.push([x, z, rnd(0.75, 1.5), Math.random()]);
  }
  plantAll(th.scenery, spots, add);
  const cx = (bb.minX + bb.maxX) / 2, cz = (bb.minZ + bb.maxZ) / 2;
  mountains(th.scenery, cx, cz, Math.hypot(bb.maxX - cx, bb.maxZ - cz) + 175, add);
  plantGrass(th.scenery, bb);
  if (th.scenery !== 'snow') return;
  // snowmen watching the race
  for (let n = 0; n < 16; n++) {
    const i = Math.floor((n / 16) * N + 20), sd = n % 2 ? 1 : -1, lat = sd * (LIM + rnd(6, 14));
    const x = P[i].x + S[i].x * lat, z = P[i].z + S[i].z * lat;
    if (!free(x, z, 3)) continue;
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = headingAt(i) - sd * Math.PI / 2 + rnd(-0.3, 0.3);
    const sm = std(0xffffff, { roughness: 0.6 });
    for (const [y, r] of [[1.1, 1.2], [2.7, 0.85], [3.9, 0.6]]) { const b = mesh(new THREE.SphereGeometry(r, 16, 12), sm); b.position.y = y; g.add(b); }
    const nose = mesh(new THREE.ConeGeometry(0.13, 0.7, 8), std(0xf08a24)); nose.rotation.x = Math.PI / 2; nose.position.set(0, 3.9, 0.85); g.add(nose);
    for (const s of [-1, 1]) { const eye = mesh(new THREE.SphereGeometry(0.08, 8, 6), std(0x1b1b22)); eye.position.set(s * 0.22, 4.08, 0.52); g.add(eye); }
    const hat = mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.6, 14), std([0xef476f, 0x3a86ff, 0x8338ec][n % 3])); hat.position.y = 4.6; g.add(hat);
    const brim = mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.08, 14), hat.material); brim.position.y = 4.32; g.add(brim);
    const scarf = mesh(new THREE.TorusGeometry(0.62, 0.14, 8, 18), std([0xffc93c, 0x06b6a4, 0xef476f][n % 3])); scarf.rotation.x = Math.PI / 2; scarf.position.y = 3.4; g.add(scarf);
    add(g);
  }
}

let standPos = null;
function buildTrack(tr) {
  const kind = tr.theme.scenery;
  // in a grid: one huge square is too imprecise in depth and would show through the road under the camera
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(3200, 3200, 40, 40), groundMaterial(kind));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  add(ground);

  const curbM = curbMaterial(kind), fenceM = fenceMaterial(kind);
  ribbon(-W, W, 0.03, 26, roadMaterial(kind));
  ribbon(W, W + 1.6, 0.06, 3.2, curbM);
  ribbon(-W - 1.6, -W, 0.06, 3.2, curbM);
  const vergeMat = vergeMaterial(kind);
  ribbon(W + 1.6, W + 5, 0.02, 3.4, vergeMat);
  ribbon(-W - 5, -W - 1.6, 0.02, 3.4, vergeMat);
  const iceM = kind === 'snow' && iceMaterial(), driftM = kind === 'desert' && driftMaterial();
  for (const zn of tr.zones) {
    // the picture is as long as the patch is wide, so nothing in it is stretched
    const m = patch(zn.a, zn.b, zn.lat[0], zn.lat[1], 0.04, zn.lat[1] - zn.lat[0], zn.s === 'ice' ? iceM : driftM);
    m.renderOrder = 1;
  }
  if (tr.cut) buildShortcut();
  for (const r of tr.ramps) {
    const i = r.i;
    addRamp(P[i].x - T[i].x * 3.5, P[i].z - T[i].z * 3.5, T[i].x, T[i].z, r.half);
  }
  fence(1, fenceM); fence(-1, fenceM);

  // start line and gantry
  {
    const g = trackFrame(0);
    const line = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, 2.4), new THREE.MeshStandardMaterial({ map: checkTex, roughness: 0.8 }));
    line.rotation.x = -Math.PI / 2; line.position.y = 0.05; line.receiveShadow = true;
    g.add(line);
    const post = new THREE.BoxGeometry(0.8, 8, 0.8), postM = std(0x14213d);
    for (const s of [-1, 1]) { const p = mesh(post, postM); p.position.set(s * (W + 2), 4, 0); g.add(p); }
    const bm = new THREE.MeshStandardMaterial({ map: bannerTex, roughness: 0.6 });
    const side = std(0x14213d);
    const banner = mesh(new THREE.BoxGeometry((W + 2) * 2 + 0.8, 2.2, 0.5), [side, side, side, side, bm, bm]);
    banner.position.set(0, 8.2, 0);
    g.add(banner);
  }

  // grandstand with a crowd beside the start straight
  standPos = null;
  {
    const iS = N - 40;
    for (const sd of [1, -1]) {
      const lat = sd * (LIM + 9);
      const x = P[iS].x + S[iS].x * lat, z = P[iS].z + S[iS].z * lat;
      const nf = nearestFull(x, z);
      if (circDist(nf.i, iS) > 30 || nearCut(x, z, CUT_W + 20)) continue;
      standPos = { x, z };
      const g = trackFrame(iS, sd * (LIM + 3));
      const steps = 5, len = 34;
      for (let k = 0; k < steps; k++) {
        const h = (k + 1) * 1.1;
        const b = mesh(new THREE.BoxGeometry(2.2, h, len), std(k % 2 ? 0xdfe6ee : 0xf5f7fa));
        b.position.set(sd * (k * 2.2 + 1.1), h / 2, 0);
        g.add(b);
      }
      const roof = mesh(new THREE.BoxGeometry(13, 0.4, len + 2), std(0xef476f));
      roof.position.set(sd * 5.5, 9.5, 0); roof.rotation.z = -sd * 0.08;
      g.add(roof);
      for (const zz of [-len / 2, 0, len / 2]) { const p = mesh(new THREE.BoxGeometry(0.4, 9.5, 0.4), std(0x14213d)); p.position.set(sd * 10.8, 4.75, zz); g.add(p); }
      const crowdN = 150;
      const crowd = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.28, 0.34, 1.1, 6).translate(0, 0.55, 0), new THREE.MeshStandardMaterial({ roughness: 0.8 }), crowdN);
      const heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.26, 8, 6).translate(0, 1.35, 0), new THREE.MeshStandardMaterial({ roughness: 0.7 }), crowdN);
      const shirts = [0xef476f, 0xffc93c, 0x06b6a4, 0x3a86ff, 0x8338ec, 0xfb5607, 0xffffff];
      const skins = [0xf1c27d, 0xe0ac69, 0xc68642, 0x8d5524, 0xffdbac];
      const m4 = new THREE.Matrix4();
      for (let n = 0; n < crowdN; n++) {
        const k = n % steps;
        m4.makeTranslation(sd * (k * 2.2 + 1.1 + rnd(-0.5, 0.5)), (k + 1) * 1.1, rnd(-len / 2 + 1, len / 2 - 1));
        crowd.setMatrixAt(n, m4); heads.setMatrixAt(n, m4);
        crowd.setColorAt(n, col(shirts[n % shirts.length])); heads.setColorAt(n, col(skins[n % skins.length]));
      }
      crowd.castShadow = heads.castShadow = true;
      g.add(crowd, heads);
      break;
    }
  }
  buildScenery(tr.theme);
}

// Falling snow around the camera in the snowy valley
const SNOW_N = 1400, SNOW_R = 70;
const snowPos = new Float32Array(SNOW_N * 3);
for (let i = 0; i < SNOW_N; i++) { snowPos[i * 3] = rnd(-SNOW_R, SNOW_R); snowPos[i * 3 + 1] = rnd(0, 40); snowPos[i * 3 + 2] = rnd(-SNOW_R, SNOW_R); }
const snowGeo = new THREE.BufferGeometry();
snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
const flakeTex = canvasTex(32, 32, (g) => { const r = g.createRadialGradient(16, 16, 0, 16, 16, 16); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.5, 'rgba(255,255,255,0.8)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 32, 32); });
const snow = new THREE.Points(snowGeo, new THREE.PointsMaterial({ size: 0.35, map: flakeTex, transparent: true, depthWrite: false }));
snow.frustumCulled = false;
snow.visible = false;
scene.add(snow);

function updateScenery(dt, cam) {
  updateSky(dt);
  updateNature(dt, cam);
  if (!snow.visible) return;
  snow.position.set(cam.x, 0, cam.z);
  for (let i = 0; i < SNOW_N; i++) {
    const j = i * 3;
    snowPos[j + 1] -= dt * (2.2 + (i % 5) * 0.4);
    snowPos[j] += Math.sin(snowPos[j + 1] * 0.4 + i) * dt * 0.8;
    if (snowPos[j + 1] < 0) { snowPos[j + 1] += 40; snowPos[j] = rnd(-SNOW_R, SNOW_R); snowPos[j + 2] = rnd(-SNOW_R, SNOW_R); }
  }
  snowGeo.attributes.position.needsUpdate = true;
}

// Switches the whole world to another circuit. Each circuit is built once and then kept, hidden.
function loadTrack(n) {
  track = TRACKS[n];
  const curve = new THREE.CatmullRomCurve3(track.ctrl.map(([x, z]) => new THREE.Vector3(x * 1.35, 0, z * 1.35)), true, 'centripetal');
  P.length = T.length = S.length = 0;
  P.push(...curve.getSpacedPoints(N).slice(0, N));
  TL = curve.getLength(); SEG = TL / N;
  for (let i = 0; i < N; i++) {
    const t = new THREE.Vector3().subVectors(P[(i + 1) % N], P[(i - 1 + N) % N]).normalize();
    T.push(t);
    S.push(new THREE.Vector3(t.z, 0, -t.x));
  }
  for (const g of built.values()) g.root.visible = false;
  let b = built.get(track.id);
  cutPts.length = ramps.length = 0;
  if (!b) {
    root = new THREE.Group();
    scene.add(root);
    buildTrack(track);
    b = { root, cutPts: cutPts.slice(), ramps: ramps.slice(), standPos };
    built.set(track.id, b);
  } else {
    cutPts.push(...b.cutPts); ramps.push(...b.ramps);
    standPos = b.standPos;
  }
  b.root.visible = true;
  snow.visible = track.theme.scenery === 'snow';
  setSkyTheme(track.theme);
  return track;
}
const currentTrack = () => track;

export {
  N, W, LIM, LAPS, CUT_W, P, T, S, TL, SEG, TRACKS, SURF, cutPts, ramps,
  headingAt, nearest, nearestFull, circDist, cutAt, rampLift, surfaceAt, loadTrack, currentTrack, updateScenery,
};
