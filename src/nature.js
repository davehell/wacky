import * as THREE from 'three';
import { BufferGeometryUtils } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { col, rnd, clamp } from './util.js';
import { canvasTex, dataTex, normalTex } from './render.js';
import { noise, fbm, smooth, mix3 } from './surfaces.js';

/* ================= Nature ================= */
// What grows and rises around the circuits: trees, cacti and rocks, the mountain range on the horizon and
// grass that stands up around the camera. Like everything else it is all generated here.

/* ---------- Trees ---------- */
// A crown is a cloud of cards with a painted twig on each. Their normals point away from the middle of the
// crown, so the light rolls over it as over one soft leafy ball and the single cards are not seen.
// kind: 'leaf', 'needle', 'snowy' (a needle branch under snow) or 'frost' (a bare twig white with frost)
function twigTex(kind) {
  const S = 256;
  const t = canvasTex(S, S, (g) => {
    g.clearRect(0, 0, S, S);
    g.lineCap = 'round';
    if (kind === 'frost') {
      const grow = (x, y, a, l, w) => {
        const x1 = x + Math.cos(a) * l, y1 = y + Math.sin(a) * l;
        g.strokeStyle = '#a9a7ab'; g.lineWidth = w + 1; g.beginPath(); g.moveTo(x + 1, y + 1.5); g.lineTo(x1 + 1, y1 + 1.5); g.stroke();
        g.strokeStyle = '#eef3fa'; g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.lineTo(x1, y1); g.stroke();
        if (l < 11) return;
        for (const s of [-1, 0, 1]) if (s || Math.random() < 0.7) grow(x1, y1, a + s * rnd(0.35, 0.75) + rnd(-0.12, 0.12), l * rnd(0.62, 0.8), Math.max(2, w * 0.72));
      };
      for (const [x, a] of [[S * 0.5, -1.57], [S * 0.44, -2.2], [S * 0.56, -0.95]]) grow(x, S - 8, a, 56, 5.5);
    } else if (kind !== 'leaf') {
      // a drooping spruce branch, its tip at the bottom
      g.strokeStyle = '#5b4a35'; g.lineWidth = 5; g.beginPath(); g.moveTo(S / 2, 6); g.lineTo(S / 2, S - 22); g.stroke();
      for (let i = 0; i < 1100; i++) {
        const f = Math.sqrt(Math.random()), y = 8 + f * (S - 40), side = Math.random() < 0.5 ? -1 : 1, reach = (1 - Math.abs(f - 0.45) * 1.15) * S * 0.46 * Math.random();
        const v = Math.floor(rnd(105, 235)); g.strokeStyle = kind === 'snowy' ? `rgb(${v * 0.3},${v * 0.5},${v * 0.38})` : `rgb(${v * 0.82},${v},${v * 0.8})`; g.lineWidth = rnd(1.6, 3);
        const x = S / 2 + side * reach, yy = y + reach * 0.45;
        g.beginPath(); g.moveTo(x, yy); g.lineTo(x + side * rnd(4, 14), yy + rnd(8, 22)); g.stroke();
      }
      if (kind === 'snowy') {
        // pads of snow, only where there is a branch to carry them
        g.globalCompositeOperation = 'source-atop';
        for (let i = 0; i < 95; i++) { const f = Math.random(), x = S / 2 + rnd(-1, 1) * S * 0.34 * (1 - f * 0.6); g.fillStyle = i % 3 ? '#f4f8fd' : '#d5e1f0'; g.beginPath(); g.ellipse(x, 10 + f * (S - 50), rnd(6, 19), rnd(5, 13), rnd(-0.5, 0.5), 0, 7); g.fill(); }
        g.globalCompositeOperation = 'source-over';
      }
    } else {
      for (let i = 0; i < 125; i++) {
        const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * S * 0.4, x = S / 2 + Math.cos(a) * r, y = S / 2 + Math.sin(a) * r;
        const v = Math.floor(rnd(130, 240)), l = rnd(12, 21);
        g.save(); g.translate(x, y); g.rotate(a + rnd(-0.9, 0.9));
        g.fillStyle = `rgb(${v * 0.92},${v},${v * 0.72})`;
        g.beginPath(); g.moveTo(-l, 0); g.quadraticCurveTo(0, -l * 0.62, l, 0); g.quadraticCurveTo(0, l * 0.62, -l, 0); g.fill();
        g.strokeStyle = 'rgba(40,60,20,0.3)'; g.lineWidth = 1; g.beginPath(); g.moveTo(-l, 0); g.lineTo(l, 0); g.stroke();
        g.restore();
      }
    }
  });
  return t;
}
// Collects cards and plain shapes into one geometry with position, normal, uv and a colour (its shade)
function builder() {
  const pos = [], nor = [], uv = [], colr = [], idx = [];
  return {
    // a square card; dir is where its shading normal points, up the way its texture's top points
    card(p, right, up, w, h, normal, shade) {
      const b = pos.length / 3;
      for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
        const a = (u - 0.5) * w, c = (v - 0.5) * h;
        pos.push(p.x + right.x * a + up.x * c, p.y + right.y * a + up.y * c, p.z + right.z * a + up.z * c);
        nor.push(normal.x, normal.y, normal.z); uv.push(u, v); colr.push(shade, shade, shade);
      }
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    },
    build() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
      g.setIndex(idx);
      return g;
    },
  };
}
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
// blobs: [x, y, z, radius] of the balls that make up the crown
function leafyCrown(blobs, cards) {
  const b = builder(), mid = v3(0, 0, 0);
  let vol = 0, lo = Infinity, hi = -Infinity;
  for (const [x, y, z, r] of blobs) { mid.add(v3(x, y, z).multiplyScalar(r)); vol += r; lo = Math.min(lo, y - r); hi = Math.max(hi, y + r); }
  mid.divideScalar(vol);
  for (const [x, y, z, r] of blobs) {
    const n = Math.round((cards * r) / vol);
    for (let i = 0; i < n; i++) {
      // evenly over the ball, a little inside its surface
      const cy = 1 - (2 * (i + 0.5)) / n, a = i * 2.39996 + x, q = Math.sqrt(1 - cy * cy), out = v3(Math.cos(a) * q, cy, Math.sin(a) * q);
      const p = v3(x, y, z).addScaledVector(out, r * rnd(0.72, 1));
      const nrm = p.clone().sub(mid).normalize().multiplyScalar(0.6).add(out.clone().multiplyScalar(0.55)).add(v3(0, 0.25, 0)).normalize();
      const face = out.clone().add(v3(rnd(-0.7, 0.7), rnd(-0.7, 0.7), rnd(-0.7, 0.7))).normalize();
      const right = v3(0, 1, 0).cross(face).normalize(), up = face.clone().cross(right), s = r * rnd(0.95, 1.35);
      // the underside and the inside of a crown are in its own shade
      b.card(p, right, up, s, s, nrm, clamp(0.6 + (0.45 * (p.y - lo)) / (hi - lo) + rnd(-0.07, 0.07), 0, 1.1));
    }
  }
  return b.build();
}
function spruceCrown() {
  const b = builder(), H = 9.4, base = 1.2, rows = 16;
  for (let k = 0; k < rows; k++) {
    const f = k / (rows - 1), y = base + (H - base) * Math.pow(f, 0.92), R = 2.75 * (1 - f) + 0.35, n = Math.round(9 - f * 4.5);
    for (let i = 0; i < n; i++) {
      const a = ((i + (k % 2) * 0.5) / n) * Math.PI * 2 + rnd(-0.25, 0.25), out = v3(Math.cos(a), 0, Math.sin(a));
      const down = out.clone().multiplyScalar(0.86).add(v3(0, rnd(-0.62, -0.38), 0)).normalize(), right = v3(-out.z, 0, out.x);
      const len = R * rnd(0.95, 1.2);
      const p = v3(0, y + rnd(-0.15, 0.15), 0).addScaledVector(down, len * 0.5);
      b.card(p, right, down.clone().negate(), len * 1.05, len, out.clone().add(v3(0, 0.75, 0)).normalize(), clamp(0.5 + f * 0.45 + rnd(-0.08, 0.08), 0, 1.1));
    }
  }
  // the tip
  for (const a of [0, 1.05, 2.1]) b.card(v3(0, H + 0.1, 0), v3(Math.cos(a), 0, Math.sin(a)), v3(0, 1, 0), 0.8, 1.5, v3(0, 1, 0), 1);
  return b.build();
}
function trunk(h, r0, r1) {
  const g = new THREE.CylinderGeometry(r1, r0, h, 9, 4).translate(0, h / 2, 0), p = g.attributes.position;
  // roots spread at the foot
  for (let i = 0; i < p.count; i++) { const y = p.getY(i), k = 1 + 0.7 * Math.exp(-y * 2.6); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
  g.computeVertexNormals();
  return g;
}
function barkMaterial(light, dark) {
  const S = 128, h = new Float32Array(S * S);
  // long furrows running up the trunk
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) h[y * S + x] = noise((x / S) * 22, (y / S) * 4, 44, 4) * 0.7 + Math.random() * 0.3;
  const map = canvasTex(S, S, (g) => {
    const im = g.createImageData(S, S), d = im.data;
    for (let i = 0; i < S * S; i++) { const c = mix3(dark, light, h[i]); d[i * 4] = c[0]; d[i * 4 + 1] = c[1]; d[i * 4 + 2] = c[2]; d[i * 4 + 3] = 255; }
    g.putImageData(im, 0, 0);
  }, true);
  map.repeat.set(2, 1);
  return new THREE.MeshStandardMaterial({ map, roughness: 1 });
}
// Thin leaves are seen from both sides and lit the same on both: three.js would turn the normal round on the
// back, and half of the leaves would go dark
function thin(sh) {
  sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'));
}
function foliage(map) {
  const m = new THREE.MeshStandardMaterial({ map, vertexColors: true, alphaTest: 0.42, roughness: 0.9, envMapIntensity: 1.1, side: THREE.DoubleSide });
  m.onBeforeCompile = thin;
  return m;
}
// the shadow of a crown needs the holes between the leaves too
const leafShadow = (map) => new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: 0.42, side: THREE.DoubleSide });


/* ---------- Rocks and cacti ---------- */
function rockMaterial() {
  const S = 256, h = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) h[y * S + x] = fbm(x / S, y / S, 6, 6, 120);
  const map = canvasTex(S, S, (g) => {
    const im = g.createImageData(S, S), d = im.data;
    for (let i = 0; i < S * S; i++) { const c = clamp(90 + h[i] * 190 + rnd(-12, 12), 0, 255); d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = c; d[i * 4 + 3] = 255; }
    g.putImageData(im, 0, 0);
  }, true);
  return new THREE.MeshStandardMaterial({ map, normalMap: normalTex(S, h, 9), vertexColors: true, roughness: 0.95 });
}
// a weathered boulder; tint(ny, y) is the colour of a facet by how much it faces up and its height
function boulder(sx, sy, sz, seed, tint) {
  const g = new THREE.IcosahedronGeometry(1, 4), p = g.attributes.position, c = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) + 5, y = p.getY(i) + 5, z = p.getZ(i) + 5;
    // broad dents, then small ones, all by the place only, so the facets stay joined
    const n = noise(x * 1.1 + y * 0.6, z * 1.1 - y * 0.5 + 9, 0x4000, seed) * 0.75 + noise(x * 3.1 + y * 2, z * 3.1 - y * 1.6 + 20, 0x4000, seed) * 0.26 + 0.42;
    p.setXYZ(i, p.getX(i) * n * sx, Math.max(-0.25, p.getY(i) * n) * sy, p.getZ(i) * n * sz);
  }
  g.computeVertexNormals();
  for (let i = 0; i < p.count; i++) c.push(...tint(g.attributes.normal.getY(i), p.getY(i)));
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  return g;
}
// one arm (or the trunk) of a saguaro: a tube with ribs along it and a round end
function cactusArm(points, r) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => v3(...p))), seg = 12, sides = 18, g = new THREE.TubeGeometry(curve, seg, r, sides), p = g.attributes.position, c = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg, mid = curve.getPointAt(t), end = t > 0.9 ? Math.sqrt(Math.max(0.0004, 1 - ((t - 0.9) / 0.1) ** 2)) : 1;
    for (let j = 0; j <= sides; j++) {
      const k = i * (sides + 1) + j, rib = j % 2 ? 0.84 : 1.04, q = end * rib;
      p.setXYZ(k, mid.x + (p.getX(k) - mid.x) * q, mid.y + (p.getY(k) - mid.y) * q, mid.z + (p.getZ(k) - mid.z) * q);
      // dark in the grooves, pale spines on the ribs
      c.push(...(j % 2 ? [0.32, 0.4, 0.3] : [1, 1, 0.86]));
    }
  }
  g.computeVertexNormals();
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  return g;
}
const saguaro = (arms) => BufferGeometryUtils.mergeBufferGeometries([
  cactusArm([[0, -0.2, 0], [0.04, 2.4, 0.02], [0, 5.6, 0]], 0.52),
  ...arms.map(([a, y, out, up]) => { const x = Math.cos(a), z = Math.sin(a); return cactusArm([[x * 0.3, y, z * 0.3], [x * out * 0.75, y + 0.12, z * out * 0.75], [x * out, y + 0.65, z * out], [x * out * 1.03, y + up, z * out * 1.03]], 0.32); }),
]);

/* ---------- Planting ---------- */
// Instances of one plant on a list of spots [x, z, scale, …]. parts: { geo, mat, shadow, tint }, where tint
// is a list of colours to pick from and `bright` how much to lift them
function plant(add, list, parts, { tilt = 0.04, stretch = 0.15 } = {}) {
  if (!list.length) return;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color();
  const meshes = parts.map((p) => {
    const m = new THREE.InstancedMesh(p.geo, p.mat, list.length);
    if (p.shadow) m.customDepthMaterial = p.shadow;
    m.castShadow = true; m.receiveShadow = true; add(m);
    return m;
  });
  list.forEach(([x, z, s], i) => {
    q.setFromEuler(e.set(rnd(-tilt, tilt), rnd(0, 6.28), rnd(-tilt, tilt)));
    m4.compose(v3(x, 0, z), q, v3(s * rnd(0.92, 1.08), s * rnd(1 - stretch, 1 + stretch), s * rnd(0.92, 1.08)));
    parts.forEach((p, n) => {
      meshes[n].setMatrixAt(i, m4);
      if (p.tint) meshes[n].setColorAt(i, c.copy(col(p.tint[i % p.tint.length])).multiplyScalar((p.bright || 1) * rnd(0.88, 1.12)));
    });
  });
}
// the material of a crown and of its shadow
const cards = (k) => { const t = twigTex(k); return { mat: foliage(t), shadow: leafShadow(t) }; };
const leafCards = () => cards('leaf');
// spots: [x, z, scale, random 0…1]; the shares say up to which random number each plant gets a spot
function plantAll(kind, spots, add) {
  const share = (a, b) => spots.filter((s) => s[3] >= a && s[3] < b);
  const birchBark = () => barkMaterial([232, 228, 218], [120, 114, 106]), spruceBark = () => barkMaterial([112, 84, 62], [48, 34, 26]);
  const birchCrown = [[0, 7.6, 0, 1.1], [0.35, 6.3, 0.2, 1.45], [-0.3, 5.0, -0.2, 1.55], [0.1, 3.9, 0.3, 1.2]];
  if (kind === 'meadow') {
    const leaf = cards('leaf'), needle = cards('needle'), oakTrunk = { geo: trunk(3.8, 0.42, 0.26), mat: barkMaterial([134, 112, 86], [58, 45, 34]) };
    // spreading oaks in two shapes, slim light birches and spruces
    plant(add, share(0, 0.27), [oakTrunk, { geo: leafyCrown([[0, 5.6, 0, 2.3], [1.7, 4.7, 0.5, 1.6], [-1.6, 4.9, -0.6, 1.7], [0.2, 4.6, 1.7, 1.5], [-0.2, 4.8, -1.7, 1.5]], 150), ...leaf, tint: [0x5f8f2f, 0x6b9a36, 0x55832c, 0x7aa53f], bright: 2.4 }]);
    plant(add, share(0.27, 0.48), [oakTrunk, { geo: leafyCrown([[0, 6.4, 0, 1.9], [0.9, 5.2, 0.9, 1.8], [-1.1, 4.9, 0.3, 1.8], [0.2, 4.4, -1.1, 1.7]], 130), ...leaf, tint: [0x4f7f2b, 0x648f33, 0x739c3c], bright: 2.4 }]);
    plant(add, share(0.48, 0.62), [{ geo: trunk(5, 0.24, 0.13), mat: birchBark() }, { geo: leafyCrown(birchCrown, 95), ...leaf, tint: [0x8fb54a, 0xa0be52, 0x84aa44], bright: 2.4 }]);
    plant(add, share(0.62, 1), [{ geo: trunk(3, 0.32, 0.22), mat: spruceBark() }, { geo: spruceCrown(), ...needle, tint: [0x4a7a4a, 0x41704a, 0x558350], bright: 2.4 }]);
  } else if (kind === 'snow') {
    // spruces bent under snow, birches white with frost and boulders with a cap of snow
    plant(add, share(0, 0.72), [{ geo: trunk(3, 0.32, 0.22), mat: spruceBark() }, { geo: spruceCrown(), ...cards('snowy'), tint: [0xffffff, 0xe9f2ee, 0xf4f8ff], bright: 1.15 }]);
    plant(add, share(0.72, 0.88), [{ geo: trunk(6, 0.22, 0.09), mat: birchBark() }, { geo: leafyCrown(birchCrown, 70), ...cards('frost'), tint: [0xffffff, 0xe8effa], bright: 1.9 }]);
    const icy = (ny) => (ny > 0.42 ? [1.5, 1.6, 1.72] : [0.42, 0.44, 0.5]), rock = rockMaterial();
    plant(add, share(0.88, 0.95), [{ geo: boulder(2.4, 1.7, 1.9, 1, icy), mat: rock }]);
    plant(add, share(0.95, 1), [{ geo: boulder(1.6, 1.9, 1.5, 2, icy), mat: rock }]);
  } else if (kind === 'desert') {
    const skin = { mat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }), tint: [0x5f7f45, 0x6c8a4c, 0x55753f], bright: 1.7 };
    plant(add, share(0, 0.16), [{ geo: saguaro([[0.3, 2.3, 1.25, 2.3], [3.3, 2.9, 1.1, 1.8]]), ...skin }]);
    plant(add, share(0.16, 0.28), [{ geo: saguaro([[1.2, 1.9, 1.15, 1.7], [3.9, 2.5, 1.3, 2.5], [5.6, 3.2, 0.95, 1.2]]), ...skin }]);
    plant(add, share(0.28, 0.35), [{ geo: saguaro([]), ...skin }]);
    // sandstone: rusty on the sides, dusted with sand on top
    const stone = (ny, y) => { const b = 0.85 + 0.25 * Math.sin(y * 7); return ny > 0.7 ? [0.95, 0.66, 0.42] : [0.72 * b, 0.32 * b, 0.17 * b]; }, rock = rockMaterial();
    plant(add, share(0.35, 0.47), [{ geo: boulder(2.6, 1.6, 2.0, 3, stone), mat: rock }]);
    plant(add, share(0.47, 0.55), [{ geo: boulder(1.7, 2.7, 1.6, 4, stone), mat: rock }]);
    // dry thorny shrubs
    const bush = leafyCrown([[0, 0.7, 0, 0.95], [0.7, 0.5, 0.3, 0.65], [-0.6, 0.45, -0.3, 0.6]], 34), thorn = cards('leaf');
    plant(add, share(0.55, 1), [{ geo: bush, ...thorn, tint: [0x8b8a4a, 0x9c9355, 0x76803f, 0xa38a55], bright: 3.4 }], { stretch: 0.3 });
  }
}

/* ---------- Mountains ---------- */
// a chain of peaks sharpened into ridges, nothing right at the foot; a: 0…1 round the ring, t: 0…1 outwards
function ridges(x, t) {
  let h = 0, amp = 1, p = 9;
  for (let o = 0; o < 5; o++) { const n = 1 - Math.abs(noise(x * p, t * p * 0.42, p, 20 + o) * 2 - 1); h += n * n * amp; amp *= 0.48; p *= 2; }
  return Math.pow(clamp(t * 1.25, 0, 1), 1.55) * h * (0.35 + 0.95 * noise(x * 7, 0.5, 7, 40)) + (smooth(clamp(t * 6, 0, 1)) * noise(x * 40, t * 9, 40, 50)) / 24;
}
// flat-topped mesas with sheer walls and a skirt of rubble
function mesas(x, t) {
  const n = noise(x * 16, t * 4.5, 16, 41) * 0.62 + noise(x * 37, t * 9, 37, 42) * 0.3 + noise(x * 130, t * 26, 130, 43) * 0.08;
  const step = (a, b) => smooth(clamp((n - a) / (b - a), 0, 1));
  return clamp(t * 7, 0, 1) * (step(0.34, 0.52) * 0.16 + step(0.5, 0.545) * (0.42 + 0.3 * noise(x * 11, 0.5, 11, 44)) + step(0.6, 0.635) * 0.34 + t * 0.12);
}
const RANGES = {
  // woods at the foot, meadows, then bare rock and a little snow
  meadow: {
    cols: 300, rows: 34, height: (x, t) => ridges(x, t) * 215, grain: '0.35 + 1.3 * gn',
    colour(h, steep, n) {
      let c = mix3([0.15, 0.25, 0.075], [0.055, 0.115, 0.04], smooth(clamp((n - 0.36) * 5, 0, 1)));
      c = mix3(c, [0.24, 0.225, 0.2], smooth(clamp((h - 95 + (n - 0.5) * 120) / 60 + (steep - 0.35) * 1.5, 0, 1)));
      return mix3(c, [0.82, 0.86, 0.92], smooth(clamp((h - 215 + (n - 0.5) * 110) / 30, 0, 1)) * clamp(1.5 - steep * 1.6, 0, 1));
    },
  },
  // high peaks: dark woods powdered with snow at the foot, snow fields and bare rock where it is too steep
  snow: {
    cols: 300, rows: 34, height: (x, t) => ridges(x, t) * 275, grain: '0.62 + 0.76 * gn',
    colour(h, steep, n) {
      let c = mix3([0.74, 0.81, 0.91], [0.1, 0.15, 0.16], smooth(clamp((n - 0.44) * 6, 0, 1)) * clamp((120 - h) / 50, 0, 0.85));
      return mix3(c, [0.17, 0.18, 0.21], smooth(clamp((steep - 0.3) * 4.5 + (n - 0.5) * 3.2, 0, 1)) * clamp(h / 40, 0, 1) * 0.92);
    },
  },
  desert: { cols: 460, rows: 58, height: (x, t) => mesas(x, t) * 190, grain: '0.7 + 0.6 * gn', colour: (h, steep, n) => mix3([0.62, 0.38, 0.2], [0.5, 0.25, 0.12], clamp(n * 1.4 - 0.3, 0, 1)), strata: true },
};
// One ring of them around the whole circuit
function mountains(kind, cx, cz, r0, add) {
  const range = RANGES[kind], A = range.cols, R = range.rows, r1 = 1500, pos = [], colr = [], idx = [], H = [];
  for (let j = 0; j <= R; j++) for (let i = 0; i <= A; i++) {
    const t = j / R, r = r0 + (r1 - r0) * Math.pow(t, 1.25), a = (i / A) * Math.PI * 2, h = range.height((i % A) / A, t);
    H.push(h); pos.push(cx + Math.cos(a) * r, h - 1.5, cz + Math.sin(a) * r);
  }
  for (let j = 0; j < R; j++) for (let i = 0; i < A; i++) { const k = j * (A + 1) + i; idx.push(k, k + 1, k + A + 1, k + 1, k + A + 2, k + A + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const nor = g.attributes.normal;
  // the ring's first and last column are the same place, so they share a normal as well
  for (let j = 0; j <= R; j++) {
    const p = j * (A + 1), q = p + A, n = v3(nor.getX(p) + nor.getX(q), nor.getY(p) + nor.getY(q), nor.getZ(p) + nor.getZ(q)).normalize();
    nor.setXYZ(p, n.x, n.y, n.z); nor.setXYZ(q, n.x, n.y, n.z);
  }
  for (let j = 0; j <= R; j++) for (let i = 0; i <= A; i++) {
    const k = j * (A + 1) + i, n = fbm((i % A) / A, j / R, 30, 3, 60), c = range.colour(H[k], 1 - nor.getY(k), n), v = 0.85 + n * 0.3;
    colr.push(c[0] * v, c[1] * v, c[2] * v);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
  // treetops and crags too small for the geometry are drawn as grain over it, laid over the world from above
  const grain = dataTex(256, 256, (x, y) => { const v = fbm(x, y, 16, 4, 70); return [v * 255, v * 255, v * 255]; });
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, envMapIntensity: 0.8 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.grain = { value: grain };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec4 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = vec4(position, normal.y);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D grain;\nvarying vec4 vW;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        ${range.strata ? `
        // the walls of the canyon show the layers of the rock
        float along = vW.x + vW.z;
        float band = texture2D(grain, vec2(along / 2600.0, vW.y / 150.0)).r, fine = texture2D(grain, vec2(along / 1900.0 + 0.4, vW.y / 42.0)).r;
        vec3 rock = mix(vec3(0.34, 0.105, 0.045), vec3(0.68, 0.3, 0.13), smoothstep(0.32, 0.62, band));
        rock = mix(rock, vec3(0.8, 0.56, 0.36), smoothstep(0.56, 0.68, fine) * 0.7) * (0.6 + 0.8 * texture2D(grain, vec2(along / 130.0, vW.y / 900.0)).r);
        diffuseColor.rgb = mix(rock, diffuseColor.rgb, smoothstep(0.78, 0.93, vW.w));` : ''}
        float gn = texture2D(grain, vec2(vW.x + vW.y * 0.6, vW.z) / 190.0).r * 0.6 + texture2D(grain, vec2(vW.x, vW.z + vW.y * 0.7) / 47.0).r * 0.4;
        diffuseColor.rgb *= ${range.grain};`);
  };
  mat.customProgramCacheKey = () => 'mountains-' + kind;
  add(new THREE.Mesh(g, mat));
}

/* ---------- Standing grass ---------- */
// Tufts of grass and flowers in a square that moves with the camera: every tuft wraps round to the other
// side when the camera leaves it behind, so a few thousand of them cover the whole meadow in one draw call.
// In the snow only a few dry stalks stick out, in the desert it grows in sparse yellow tufts.
// `mask` is a map of the circuit seen from above, white where grass may grow.
const FIELD = 54;
const field = { cam: { value: new THREE.Vector3() }, time: { value: 0 } };
const GRASS = {
  // count, blades in a tuft, height, colours of the foot and the tip and how much drier (yellower) some tufts are
  meadow: { count: 8000, blades: 8, tall: 1, foot: [0.05, 0.11, 0.022], tip: [0.13, 0.26, 0.045], dry: 0.25, flowers: true },
  snow: { count: 1300, blades: 7, tall: 1.25, foot: [0.3, 0.24, 0.16], tip: [0.55, 0.44, 0.28], dry: 0.2 },
  city: { count: 5000, blades: 8, tall: 0.8, foot: [0.05, 0.11, 0.022], tip: [0.13, 0.26, 0.045], dry: 0.15, flowers: true },
  island: { count: 5200, blades: 8, tall: 1.15, foot: [0.05, 0.13, 0.025], tip: [0.16, 0.34, 0.05], dry: 0.2, flowers: true },
  desert: { count: 1700, blades: 13, tall: 1.35, foot: [0.24, 0.17, 0.07], tip: [0.62, 0.47, 0.2], dry: 0.2 },
};
function standingGrass(kind, mask, area, add) {
  const { count, blades, tall, foot: F, tip: T, dry: D, flowers } = GRASS[kind];
  const pos = [], nor = [], colr = [], base = [], idx = [];
  const petals = [[0.95, 0.95, 0.92], [0.95, 0.72, 0.08], [0.8, 0.09, 0.07], [0.42, 0.3, 0.8]];
  const vert = (x, y, z, c, bx, bz, w) => { pos.push(x, y, z); nor.push(0, 1, 0); colr.push(...c); base.push(bx, bz, w); return pos.length / 3 - 1; };
  for (let n = 0; n < count; n++) {
    const bx = Math.random(), bz = Math.random(), k = rnd(0.75, 1.25), dry = Math.random() * D;
    const foot = F.map((c) => c * k), tip = [(T[0] + dry * 0.3) * k, (T[1] + dry * 0.1) * k, T[2] * k];
    for (let b = 0; b < blades; b++) {
      const a = Math.random() * 6.28, r = rnd(0, 0.5), h = rnd(0.14, 0.42) * tall, lean = rnd(0.04, 0.22), w = rnd(0.014, 0.028), dir = Math.random() * 6.28;
      const x = Math.cos(a) * r, z = Math.sin(a) * r, dx = Math.cos(dir) * w, dz = Math.sin(dir) * w;
      const i = vert(x - dx, 0, z - dz, foot, bx, bz, 0);
      vert(x + dx, 0, z + dz, foot, bx, bz, 0);
      vert(x + Math.cos(a) * lean, h, z + Math.sin(a) * lean, tip, bx, bz, 1);
      idx.push(i, i + 1, i + 2);
    }
    if (flowers && n % 24 === 0) {
      // a flower: a little five-petal star on top of a stalk
      const c = petals[(n / 24) % petals.length], h = rnd(0.28, 0.44), s = rnd(0.055, 0.085), m = vert(0, h, 0, [0.85, 0.6, 0.08], bx, bz, 1);
      for (let p = 0; p <= 10; p++) { const a = (p / 10) * Math.PI * 2, q = p % 2 ? s * 0.45 : s; vert(Math.cos(a) * q, h + 0.03, Math.sin(a) * q, c, bx, bz, 1); }
      for (let p = 1; p <= 10; p++) idx.push(m, m + p, m + p + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
  g.setAttribute('base', new THREE.Float32BufferAttribute(base, 3));
  g.setIndex(idx);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, envMapIntensity: 0.8, side: THREE.DoubleSide });
  mat.onBeforeCompile = (sh) => {
    thin(sh);
    Object.assign(sh.uniforms, { camPos: field.cam, time: field.time, mask: { value: mask }, area: { value: area } });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 base; uniform vec3 camPos; uniform float time; uniform sampler2D mask; uniform vec4 area;')
      .replace('#include <begin_vertex>', `
        vec2 at = base.xy * ${FIELD.toFixed(1)};
        at += floor((camPos.xz - at) / ${FIELD.toFixed(1)} + 0.5) * ${FIELD.toFixed(1)};
        float near = 1.0 - smoothstep(${(FIELD * 0.32).toFixed(1)}, ${(FIELD * 0.5).toFixed(1)}, distance(at, camPos.xz));
        float grow = near * smoothstep(0.45, 0.8, texture2D(mask, (at - area.xy) / area.zw).r);
        vec3 transformed = position * vec3(1.0, grow, 1.0) * step(0.02, grow);
        transformed.xz += at + base.z * vec2(sin(time * 1.7 + at.x * 0.35 + at.y * 0.2), cos(time * 1.3 + at.y * 0.4)) * 0.06;`);
  };
  const m = new THREE.Mesh(g, mat);
  m.frustumCulled = false; m.receiveShadow = true;
  add(m);
}
function updateNature(dt, cam) {
  field.cam.value.copy(cam);
  field.time.value += dt;
}

export { plant, trunk, leafyCrown, leafCards, foliage, leafShadow, boulder, rockMaterial, RANGES, plantAll, mountains, standingGrass, updateNature };
