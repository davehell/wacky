import * as THREE from 'three';
import { BufferGeometryUtils } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { col } from './util.js';
import { canvasTex, std } from './render.js';

/* ================= Lamps for the evening ================= */
// No real light sources: a lamp is a glow around its head and a pool on the ground that brightens whatever
// is drawn under it, so a hundred of them cost as much as one.

const soft = canvasTex(128, 128, (g) => { const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.12, 'rgba(255,255,255,0.75)'); r.addColorStop(0.35, 'rgba(255,255,255,0.22)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); });
// multiplies what is already in the picture by 1 + the texture
const lighten = (map) => new THREE.MeshBasicMaterial({
  map, transparent: true, depthWrite: false, fog: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
  blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor,
});
const gradient = (w, h, f) => canvasTex(w, h, (g) => {
  const im = g.createImageData(w, h), d = im.data;
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) { const k = f(x / (w - 1), y / (h - 1)); d[i] = 255 * k; d[i + 1] = 226 * k; d[i + 2] = 168 * k; d[i + 3] = 255; }
  g.putImageData(im, 0, 0);
});
const poolTex = gradient(128, 128, (u, v) => { const r = Math.min(1, Math.hypot(u - 0.5, v - 0.5) * 2); return Math.pow(1 - r * r, 2); });
const poolMats = [0.6, 0.35].map((k) => { const m = lighten(poolTex); m.color.setScalar(k); return m; });
// two headlight beams that widen and fade ahead of the kart
// (on the dark road multiplying would hardly show, so these are added)
const beamMat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, fog: false, toneMapped: false, blending: THREE.AdditiveBlending, opacity: 0.5, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, map: gradient(128, 256, (u, v) => {
  const t = 1 - v, w = 0.13 + t * 0.3, near = Math.min(1, t * 9), far = Math.pow(1 - t, 0.8), at = (c) => Math.exp(-(((u - c) / w) ** 2) * 2.2);
  return Math.min(1, (at(0.5 - 0.1 - t * 0.08) + at(0.5 + 0.1 + t * 0.08)) * 0.75) * near * far * Math.min(1, u * 8, (1 - u) * 8);
}) });
const BEAM = new THREE.PlaneGeometry(13, 26).rotateX(-Math.PI / 2).rotateY(Math.PI).translate(0, 0, 14.4);
function headlights() { const m = new THREE.Mesh(BEAM, beamMat); m.position.y = 0.085; m.renderOrder = 3; m.visible = false; return m; }

// a post with an arm over the road, its head at (0, 7.2, 2.6)
const POST = BufferGeometryUtils.mergeBufferGeometries([
  new THREE.CylinderGeometry(0.09, 0.15, 7, 10).translate(0, 3.5, 0), new THREE.CylinderGeometry(0.24, 0.3, 0.5, 10).translate(0, 0.25, 0),
  new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 6.9, 0), new THREE.Vector3(0, 7.6, 0.6), new THREE.Vector3(0, 7.45, 2.4)), 8, 0.07, 8),
  new THREE.CylinderGeometry(0.16, 0.42, 0.3, 14).translate(0, 7.4, 2.6),
]);
const BULB = new THREE.SphereGeometry(0.3, 12, 8).scale(1, 0.5, 1).translate(0, 7.24, 2.6);

// on the island bamboo torches, their flame at (0, 4.1, 0)
const TORCH = BufferGeometryUtils.mergeBufferGeometries([
  new THREE.CylinderGeometry(0.1, 0.13, 3.5, 8).translate(0, 1.75, 0), new THREE.CylinderGeometry(0.34, 0.14, 0.6, 10).translate(0, 3.65, 0),
  ...[0.9, 1.8, 2.7].map((y) => new THREE.TorusGeometry(0.13, 0.03, 5, 10).rotateX(Math.PI / 2).translate(0, y, 0)),
]);
const FIRE = new THREE.SphereGeometry(0.27, 10, 8).scale(1, 1.7, 1).translate(0, 4.1, 0);
const GLOBE_POST = BufferGeometryUtils.mergeBufferGeometries([new THREE.CylinderGeometry(0.09, 0.14, 4.7, 10).translate(0, 2.35, 0), new THREE.CylinderGeometry(0.5, 0.62, 0.35, 14).translate(0, 0.17, 0), new THREE.CylinderGeometry(0.34, 0.16, 0.25, 12).translate(0, 4.75, 0)]);
const GLOBE = new THREE.SphereGeometry(0.46, 16, 12).translate(0, 5.25, 0);
// post and light, their colours, and where the head is: how high and how far over the road
const STYLES = {
  street: { post: POST, bulb: BULB, metal: () => std(0x2a3140, { metalness: 0.5, roughness: 0.45 }), light: 0xfff0cc, y: 7.2, out: 2.6, size: 6 },
  torch: { post: TORCH, bulb: FIRE, metal: () => std(0xa9803f, { roughness: 0.8 }), light: 0xffb54a, y: 4.2, out: 0, size: 5 },
  // on the Moon white globes with a cool light
  globe: { post: GLOBE_POST, bulb: GLOBE, metal: () => std(0xdfe4ea, { metalness: 0.3, roughness: 0.4 }), light: 0xe4f1ff, y: 5.2, out: 0, size: 6, tint: [0.62, 0.88, 1.6], glow: [0.5, 0.72, 1] },
};

const tinted = (m, [r, g, b]) => { const c = m.clone(); c.color.multiply(new THREE.Color(r, g, b)); return c; };

// spots: [x, z, turn]; glows: other lights that only shine [x, y, z, size]
function buildLamps(spots, glows, style = 'street') {
  const look = STYLES[style];
  const g = new THREE.Group(), m4 = new THREE.Matrix4(), n = spots.length;
  const inst = (geo, mat) => { const m = new THREE.InstancedMesh(geo, mat, n); m.frustumCulled = false; g.add(m); return m; };
  const posts = inst(look.post, look.metal()), bulbs = inst(look.bulb, new THREE.MeshBasicMaterial({ color: col(look.light), fog: false }));
  // a wide pool and a brighter one in its middle
  const pools = [34, 20].map((d, i) => inst(new THREE.PlaneGeometry(d, d).rotateX(-Math.PI / 2), look.tint ? tinted(poolMats[i], look.tint) : poolMats[i])), pos = [];
  posts.castShadow = true;
  for (const p of pools) p.renderOrder = 2;
  spots.forEach(([x, z, turn], i) => {
    posts.setMatrixAt(i, m4.makeRotationY(turn).setPosition(x, 0, z)); bulbs.setMatrixAt(i, m4);
    const hx = x + Math.sin(turn) * look.out, hz = z + Math.cos(turn) * look.out;
    m4.makeTranslation(hx + Math.sin(turn) * 5, 0.075, hz + Math.cos(turn) * 5);
    for (const p of pools) p.setMatrixAt(i, m4);
    pos.push(hx, look.y, hz);
  });
  const halo = (list, size) => {
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(list, 3));
    const p = new THREE.Points(geo, new THREE.PointsMaterial({ size, map: soft, color: new THREE.Color(...(look.glow || [1, 0.72, 0.36])), transparent: true, opacity: 0.75, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
    p.renderOrder = 4; g.add(p);
  };
  halo(pos, look.size);
  if (glows.length) halo(glows.flat(), 3.4);
  return g;
}

export { buildLamps, headlights };
