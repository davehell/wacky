import * as THREE from 'three';
import { $, col } from './util.js';
import { skyMaterial, paintSky, skyLight } from './sky.js';

/* ================= Renderer & scene ================= */
// The tone curve: everything up to a bright white shirt keeps its exact colour, only the brightest highlights
// roll off softly instead of burning out. Each colour channel mostly on its own, so a sunlit orange kart
// stays orange; the rest as in Khronos PBR Neutral, which keeps the shades of strongly lit snow and sand.
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }', `
vec3 CustomToneMapping( vec3 color ) {
  color *= toneMappingExposure;
  float peak = max(color.r, max(color.g, color.b));
  if (peak < 0.76) return color;
  vec3 each = mix(color, 1.0 - 0.0576 / (max(color, 0.76) - 0.52), step(0.76, color));
  return mix(color * (1.0 - 0.0576 / (peak - 0.52)) / peak, each, 0.7);
}`);

const stage = $('#stage');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
// 1.5 rather than the screen's full 2: barely softer, with far fewer pixels for the tablet's battery to pay for
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.outputEncoding = THREE.sRGBEncoding;
renderer.toneMapping = THREE.CustomToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
// asking after each new shader whether it compiled waits for the graphics card; only worth it while developing
renderer.debug.checkShaderErrors = import.meta.env.DEV;
stage.appendChild(renderer.domElement);
const MAX_ANISO = renderer.capabilities.getMaxAnisotropy();

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xffffff, 200, 2000);
const camera = new THREE.PerspectiveCamera(66, 1, 0.5, 2600);

// the sky and the lights get their colours from the circuit's theme below
const sky = new THREE.Mesh(new THREE.SphereGeometry(2200, 32, 16), new THREE.MeshBasicMaterial());
scene.add(sky);

const hemi = new THREE.HemisphereLight();
scene.add(hemi);
const sun = new THREE.DirectionalLight();
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -60, right: 60, top: 60, bottom: -60, near: 1, far: 320 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target);

// the direction towards the sun, set by the theme; main.js keeps the light there relative to the player
const sunDir = new THREE.Vector3();
// what the daylight does to things that are not lit by it, such as smoke and dust
const airTint = { value: new THREE.Color(1, 1, 1) };
const skies = new Map();
// Sky, fog and light of a circuit's theme; the sky is painted once and then kept
function setSkyTheme(th) {
  sunDir.set(...(th.sunAt || [70, 140, 50])).normalize();
  airTint.value.setRGB(...(th.air || [1, 1, 1]));
  if (!skies.has(th)) { const tex = paintSky(renderer, th, sunDir); skies.set(th, { mat: skyMaterial(tex), env: skyLight(renderer, tex, th.bounce) }); }
  sky.material = skies.get(th).mat;
  scene.environment = skies.get(th).env;
  // the fog is mixed in after the conversion to screen colours, so for a true match with the horizon its
  // colour is left unconverted
  scene.fog.color.set(th.sky[2]);
  [scene.fog.near, scene.fog.far] = th.fog;
  hemi.color.copy(col(th.hemi[0])); hemi.groundColor.copy(col(th.hemi[1])); hemi.intensity = th.hemi[2];
  sun.color.copy(col(th.sun[0])); sun.intensity = th.sun[1];
}
// the clouds drift slowly round the sky
function updateSky(dt) { sky.material.uniforms.shift.value += dt * 0.0004; }

const fontTextures = [];
function canvasTex(w, h, draw, repeat, usesFont) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.encoding = THREE.sRGBEncoding;
  t.anisotropy = MAX_ANISO;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (usesFont) fontTextures.push({ t, c, draw });
  return t;
}
if (document.fonts && document.fonts.load) {
  document.fonts.load('64px Bungee').then(() => {
    for (const f of fontTextures) { f.draw(f.c.getContext('2d'), f.c.width, f.c.height); f.t.needsUpdate = true; }
  }).catch(() => {});
}

// A repeating texture of plain numbers, not colours: f(x, y) with x, y 0…1 returns three bytes
function dataTex(w, h, f) {
  const d = new Uint8Array(w * h * 4);
  for (let y = 0, k = 0; y < h; y++) for (let x = 0; x < w; x++, k += 4) { const c = f(x / w, y / h); d[k] = c[0]; d[k + 1] = c[1]; d[k + 2] = c[2]; d[k + 3] = 255; }
  const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.anisotropy = MAX_ANISO; t.needsUpdate = true;
  return t;
}
// The relief of a surface from its heights h (S × S numbers 0…1). The rows run down, as in a canvas.
function normalTex(S, h, strength) {
  const at = (x, y) => h[((y + S) % S) * S + ((x + S) % S)];
  return dataTex(S, S, (u, v) => {
    const x = Math.round(u * S), y = S - 1 - Math.round(v * S);
    const dx = (at(x - 1, y) - at(x + 1, y)) * strength, dy = (at(x, y + 1) - at(x, y - 1)) * strength, l = 1 / Math.hypot(dx, dy, 1);
    return [(dx * l * 0.5 + 0.5) * 255, (dy * l * 0.5 + 0.5) * 255, (l * 0.5 + 0.5) * 255];
  });
}

// envMapIntensity: how much of the sky they mirror; kept low, so the animals and karts keep clear colours
const matCache = new Map();
function std(hex, opts) {
  const key = hex + JSON.stringify(opts || {});
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshStandardMaterial(Object.assign({ color: col(hex), roughness: 0.55, envMapIntensity: 0.45 }, opts)));
  return matCache.get(key);
}
function mesh(geo, mat) { const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true; return m; }

// Renders small pictures of models for the menu and the HUD. `frame(obj)` returns the point to look at,
// the radius that has to fit into the picture and the direction the camera looks from.
function snapshots(objects, frame, size = 192) {
  let r = null;
  try {
    r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    r.setPixelRatio(1); r.setSize(size, size); r.outputEncoding = THREE.sRGBEncoding;
    const sc = new THREE.Scene();
    sc.add(new THREE.HemisphereLight(col(0xffffff), col(0x8890aa), 0.9));
    const dl = new THREE.DirectionalLight(0xffffff, 1.2); dl.position.set(3, 5, 6); sc.add(dl);
    const cam = new THREE.PerspectiveCamera(26, 1, 0.1, 60);
    return objects.map((obj) => {
      sc.add(obj);
      obj.updateMatrixWorld(true);
      const { center, radius, dir } = frame(obj);
      cam.position.copy(center).addScaledVector(dir.normalize(), radius / Math.sin((13 * Math.PI) / 180));
      cam.lookAt(center);
      r.render(sc, cam);
      sc.remove(obj);
      return r.domElement.toDataURL('image/png');
    });
  } catch (e) {
    return [];
  } finally {
    if (r) { r.dispose(); if (r.forceContextLoss) r.forceContextLoss(); }
  }
}

export { stage, renderer, MAX_ANISO, scene, camera, sky, sun, sunDir, airTint, canvasTex, dataTex, normalTex, std, mesh, snapshots, setSkyTheme, updateSky };
