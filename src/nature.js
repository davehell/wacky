import * as THREE from 'three';
import { col, rnd, clamp } from './util.js';
import { canvasTex, dataTex, normalTex } from './render.js';

/* ================= Realistic nature ================= */
// The richer countryside of circuits whose theme has `nature: 'rich'`: leafy trees, a mountain range,
// grass that stands up around the camera and ground textures with a relief. Like everything else it is
// all generated here, there are no image files.

/* ---------- Noise ---------- */
// Tileable value noise: `period` cells across, so a texture made of it repeats without a seam
const HASH = new Float32Array(65536).map(() => Math.random());
const smooth = (t) => t * t * (3 - 2 * t);
function noise(x, y, period, seed = 0) {
  const x0 = Math.floor(x), y0 = Math.floor(y), u = smooth(x - x0), v = smooth(y - y0);
  const w = (n) => ((n % period) + period) % period;
  const h = (i, j) => HASH[(w(i) * 193 + w(j) * 6151 + seed * 9277) & 65535];
  const a = h(x0, y0), b = h(x0 + 1, y0), c = h(x0, y0 + 1), d = h(x0 + 1, y0 + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
// several octaves, 0…1; x and y run 0…1 over one repetition
function fbm(x, y, period, octaves, seed = 0) {
  let s = 0, a = 0.5, n = 0;
  for (let o = 0; o < octaves; o++) { s += a * noise(x * period, y * period, period, seed + o); n += a; a *= 0.5; period *= 2; }
  return s / n;
}
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/* ---------- Ground ---------- */
function groundMaterial() {
  const S = 1024;
  const map = canvasTex(S, S, (g) => {
    g.fillStyle = '#4b7330'; g.fillRect(0, 0, S, S);
    // thousands of short blades, the dark ones first, so the light ones lie on top
    const shades = ['#3f6426', '#476e2a', '#50782f', '#598234', '#628b39', '#6d943f', '#7d9d48'];
    g.lineCap = 'round';
    for (let i = 0; i < 26000; i++) {
      const f = i / 26000, x = Math.random() * S, y = Math.random() * S, a = rnd(-0.9, 0.9) - Math.PI / 2, l = rnd(6, 15);
      g.strokeStyle = shades[clamp(Math.floor(f * 5 + Math.random() * 2.4), 0, 6)];
      g.globalAlpha = 0.75; g.lineWidth = rnd(1, 2.2);
      const dx = Math.cos(a) * l, dy = Math.sin(a) * l;
      // drawn again on the other side when it runs over the edge, so the tile has no seam
      for (const ox of x < 24 ? [0, S] : x > S - 24 ? [0, -S] : [0]) for (const oy of y < 24 ? [0, S] : y > S - 24 ? [0, -S] : [0]) {
        g.beginPath(); g.moveTo(x + ox, y + oy); g.quadraticCurveTo(x + ox + dx * 0.4, y + oy + dy * 0.6, x + ox + dx, y + oy + dy); g.stroke();
      }
    }
    g.globalAlpha = 1;
  }, true);
  map.repeat.set(400, 400);
  const mat = new THREE.MeshStandardMaterial({ map, roughness: 1, envMapIntensity: 0.8, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 });
  // Meadow patches: the same texture seen much larger hides its repetition, slow noise makes some places
  // drier and some lusher
  const patches = dataTex(256, 256, (x, y) => [fbm(x, y, 4, 5, 3) * 255, fbm(x, y, 9, 4, 8) * 255, 0]);
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.patches = { value: patches };
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D patches;')
      .replace('#include <map_fragment>', `
        vec3 g0 = mapTexelToLinear(texture2D(map, vUv)).rgb;
        vec3 g1 = mapTexelToLinear(texture2D(map, vUv * 0.173 + 0.31)).rgb;
        vec2 pn = vec2(texture2D(patches, vUv / 31.0).r, texture2D(patches, vUv / 7.3).g);
        vec3 gr = mix(g0, g1, 0.35);
        float dry = smoothstep(0.46, 0.66, pn.x), lush = smoothstep(0.52, 0.34, pn.x);
        gr *= mix(vec3(1.0), vec3(1.6, 1.22, 1.0), dry) * mix(vec3(1.0), vec3(0.66, 0.84, 0.72), lush);
        gr *= 0.62 + 0.76 * pn.y;
        diffuseColor.rgb *= gr;`);
  };
  return mat;
}

/* ---------- Road, verge, curbs and fence ---------- */
function roadMaterial() {
  const S = 1024, h = new Float32Array(S * S);
  // stones of all sizes, worn smooth where the wheels run
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) h[y * S + x] = Math.random() * 0.55 + noise(x / 3, y / 3, 0x4000) * 0.45;
  const lanes = [0.2, 0.32, 0.68, 0.8];
  const wear = (u) => lanes.reduce((a, l) => a + Math.exp(-(((u - l) / 0.035) ** 2)), 0);
  const map = canvasTex(S, S, (g) => {
    const im = g.createImageData(S, S), d = im.data;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const i = y * S + x, u = x / S, v = y / S, big = fbm(u, v, 5, 4, 1);
      let c = 62 + h[i] * 46 + (big - 0.5) * 38 - wear(u + (big - 0.5) * 0.03) * 13;
      // a light stone here and there
      if (h[i] > 0.93) c += 34;
      d[i * 4] = c; d[i * 4 + 1] = c * 1.005; d[i * 4 + 2] = c * 1.03; d[i * 4 + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    // hairline cracks sealed with tar
    g.strokeStyle = 'rgba(34,34,38,0.4)'; g.lineWidth = 1.5; g.lineJoin = 'round';
    for (let n = 0; n < 3; n++) {
      let x = rnd(100, S - 100), y = rnd(60, S - 260); g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 14; k++) { x += rnd(-9, 9); y += rnd(5, 16); g.lineTo(x, y); }
      g.stroke();
    }
    // painted lines, worn through in places
    const paint = (x, y, w, l) => {
      g.fillStyle = 'rgba(236,236,228,0.92)'; g.fillRect(x, y, w, l);
      for (let k = 0; k < (w * l) / 45; k++) { g.fillStyle = 'rgba(90,90,96,0.35)'; g.fillRect(x + Math.random() * w, y + Math.random() * l, rnd(1, 4), rnd(1, 4)); }
    };
    paint(20, 0, 16, S); paint(S - 36, 0, 16, S); paint(S / 2 - 9, 0, 18, S / 2);
  }, true);
  return new THREE.MeshStandardMaterial({ map, normalMap: normalTex(S, h, 1.1), normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.82, envMapIntensity: 0.7, side: THREE.DoubleSide });
}
// coarse sand and gravel beside the road
function vergeMaterial() {
  const S = 512, h = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) h[y * S + x] = Math.random() * 0.4 + fbm(x / S, y / S, 40, 3, 5) * 0.6;
  const map = canvasTex(S, S, (g) => {
    const im = g.createImageData(S, S), d = im.data;
    for (let i = 0; i < S * S; i++) {
      const x = (i % S) / S, y = Math.floor(i / S) / S, t = clamp(h[i] * 1.1 + (fbm(x, y, 4, 3, 2) - 0.5) * 0.7, 0, 1), c = mix3([128, 104, 70], [216, 192, 146], t);
      d[i * 4] = c[0]; d[i * 4 + 1] = c[1]; d[i * 4 + 2] = c[2]; d[i * 4 + 3] = 255;
    }
    g.putImageData(im, 0, 0);
  }, true);
  return new THREE.MeshStandardMaterial({ map, normalMap: normalTex(S, h, 2), roughness: 1, side: THREE.DoubleSide });
}
// the shortcut: trodden earth with two wheel ruts, pebbles and tufts of grass down the middle
function dirtMaterial() {
  const S = 512, h = new Float32Array(S * S), rut = (u) => Math.exp(-(((u - 0.3) / 0.07) ** 2)) + Math.exp(-(((u - 0.7) / 0.07) ** 2));
  const map = canvasTex(S, S, (g) => {
    const im = g.createImageData(S, S), d = im.data;
    for (let y = 0, i = 0; y < S; y++) for (let x = 0; x < S; x++, i++) {
      const u = x / S, v = y / S, big = fbm(u, v, 5, 4, 12), r = rut(u + (big - 0.5) * 0.06), fine = fbm(u, v, 64, 3, 15);
      h[i] = fine * 0.6 + big * 0.5 + Math.random() * 0.12 - r * 0.35;
      const c = mix3([74, 52, 34], [160, 122, 84], clamp(big * 0.5 + fine * 0.65 - r * 0.22 + 0.05, 0, 1));
      d[i * 4] = c[0]; d[i * 4 + 1] = c[1]; d[i * 4 + 2] = c[2]; d[i * 4 + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    for (let n = 0; n < 420; n++) { const v = Math.floor(rnd(95, 160)), r = rnd(0.8, 2.2); g.fillStyle = `rgb(${v},${v * 0.93},${v * 0.82})`; g.beginPath(); g.ellipse(Math.random() * S, Math.random() * S, r * 1.3, r, Math.random() * 3, 0, 7); g.fill(); }
    g.lineCap = 'round';
    for (let n = 0; n < 600; n++) {
      // in the middle and along both edges
      const e = Math.random(), x = e < 0.4 ? S / 2 + rnd(-26, 26) : e < 0.7 ? rnd(0, 26) : S - rnd(0, 26), y = Math.random() * S;
      g.strokeStyle = ['#50782f', '#5f8a37', '#75803c'][n % 3]; g.globalAlpha = 0.55; g.lineWidth = rnd(0.7, 1.3);
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + rnd(-6, 6), y - rnd(4, 11)); g.stroke();
    }
    g.globalAlpha = 1;
  }, true);
  return new THREE.MeshStandardMaterial({ map, normalMap: normalTex(S, h, 3), roughness: 1, side: THREE.DoubleSide });
}
// straw, for the round bales
function strawMaterial() {
  const map = canvasTex(256, 256, (g) => {
    g.fillStyle = '#a8843c'; g.fillRect(0, 0, 256, 256);
    for (let n = 0; n < 5200; n++) {
      g.strokeStyle = ['#7d5f28', '#b8923f', '#cfab55', '#e0c270', '#efd78e'][clamp(Math.floor((n / 5200) * 4 + Math.random() * 1.6), 0, 4)];
      g.lineWidth = rnd(0.8, 1.8); const x = Math.random() * 256, y = Math.random() * 256, a = rnd(-0.5, 0.5), l = rnd(8, 26);
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
    }
  }, true);
  return new THREE.MeshStandardMaterial({ map, roughness: 1 });
}
// red and white concrete blocks with rounded edges, joints and dirt
function blockTex(w, h, colours, alongX) {
  return canvasTex(w, h, (g) => {
    const L = alongX ? w : h, B = alongX ? h : w;
    const rect = (a, b, la, lb) => (alongX ? g.fillRect(a, b, la, lb) : g.fillRect(b, a, lb, la));
    colours.forEach((c, n) => {
      const a = (n * L) / colours.length, l = L / colours.length;
      g.fillStyle = c; rect(a, 0, l, B);
      g.fillStyle = 'rgba(20,16,14,0.5)'; rect(a, 0, 2, B);
      g.fillStyle = 'rgba(255,255,255,0.22)'; rect(a + 2, 0, 2, B);
    });
    for (let i = 0; i < 1600; i++) { g.fillStyle = `rgba(${Math.random() < 0.6 ? '60,48,38' : '255,255,255'},${rnd(0.03, 0.14)})`; g.fillRect(Math.random() * w, Math.random() * h, rnd(1, 5), rnd(1, 4)); }
    // dirt splashed up from the ground
    if (alongX) { const s = g.createLinearGradient(0, h, 0, h * 0.35); s.addColorStop(0, 'rgba(70,58,38,0.55)'); s.addColorStop(1, 'rgba(70,58,38,0)'); g.fillStyle = s; g.fillRect(0, 0, w, h); }
  }, true);
}
const curbMaterial = () => new THREE.MeshStandardMaterial({ map: blockTex(64, 256, ['#c22f38', '#e4e1d8'], false), roughness: 0.7, side: THREE.DoubleSide });
const fenceMaterial = () => new THREE.MeshStandardMaterial({ map: blockTex(256, 64, ['#cf3b52', '#ece9e2'], true), roughness: 0.75, side: THREE.DoubleSide });

/* ---------- Trees ---------- */
// A crown is a cloud of cards with a painted twig on each. Their normals point away from the middle of the
// crown, so the light rolls over it as over one soft leafy ball and the single cards are not seen.
function twigTex(needles) {
  const S = 256;
  const t = canvasTex(S, S, (g) => {
    g.clearRect(0, 0, S, S);
    g.lineCap = 'round';
    if (needles) {
      // a drooping spruce branch, its tip at the bottom
      g.strokeStyle = '#5b4a35'; g.lineWidth = 5; g.beginPath(); g.moveTo(S / 2, 6); g.lineTo(S / 2, S - 22); g.stroke();
      for (let i = 0; i < 1100; i++) {
        const f = Math.sqrt(Math.random()), y = 8 + f * (S - 40), side = Math.random() < 0.5 ? -1 : 1, reach = (1 - Math.abs(f - 0.45) * 1.15) * S * 0.46 * Math.random();
        const v = Math.floor(rnd(105, 235)); g.strokeStyle = `rgb(${v * 0.82},${v},${v * 0.8})`; g.lineWidth = rnd(1.6, 3);
        const x = S / 2 + side * reach, yy = y + reach * 0.45;
        g.beginPath(); g.moveTo(x, yy); g.lineTo(x + side * rnd(4, 14), yy + rnd(8, 22)); g.stroke();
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

// spots: [x, z, scale, random 0…1]
function plantTrees(spots, add) {
  const leaf = twigTex(false), needle = twigTex(true);
  const leafM = foliage(leaf), needleM = foliage(needle), leafS = leafShadow(leaf), needleS = leafShadow(needle);
  const oakBark = barkMaterial([134, 112, 86], [58, 45, 34]), birchBark = barkMaterial([232, 228, 218], [120, 114, 106]), spruceBark = barkMaterial([112, 84, 62], [48, 34, 26]);
  const oakTrunk = trunk(3.8, 0.42, 0.26), birchTrunk = trunk(5, 0.24, 0.13), spruceTrunk = trunk(3, 0.32, 0.22);
  const kinds = [
    // spreading oaks, two shapes
    { upTo: 0.27, crown: leafyCrown([[0, 5.6, 0, 2.3], [1.7, 4.7, 0.5, 1.6], [-1.6, 4.9, -0.6, 1.7], [0.2, 4.6, 1.7, 1.5], [-0.2, 4.8, -1.7, 1.5]], 150), mat: leafM, shadow: leafS, trunk: oakTrunk, bark: oakBark, tints: [0x5f8f2f, 0x6b9a36, 0x55832c, 0x7aa53f] },
    { upTo: 0.48, crown: leafyCrown([[0, 6.4, 0, 1.9], [0.9, 5.2, 0.9, 1.8], [-1.1, 4.9, 0.3, 1.8], [0.2, 4.4, -1.1, 1.7]], 130), mat: leafM, shadow: leafS, trunk: oakTrunk, bark: oakBark, tints: [0x4f7f2b, 0x648f33, 0x739c3c] },
    // slim light birches
    { upTo: 0.62, crown: leafyCrown([[0, 7.6, 0, 1.1], [0.35, 6.3, 0.2, 1.45], [-0.3, 5.0, -0.2, 1.55], [0.1, 3.9, 0.3, 1.2]], 95), mat: leafM, shadow: leafS, trunk: birchTrunk, bark: birchBark, tints: [0x8fb54a, 0xa0be52, 0x84aa44] },
    { upTo: 1, crown: spruceCrown(), mat: needleM, shadow: needleS, trunk: spruceTrunk, bark: spruceBark, tints: [0x4a7a4a, 0x41704a, 0x558350] },
  ];
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color();
  let from = 0;
  for (const k of kinds) {
    const list = spots.filter((s) => s[3] >= from && s[3] < k.upTo);
    from = k.upTo;
    const crown = new THREE.InstancedMesh(k.crown, k.mat, list.length), stem = new THREE.InstancedMesh(k.trunk, k.bark, list.length);
    list.forEach(([x, z, s], i) => {
      q.setFromEuler(e.set(rnd(-0.04, 0.04), rnd(0, 6.28), rnd(-0.04, 0.04)));
      m4.compose(v3(x, 0, z), q, v3(s * rnd(0.92, 1.08), s * rnd(0.9, 1.2), s * rnd(0.92, 1.08)));
      crown.setMatrixAt(i, m4); stem.setMatrixAt(i, m4);
      c.copy(col(k.tints[i % k.tints.length])).multiplyScalar(rnd(2.1, 2.7));
      crown.setColorAt(i, c);
    });
    crown.customDepthMaterial = k.shadow;
    for (const m of [stem, crown]) { m.castShadow = true; m.receiveShadow = true; add(m); }
  }
}

/* ---------- Mountains ---------- */
// One ring of hills around the whole circuit: woods at the foot, meadows, then bare rock and a little snow
function mountains(cx, cz, r0, add) {
  const A = 300, R = 34, r1 = 1500, pos = [], colr = [], idx = [];
  const height = (a, t) => {
    const x = a / A;
    // a chain of peaks sharpened into ridges, nothing right at the foot
    let h = 0, amp = 1, p = 9;
    for (let o = 0; o < 5; o++) { const n = 1 - Math.abs(noise(x * p, t * p * 0.42, p, 20 + o) * 2 - 1); h += n * n * amp; amp *= 0.48; p *= 2; }
    const range = 0.35 + 0.95 * noise(x * 7, 0.5, 7, 40);
    return Math.pow(clamp(t * 1.25, 0, 1), 1.55) * h * range * 215 + smooth(clamp(t * 6, 0, 1)) * 9 * noise(x * 40, t * 9, 40, 50);
  };
  const forest = [0.055, 0.115, 0.04], meadow = [0.15, 0.25, 0.075], rock = [0.24, 0.225, 0.2], snow = [0.82, 0.86, 0.92];
  const H = [];
  for (let j = 0; j <= R; j++) for (let i = 0; i <= A; i++) {
    const t = j / R, r = r0 + (r1 - r0) * Math.pow(t, 1.25), a = (i / A) * Math.PI * 2, h = height(i % A, t);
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
    const k = j * (A + 1) + i, h = H[k], steep = 1 - nor.getY(k), x = (i % A) / A, n = fbm(x, j / R, 30, 3, 60);
    let c = mix3(meadow, forest, smooth(clamp((n - 0.36) * 5, 0, 1)));
    c = mix3(c, rock, smooth(clamp((h - 95 + (n - 0.5) * 120) / 60 + (steep - 0.35) * 1.5, 0, 1)));
    c = mix3(c, snow, smooth(clamp((h - 215 + (n - 0.5) * 110) / 30, 0, 1)) * clamp(1.5 - steep * 1.6, 0, 1));
    const v = 0.85 + n * 0.3;
    colr.push(c[0] * v, c[1] * v, c[2] * v);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
  // treetops and crags too small for the geometry are drawn as grain over it, laid over the world from above
  const grain = dataTex(256, 256, (x, y) => { const v = fbm(x, y, 16, 4, 70); return [v * 255, v * 255, v * 255]; });
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, envMapIntensity: 0.8 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.grain = { value: grain };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D grain;\nvarying vec3 vW;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float gn = texture2D(grain, vec2(vW.x + vW.y * 0.6, vW.z) / 190.0).r * 0.6 + texture2D(grain, vec2(vW.x, vW.z + vW.y * 0.7) / 47.0).r * 0.4;
        diffuseColor.rgb *= 0.35 + 1.3 * gn;`);
  };
  add(new THREE.Mesh(g, mat));
}

/* ---------- Standing grass ---------- */
// Tufts of grass and flowers in a square that moves with the camera: every tuft wraps round to the other
// side when the camera leaves it behind, so a few thousand of them cover the whole meadow in one draw call.
// `mask` is a map of the circuit seen from above, white where grass may grow.
const FIELD = 54;
const field = { cam: { value: new THREE.Vector3() }, time: { value: 0 } };
function standingGrass(mask, area, add) {
  const N = 8000, pos = [], nor = [], colr = [], base = [], idx = [];
  const petals = [[0.95, 0.95, 0.92], [0.95, 0.72, 0.08], [0.8, 0.09, 0.07], [0.42, 0.3, 0.8]];
  const vert = (x, y, z, c, bx, bz, w) => { pos.push(x, y, z); nor.push(0, 1, 0); colr.push(...c); base.push(bx, bz, w); return pos.length / 3 - 1; };
  for (let n = 0; n < N; n++) {
    const bx = Math.random(), bz = Math.random(), k = rnd(0.75, 1.25), dry = Math.random() * 0.25;
    const foot = [0.05 * k, 0.11 * k, 0.022 * k], tip = [(0.13 + dry * 0.3) * k, (0.26 + dry * 0.1) * k, 0.045 * k];
    for (let b = 0; b < 8; b++) {
      const a = Math.random() * 6.28, r = rnd(0, 0.5), h = rnd(0.14, 0.42), lean = rnd(0.04, 0.22), w = rnd(0.014, 0.028), dir = Math.random() * 6.28;
      const x = Math.cos(a) * r, z = Math.sin(a) * r, dx = Math.cos(dir) * w, dz = Math.sin(dir) * w;
      const i = vert(x - dx, 0, z - dz, foot, bx, bz, 0);
      vert(x + dx, 0, z + dz, foot, bx, bz, 0);
      vert(x + Math.cos(a) * lean, h, z + Math.sin(a) * lean, tip, bx, bz, 1);
      idx.push(i, i + 1, i + 2);
    }
    if (n % 24 === 0) {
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

export { groundMaterial, roadMaterial, vergeMaterial, curbMaterial, fenceMaterial, dirtMaterial, strawMaterial, plantTrees, mountains, standingGrass, updateNature };
