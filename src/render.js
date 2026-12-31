import * as THREE from 'three';
import { $, col } from './util.js';
import { skyMaterial, paintSky, skyLight } from './sky.js';

/* ================= Renderer & scene ================= */
// A tone curve for circuits with rich light: everything up to a bright white shirt keeps its exact colour,
// only the brightest highlights roll off softly instead of burning out (Khronos PBR Neutral).
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }', `
vec3 CustomToneMapping( vec3 color ) {
  color *= toneMappingExposure;
  float x = min(color.r, min(color.g, color.b));
  color -= x < 0.08 ? x - 6.25 * x * x : 0.04;
  float peak = max(color.r, max(color.g, color.b));
  if (peak < 0.76) return color;
  float d = 0.24, np = 1.0 - d * d / (peak + d - 0.76);
  color *= np / peak;
  return mix(color, vec3(np), 1.0 - 1.0 / (0.05 * (peak - np) + 1.0));
}`);

const stage = $('#stage');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
// 1.5 rather than the screen's full 2: barely softer, with far fewer pixels for the tablet's battery to pay for
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.outputEncoding = THREE.sRGBEncoding;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
stage.appendChild(renderer.domElement);
const MAX_ANISO = renderer.capabilities.getMaxAnisotropy();

const scene = new THREE.Scene();
const HORIZON = 0xcdeafc;
scene.fog = new THREE.Fog(col(HORIZON), 320, 1500);
const camera = new THREE.PerspectiveCamera(66, 1, 0.5, 2600);

const sky = new THREE.Mesh(
  new THREE.SphereGeometry(2200, 32, 16),
  new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(0x3b8fe8) }, mid: { value: new THREE.Color(0x9fd6fb) }, bot: { value: new THREE.Color(HORIZON) } },
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 mid; uniform vec3 bot; varying vec3 vP; void main(){ float h = normalize(vP).y; vec3 c = mix(mid, top, pow(clamp(h*2.0,0.0,1.0),0.7)); c = mix(bot, c, smoothstep(-0.01,0.08,h)); gl_FragColor = vec4(c,1.0); }',
  })
);
scene.add(sky);

const hemi = new THREE.HemisphereLight(col(0xcfe8ff), col(0x5d7f3c), 0.75);
scene.add(hemi);
const sun = new THREE.DirectionalLight(col(0xfff0d4), 1.55);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -60, right: 60, top: 60, bottom: -60, near: 1, far: 320 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target);

// the direction towards the sun, the same as main.js keeps it relative to the player
const SUN_DIR = new THREE.Vector3(70, 140, 50).normalize();
const plainSky = sky.material, richSkies = new Map();
// Sky, fog and light of a circuit's theme
function setSkyTheme(th) {
  const rich = th.nature === 'rich';
  if (rich) {
    if (!richSkies.has(th)) { const tex = paintSky(renderer, th, SUN_DIR); richSkies.set(th, { mat: skyMaterial(tex), env: skyLight(renderer, tex, th.bounce) }); }
    sky.material = richSkies.get(th).mat;
  } else {
    const u = plainSky.uniforms;
    u.top.value.set(th.sky[0]); u.mid.value.set(th.sky[1]); u.bot.value.set(th.sky[2]);
    sky.material = plainSky;
  }
  scene.environment = rich ? richSkies.get(th).env : null;
  const tone = rich ? THREE.CustomToneMapping : THREE.NoToneMapping;
  if (renderer.toneMapping !== tone) {
    renderer.toneMapping = tone;
    // the tone curve is compiled into the shaders
    scene.traverse((o) => { for (const m of [o.material].flat()) if (m) m.needsUpdate = true; });
  }
  // the fog is mixed in after the conversion to screen colours, so for a true match with the horizon it
  // must not be converted
  scene.fog.color.copy(rich ? new THREE.Color(th.sky[2]) : col(th.sky[2]));
  [scene.fog.near, scene.fog.far] = th.fog;
  hemi.color.copy(col(th.hemi[0])); hemi.groundColor.copy(col(th.hemi[1])); hemi.intensity = th.hemi[2];
  sun.color.copy(col(th.sun[0])); sun.intensity = th.sun[1];
}
// the clouds drift slowly round the sky
function updateSky(dt) { if (sky.material.uniforms.shift) sky.material.uniforms.shift.value += dt * 0.0004; }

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

// envMapIntensity: how much of the painted sky they mirror on circuits with rich light; kept low, so the
// animals and karts have the same clear colours everywhere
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

export { stage, renderer, MAX_ANISO, scene, camera, sky, sun, canvasTex, dataTex, normalTex, std, mesh, snapshots, setSkyTheme, updateSky };
