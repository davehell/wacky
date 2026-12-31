import * as THREE from 'three';
import { canvasTex, mesh } from './render.js';

/* ================= Glow and contact shadows ================= */
// Light around fire and turbo and the soft dark under a kart. Drawn as single quads instead of filtering
// the whole picture afterwards, which a tablet would pay for in every pixel of every frame.

const radial = (stops) => canvasTex(128, 128, (g) => { const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); for (const [t, a] of stops) r.addColorStop(t, `rgba(255,255,255,${a})`); g.fillStyle = r; g.fillRect(0, 0, 128, 128); });
const haloTex = radial([[0, 1], [0.15, 0.55], [0.4, 0.17], [0.7, 0.04], [1, 0]]);
const add = (o) => ({ transparent: true, depthWrite: false, fog: false, toneMapped: false, blending: THREE.AdditiveBlending, ...o });

// a halo that always faces the camera
function halo(hex, size, opacity) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial(add({ map: haloTex, color: new THREE.Color(hex), opacity })));
  s.scale.setScalar(size);
  return s;
}
// light falling on the ground around something burning
const FLOOR = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
function groundLight(hex, size, opacity) {
  const m = new THREE.Mesh(FLOOR, new THREE.MeshBasicMaterial(add({ map: haloTex, color: new THREE.Color(hex), opacity, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })));
  m.scale.setScalar(size); m.renderOrder = 3;
  return m;
}

/* ---------- Turbo ---------- */
const time = { value: 0 };
const FLAME = new THREE.CylinderGeometry(1, 1, 1, 14, 8, true).translate(0, 0.5, 0).rotateX(-Math.PI / 2);
const flameMat = new THREE.ShaderMaterial(add({
  side: THREE.DoubleSide, uniforms: { time },
  vertexShader: `uniform float time; varying float vT; varying float vN;
    void main(){ vT = uv.y; vec3 p = position; float r = 0.13 * (1.0 + 0.9 * sin(min(vT * 5.0, 3.14159) * 0.8)) * pow(1.0 - vT, 0.7);
      float w = modelMatrix[3].x * 3.0; r *= 1.0 + 0.16 * sin(time * 43.0 + vT * 11.0 + w) * vT * 2.0;
      p.xy *= r; p.x += sin(time * 31.0 + vT * 6.0 + w) * 0.05 * vT; p.y += cos(time * 27.0 + vT * 5.0) * 0.05 * vT + vT * vT * 0.12;
      vec4 mv = modelViewMatrix * vec4(p, 1.0); vN = abs(normalize(normalMatrix * vec3(position.xy, 0.0)).z); gl_Position = projectionMatrix * mv; }`,
  fragmentShader: `varying float vT; varying float vN;
    void main(){ float core = pow(vN, 1.6); vec3 c = mix(vec3(1.0, 0.3, 0.04), vec3(1.0, 0.8, 0.35), core * (1.0 - vT * 0.6)); c = mix(c, vec3(0.45, 0.65, 1.0), smoothstep(0.22, 0.0, vT) * 0.75);
      gl_FragColor = vec4(c * (0.25 + core) * smoothstep(1.0, 0.45, vT), 1.0); }`,
}));
// flames from both exhausts of a kart; power 0…1
function turbo() {
  const g = new THREE.Group();
  g.userData.flames = [-1, 1].map((s) => { const f = new THREE.Mesh(FLAME, flameMat); f.position.set(s * 0.35, 0.61, -1.88); f.renderOrder = 4; g.add(f); return f; });
  const h = halo(0xff7a2a, 3.6, 0.55); h.position.set(0, 0.65, -2.5); g.add(h);
  const l = groundLight(0xff7a2a, 7, 0.4); l.position.set(0, 0.09, -3); g.add(l);
  Object.assign(g.userData, { h, l, power: 0 }); g.visible = false;
  return g;
}
function updateTurbo(g, on, dt) {
  const u = g.userData;
  u.power += ((on ? 1 : 0) - u.power) * Math.min(1, dt * (on ? 16 : 7));
  g.visible = u.power > 0.03;
  if (!g.visible) return;
  const flick = 0.85 + 0.15 * Math.sin(time.value * 37 + g.id);
  for (const f of u.flames) f.scale.set(u.power * 1.25, u.power * 1.25, u.power * 1.9 * flick);
  u.h.material.opacity = 0.55 * u.power * flick; u.l.material.opacity = 0.4 * u.power * flick;
}

/* ---------- Contact shadow ---------- */
// the sky does not reach under the bodywork, so it is darker there even in the shade
const under = canvasTex(64, 128, (g, w, h) => {
  const im = g.createImageData(w, h), d = im.data;
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) {
    const u = Math.max(0, Math.abs(x / (w - 1) - 0.5) * 2 - 0.45) / 0.55, v = Math.max(0, Math.abs(y / (h - 1) - 0.5) * 2 - 0.55) / 0.45, k = Math.max(0, 1 - Math.hypot(u, v));
    d[i + 3] = 255 * 0.62 * k * k * (3 - 2 * k);
  }
  g.putImageData(im, 0, 0);
});
const underMat = new THREE.MeshBasicMaterial({ map: under, transparent: true, depthWrite: false, fog: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
const UNDER = new THREE.PlaneGeometry(3.7, 5).rotateX(-Math.PI / 2);
function contactShadow() { const m = mesh(UNDER, underMat); m.castShadow = m.receiveShadow = false; m.position.y = 0.072; m.renderOrder = 2; return m; }

function updateGlow(dt) { time.value += dt; }

export { halo, groundLight, turbo, updateTurbo, contactShadow, updateGlow };
