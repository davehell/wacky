import * as THREE from 'three';
import { rnd } from './util.js';
import { scene, canvasTex, renderer, airTint } from './render.js';

/* ================= Particles ================= */
/* ---------- Sparks: small dots of light ---------- */
const PMAX = 900;
const pPos = new Float32Array(PMAX * 3), pCol = new Float32Array(PMAX * 3);
const parts = Array.from({ length: PMAX }, () => ({ life: 0, max: 1, x: 0, y: -99, z: 0, vx: 0, vy: 0, vz: 0, r: 0, g: 0, b: 0, grav: 0 }));
const pGeo = new THREE.BufferGeometry();
pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
const dotTex = canvasTex(64, 64, (g) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.4, 'rgba(255,255,255,0.7)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); });
const points = new THREE.Points(pGeo, new THREE.PointsMaterial({ size: 0.7, map: dotTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
points.frustumCulled = false;
scene.add(points);
let pHead = 0;
function emit(x, y, z, vx, vy, vz, r, g, b, life, grav = 0) {
  const q = parts[pHead]; pHead = (pHead + 1) % PMAX;
  Object.assign(q, { x, y, z, vx, vy, vz, r, g, b, life, max: life, grav });
}
function updateParticles(dt) {
  for (let i = 0; i < PMAX; i++) {
    const q = parts[i], j = i * 3;
    if (q.life <= 0) { pPos[j + 1] = -99; pCol[j] = pCol[j + 1] = pCol[j + 2] = 0; continue; }
    q.life -= dt; q.vy -= q.grav * dt;
    q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
    const f = Math.max(0, q.life / q.max);
    pPos[j] = q.x; pPos[j + 1] = q.y; pPos[j + 2] = q.z;
    pCol[j] = q.r * f; pCol[j + 1] = q.g * f; pCol[j + 2] = q.b * f;
  }
  pGeo.attributes.position.needsUpdate = true;
  pGeo.attributes.color.needsUpdate = true;
  updatePuffs(dt);
}

/* ---------- Puffs: soft clouds of smoke, dust and snow that grow and thin out ---------- */
const FMAX = 340;
const fPos = new Float32Array(FMAX * 3), fCol = new Float32Array(FMAX * 4), fShape = new Float32Array(FMAX * 2);
const puffs = Array.from({ length: FMAX }, () => ({ life: 0 }));
const fGeo = new THREE.BufferGeometry();
fGeo.setAttribute('position', new THREE.BufferAttribute(fPos, 3));
fGeo.setAttribute('aCol', new THREE.BufferAttribute(fCol, 4));
fGeo.setAttribute('aShape', new THREE.BufferAttribute(fShape, 2));
const puffTex = canvasTex(128, 128, (g) => {
  // many faint blobs make a ragged edge, a single one would be a plain ball
  for (let n = 0; n < 46; n++) {
    const a = Math.random() * 6.28, d = Math.sqrt(Math.random()) * 34, r = rnd(12, 27), x = 64 + Math.cos(a) * d, y = 64 + Math.sin(a) * d;
    const s = g.createRadialGradient(x, y, 0, x, y, r), v = Math.round(rnd(214, 255));
    s.addColorStop(0, `rgba(${v},${v},${v},0.3)`); s.addColorStop(1, `rgba(${v},${v},${v},0)`);
    g.fillStyle = s; g.fillRect(0, 0, 128, 128);
  }
});
const cloud = new THREE.Points(fGeo, new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, uniforms: { map: { value: puffTex }, high: { value: 1 }, air: airTint },
  // the depth is taken from the near side of the puff, so the ground does not cut it off in a straight line
  vertexShader: `attribute vec4 aCol; attribute vec2 aShape; uniform float high; varying vec4 vC; varying float vA;
    void main(){ vC = aCol; vA = aShape.y; vec4 mv = modelViewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * mv; gl_PointSize = aShape.x * high * projectionMatrix[1][1] * 0.5 / max(0.1, -mv.z);
      vec4 front = projectionMatrix * vec4(mv.xy, min(-0.6, mv.z + aShape.x * 0.6), 1.0); gl_Position.z = front.z / front.w * gl_Position.w;
      vC.a *= smoothstep(1.5, 5.0, -mv.z); }`,
  fragmentShader: `uniform sampler2D map; uniform vec3 air; varying vec4 vC; varying float vA;
    void main(){ vec2 p = gl_PointCoord - 0.5; float c = cos(vA), s = sin(vA); vec4 t = texture2D(map, clamp(vec2(p.x * c - p.y * s, p.x * s + p.y * c), -0.5, 0.5) + 0.5);
      // a little lighter on top, where the sun comes from
      gl_FragColor = vec4(vC.rgb * air * mix(0.86, 1.06, smoothstep(0.35, -0.35, p.y)), t.a * vC.a); }`,
}));
cloud.frustumCulled = false; cloud.renderOrder = 3;
scene.add(cloud);
let fHead = 0;
// r, g, b as on the screen, a: how thick; s0 → s1: its size in metres when it appears and when it is gone
function puff(x, y, z, vx, vy, vz, r, g, b, a, s0, s1, life) {
  const q = puffs[fHead]; fHead = (fHead + 1) % FMAX;
  Object.assign(q, { x, y, z, vx, vy, vz, r, g, b, a, s0, s1, life, max: life, turn: rnd(0, 6.28), spin: rnd(-1.2, 1.2) });
}
function updatePuffs(dt) {
  cloud.material.uniforms.high.value = renderer.domElement.height;
  const slow = Math.exp(-2.2 * dt);
  for (let i = 0; i < FMAX; i++) {
    const q = puffs[i];
    if (q.life <= 0) { fPos[i * 3 + 1] = -99; fShape[i * 2] = 0; fCol[i * 4 + 3] = 0; continue; }
    q.life -= dt;
    q.vx *= slow; q.vy *= slow; q.vz *= slow;
    q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.turn += q.spin * dt;
    const f = Math.max(0, q.life / q.max), size = q.s0 + (q.s1 - q.s0) * (1 - f * f);
    fPos[i * 3] = q.x; fPos[i * 3 + 1] = q.y + size * 0.2; fPos[i * 3 + 2] = q.z;
    fCol[i * 4] = q.r; fCol[i * 4 + 1] = q.g; fCol[i * 4 + 2] = q.b; fCol[i * 4 + 3] = q.a * Math.min(1, f * 1.4) * Math.min(1, (1 - f) * 9 + 0.2);
    fShape[i * 2] = size; fShape[i * 2 + 1] = q.turn;
  }
  for (const n of ['position', 'aCol', 'aShape']) fGeo.attributes[n].needsUpdate = true;
}
function clearParticles() { for (const q of parts) q.life = 0; for (const q of puffs) q.life = 0; }

function burst(x, y, z, n, r, g, b) {
  for (let i = 0; i < n; i++) emit(x, y, z, rnd(-8, 8), rnd(3, 10), rnd(-8, 8), r, g, b, rnd(0.4, 0.8), 18);
}

export { clearParticles, puff, emit, updateParticles, burst };
