import * as THREE from 'three';
import { rnd } from './util.js';
import { scene, canvasTex, std, mesh, setSkyTheme, updateSky } from './render.js';
import { groundMaterial, roadMaterial, vergeMaterial, curbMaterial, fenceMaterial, dirtMaterial, strawMaterial, iceMaterial, driftMaterial, puddleMaterial, dustMaterial, padMaterial, cobbleMaterial } from './surfaces.js';
import { plantAll, mountains, standingGrass, updateNature } from './nature.js';
import { buildVenue, updateVenue } from './venue.js';
import { populate, updateLife, addMover } from './life.js';
import { buildLamps } from './lamps.js';
import { makeCoast, LAWN, buildGround, buildSea, plantIsland, buildIsland } from './island.js';
import { buildMoon } from './moon.js';
import { buildCity } from './city.js';

/* ================= Tracks ================= */
const N = 900, W = 15, LIM = W + 13, LAPS = 3;
// half width of the dirt shortcut
const CUT_W = 7;

// Surfaces a kart can be on: how fast it may go and how well it grips (what it kicks up is in wheels.js)
const SURF = {
  road: { speed: 1, grip: 1, rumble: 0 },
  off: { speed: 0.48, grip: 0.5, rumble: 1 },
  dirt: { speed: 0.58, grip: 0.75, rumble: 0.5 },
  ice: { speed: 1, grip: 0.3, rumble: 0 },
  sand: { speed: 0.72, grip: 0.8, rumble: 0.6 },
  water: { speed: 0.82, grip: 0.8, rumble: 0.35 },
  dust: { speed: 0.76, grip: 0.75, rumble: 0.5 },
  cobbles: { speed: 0.92, grip: 0.85, rumble: 0.35 },
  // a turbo pad: how many seconds of turbo it gives
  boost: { speed: 1, grip: 1, rumble: 0, boost: 0.7 },
};

// ctrl: the circuit's control points; cut: a dirt shortcut from road index a to b; ramps: jumps on the road (index and the half width they cover); zones: patches of another surface; gravity: how fast a jump comes down, 24 if not given
// theme: sky from the top down to the horizon, the light, `bounce` the colour of the light coming back up from the
// ground, `evening` what is different in the evening, `clouds` more or fewer of them, `scenery` the kind of nature (nature.js, surfaces.js), `lamps` the kind of lamps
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
      evening: {
        sky: [0x3a64ac, 0xf0a878, 0xffd6a0], hemi: [0xffe6d0, 0x6a7440, 0.45], sun: [0xffb56e, 1.75], sunAt: [90, 48, 100], bounce: 0x5f5a34,
        glow: 0xff9a4a, halo: 3, cloudy: [0xffd2a8, 0xb486a0], air: [1, 0.88, 0.76],
      },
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
      // a clear polar evening: the moon, stars and the northern lights
      evening: {
        sky: [0x14265e, 0x3f5ca6, 0xb59ac6], hemi: [0xa9bcff, 0x5f70a0, 0.5], sun: [0xc4d2ff, 0.75], sunAt: [90, 95, -80], bounce: 0x53649a,
        glow: 0x9db4ff, halo: 1.5, cloudy: [0x9aa4d6, 0x4a5a96], clouds: -0.1, night: 1, air: [0.62, 0.7, 0.95],
      },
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
      evening: {
        sky: [0x47509c, 0xee8468, 0xffbe7e], hemi: [0xffd8c0, 0x9a5c3c, 0.42], sun: [0xffa062, 1.7], sunAt: [80, 44, -110], bounce: 0x85502e,
        glow: 0xff7a3a, halo: 3, cloudy: [0xffb890, 0xa06a8c], clouds: 0.02, air: [1, 0.82, 0.68],
      },
    },
  },
  {
    id: 'island', name: 'Palmový ostrov', in: 'na Palmovém ostrově',
    ctrl: [[0, 0], [170, 0], [262, 26], [310, 104], [282, 190], [204, 214], [150, 172], [106, 118], [40, 120], [6, 178], [-44, 224], [-104, 206], [-112, 144], [-160, 112], [-184, 46], [-140, -6], [-70, -4]],
    cut: { a: 364, b: 592 },
    ramps: [{ i: 742, half: 7 }],
    zones: [{ a: 196, b: 216, lat: [-W, 2], s: 'water' }, { a: 288, b: 306, lat: [-2, W], s: 'water' }, { a: 462, b: 482, lat: [-W, W], s: 'water' }, { a: 690, b: 706, lat: [-W, 0], s: 'water' }],
    theme: {
      sky: [0x1f74cc, 0x6fc0ee, 0xcdeaf2], fog: [220, 2500], hemi: [0xe8f6ff, 0xc9b58a, 0.38], sun: [0xfff3dc, 1.7],
      bounce: 0x9c8a62, clouds: -0.02, scenery: 'island', lamps: 'torch', swatch: ['#f2dca6', '#2fc0cf'],
      evening: {
        sky: [0x46489c, 0xf27d92, 0xffc08a], hemi: [0xffd6d8, 0xa27a5c, 0.45], sun: [0xff9c66, 1.7], sunAt: [110, 42, -70], bounce: 0x7d5c48,
        glow: 0xff7a4a, halo: 3, cloudy: [0xffb0a0, 0x9a6ca0], clouds: 0.03, air: [1, 0.82, 0.76],
      },
    },
  },
  {
    id: 'moon', name: 'Měsíční základna', in: 'na Měsíční základně', gravity: 13,
    ctrl: [[0, 0], [190, 0], [266, -34], [322, 16], [292, 92], [206, 98], [166, 158], [206, 222], [150, 278], [60, 252], [30, 172], [-44, 138], [-124, 150], [-176, 86], [-150, 10], [-76, -6]],
    cut: { a: 252, b: 448 },
    ramps: [{ i: 36, half: 7 }, { i: 640, half: 6 }],
    zones: [
      { a: 20, b: 27, lat: [-3.5, 3.5], s: 'boost' }, { a: 214, b: 221, lat: [3, 10], s: 'boost' }, { a: 492, b: 499, lat: [-9, -2], s: 'boost' }, { a: 584, b: 591, lat: [-1, 6], s: 'boost' }, { a: 790, b: 797, lat: [-10, -3], s: 'boost' },
      { a: 130, b: 150, lat: [1, W], s: 'dust' }, { a: 340, b: 362, lat: [-W, 0], s: 'dust' }, { a: 540, b: 560, lat: [2, W], s: 'dust' }, { a: 716, b: 738, lat: [-W, -1], s: 'dust' },
    ],
    theme: {
      sky: [0x03050d, 0x0a1228, 0x1c2748], fog: [700, 5200], hemi: [0xd4deff, 0x777a88, 0.62], sun: [0xfffaf0, 1.75], sunAt: [60, 95, 70],
      bounce: 0x5f626c, clouds: -2, scenery: 'moon', lamps: 'globe', swatch: ['#a4a7b0', '#18224a'],
      // the long night of the Moon, lit by the blue light of the Earth
      evening: { sky: [0x02030a, 0x081030, 0x1d2a5e], hemi: [0x9db6ff, 0x4f5878, 0.6], sun: [0x9cc4ff, 0.8], sunAt: [90, 62, -30], bounce: 0x36405e, glow: 0x3f6ad8, halo: 1.5, air: [0.6, 0.7, 1] },
    },
  },
  {
    id: 'city', name: 'Veselé město', in: 've Veselém městě',
    ctrl: [[0, 0], [110, 0], [208, 0], [236, 20], [242, 80], [266, 110], [330, 116], [356, 142], [356, 226], [330, 252], [250, 256], [170, 256], [142, 232], [136, 156], [110, 130], [40, 128], [-60, 128], [-90, 104], [-94, 30], [-68, 2]],
    cut: { a: 300, b: 480 },
    ramps: [{ i: 702, half: 7 }],
    zones: [{ a: 170, b: 206, lat: [-W, W], s: 'cobbles' }, { a: 352, b: 392, lat: [-W, W], s: 'cobbles' }, { a: 556, b: 600, lat: [-W, W], s: 'cobbles' }, { a: 792, b: 826, lat: [-W, W], s: 'cobbles' }],
    theme: {
      sky: [0x2f78cf, 0x86bdec, 0xd2e2ec], fog: [200, 1900], hemi: [0xe8f1ff, 0x8f8878, 0.45], sun: [0xfff0d8, 1.6],
      bounce: 0x7d766a, clouds: 0.01, scenery: 'city', swatch: ['#f2a07b', '#86bdec'],
      // the blue hour, when the windows are already lit
      evening: {
        sky: [0x1c2a68, 0x7a5f9e, 0xffa673], hemi: [0xb8b6e6, 0x5c5670, 0.5], sun: [0xff9d78, 0.95], sunAt: [90, 62, 80], bounce: 0x4a4658,
        glow: 0xff7a4a, halo: 2, cloudy: [0xf29a92, 0x5d5488], clouds: 0.02, air: [0.82, 0.72, 0.84],
      },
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
// the one being driven
let current = null;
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
// yellow and black chevrons on the jumps
const rampTex = canvasTex(128, 128, (g, w, h) => {
  g.fillStyle = '#ffc93c'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#14213d';
  for (let n = -1; n < 3; n++) { g.beginPath(); const y = n * 48 + 20; g.moveTo(0, y + 30); g.lineTo(w / 2, y); g.lineTo(w, y + 30); g.lineTo(w, y + 52); g.lineTo(w / 2, y + 22); g.lineTo(0, y + 52); g.fill(); }
}, true);
// on the island of planks, painted over
const plankTex = canvasTex(256, 256, (g, w) => {
  for (let n = 0; n < 8; n++) {
    const y = n * 32, v = rnd(0.86, 1.08); g.fillStyle = `rgb(${196 * v},${146 * v},${92 * v})`; g.fillRect(0, y, w, 32);
    for (let k = 0; k < 26; k++) { g.fillStyle = `rgba(92,58,28,${rnd(0.08, 0.28)})`; g.fillRect(rnd(-40, w), y + rnd(0, 30), rnd(30, 150), 1.4); }
    g.fillStyle = 'rgba(50,30,14,0.75)'; g.fillRect(0, y, w, 2.5); for (const x of [16, w - 22]) g.fillRect(x, y + 13, 5, 5);
  }
  g.fillStyle = 'rgba(255,201,60,0.88)';
  for (const y of [34, 162]) { g.beginPath(); g.moveTo(40, y + 62); g.lineTo(w / 2, y); g.lineTo(w - 40, y + 62); g.lineTo(w - 40, y + 92); g.lineTo(w / 2, y + 30); g.lineTo(40, y + 92); g.fill(); }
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

// its centre line leaves and rejoins the road in the direction of travel, so there is no sharp turn at either end
function layShortcut() {
  const { a, b } = track.cut, A = P[a], B = P[b], L = A.distanceTo(B) * 0.25;
  const curve = new THREE.CubicBezierCurve3(A, A.clone().addScaledVector(T[a], L), B.clone().addScaledVector(T[b], -L), B);
  cutPts.push(...curve.getSpacedPoints(Math.max(8, Math.round(curve.getLength() / 3))));
}
function buildShortcut() {
  const kind = track.theme.scenery, n = cutPts.length - 1;
  const sides = cutPts.map((p, k) => {
    const q = cutPts[Math.min(k + 1, n)], o = cutPts[Math.max(k - 1, 0)], t = q.clone().sub(o).normalize();
    return new THREE.Vector3(t.z, 0, -t.x);
  });
  // above the ground but under the verge and the road, so where they overlap at the ends the road stays on
  // top. Only the height decides: a polygon offset made the ground win at a flat view, and the dirt then
  // popped up in pieces while driving along it
  ribbonFrom(cutPts, sides, -CUT_W, CUT_W, 0.012, 14, dirtMaterial(kind), false);
  // hay bales along both edges, off the road; on the Moon barrels
  const bale = new THREE.CylinderGeometry(0.8, 0.8, 1.6, 24).rotateZ(Math.PI / 2), baleM = kind === 'moon' ? std(0xe8852a, { metalness: 0.3, roughness: 0.4 }) : strawMaterial();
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
  const wood = track.theme.scenery === 'island';
  const side = wood ? std(0x8a5a30, { roughness: 0.9 }) : std(0x14213d, { roughness: 0.6 });
  const top = new THREE.MeshStandardMaterial({ map: wood ? plankTex : rampTex, roughness: wood ? 0.85 : 0.6 });
  for (const t of [rampTex, plankTex]) t.repeat.set(0.25, 0.14);
  const m = mesh(geo, [side, top]);
  m.position.set(x, 0.02, z);
  m.rotation.y = Math.atan2(fx, fz);
  add(m);
}

// Standing grass everywhere but on the road with its verges, on the shortcut and in the clearings
// grassy(x, z), where it does not grow all over: whether there is any
function plantGrass(kind, bb, clearings, grassy) {
  const S = 1024, x0 = bb.minX - 60, z0 = bb.minZ - 60, w = bb.maxX - bb.minX + 120, h = bb.maxZ - bb.minZ + 120;
  const mask = canvasTex(S, S, (g) => {
    g.fillStyle = '#fff'; g.fillRect(0, 0, S, S);
    if (grassy) { g.fillStyle = '#000'; for (let y = 0; y < S; y += 4) for (let x = 0; x < S; x += 4) if (!grassy(x0 + (x / S) * w, z0 + (y / S) * h)) g.fillRect(x, y, 4, 4); }
    g.scale(S / w, S / h); g.translate(-x0, -z0);
    g.lineJoin = 'round';
    const line = (pts, width, closed) => { g.beginPath(); for (const p of pts) g.lineTo(p.x, p.z); if (closed) g.closePath(); g.lineWidth = width; g.stroke(); };
    line(P, (W + 5.4) * 2, true);
    if (cutPts.length) line(cutPts, (CUT_W + 0.6) * 2, false);
    g.fillStyle = '#000';
    for (const c of clearings) { g.beginPath(); g.arc(c.x, c.z, c.r * 0.75, 0, 7); g.fill(); }
  });
  mask.flipY = false; mask.generateMipmaps = false; mask.minFilter = THREE.LinearFilter;
  standingGrass(kind, mask, new THREE.Vector4(x0, z0, w, h), add);
}

function bounds() {
  const bb = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
  for (const p of P) { bb.minX = Math.min(bb.minX, p.x); bb.maxX = Math.max(bb.maxX, p.x); bb.minZ = Math.min(bb.minZ, p.z); bb.maxZ = Math.max(bb.maxZ, p.z); }
  return bb;
}
// coast: of the island, where nothing may stand in the water
function buildScenery(th, coast) {
  const bb = bounds();
  const cx = (bb.minX + bb.maxX) / 2, cz = (bb.minZ + bb.maxZ) / 2;
  // places taken by tents and the like, where nothing may grow
  const clearings = [];
  const free = (x, z, r) => nearestFull(x, z, 3).d > LIM + r && (!coast || coast.inland(x, z) > Math.min(r * 0.6, 7)) && !nearCut(x, z, CUT_W + r) && !clearings.some((c) => Math.hypot(x - c.x, z - c.z) < c.r + r);
  // random places with r metres to spare: [x, z, scale, random number]
  const scatter = (n, r) => {
    const spots = [];
    for (let guard = 0; spots.length < n && guard < 20000; guard++) {
      const x = rnd(bb.minX - 160, bb.maxX + 160), z = rnd(bb.minZ - 160, bb.maxZ + 160);
      if (free(x, z, r)) spots.push([x, z, rnd(0.75, 1.5), Math.random()]);
    }
    return spots;
  };
  const land = {
    kind: th.scenery, N, W, LIM, free, add, frame: trackFrame, middle: [cx, cz],
    place: (i, lat) => [P[i].x + S[i].x * lat, P[i].z + S[i].z * lat, headingAt(i)],
    clear: (x, z, r) => clearings.push({ x, z, r }),
    reach: Math.hypot(bb.maxX - cx, bb.maxZ - cz) + 175,
  };
  land.glows = [];
  buildVenue(land);
  populate(th.scenery, land);
  const evenings = new THREE.Group(), lawns = [];
  if (th.scenery === 'city') buildCity(land, { spots: scatter(900, 3), evenings, lit: root.lit, lawns, seg: SEG });
  // street lamps by turns on both sides, with an arm over the road; they stand there only in the evening
  const lamps = [];
  for (let i = 6, s = 1; i < N - 4; i += 13, s = -s) { const [x, z, h] = land.place(i, s * (LIM + 1.6)); if (free(x, z, 1)) lamps.push([x, z, h - s * Math.PI / 2]); }
  root.lamps = buildLamps(lamps, land.glows, th.lamps);
  root.lamps.add(evenings);
  add(root.lamps);
  if (coast) buildIsland(land, coast, evenings);
  const spots = scatter(coast ? 430 : 520, 5);
  if (coast) plantIsland(spots, coast, add);
  else if (th.scenery === 'moon') buildMoon(land, spots, evenings);
  else if (th.scenery !== 'city') plantAll(th.scenery, spots, add);
  mountains(th.scenery, cx, cz, land.reach, add);
  const grassy = { island: (x, z) => LAWN(coast.inland(x, z), x, z) > 0.5, city: (x, z) => lawns.some((l) => Math.hypot(l[0] - x, l[1] - z) < l[2] - 0.5) }[th.scenery];
  if (th.scenery !== 'moon') plantGrass(th.scenery, bb, grassy && !coast ? [] : clearings, grassy);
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

function buildTrack(tr) {
  const kind = tr.theme.scenery;
  if (tr.cut) layShortcut();
  const coast = kind === 'island' && makeCoast(P, cutPts, nearestFull, N);
  if (coast) {
    const bb = bounds(), area = [bb.minX - 130, bb.maxX + 130, bb.minZ - 130, bb.maxZ + 130];
    buildGround(coast, area, add); buildSea(coast, area, add);
  } else {
    // in a grid: one huge square is too imprecise in depth and would show through the road under the camera
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(3200, 3200, 40, 40), groundMaterial(kind));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    add(ground);
  }

  const curbM = curbMaterial(kind), fenceM = fenceMaterial(kind);
  ribbon(-W, W, 0.03, 26, roadMaterial(kind));
  ribbon(W, W + 1.6, 0.06, 3.2, curbM);
  ribbon(-W - 1.6, -W, 0.06, 3.2, curbM);
  const vergeMat = vergeMaterial(kind);
  ribbon(W + 1.6, W + 5, 0.02, 3.4, vergeMat);
  ribbon(-W - 5, -W - 1.6, 0.02, 3.4, vergeMat);
  const PATCH = { ice: iceMaterial, sand: driftMaterial, water: puddleMaterial, dust: dustMaterial, boost: padMaterial, cobbles: cobbleMaterial }, mats = {};
  for (const zn of tr.zones) {
    // the picture is as long as the patch is wide, so nothing in it is stretched; a pool or a heap of dust is one whole picture
    mats[zn.s] ??= PATCH[zn.s]();
    const m = patch(zn.a, zn.b, zn.lat[0], zn.lat[1], 0.04, zn.s === 'water' || zn.s === 'dust' ? (zn.b - zn.a) * SEG : zn.lat[1] - zn.lat[0], mats[zn.s]);
    m.renderOrder = 1;
  }
  if (mats.boost) addMover(root, mats.boost.userData.run);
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
  }

  buildScenery(tr.theme, coast);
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
  updateVenue(dt);
  updateLife(dt, cam);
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
    // materials that light up in the evening
    root.lit = [];
    scene.add(root);
    buildTrack(track);
    b = { root, cutPts: cutPts.slice(), ramps: ramps.slice() };
    built.set(track.id, b);
  } else {
    cutPts.push(...b.cutPts); ramps.push(...b.ramps);
  }
  b.root.visible = true;
  current = b.root;
  snow.visible = track.theme.scenery === 'snow';
  showTime();
  return track;
}
let evening = false;
const themes = new Map();
function showTime() {
  const th = track.theme;
  if (!themes.has(th)) themes.set(th, { ...th, ...th.evening });
  current.lamps.visible = evening;
  for (const m of current.lit) m.emissiveIntensity = evening ? 1 : 0;
  setSkyTheme(evening ? themes.get(th) : th);
}
// evening instead of day, here and on the circuits loaded later
function setEvening(on) { evening = on; if (current) showTime(); }
const currentTrack = () => track;

export {
  N, W, LIM, LAPS, CUT_W, P, T, S, TL, SEG, TRACKS, SURF, cutPts, ramps,
  headingAt, nearest, nearestFull, circDist, cutAt, rampLift, surfaceAt, loadTrack, currentTrack, updateScenery, setEvening,
};
