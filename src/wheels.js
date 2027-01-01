import * as THREE from 'three';
import { rnd, clamp } from './util.js';
import { scene, camera } from './render.js';
import { W, SURF, currentTrack } from './track.js';
import { puff } from './particles.js';

/* ================= What the wheels leave behind ================= */
// Tyre smoke, dust and powder snow flying up from the wheels, and the marks they leave on the ground:
// rubber on the road, ruts in the snow, the sand, the dirt and the grass.

/* ---------- Marks ---------- */
// One mesh of quads used round and round, the oldest are overwritten. It darkens what is under it, so a mark
// stays right in the sun and in the shade. aMark: across the tyre, metres along, when it was made, kind.
const QUADS = 1500, LIFE = 16, STEP = 0.55, HALF = 0.21;
const pos = new Float32Array(QUADS * 12), dat = new Float32Array(QUADS * 16).fill(-1e6), tint = new Float32Array(QUADS * 16);
const geo = new THREE.BufferGeometry();
const attr = (name, arr, n) => { const a = new THREE.BufferAttribute(arr, n); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(name, a); return a; };
const buffers = [attr('position', pos, 3), attr('aMark', dat, 4), attr('aTint', tint, 4)];
{
  const idx = [];
  for (let q = 0; q < QUADS; q++) { const v = q * 4; idx.push(v, v + 1, v + 2, v + 2, v + 1, v + 3); }
  geo.setIndex(idx);
}
const time = { value: 0 };
const marks = new THREE.Mesh(geo, new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor,
  uniforms: { time },
  vertexShader: `attribute vec4 aMark; attribute vec4 aTint; varying vec4 vM; varying vec4 vT; varying float vFar;
    void main(){ vM = aMark; vT = aTint; vec4 mv = modelViewMatrix * vec4(position, 1.0); vFar = -mv.z; gl_Position = projectionMatrix * mv; }`,
  fragmentShader: `uniform float time; varying vec4 vM; varying vec4 vT; varying float vFar;
    void main(){
      float age = time - vM.z, edge = smoothstep(1.0, 0.72, abs(vM.x));
      // rubber is laid in streaks along the way, soft ground keeps the print of the tread
      float streaks = 0.72 + 0.28 * sin(vM.x * 11.0) * sin(vM.x * 23.0 + 1.0);
      float print = 0.6 + 0.4 * smoothstep(-0.2, 0.3, sin((vM.y + abs(vM.x) * 0.16) * 26.0));
      float a = vT.a * edge * mix(streaks, mix(print, 0.8, smoothstep(8.0, 25.0, vFar)), vM.w) * clamp((${LIFE}.0 - age) / 5.0, 0.0, 1.0) * smoothstep(140.0, 60.0, vFar);
      if (a < 0.004) discard;
      gl_FragColor = vec4(mix(vec3(1.0), vT.rgb, a), 1.0);
    }`,
}));
marks.frustumCulled = false; marks.renderOrder = 2;
scene.add(marks);

let head = 0, from = Infinity, to = -1;
marks.onAfterRender = () => { from = Infinity; to = -1; };
// from step a to step b; soft: 1 on soft ground, c: the colour the ground is multiplied by
function quad(a, b, soft, c) {
  const q = head; head = (head + 1) % QUADS;
  for (let e = 0; e < 4; e++) {
    const s = e < 2 ? a : b, side = e % 2 ? 1 : -1, v = q * 4 + e;
    pos[v * 3] = s.x + s.nx * HALF * side; pos[v * 3 + 1] = 0.066; pos[v * 3 + 2] = s.z + s.nz * HALF * side;
    dat[v * 4] = side; dat[v * 4 + 1] = s.d; dat[v * 4 + 2] = time.value; dat[v * 4 + 3] = soft;
    tint[v * 4] = c[0]; tint[v * 4 + 1] = c[1]; tint[v * 4 + 2] = c[2]; tint[v * 4 + 3] = s.a;
  }
  from = Math.min(from, q); to = Math.max(to, q);
}
function clearMarks() { dat.fill(-1e6); from = 0; to = QUADS - 1; last.clear(); }

/* ---------- Surfaces ---------- */
// dust: its colour (as on the screen) and how thick it is; rut: what the ground is multiplied by in a mark
const G = {
  smoke: { dust: [0.86, 0.87, 0.9], thick: 0.5 },
  gravel: { dust: [0.8, 0.7, 0.54], thick: 0.6, rut: [0.72, 0.66, 0.58], deep: 0.7 },
  grass: { dust: [0.52, 0.5, 0.34], thick: 0.32, rut: [0.72, 0.64, 0.5], deep: 0.75 },
  earth: { dust: [0.62, 0.48, 0.34], thick: 0.62, rut: [0.66, 0.6, 0.55], deep: 0.7 },
  snow: { dust: [0.95, 0.97, 1], thick: 0.85, rut: [0.7, 0.78, 0.9], deep: 0.95 },
  ice: { dust: [0.9, 0.96, 1], thick: 0.4 },
  sand: { dust: [0.88, 0.7, 0.46], thick: 0.75, rut: [0.74, 0.64, 0.54], deep: 0.85 },
  water: { dust: [0.86, 0.96, 1], thick: 0.9 },
  beach: { dust: [0.94, 0.86, 0.68], thick: 0.7, rut: [0.78, 0.7, 0.6], deep: 0.8 },
  moon: { dust: [0.62, 0.62, 0.66], thick: 0.75, rut: [0.6, 0.6, 0.63], deep: 0.9 },
  redDirt: { dust: [0.78, 0.5, 0.33], thick: 0.7, rut: [0.68, 0.58, 0.52], deep: 0.75 },
};
function groundOf(k) {
  const kind = currentTrack().theme.scenery;
  if (kind === 'moon') return k.surf === SURF.road || k.surf === SURF.boost ? null : G.moon;
  if (k.surf === SURF.water) return G.water;
  if (kind === 'island' && (k.surf === SURF.off || k.surf === SURF.dirt)) return G.beach;
  if (k.surf === SURF.off) return kind === 'snow' ? G.snow : kind === 'desert' ? G.sand : Math.abs(k.lat) < W + 5 ? G.gravel : G.grass;
  if (k.surf === SURF.dirt) return kind === 'desert' ? G.redDirt : G.earth;
  return k.surf === SURF.ice ? G.ice : k.surf === SURF.sand ? G.sand : null;
}

/* ---------- Every step of a kart ---------- */
// where each rear wheel was at the last step, by kart: [left, right]
const last = new Map();
// `now` is the game time; called for every kart after it has moved by dt
function wheelTracks(k, now, dt) {
  time.value = now;
  const h = k.h - (k.drifting ? k.driftDir * 0.28 : 0), fx = Math.sin(h), fz = Math.cos(h), v = Math.abs(k.speed);
  // the way the kart really moves; it differs from where it points while sliding
  const vl = Math.hypot(k.vx, k.vz), mx = vl > 1 ? k.vx / vl : fx, mz = vl > 1 ? k.vz / vl : fz;
  const slip = vl > 6 ? Math.abs(mx * fz - mz * fx) : 0;
  const ground = groundOf(k), air = k.y > 0.12, skid = !ground && (k.drifting || k.spin > 0 || slip > 0.22);
  const near = Math.hypot(k.x - camera.position.x, k.z - camera.position.z);
  if (!last.has(k)) last.set(k, []);
  const mem = last.get(k);
  for (const s of [-1, 1]) {
    const x = k.x + fz * s * 1.08 - fx, z = k.z - fx * s * 1.08 - fz, w = s > 0 ? 1 : 0;
    const rut = ground ? ground.rut : skid && [0.16, 0.16, 0.18];
    if (!rut || air || v < 2) mem[w] = null;
    else {
      const p = mem[w], step = p ? Math.hypot(x - p.x, z - p.z) : 0;
      if (!p || step > 4) mem[w] = { x, z, nx: mz, nz: -mx, d: 0, a: 0 };
      else if (step > STEP) {
        const n = { x, z, nx: mz, nz: -mx, d: p.d + step, a: ground ? ground.deep : clamp(0.35 + slip * 0.9, 0, 0.75) };
        quad(p, n, ground ? 1 : 0, rut);
        mem[w] = n;
      }
    }
    if (air || near > 90) continue;
    // smoke from sliding tyres, otherwise whatever lies on the ground, the more the faster
    const g = ground || (skid ? G.smoke : null);
    if (!g || v < 5) continue;
    const power = clamp(v / 30, 0.25, 1.1) * (skid || k.drifting || slip > 0.3 ? 1.35 : 1);
    if (Math.random() > dt * 26 * power) continue;
    const c = rnd(0.9, 1.05);
    puff(x + rnd(-0.2, 0.2), 0.3, z + rnd(-0.2, 0.2), k.vx * 0.32 + fz * s * rnd(0.2, 1.8), rnd(0.7, 2.2) * power, k.vz * 0.32 - fx * s * rnd(0.2, 1.8),
      g.dust[0] * c, g.dust[1] * c, g.dust[2] * c, g.thick * rnd(0.7, 1.1), 0.7, rnd(2.4, 4) * power, rnd(0.6, 1.1));
  }
}
// a ring of dust when a kart touches down after a jump
function landingDust(k) {
  const g = groundOf(k) || G.smoke;
  for (let n = 0; n < 14; n++) {
    const a = (n / 14) * 6.28 + rnd(-0.2, 0.2), c = Math.cos(a), s = Math.sin(a);
    puff(k.x + c, 0.3, k.z + s, c * rnd(4, 7) + k.vx * 0.4, rnd(0.6, 1.6), s * rnd(4, 7) + k.vz * 0.4, g.dust[0], g.dust[1], g.dust[2], g.thick * 1.2, 0.8, rnd(2.4, 3.4), rnd(0.5, 0.9));
  }
}
// sends the marks added since the last drawn picture to the graphics card
function updateMarks() {
  if (to < 0) return;
  for (const b of buffers) {
    b.updateRange.offset = from * 4 * b.itemSize; b.updateRange.count = (to - from + 1) * 4 * b.itemSize;
    b.needsUpdate = true;
  }
}

export { wheelTracks, landingDust, updateMarks, clearMarks };
