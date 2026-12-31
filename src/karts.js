import * as THREE from 'three';
import { BufferGeometryUtils } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { col } from './util.js';
import { canvasTex, std, mesh, normalTex } from './render.js';

/* ================= Karts ================= */
// The kart without its driver. The parts of one material are joined into one shape shared by all six karts,
// so the rounded bodywork costs fewer draw calls than the plain boxes before it.

const at = (g, x, y, z, rx = 0, ry = 0, rz = 0) => g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z));
const box = (w, h, d, r, seg = 2) => new RoundedBoxGeometry(w, h, d, seg, r);
const tube = (r, len, seg = 14) => new THREE.CylinderGeometry(r, r, len, seg);
const lathe = (pts, seg) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);
const both = (f) => [f(-1), f(1)];
function join(...parts) {
  return BufferGeometryUtils.mergeBufferGeometries(parts.flat().map((p) => {
    const g = p.index ? p.toNonIndexed() : p;
    g.clearGroups();
    return g;
  }));
}

/* ---------- Bodywork ---------- */
const PAINTED = join(
  at(box(1.7, 0.32, 3.0, 0.1), 0, 0.55, 0),
  // the nose, drooping towards the front, and the pods along the sides
  at(box(1.34, 0.42, 1.35, 0.19, 4), 0, 0.76, 1.08, 0.2),
  both((s) => at(box(0.54, 0.46, 1.86, 0.17, 3), s * 0.95, 0.63, -0.08)),
  // the rear wing with its end plates
  at(box(1.96, 0.1, 0.56, 0.045), 0, 1.6, -1.55),
  both((s) => at(box(0.09, 0.34, 0.68, 0.04), s * 1.0, 1.61, -1.55)),
);
// a racing stripe over the nose and the wing
const STRIPE = join(
  at(box(0.36, 0.4, 1.31, 0.18, 4), 0, 0.785, 1.085, 0.2),
  at(box(0.36, 0.11, 0.57, 0.045), 0, 1.602, -1.55),
);
const DARK = join(
  at(box(2.1, 0.24, 0.36, 0.11), 0, 0.5, 1.74),
  at(box(1.2, 0.95, 0.26, 0.11), 0, 1.05, -0.95),
  at(box(1.5, 0.16, 0.2, 0.07), 0, 0.4, -1.58),
  both((s) => at(box(0.1, 0.78, 0.2, 0.04), s * 0.6, 1.2, -1.5)),
  at(new THREE.TorusGeometry(0.22, 0.05, 8, 20), 0, 1.28, 0.35, -0.9),
  // the black inside of the exhausts
  both((s) => at(new THREE.CircleGeometry(0.13, 16), s * 0.35, 0.61, -1.86, 0, Math.PI)),
);
// round headlamps on the nose: chrome shells and the glass in them
const SHELLS = both((s) => at(lathe([[0, -0.12], [0.09, -0.1], [0.14, 0], [0.15, 0.07], [0.125, 0.07]], 18), s * 0.44, 0.93, 1.45, Math.PI / 2));
const GLASS = join(both((s) => at(new THREE.SphereGeometry(0.128, 14, 8).scale(1, 1, 0.4), s * 0.44, 0.93, 1.5)));
const pipe = () => lathe([[0.1, 0.3], [0.1, 0.05], [0.13, 0], [0.13, -0.18], [0.185, -0.24], [0.19, -0.27], [0.165, -0.28], [0.135, -0.2]], 20);
const CHROME = join(
  both((s) => at(pipe(), s * 0.35, 0.61, -1.66, Math.PI / 2)),
  // the engine under the wing: a finned cylinder between the exhausts
  [0, 1, 2, 3].map((n) => at(tube(0.2 - n * 0.012, 0.035, 18), 0, 0.8 + n * 0.075, -1.34)),
  at(tube(0.13, 0.36), 0, 0.88, -1.34),
  // bumper bars and the steering column
  at(tube(0.045, 1.5, 10), 0, 0.72, 1.86, 0, 0, Math.PI / 2),
  both((s) => at(tube(0.04, 0.3, 8), s * 0.6, 0.66, 1.75, Math.PI / 2.6)),
  at(tube(0.035, 0.5, 8), 0, 1.12, 0.52, -0.9),
  SHELLS,
);
const LAMPS = join(both((s) => at(box(0.22, 0.13, 0.08, 0.035), s * 0.69, 0.6, -1.5)));

/* ---------- Wheels ---------- */
// a tyre with round shoulders and a tread, and a spoked rim on both sides
const TYRE = (() => {
  const g = lathe([[0.3, -0.2], [0.4, -0.225], [0.45, -0.2], [0.475, -0.14], [0.48, 0], [0.475, 0.14], [0.45, 0.2], [0.4, 0.225], [0.3, 0.2]], 30);
  // lathe: u goes round the tyre, v across it
  return g.rotateZ(Math.PI / 2);
})();
const RIM = join(both((s) => [
  lathe([[0.31, 0.2], [0.33, 0.225], [0.3, 0.23], [0.27, 0.16], [0.27, 0]].map(([r, y]) => [r, y * s]), 26),
  at(tube(0.1, 0.07, 14), 0, s * 0.2, 0),
  ...[0, 1, 2, 3, 4].map((n) => at(at(new THREE.BoxGeometry(0.27, 0.05, 0.095), 0.16, s * 0.18, 0), 0, 0, 0, 0, (n / 5) * Math.PI * 2)),
]).flat()).rotateZ(Math.PI / 2);
const NUT = join(both((s) => at(lathe([[0, 0.05], [0.05, 0.045], [0.07, 0.02], [0.07, 0]], 12), 0, s * 0.235, 0, s < 0 ? Math.PI : 0))).rotateZ(Math.PI / 2);

const tyreMat = (() => {
  // blocks of the tread in the middle of the width, a fine ring on the shoulders; one tile repeats round
  const S = 128, h = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const v = y / S, m = Math.abs(v - 0.5), groove = Math.abs(((x / S + m * 0.9) % 0.5) - 0.25) > 0.2 || m < 0.025;
    h[y * S + x] = m < 0.27 ? (groove ? 0 : 1) : Math.abs(m - 0.34) < 0.012 ? 0.4 : 0.8;
  }
  const map = canvasTex(S, S, (g) => {
    const im = g.createImageData(S, S), d = im.data;
    for (let i = 0; i < S * S; i++) { const c = 26 + h[i] * 24 + Math.random() * 7; d[i * 4] = c; d[i * 4 + 1] = c; d[i * 4 + 2] = c + 3; d[i * 4 + 3] = 255; }
    g.putImageData(im, 0, 0);
  }, true);
  const normalMap = normalTex(S, h, 1.6);
  map.repeat.set(9, 1); normalMap.repeat.set(9, 1);
  return new THREE.MeshStandardMaterial({ map, normalMap, roughness: 0.85, envMapIntensity: 0.6 });
})();

// Paint under a clear varnish: the varnish mirrors the sky sharply, the colour under it stays the kart's own
const paints = new Map();
function paint(hex) {
  if (!paints.has(hex)) paints.set(hex, new THREE.MeshPhysicalMaterial({
    color: col(hex), roughness: 0.6, metalness: 0.12, clearcoat: 0.8, clearcoatRoughness: 0.03, envMapIntensity: 0.65,
  }));
  return paints.get(hex);
}

// `body` leans and shakes with the driver in it, the wheels stay on the road; pivots steer the front ones
function makeChassis(hex) {
  const root = new THREE.Group(), body = new THREE.Group();
  root.add(body);
  const dark = std(0x23262f, { roughness: 0.55 }), chrome = std(0xe4e8ee, { metalness: 1, roughness: 0.12, envMapIntensity: 1.1 });
  body.add(
    mesh(PAINTED, paint(hex)), mesh(STRIPE, paint(0xf6f4ee)), mesh(DARK, dark), mesh(CHROME, chrome),
    mesh(LAMPS, std(0xe0142c, { roughness: 0.15, envMapIntensity: 1, emissive: col(0x7a0812) })),
    mesh(GLASS, std(0xfff6dc, { roughness: 0.1, envMapIntensity: 1, emissive: col(0x8a7a50) })),
  );
  const wheels = [], pivots = [];
  for (const [x, z, front] of [[-1.05, 1.05, 1], [1.05, 1.05, 1], [-1.08, -1.0, 0], [1.08, -1.0, 0]]) {
    const pv = new THREE.Group(); pv.position.set(x, 0.48, z); root.add(pv);
    const w = new THREE.Group(); pv.add(w);
    const rim = mesh(RIM, chrome), nut = mesh(NUT, paint(hex));
    // hidden inside the shadow of the tyre anyway
    rim.castShadow = nut.castShadow = false;
    w.add(mesh(TYRE, tyreMat), rim, nut);
    wheels.push(w);
    if (front) pivots.push(pv);
  }
  return { root, body, wheels, pivots };
}

export { makeChassis };
