import * as THREE from 'three';
import { rnd, clamp, col } from './util.js';
import { canvasTex, std, mesh } from './render.js';
import { noise, smooth, mix3, groundMaterial } from './surfaces.js';
import { RANGES, plant, leafyCrown, leafCards, trunk } from './nature.js';
import { time, addMover, dye, join, ball, circling, flock } from './life.js';

/* ================= The city ================= */
// Streets of colourful old houses with shops, modern towers behind them, a town hall whose clock shows the
// real time, parks, a big wheel, fountains and trams. In the evening the windows light up.

const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
const pick = (l) => l[Math.floor(Math.random() * l.length)];
const paint = (o) => std(0xffffff, { vertexColors: true, roughness: 0.6, ...o });
const box = (hex, w, h, d, x, y, z) => dye(new THREE.BoxGeometry(w, h, d).translate(x, y, z), hex);
const tube = (hex, r0, r1, h, x, y, z, seg = 12) => dye(new THREE.CylinderGeometry(r1, r0, h, seg).translate(x, y + h / 2, z), hex);

/* ---------- Walls ---------- */
// A picture of a wall and another one of the light in its windows, drawn together: draw(g, lit) gets both
function wall(w, h, draw, opts) {
  const night = document.createElement('canvas'); night.width = w; night.height = h;
  const e = night.getContext('2d'); e.fillStyle = '#000'; e.fillRect(0, 0, w, h);
  const map = canvasTex(w, h, (g) => draw(g, e), true), emissiveMap = canvasTex(w, h, (g) => g.drawImage(night, 0, 0), true);
  return new THREE.MeshStandardMaterial({ map, emissiveMap, emissive: new THREE.Color(1, 1, 1), emissiveIntensity: 0, vertexColors: true, roughness: 0.8, envMapIntensity: 0.7, ...opts });
}
const WARM = ['#ffd27a', '#ffc35a', '#ffe0a0', '#ffb84d', '#fff0c8'];
// four windows by four floors of an old house; arched: round tops and no shutters
function oldWall(arched) {
  return wall(512, 512, (g, e) => {
    g.fillStyle = '#f4f2ee'; g.fillRect(0, 0, 512, 512);
    for (let n = 0; n < 2600; n++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '120,110,100' : '255,255,255'},${rnd(0.02, 0.09)})`; g.fillRect(rnd(0, 512), rnd(0, 512), rnd(2, 9), rnd(1, 5)); }
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
      const x = c * 128 + 35, y = r * 128 + 24, w = 58, h = 80, on = Math.random() < 0.55, shape = (k, d) => { k.beginPath(); if (arched) { k.moveTo(x - d, y + h + d); k.lineTo(x - d, y + 26); k.arc(x + w / 2, y + 26, w / 2 + d, Math.PI, 0); k.lineTo(x + w + d, y + h + d); k.closePath(); } else k.rect(x - d, y - d, w + d * 2, h + d * 2); };
      g.fillStyle = 'rgba(70,60,54,0.35)'; g.save(); g.translate(3, 5); shape(g, 9); g.fill(); g.restore();
      g.fillStyle = '#ffffff'; shape(g, 9); g.fill();
      const s = g.createLinearGradient(x, y, x + w, y + h); s.addColorStop(0, '#8fb4cc'); s.addColorStop(0.45, '#4a6a84'); s.addColorStop(1, '#2c4258'); g.fillStyle = s; shape(g, 0); g.fill();
      // curtains, then the cross of the window
      g.save(); shape(g, 0); g.clip(); g.fillStyle = pick(['rgba(255,250,240,0.75)', 'rgba(255,226,190,0.7)', 'rgba(220,236,255,0.6)']); g.beginPath(); g.moveTo(x, y - 9); g.quadraticCurveTo(x + 24, y + 30, x + 5, y + h); g.lineTo(x - 2, y + h); g.lineTo(x - 2, y - 9); g.moveTo(x + w, y - 9); g.quadraticCurveTo(x + w - 24, y + 30, x + w - 5, y + h); g.lineTo(x + w + 2, y + h); g.lineTo(x + w + 2, y - 9); g.fill(); g.restore();
      if (on) { const q = e.createLinearGradient(0, y, 0, y + h); q.addColorStop(0, pick(WARM)); q.addColorStop(1, '#c9782a'); e.fillStyle = q; shape(e, 0); e.fill(); e.fillStyle = '#1a0f06'; e.fillRect(x + w / 2 - 3, y - 8, 6, h + 8); e.fillRect(x, y + 28, w, 5); }
      g.fillStyle = '#ffffff'; g.fillRect(x + w / 2 - 3, y - 8, 6, h + 8); g.fillRect(x, y + 28, w, 5);
      g.fillStyle = '#e4dfd6'; g.fillRect(x - 15, y + h + 7, w + 30, 9); g.fillStyle = 'rgba(70,60,54,0.4)'; g.fillRect(x - 13, y + h + 16, w + 26, 3);
      if (!arched) { g.fillStyle = '#9fb59a'; for (const k of [x - 31, x + w + 9]) { g.fillRect(k, y - 6, 22, h + 12); g.fillStyle = 'rgba(40,60,44,0.35)'; for (let l = 0; l < 14; l++) g.fillRect(k + 2, y - 2 + l * 6, 18, 2); g.fillStyle = '#9fb59a'; } }
      // a box of flowers under some of them
      if (Math.random() < 0.4) { g.fillStyle = '#8a5a30'; g.fillRect(x - 6, y + h - 3, w + 12, 11); for (let n = 0; n < 34; n++) { g.fillStyle = n % 3 ? pick(['#e8344e', '#ff6f91', '#ffd23f', '#ffffff']) : '#4c8a35'; g.beginPath(); g.arc(rnd(x - 5, x + w + 5), y + h - rnd(2, 13), rnd(2.5, 4.5), 0, 7); g.fill(); } }
    }
  });
}
// the ground floor: two shop windows, a door and another window
const shopWall = () => wall(512, 192, (g, e) => {
  g.fillStyle = '#e9e5dd'; g.fillRect(0, 0, 512, 192); g.fillStyle = 'rgba(60,54,50,0.55)'; g.fillRect(0, 168, 512, 24);
  for (let c = 0; c < 4; c++) {
    const door = c === 2, x = c * 128 + (door ? 30 : 10), w = door ? 68 : 108, y = 50, h = door ? 136 : 108;
    g.fillStyle = '#3c2c22'; g.fillRect(x - 6, y - 6, w + 12, h + 12);
    const s = g.createLinearGradient(x, y, x + w, y + h); s.addColorStop(0, '#9cc0d6'); s.addColorStop(0.5, '#56748c'); s.addColorStop(1, '#34495c'); g.fillStyle = s; g.fillRect(x, y, w, h);
    const q = e.createLinearGradient(0, y, 0, y + h); q.addColorStop(0, '#ffe2a6'); q.addColorStop(1, '#e09a44'); e.fillStyle = q; e.fillRect(x, y, w, h);
    // goods of all shapes and colours
    if (!door) for (let n = 0; n < 9; n++) { const px = x + 8 + n * 11, r = rnd(6, 13), hue = pick(['#ef476f', '#ffc93c', '#06b6a4', '#3a86ff', '#8338ec', '#fb5607', '#ffffff']); for (const k of [g, e]) { k.fillStyle = hue; k.globalAlpha = k === e ? 0.55 : 1; k.beginPath(); if (n % 2) k.arc(px, y + h - r - 2, r, 0, 7); else k.rect(px - r * 0.7, y + h - r * 2.4, r * 1.4, r * 2.4); k.fill(); k.globalAlpha = 1; } }
    else { for (const k of [g, e]) { k.fillStyle = k === g ? '#5a3a24' : '#120a04'; k.fillRect(x, y + 74, w, 62); k.fillRect(x + w / 2 - 3, y, 6, h); } g.fillStyle = '#ffc93c'; g.beginPath(); g.arc(x + w / 2 + 11, y + 82, 4, 0, 7); g.fill(); }
    g.fillStyle = 'rgba(255,255,255,0.28)'; g.beginPath(); g.moveTo(x + 10, y); g.lineTo(x + 34, y); g.lineTo(x + 8, y + h * 0.6); g.lineTo(x, y + h * 0.6); g.lineTo(x, y + 20); g.fill();
  }
});
// eight by eight panes of a glass tower
const glassWall = (dark, light, line) => wall(512, 512, (g, e) => {
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
    const x = c * 64, y = r * 64, t = clamp(noise(c * 0.6 + r * 0.15, r * 0.5, 0x4000, 300) + rnd(-0.12, 0.12), 0, 1), k = mix3(dark, light, t);
    const s = g.createLinearGradient(x, y, x + 64, y + 64); s.addColorStop(0, `rgb(${k.map((v) => Math.min(255, v * 1.14)).join()})`); s.addColorStop(1, `rgb(${k.map((v) => v * 0.86).join()})`); g.fillStyle = s; g.fillRect(x, y, 64, 64);
    if (Math.random() < 0.42) { e.globalAlpha = rnd(0.45, 1); e.fillStyle = pick([...WARM, '#dff0ff']); e.fillRect(x + 4, y + 9, 56, 46); e.globalAlpha = 1; }
    g.fillStyle = line; g.fillRect(x, y, 64, 7); g.fillRect(x, y, 3, 64);
  }
}, { roughness: 0.22, metalness: 0.25, envMapIntensity: 1 });
const tileTex = () => canvasTex(256, 256, (g) => {
  g.fillStyle = '#8c8c8c'; g.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 16; y++) for (let x = -1; x < 16; x++) { const v = rnd(190, 255), px = x * 16 + (y % 2) * 8; g.fillStyle = `rgb(${v},${v * 0.97},${v * 0.94})`; g.beginPath(); g.moveTo(px + 0.8, y * 16); g.lineTo(px + 15.2, y * 16); g.lineTo(px + 15.2, y * 16 + 9); g.arc(px + 8, y * 16 + 8, 7.2, 0, Math.PI); g.fill(); }
}, true);
const SHOPS = [['ZMRZLINA', '#ff7fa8'], ['PEKÁRNA', '#c2703a'], ['KINO', '#8338ec'], ['KNIHY', '#2f6fb0'], ['BONBONY', '#ef476f'], ['HOTEL', '#14213d'], ['KAVÁRNA', '#6b4426'], ['MUZEUM', '#1f8a70']];
const signTex = () => canvasTex(1024, 512, (g) => SHOPS.forEach(([t, c], n) => {
  const x = (n % 2) * 512, y = Math.floor(n / 2) * 128; g.fillStyle = c; g.fillRect(x, y, 512, 128); g.strokeStyle = '#fff4d6'; g.lineWidth = 7; g.strokeRect(x + 10, y + 10, 492, 108);
  g.fillStyle = '#fff4d6'; g.font = '66px Bungee, Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x + 256, y + 69, 460);
}), false, true);

/* ---------- Building ---------- */
// Collects flat faces by material, so the whole city ends up in a handful of meshes
function pile() {
  const parts = {}, m = new THREE.Matrix4();
  const at = (x, y, z, turn) => m.makeRotationY(turn).setPosition(x, y, z);
  // corners go round against the clock as seen from outside; uv: [u0, v0, u1, v1]
  function face(kind, pts, hue, uv = [0, 0, 1, 1]) {
    const q = (parts[kind] ??= { pos: [], nor: [], uv: [], colr: [], idx: [] }), b = q.pos.length / 3, w = pts.map((p) => v3(...p).applyMatrix4(m)), n = w[1].clone().sub(w[0]).cross(w[2].clone().sub(w[0])).normalize(), c = col(hue), at4 = [[uv[0], uv[1]], [uv[2], uv[1]], [uv[2], uv[3]], [uv[0], uv[3]]];
    w.forEach((p, i) => { q.pos.push(p.x, p.y, p.z); q.nor.push(n.x, n.y, n.z); q.uv.push(...at4[i]); q.colr.push(c.r, c.g, c.b); });
    q.idx.push(b, b + 1, b + 2); if (pts.length > 3) q.idx.push(b, b + 2, b + 3);
  }
  // the four sides of a block from y0 to y1 and its top; f(width, side) gives the uv of each side
  function sides(kind, x0, x1, z0, z1, y0, y1, hue, f = () => undefined) {
    face(kind, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], hue, f(x1 - x0, 0)); face(kind, [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], hue, f(x1 - x0, 2));
    face(kind, [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], hue, f(z1 - z0, 1)); face(kind, [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], hue, f(z1 - z0, 3));
  }
  const block = (hue, x0, x1, z0, z1, y0, y1) => { sides('plain', x0, x1, z0, z1, y0, y1, hue); face('plain', [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], hue); face('plain', [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], hue); };
  function meshes(mats, root) {
    for (const [kind, q] of Object.entries(parts)) {
      const g = new THREE.BufferGeometry();
      for (const [name, a, n] of [['position', q.pos, 3], ['normal', q.nor, 3], ['uv', q.uv, 2], ['color', q.colr, 3]]) g.setAttribute(name, new THREE.Float32BufferAttribute(a, n));
      g.setIndex(q.idx); const o = mesh(g, mats[kind]); o.castShadow = kind !== 'sign'; root.add(o);
    }
  }
  return { at, face, sides, block, meshes };
}
const PLASTER = [0xf7c873, 0xf2a07b, 0xf6e3b4, 0xa9cfe0, 0xf3b6b0, 0xbfd8a8, 0xe9d3f0, 0xfff1d6, 0xe98f74, 0x9fd0c0, 0xf5d547], TILES = [0xc8553a, 0xb5472f, 0xd06a42, 0x9a4634, 0x6d7480], BAY = 2.5, FLOOR = 3.1, SHOP = 3.9;
// An old house standing at the origin with its front to +z: shops, floors with windows and a tiled roof.
function house(b, bays, D, floors, roofKind, shop, glows) {
  const W = bays * BAY, x0 = -W / 2, x1 = W / 2, hue = pick(PLASTER), tile = pick(TILES), style = Math.random() < 0.5 ? 'old' : 'arch', top = SHOP + floors * FLOOR, u = Math.floor(rnd(0, 4)) / 4, v = Math.floor(rnd(0, 4)) / 4, trim = 0xfbf6ea;
  b.sides('shop', x0, x1, -D, 0, 0, SHOP, 0xffffff, (w) => [u, 0, u + Math.round(w / BAY) / 4, 1]);
  b.sides(style, x0, x1, -D, 0, SHOP, top, hue, (w, s) => [u + s / 4, v, u + s / 4 + Math.round(w / BAY) / 4, v + floors / 4]);
  b.block(trim, x0 - 0.1, x1 + 0.1, -D - 0.1, 0.22, SHOP - 0.1, SHOP + 0.18); b.block(trim, x0 - 0.15, x1 + 0.15, -D - 0.25, 0.4, top - 0.25, top + 0.2);
  const y = top + 0.2, o = 0.5, window1 = (X, Y, Z, w) => b.face(style, [[X - w / 2, Y, Z], [X + w / 2, Y, Z], [X + w / 2, Y + w * 1.15, Z], [X - w / 2, Y + w * 1.15, Z]], hue, [u, v, u + 0.25, v + 0.25]);
  if (roofKind === 'gable') {
    // its pointed gable looks at the street
    const h = y + W * 0.62, L = Math.hypot(W / 2 + o, W * 0.62 + o * 1.24);
    b.face('plain', [[x0, y, 0], [x1, y, 0], [0, h, 0]], hue); b.face('plain', [[x1, y, -D], [x0, y, -D], [0, h, -D]], hue);
    b.face('roof', [[x1 + o, y - o * 1.24, 0.5], [x1 + o, y - o * 1.24, -D - 0.3], [0, h, -D - 0.3], [0, h, 0.5]], tile, [0, 0, D / 4, L / 4]); b.face('roof', [[x0 - o, y - o * 1.24, -D - 0.3], [x0 - o, y - o * 1.24, 0.5], [0, h, 0.5], [0, h, -D - 0.3]], tile, [0, 0, D / 4, L / 4]);
    window1(0, y + W * 0.1, 0.06, 2.3);
    for (const s of [-1, 1]) b.face('plain', s > 0 ? [[x1 + 0.5, y - 0.75, 0.52], [x1 + 0.5, y - 0.3, 0.52], [0, h + 0.14, 0.52], [0, h - 0.34, 0.52]] : [[x0 - 0.5, y - 0.3, 0.52], [x0 - 0.5, y - 0.75, 0.52], [0, h - 0.34, 0.52], [0, h + 0.14, 0.52]], trim);
  } else {
    // the slope towards the street with little windows in it; steep: an attic storey with a flat top
    const steep = roofKind === 'steep', zr = steep ? -1.7 : -D / 2, h = y + (steep ? 3.5 : D * 0.44), L = Math.hypot(zr - o, h - y) / 4, zb = steep ? -D + 1.7 : zr;
    b.face('roof', [[x0 - 0.2, y, o], [x1 + 0.2, y, o], [x1 + 0.2, h, zr], [x0 - 0.2, h, zr]], tile, [0, 0, W / 4, L]); b.face('roof', [[x1 + 0.2, y, -D - o], [x0 - 0.2, y, -D - o], [x0 - 0.2, h, zb], [x1 + 0.2, h, zb]], tile, [0, 0, W / 4, L]);
    if (steep) { b.face('plain', [[x0 - 0.2, h, zr], [x1 + 0.2, h, zr], [x1 + 0.2, h, zb], [x0 - 0.2, h, zb]], 0x6a6f78); b.face('plain', [[x1 + 0.2, y, o], [x1 + 0.2, y, -D - o], [x1 + 0.2, h, zb], [x1 + 0.2, h, zr]], tile); b.face('plain', [[x0 - 0.2, y, -D - o], [x0 - 0.2, y, o], [x0 - 0.2, h, zr], [x0 - 0.2, h, zb]], tile); }
    else { b.face('plain', [[x1, y, 0], [x1, y, -D], [x1, h - 0.2, zr]], hue); b.face('plain', [[x0, y, -D], [x0, y, 0], [x0, h - 0.2, zr]], hue); }
    for (let n = 0; n < bays; n += 2) {
      const X = x0 + (n + (bays % 2 ? 0.5 : 1)) * BAY, Y = y + 0.35, z = steep ? 0.1 : -0.9;
      if (X > x1 - 0.8) continue;
      b.sides('plain', X - 0.85, X + 0.85, z - 3, z, Y, Y + 1.95, hue); window1(X, Y, z + 0.04, 1.6);
      b.face('roof', [[X + 1.05, Y + 1.8, z + 0.25], [X + 1.05, Y + 1.8, z - 3.4], [X, Y + 2.65, z - 3.4], [X, Y + 2.65, z + 0.25]], tile, [0, 0, 0.9, 0.33]); b.face('roof', [[X - 1.05, Y + 1.8, z - 3.4], [X - 1.05, Y + 1.8, z + 0.25], [X, Y + 2.65, z + 0.25], [X, Y + 2.65, z - 3.4]], tile, [0, 0, 0.9, 0.33]); b.face('plain', [[X - 0.9, Y + 1.9, z + 0.02], [X + 0.9, Y + 1.9, z + 0.02], [X, Y + 2.6, z + 0.02]], hue);
    }
    for (const X of [x0 + 1, x1 - 1]) if (Math.random() < 0.7) { b.block(0xa85a42, X - 0.45, X + 0.45, zr - 1.4, zr - 0.5, h - 2, h + 1.1); b.block(0xe8e2d4, X - 0.55, X + 0.55, zr - 1.5, zr - 0.4, h + 1.1, h + 1.3); }
  }
  if (shop === null) return;
  // a striped awning and the name of the shop
  const c = Math.floor(shop / 2), cu = (shop % 2) / 2, cv = 1 - (c + 1) / 4, stripe = pick([0xef476f, 0x2f9e8f, 0x3a7bd5, 0xf08a24, 0x8a4fd0]), n = bays * 2, w = W / n;
  b.face('sign', [[-3, SHOP - 0.95, 0.3], [3, SHOP - 0.95, 0.3], [3, SHOP + 0.5, 0.3], [-3, SHOP + 0.5, 0.3]], 0xffffff, [cu, cv, cu + 0.5, cv + 0.25]); b.block(0x2a2018, -3.08, 3.08, 0, 0.28, SHOP - 1.03, SHOP + 0.58);
  for (let i = 0; i < n; i++) { const a = x0 + i * w, q = i % 2 ? 0xfdfaf2 : stripe; for (const k of [1, -1]) { const p = [[a, 2.25, 1.75], [a + w, 2.25, 1.75], [a + w, 2.95, 0.02], [a, 2.95, 0.02]]; b.face('plain', k > 0 ? p : p.map((r) => [r[0], r[1] - 0.02, r[2]]).reverse(), q); } b.face('plain', [[a, 1.95, 1.76], [a + w, 1.95, 1.76], [a + w, 2.25, 1.76], [a, 2.25, 1.76]], q); }
  glows.push(shop);
}
// a modern block: glass or plastered, sometimes with a smaller block on top of it
function tower(b, W, D, H, kind) {
  const glass = kind.startsWith('glass'), hue = glass ? 0xffffff : pick([0xe8e2d6, 0xd8cfc2, 0xc9d3da, 0xe6c9a8, 0xd9a58a]), pu = glass ? 12 : 10, pv = glass ? 26 : 12.4, u = Math.floor(rnd(0, 8)) / 8, v = Math.floor(rnd(0, 8)) / 8;
  const level = (w, d, y0, y1) => { b.sides(kind, -w / 2, w / 2, -d / 2, d / 2, y0, y1, hue, (k, s) => [u + s / 8, v, u + s / 8 + Math.round((k / pu) * (glass ? 8 : 4)) / (glass ? 8 : 4), v + Math.round(((y1 - y0) / pv) * 8) / 8]); b.block(glass ? 0xb9c6d2 : 0xf4efe4, -w / 2 - 0.25, w / 2 + 0.25, -d / 2 - 0.25, d / 2 + 0.25, y1, y1 + 0.9); };
  level(W, D, 0, H);
  if (H > 34 && Math.random() < 0.6) { const h = H + rnd(5, 14); level(W * 0.62, D * 0.62, H + 0.9, h); b.block(0xdfe4ea, -0.18, 0.18, -0.18, 0.18, h, h + rnd(6, 12)); b.block(0xef476f, -0.4, 0.4, -0.4, 0.4, h + 5.4, h + 6.2); }
  else { b.block(0x9aa3ad, -W * 0.3, -W * 0.05, -D * 0.2, D * 0.15, H + 0.9, H + 2.8); b.block(0xb5452f, W * 0.1, W * 0.28, -D * 0.1, D * 0.15, H + 0.9, H + 3.6); }
}

/* ---------- The town hall ---------- */
const clockTex = () => canvasTex(256, 256, (g) => {
  g.fillStyle = '#16306b'; g.beginPath(); g.arc(128, 128, 127, 0, 7); g.fill(); g.strokeStyle = '#ffc93c'; g.lineWidth = 12; g.beginPath(); g.arc(128, 128, 118, 0, 7); g.stroke();
  g.fillStyle = '#fff8e2'; g.beginPath(); g.arc(128, 128, 84, 0, 7); g.fill();
  for (let n = 0; n < 12; n++) { g.save(); g.translate(128, 128); g.rotate((n * Math.PI) / 6); g.fillStyle = '#ffc93c'; g.fillRect(n % 3 ? -3 : -6, -108, n % 3 ? 6 : 12, 20); g.restore(); }
});
function townHall(b, x, z, turn, root, lit) {
  const stone = 0xf0d9a8, slate = 0x4a5b72, gold = 0xffc93c, uv = (w, h) => () => [0, 0, Math.round(w / BAY) / 4, Math.round(h / FLOOR) / 4];
  const spire = (X, Z, r, y, h) => { for (let n = 0; n < 4; n++) { const a = (n * Math.PI) / 2 + Math.PI / 4, c = a + Math.PI / 2, R = r * Math.SQRT2; b.face('roof', [[X + Math.sin(a) * R, y, Z + Math.cos(a) * R], [X + Math.sin(c) * R, y, Z + Math.cos(c) * R], [X, y + h, Z]], slate, [0, 0, r / 2, h / 4]); } b.block(gold, X - 0.16, X + 0.16, Z - 0.16, Z + 0.16, y + h - 0.4, y + h + 1.1); };
  b.at(x, 0, z, turn);
  // the hall itself with a row of arches, and the tower in front of its middle
  b.sides('shop', -15, 15, -12, 0, 0, SHOP, 0xfff0d0, (w) => [0, 0, Math.round(w / BAY) / 4, 1]); b.sides('arch', -15, 15, -12, 0, SHOP, SHOP + 3 * FLOOR, stone, uv(30, 3 * FLOOR)); b.block(0xfbf6ea, -15.4, 15.4, -12.4, 0.4, 13.2, 13.8);
  b.face('roof', [[-15.4, 13.8, 0.5], [15.4, 13.8, 0.5], [13, 19.5, -6], [-13, 19.5, -6]], slate, [0, 0, 8, 2]); b.face('roof', [[15.4, 13.8, -12.5], [-15.4, 13.8, -12.5], [-13, 19.5, -6], [13, 19.5, -6]], slate, [0, 0, 8, 2]); b.face('roof', [[15.4, 13.8, 0.5], [15.4, 13.8, -12.5], [13, 19.5, -6]], slate, [0, 0, 3, 2]); b.face('roof', [[-15.4, 13.8, -12.5], [-15.4, 13.8, 0.5], [-13, 19.5, -6]], slate, [0, 0, 3, 2]);
  b.sides('arch', -3.75, 3.75, -5.5, 2, 0, 21.7, stone, () => [0, 0, 0.75, 7 / 4]); b.sides('plain', -3.95, 3.95, -5.7, 2.2, 21.7, 29, 0xf7e6c0); b.block(0xfbf6ea, -4.5, 4.5, -6.25, 2.75, 29, 29.7); b.block(0xfbf6ea, -4.2, 4.2, -5.95, 2.45, 21.3, 21.9);
  spire(0, -1.75, 3.5, 29.7, 13); for (const [X, Z] of [[-3.7, 1.9], [3.7, 1.9], [-3.7, -5.4], [3.7, -5.4]]) { b.block(stone, X - 0.8, X + 0.8, Z - 0.8, Z + 0.8, 27.5, 31.5); spire(X, Z, 0.95, 31.5, 4.6); }
  for (const X of [-14.4, 14.4]) { b.block(stone, X - 1.2, X + 1.2, -1.6, 0.8, 0, 16); spire(X, -0.4, 1.35, 16, 5.5); }
  // the clock on all four sides, going right by the clock of the computer
  const t = clockTex(), face = new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: new THREE.Color(0.8, 0.8, 0.8), emissiveIntensity: 0, roughness: 0.5 }), dark = std(0x14213d), hands = [[], []], tall = new THREE.Group(); lit.push(face);
  for (let n = 0; n < 4; n++) {
    const g = new THREE.Group(); g.position.set(0, 25.3, -1.75); g.rotation.y = (n * Math.PI) / 2; tall.add(g);
    const d = new THREE.Mesh(new THREE.CircleGeometry(3.05, 40), face); d.position.z = 4; g.add(d);
    [[0.32, 1.5], [0.22, 2.2]].forEach(([w, l], k) => { const h = new THREE.Mesh(new THREE.BoxGeometry(w, l, 0.08).translate(0, l / 2 - 0.25, 0), dark); h.position.z = 4.08 + k * 0.06; g.add(h); hands[k].push(h); });
  }
  tall.position.set(x, 0, z); tall.rotation.y = turn; root.add(tall);
  addMover(root, () => { const d = new Date(), m = d.getMinutes() + d.getSeconds() / 60; for (const h of hands[0]) h.rotation.z = -((d.getHours() % 12) + m / 60) * (Math.PI / 6); for (const h of hands[1]) h.rotation.z = -m * (Math.PI / 30); });
}

/* ---------- Fun in the park ---------- */
function bigWheel(x, z, turn, root, evenings) {
  const R = 14, Y = 17, n = 16, g = new THREE.Group(), wheel = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = turn; wheel.position.y = Y; root.add(g); g.add(wheel);
  const spokes = Array.from({ length: n }, (_, i) => [-1, 1].map((s) => dye(new THREE.CylinderGeometry(0.07, 0.07, R, 5).translate(0, R / 2, s * 1.1).rotateZ((i / n) * Math.PI * 2), i % 2 ? 0xef476f : 0xfbf6ea)));
  wheel.add(mesh(join([-1, 1].flatMap((s) => [dye(new THREE.TorusGeometry(R, 0.2, 8, 72).translate(0, 0, s * 1.1), 0xef476f), dye(new THREE.TorusGeometry(R * 0.72, 0.1, 6, 60).translate(0, 0, s * 1.1), 0xffc93c)]), spokes, dye(new THREE.CylinderGeometry(1, 1, 3.4, 20).rotateX(Math.PI / 2), 0x3a86ff), Array.from({ length: n }, (_, i) => dye(new THREE.CylinderGeometry(0.09, 0.09, 2.4, 6).rotateX(Math.PI / 2).translate(0, R, 0).rotateZ((i / n) * Math.PI * 2), 0xcfd5dc))), paint({ roughness: 0.4 })));
  const leg = (s, q) => dye(new THREE.CylinderGeometry(0.28, 0.4, Y / Math.cos(0.36), 10).translate(0, -Y / Math.cos(0.36) / 2, 0).rotateZ(q * 0.36).translate(0, Y, s * 2.2), 0xfbf6ea);
  g.add(mesh(join(leg(1, 1), leg(1, -1), leg(-1, 1), leg(-1, -1), box(0xb9bec6, 16, 0.5, 8, 0, 0.25, 0), box(0xffc93c, 3, 2.4, 2.2, 7.5, 1.6, 2.6), box(0xef476f, 3.5, 0.3, 2.7, 7.5, 2.95, 2.6)), paint()));
  const cabin = join(dye(new THREE.CylinderGeometry(1.05, 0.85, 1.05, 14).translate(0, -1.75, 0), 0xffffff), dye(new THREE.ConeGeometry(1.3, 0.75, 14).translate(0, -0.3, 0), 0xffffff), [0, 1.57, 3.14, 4.71].map((a) => tube(0xffffff, 0.05, 0.05, 0.75, Math.cos(a) * 0.95, -1.25, Math.sin(a) * 0.95, 5)));
  const cabins = new THREE.InstancedMesh(cabin, paint({ roughness: 0.4 }), n), m4 = new THREE.Matrix4(); cabins.castShadow = true; cabins.frustumCulled = false; g.add(cabins);
  for (let i = 0; i < n; i++) cabins.setColorAt(i, col([0xef476f, 0xffc93c, 0x06b6a4, 0x3a86ff, 0x8338ec, 0xfb5607][i % 6]));
  // a ring of coloured bulbs for the evening
  const pos = [], colr = []; for (let i = 0; i < 64; i++) { const a = (i / 64) * Math.PI * 2, c = new THREE.Color([0xff5a7a, 0xffd34d, 0x5ff0e0, 0x7ab0ff][i % 4]); pos.push(Math.cos(a) * R, Math.sin(a) * R, 1.35); colr.push(c.r, c.g, c.b); }
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); lg.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
  const soft = canvasTex(64, 64, (c) => { const r = c.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, '#fff'); r.addColorStop(0.3, 'rgba(255,255,255,0.6)'); r.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = r; c.fillRect(0, 0, 64, 64); });
  const bulbs = new THREE.Points(lg, new THREE.PointsMaterial({ size: 1.7, map: soft, vertexColors: true, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending })), hold = new THREE.Group(); hold.position.set(x, Y, z); hold.rotation.y = turn; hold.add(bulbs); evenings.add(hold);
  addMover(root, (t) => {
    const a = t * 0.16; wheel.rotation.z = a; bulbs.rotation.z = a;
    for (let i = 0; i < n; i++) { const q = a + (i / n) * Math.PI * 2 + Math.PI / 2; m4.makeRotationZ(Math.sin(t * 1.1 + i) * 0.07).setPosition(Math.cos(q) * R, Y + Math.sin(q) * R, 0); cabins.setMatrixAt(i, m4); }
    cabins.instanceMatrix.needsUpdate = true;
  });
}
function fountain(x, z, root) {
  const bowl = (r, y, h) => dye(new THREE.LatheGeometry([[r * 0.3, y], [r * 0.9, y + h * 0.45], [r, y + h], [r * 0.9, y + h], [r * 0.8, y + h * 0.7], [0.001, y + h * 0.6]].map(([a, c]) => new THREE.Vector2(a, c)), 32), 0xe9e2d2);
  const m = mesh(join(bowl(4.6, 0, 1), bowl(1.9, 1.9, 0.6), tube(0xe9e2d2, 0.5, 0.35, 2.4, 0, 0, 0), ball(0xffc93c, 0, 3.15, 0, 0.35)), paint({ side: THREE.DoubleSide })), pool = new THREE.Mesh(new THREE.CircleGeometry(4.2, 32).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: col(0x3fb6d0), roughness: 0.08, envMapIntensity: 1 }));
  m.position.set(x, 0, z); pool.position.set(x, 0.82, z); root.add(m, pool);
  // drops in arcs, all worked out on the graphics card
  const n = 420, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([rnd(0, 6.28), Math.random(), Math.random()], i * 3);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a, 3));
  const drops = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { time },
    vertexShader: 'uniform float time; varying float vA; void main(){ float t = fract(position.y + time * 0.75), k = step(0.45, position.z); float r = mix(1.7, 3.3, k) * t, y = mix(3.1, 3.3, k) + mix(1.4, 3.4, k) * t - mix(3.8, 5.6, k) * t * t; float a = floor(position.x * 2.0) * 0.5 + position.z * 0.12; vec4 mv = modelViewMatrix * vec4(cos(a) * r, y, sin(a) * r, 1.0); vA = 0.75 * smoothstep(0.0, 0.1, t) * smoothstep(1.0, 0.85, t); gl_Position = projectionMatrix * mv; gl_PointSize = clamp(130.0 / -mv.z, 1.5, 12.0); }',
    fragmentShader: 'varying float vA; void main(){ gl_FragColor = vec4(0.88, 0.96, 1.0, vA * smoothstep(0.5, 0.2, length(gl_PointCoord - 0.5))); }' }));
  drops.position.set(x, 0, z); drops.frustumCulled = false; drops.renderOrder = 3; root.add(drops);
}
const bench = () => join([-0.16, 0.06, 0.28].map((z) => box(0xa8703c, 2, 0.07, 0.17, 0, 0.5, z)), [0.72, 0.94].map((y) => box(0xa8703c, 2, 0.15, 0.07, 0, y, -0.3)), [-0.8, 0.8].flatMap((x) => [box(0x2a3140, 0.08, 0.5, 0.6, x, 0.25, 0), box(0x2a3140, 0.08, 0.6, 0.08, x, 0.75, -0.34)]));

/* ---------- On wheels ---------- */
// one car of a red and cream tram; lit: the material of its windows
const tramTex = () => wall(512, 128, (g, e) => {
  g.fillStyle = '#d8323f'; g.fillRect(0, 0, 512, 128); g.fillStyle = '#fbf3dd'; g.fillRect(0, 0, 512, 76); g.fillStyle = '#ffc93c'; g.fillRect(0, 74, 512, 6); g.fillStyle = 'rgba(40,10,10,0.45)'; g.fillRect(0, 118, 512, 10);
  for (let n = 0; n < 8; n++) { const door = n === 2 || n === 5, x = n * 64 + 6, h = door ? 100 : 50; g.fillStyle = '#2b3644'; g.fillRect(x, 16, 52, h); const s = g.createLinearGradient(x, 16, x + 40, 70); s.addColorStop(0, '#b4d4e6'); s.addColorStop(1, '#486580'); g.fillStyle = s; g.fillRect(x + 3, 19, 46, h - 6); e.fillStyle = '#ffdf9a'; e.fillRect(x + 3, 19, 46, h - 6); if (door) { g.fillStyle = e.fillStyle = '#2b3644'; g.fillRect(x + 24, 16, 4, h); e.fillRect(x + 24, 16, 4, h); } else for (let p = 0; p < 2; p++) { g.fillStyle = pick(['#f1c27d', '#8d5524', '#ffdbac', '#e0ac69']); g.beginPath(); g.arc(x + 15 + p * 22, 46, 8, 0, 7); g.fill(); g.fillStyle = pick(['#3a86ff', '#ef476f', '#06b6a4', '#ffc93c']); g.fillRect(x + 6 + p * 22, 53, 18, 13); } }
}, { roughness: 0.35 });
function tram(path, root, lit) {
  const skin = tramTex(), cars = [0, 1].map(() => {
    const g = new THREE.Group(), body = new THREE.BoxGeometry(2.5, 2.7, 9.4, 1, 1, 1), uv = body.attributes.uv; lit.push(skin);
    // long sides show the whole picture, the ends one window of it, the top is plain
    for (let i = 0; i < uv.count; i++) { const f = Math.floor(i / 4); if (f === 2 || f === 3) uv.setXY(i, 0.01, 0.9); else if (f > 3) uv.setXY(i, 0.005 + uv.getX(i) * 0.115, uv.getY(i)); }
    body.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(uv.count * 3).fill(1), 3));
    const b = mesh(body, skin); b.position.y = 1.95;
    g.add(b, mesh(join(box(0xe9dfc8, 2.3, 0.35, 9, 0, 3.45, 0), box(0x59606c, 1.3, 0.35, 2.6, 0, 3.75, 1.5), box(0x3a414d, 2.2, 0.45, 8.2, 0, 0.5, 0), dye(new THREE.CylinderGeometry(0.06, 0.06, 2, 6).rotateX(0.7).translate(0, 4.4, -1.6), 0x3a414d), box(0x3a414d, 1.7, 0.08, 0.1, 0, 5.1, -2.2), [-1, 1].flatMap((s) => [-1, 1].map((e) => ball(0xfff3c4, s * 0.8, 1.15, e * 4.72, 0.2, 0.2, 0.08)))), paint({ roughness: 0.4 })));
    root.add(g); return g;
  });
  // the distance along the path of every point of it
  const len = [0]; for (let i = 1; i < path.length; i++) len.push(len[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
  const total = len[len.length - 1], at = (d) => { let i = 0; while (i < len.length - 2 && len[i + 1] < d) i++; const f = (d - len[i]) / (len[i + 1] - len[i]), a = path[i], b = path[i + 1]; return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; };
  const ride = total - 21, go = ride / 11, T = (go + 5) * 2, p = rnd(0, T);
  // there, a stop, and back again
  addMover(root, (t) => {
    const s = (t + p) % T, half = T / 2, u = clamp((s % half) / go, 0, 1), d = (s < half ? smooth(u) : 1 - smooth(u)) * ride;
    cars.forEach((g, n) => { const [ax, az] = at(d + n * 10.1 + 1.6), [bx, bz] = at(d + n * 10.1 + 8.4); g.position.set((ax + bx) / 2, 0, (az + bz) / 2); g.rotation.y = Math.atan2(bx - ax, bz - az); });
  });
}
function rails(path) {
  const pos = [], nor = [], idx = [];
  for (const s of [-0.75, 0.75]) path.forEach(([x, z], i) => {
    const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = (b[1] - a[1]) / l, nz = -(b[0] - a[0]) / l, k = pos.length / 3;
    for (const e of [-0.1, 0.1]) { pos.push(x + nx * (s + e), 0.03, z + nz * (s + e)); nor.push(0, 1, 0); }
    if (i) idx.push(k - 2, k, k - 1, k - 1, k, k + 1);
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
  const m = new THREE.Mesh(g, std(0x6c737d, { metalness: 0.7, roughness: 0.35, side: THREE.DoubleSide })); m.receiveShadow = true;
  return m;
}
// a round little car, parked
const car = (hue) => join(dye(new THREE.SphereGeometry(1, 16, 10).scale(0.95, 0.5, 2).translate(0, 0.78, 0), hue), dye(new THREE.SphereGeometry(1, 16, 10).scale(0.78, 0.62, 1.1).translate(0, 1.15, -0.15), 0x35485c), dye(new THREE.SphereGeometry(1, 14, 6, 0, 6.3, 0, 0.85).scale(0.82, 0.66, 1.12).translate(0, 1.16, -0.15), hue),
  [-1, 1].flatMap((s) => [ball(0xfff6d2, s * 0.55, 0.82, 1.68, 0.17, 0.17, 0.1, 8), ball(0xd8232f, s * 0.55, 0.85, -1.72, 0.14, 0.14, 0.08, 8), ...[-1.15, 1.15].map((z) => dye(new THREE.CylinderGeometry(0.36, 0.36, 0.24, 12).rotateZ(Math.PI / 2).translate(s * 0.82, 0.36, z), 0x23272e))]));
// little flags on a string over the road
function bunting(a, b, sag) {
  const pos = [], colr = [], n = 34, at = (t) => a.clone().lerp(b, t).add(v3(0, -Math.sin(t * Math.PI) * sag, 0)), hues = [0xef476f, 0xffc93c, 0x06b6a4, 0x3a86ff, 0xfb5607, 0x8338ec].map(col);
  for (let i = 0; i < n; i++) { const p = at((i + 0.1) / n), q = at((i + 0.9) / n), m = p.clone().lerp(q, 0.5).add(v3(0, -1.15, 0)), c = hues[i % 6]; for (const k of [p, q, m]) { pos.push(k.x, k.y, k.z); colr.push(c.r, c.g, c.b); } const s = at(i / n), e = at((i + 1) / n), w = v3(0, 0.05, 0); for (const k of [s, e, e.clone().add(w), s, e.clone().add(w), s.clone().add(w)]) { pos.push(k.x, k.y, k.z); colr.push(0.9, 0.88, 0.8); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3)); g.computeVertexNormals();
  return g;
}

/* ---------- The horizon ---------- */
RANGES.city = {
  cols: 260, rows: 22, grain: '0.5 + 1.0 * gn',
  height: (x, t) => smooth(clamp(t * 1.5 - 0.3, 0, 1)) * (40 + 105 * Math.pow(noise(x * 11, t * 3, 11, 310) * 0.7 + noise(x * 31, t * 8, 31, 311) * 0.3, 1.4)),
  colour: (h, steep, n) => mix3([0.2, 0.28, 0.1], [0.07, 0.13, 0.05], smooth(clamp((n - 0.4) * 5, 0, 1))),
};

/* ---------- Everything in its place ---------- */
// land as in venue.js. lit: materials that light up in the evening, lawns: [x, z, r] of the parks
function buildCity({ N, W, LIM, place, free, clear, add, middle: [cx, cz], reach, glows }, { spots, evenings, lit, lawns, seg }) {
  const root = add(new THREE.Group()), b = pile(), built = [], turf = groundMaterial('meadow');
  // whether a block w wide and d deep, its front in the middle at x, z, stands clear of the road and the rest
  const fits = (x, z, turn, w, d, gap) => {
    const fx = Math.sin(turn), fz = Math.cos(turn), c = [x - fx * d * 0.5, z - fz * d * 0.5], me = { c, ax: [[fz, -fx], [fx, fz]], e: [w / 2, d / 2] };
    for (let i = 0; i <= 4; i++) for (let j = 0; j <= 3; j++) if (!free(x + fz * (i / 4 - 0.5) * w - fx * (j / 3) * d, z - fx * (i / 4 - 0.5) * w - fz * (j / 3) * d, gap)) return null;
    for (const o of built) {
      const dx = o.c[0] - c[0], dz = o.c[1] - c[1];
      if ([...me.ax, ...o.ax].every(([ux, uz]) => { const r = (q) => q.ax.reduce((s, [vx, vz], k) => s + Math.abs(vx * ux + vz * uz) * q.e[k], 0); return Math.abs(dx * ux + dz * uz) < r(me) + r(o) - 0.05; })) return null;
    }
    return me;
  };
  // the town hall at the end of the start straight, looking back at it
  for (const far of [60, 72, 84, 50]) { const [x0, z0, h] = place(112, 0), x = x0 + Math.sin(h) * far * 1.6, z = z0 + Math.cos(h) * far * 1.6, me = fits(x, z, h + Math.PI, 32, 13, 5); if (me) { built.push(me); clear(x + Math.sin(h) * 6, z + Math.cos(h) * 6, 17); townHall(b, x, z, h + Math.PI, root, lit); break; } }
  // parks in the widest free places, the big wheel in the first one
  const trees = [];
  for (let n = 0; n < 5; n++) {
    let best = null;
    for (const [x, z] of spots) { if (Math.hypot(x - cx, z - cz) > reach - 190) continue; let r = 30; while (r > 13 && !free(x, z, r + 2)) r -= 2; if (r > 13 && (!best || r > best[2])) best = [x, z, r]; }
    if (!best) break;
    const [x, z, r] = best; lawns.push(best); clear(x, z, r + 1.5);
    const g = new THREE.CircleGeometry(r, 48).rotateX(-Math.PI / 2).translate(x, 0.014, z), p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 3200, -p.getZ(i) / 3200);
    const m = new THREE.Mesh(g, turf), rim = mesh(new THREE.TorusGeometry(r, 0.22, 6, 64).rotateX(Math.PI / 2).translate(x, 0.05, z), std(0xe2dccf, { roughness: 0.9 })); m.receiveShadow = true; root.add(m, rim);
    if (n === 0) bigWheel(x, z, rnd(-0.4, 0.4), root, evenings); else fountain(x, z, root);
    for (let k = 0; k < 9; k++) { const a = (k / 9) * 6.283 + 0.2; trees.push([x + Math.cos(a) * (r - 3), z + Math.sin(a) * (r - 3), rnd(0.8, 1.1)]); }
    root.add(mesh(join([0, 1, 2, 3, 4, 5].map((k) => { const a = k * 1.047 + 0.5, d = n ? 6.6 : 9.5; return bench().rotateY(Math.PI / 2 - a).translate(x + Math.cos(a) * d, 0, z + Math.sin(a) * d); })), paint({ roughness: 0.8 })));
  }
  // trams run where there is a long enough stretch beside the road, the houses there stand further back
  const lines = [];
  for (const s of [1, -1]) {
    let run = [], best = [];
    for (let i = 74; i < N - 62; i++) { const [x, z] = place(i, s * (LIM + 7)); if (free(x, z, 3.2)) { run.push([x, z]); if (run.length > best.length) best = run; } else run = []; }
    if (best.length * seg < 90) continue;
    best = best.slice(0, Math.floor(300 / seg)); lines.push(best); root.add(rails(best)); tram(best, root, lit);
  }
  const railed = (x, z, r) => lines.some((l) => l.some(([a, c]) => Math.hypot(a - x, c - z) < r));
  // the streets: house by house along the road, now and then a gap for a side street with trees
  let shop = 0;
  const shops = [];
  for (const s of [1, -1]) for (let i = 62, k = 0; i < N - 50; k++) {
    const bays = Math.floor(rnd(3, 6.99)), w = bays * BAY, D = 11, c = Math.round(i + w / 2 / seg);
    let done = false;
    if (k % 6 === 5) { const [x, z] = place(i % N, s * (LIM + 8)); if (free(x, z, 2) && !railed(x, z, 5)) trees.push([x, z, rnd(0.7, 0.95)]); i += Math.ceil(7 / seg); continue; }
    for (const back of [6.6, 12.2]) {
      const [x, z, h] = place(c % N, s * (LIM + back)), turn = h - (s * Math.PI) / 2;
      if (railed(x, z, 4.6)) continue;
      const me = fits(x, z, turn, w, D, 5.2);
      if (!me) continue;
      built.push(me); b.at(x, 0, z, turn);
      const sell = bays > 3 && k % 2 === 0 ? shop++ % SHOPS.length : null;
      house(b, bays, D, Math.floor(rnd(2, 5.4)), pick(['gable', 'eaves', 'eaves', 'steep']), sell, shops);
      if (sell !== null) glows.push([x + Math.sin(turn) * 1.6, 2, z + Math.cos(turn) * 1.6]);
      done = true; break;
    }
    i += done ? Math.ceil((w + 0.05) / seg) : 3;
  }
  // blocks and towers behind them, taller further out, and a skyline all round
  for (const [x, z, , r] of spots) {
    const turn = Math.round(r * 40) % 4 * (Math.PI / 2), w = Math.round(rnd(4, 7)) * BAY, d = Math.round(rnd(4, 6)) * BAY, me = fits(x, z, turn, w + 3, d + 3, 24);
    if (!me) continue;
    built.push(me); b.at(me.c[0], 0, me.c[1], turn);
    const t = r * 7 % 1; tower(b, w, d, t < 0.45 ? Math.round(rnd(4, 7)) * FLOOR : rnd(26, 58), t < 0.45 ? pick(['old', 'arch']) : pick(['glassA', 'glassB']));
  }
  for (let n = 0; n < 190; n++) { const a = (n / 190) * 6.283 + rnd(-0.02, 0.02), r = reach + rnd(-40, 190), x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r; if (!free(x, z, 50)) continue; b.at(x, 0, z, -a + rnd(-0.3, 0.3)); tower(b, rnd(15, 26), rnd(15, 24), Math.random() < 0.18 ? rnd(85, 130) : rnd(28, 76), pick(['glassA', 'glassB', 'glassB', 'old'])); }
  const roofTile = tileTex(), mats = {
    old: oldWall(false), arch: oldWall(true), shop: shopWall(), glassA: glassWall([44, 92, 138], [150, 200, 232], '#dfe7ee'), glassB: glassWall([46, 62, 84], [126, 152, 176], '#3a4656'),
    roof: new THREE.MeshStandardMaterial({ map: roofTile, vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }), plain: paint({ roughness: 0.85 }), sign: new THREE.MeshStandardMaterial({ map: signTex(), roughness: 0.5 }),
  };
  b.meshes(mats, root); lit.push(mats.old, mats.arch, mats.shop, mats.glassA, mats.glassB);
  // cars parked at the kerb and trees along the pavement
  const cars = [];
  for (let i = 66; i < N - 50; i += 8) for (const s of [1, -1]) { const [x, z, h] = place(i, s * (LIM + 3.6)); if (Math.random() < 0.55 || !free(x, z, 2.2) || railed(x, z, 3.6)) continue; cars.push(car(pick([0xef476f, 0x3a86ff, 0xffc93c, 0x06b6a4, 0xf4f1ea, 0xfb5607, 0x8fd14f])).rotateY(h + (Math.random() < 0.5 ? Math.PI : 0)).translate(x, 0, z)); clear(x, z, 1.5); }
  if (cars.length) root.add(mesh(join(cars), paint({ roughness: 0.25, envMapIntensity: 0.9 })));
  for (let i = 70; i < N - 50; i += 11) for (const s of [1, -1]) { const [x, z] = place(i, s * (LIM + 3.4)); if (Math.random() < 0.5 && free(x, z, 1.5) && !railed(x, z, 4.5)) trees.push([x, z, rnd(0.55, 0.72)]); }
  plant(add, trees, [{ geo: trunk(3.4, 0.3, 0.2), mat: std(0x6a5240, { roughness: 1 }) }, { geo: leafyCrown([[0, 5.3, 0, 2], [0.9, 4.5, 0.7, 1.4], [-0.9, 4.6, -0.6, 1.4], [0.2, 4.3, -1, 1.3]], 110), ...leafCards(), tint: [0x5f9430, 0x6fa53a, 0x86b548], bright: 2.4 }]);
  // little flags over the road
  const strings = [];
  for (let i = 84; i < N - 60; i += 97) { const [ax, az] = place(i, LIM + 1.2), [bx, bz] = place(i, -LIM - 1.2); if (!free(ax, az, 0.5) || !free(bx, bz, 0.5)) continue; strings.push(bunting(v3(ax, 10.5, az), v3(bx, 10.5, bz), 2.2)); for (const [x, z] of [[ax, az], [bx, bz]]) { const g = tube(0xfbf6ea, 0.14, 0.1, 10.7, x, 0, z, 8).toNonIndexed(); g.deleteAttribute('uv'); strings.push(g); } for (let k = 1; k < 9; k++) glows.push([ax + ((bx - ax) * k) / 9, 10.4 - Math.sin((k / 9) * Math.PI) * 2.2, az + ((bz - az) * k) / 9]); }
  if (strings.length) root.add(mesh(join(strings), paint({ side: THREE.DoubleSide, roughness: 0.8 })));
  // zebra crossings
  const zebra = canvasTex(256, 32, (g) => { g.clearRect(0, 0, 256, 32); g.fillStyle = 'rgba(240,240,234,0.95)'; for (let n = 0; n < 12; n++) g.fillRect(n * 21.3 + 5, 0, 11, 32); });
  for (const i of [66, 262, 520, 742]) { const [x, z, h] = place(i, 0), m = new THREE.Mesh(new THREE.PlaneGeometry(W * 2 - 2, 4.4).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: zebra, transparent: true, roughness: 0.75 })); m.position.set(x, 0.045, z); m.rotation.y = h; m.receiveShadow = true; m.renderOrder = 1; root.add(m); }
  root.add(circling(15, flock(cx, 30, cz, 60, [0x8a92a0, 0xb9c0ca, 0x6a7280], 1.35, 0.24, 10)), circling(10, flock(cx - 60, 24, cz + 40, 34, [0x8a92a0, 0xe4e8ee], 1.3, -0.3, 10)));
}

export { buildCity };
