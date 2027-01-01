import * as THREE from 'three';
import { $, clamp, rnd, wrapA, store, hex } from './util.js';
import { stage, renderer, scene, camera, sky, sun, sunDir } from './render.js';
import { N, W, LIM, LAPS, CUT_W, P, T, S, SEG, TRACKS, SURF, cutPts, headingAt, nearest, cutAt, rampLift, surfaceAt, loadTrack, currentTrack, updateScenery, setEvening } from './track.js';
import { CHARS, makeKart, makePortraits } from './characters.js';
import { ICONS, ITEM_NAMES, boxes, BOX_ROWS, placeBoxes, makeHog, makeFireball, animateFireball, makeIceCream, makeBubble, makeMagnet, makeRainCloud } from './items.js';
import { MAX_HOGS, hedgehogSpots, placeHedgehogs, pullHedgehogs, updateHedgehogs, collectHedgehogs, resetHedgehogs, hedgehogPicture } from './hedgehogs.js';
import { clearParticles, puff, emit, updateParticles, burst } from './particles.js';
import { wheelTracks, landingDust, updateMarks, clearMarks } from './wheels.js';
import { headlights } from './lamps.js';
import { turbo, updateTurbo, contactShadow, updateGlow } from './glow.js';
import { showPodium, hidePodium, podiumOn, updatePodium, podiumCamera } from './podium.js';
import { playSong, stopSong, toggleMusic } from './music.js';
import { initAudio, sfx, setEngine, setGearBase, updateOpponents, silenceEngine, toggleMute } from './audio.js';
import { menuMove, menuOk, padPresses } from './menunav.js';

/* ================= Game state ================= */
// Opponents carry only a few hedgehogs and take turns at the player, so a leader is never pelted non-stop
// Drift charge levels for the small and the big turbo, reachable within one ordinary bend
const DRIFT_MINI = 0.5, DRIFT_BIG = 1.2;
const ICE_FLIGHT = 0.9;
// how long a bubble, a magnet and a rain shower last
const BUBBLE_T = 10, MAGNET_T = 6, RAIN_T = 4;
// how long a reaction (a head gesture) lasts, and how often a driver may react
const REACT_T = 1.6, REACT_GAP = 2.5, PASS_GAP = 6;
const AI_MAX_HOGS = 3, AI_SHOT_GAP = 4.5, SAFE_AFTER_HIT = 2.2;
const CC = [
  { base: 30, ai: 0.9, label: '50 cc', in: 'v 50 cc' },
  { base: 36, ai: 0.96, label: '100 cc', in: 've 100 cc' },
  { base: 43, ai: 1.0, label: '150 cc', in: 've 150 cc' },
  // kids' mode: automatic throttle, gentle steering; opponents keep close so there is still a race to win
  { base: 28, ai: 0.98, label: 'Dětský režim', in: 'v dětském režimu' },
];
let ccIdx = 1, selected = 0, trackIdx = 0, kid = store.get('dk-kid') === '1', dusk = store.get('dk-dusk') === '1';
// the cup: all circuits in a row, points for every place; `cup` is null outside a running cup
const CUP_POINTS = [10, 8, 6, 4, 2, 1];
let cupMode = store.get('dk-cup') === '1', cup = null;
const cls = () => (kid ? 3 : ccIdx);
let state = 'menu', paused = false, raceTime = 0, cdT = 0, cdShown = null, finishCount = 0, doneT = 0, gTime = 0;
let player = null, launchAt = null, aiShotT = 0;
const projectiles = [], hazards = [], rainClouds = [];

const karts = CHARS.map((ch) => {
  const v = makeKart(ch);
  scene.add(v.root);
  v.bubble = makeBubble(); v.bubble.visible = false; v.root.add(v.bubble);
  v.magnet = makeMagnet(); v.magnet.visible = false; v.magnet.position.y = 3.9; v.root.add(v.magnet);
  v.beam = headlights(); v.root.add(v.beam);
  v.turbo = turbo(); v.body.add(v.turbo);
  v.under = contactShadow(); v.root.add(v.under);
  return { ch, v, ai: { t: 0, phase: rnd(0, 6.28), freq: rnd(0.25, 0.45), itemT: 0, hogT: 0, skill: 1 } };
});

function resetKart(k, slot) {
  const row = Math.floor(slot / 2), colm = slot % 2;
  const i = (N - 10 - row * 7 - colm * 3 + N) % N;
  const lat = colm ? 4 : -4;
  Object.assign(k, {
    idx: i, lap: -1, prog: -N, lat,
    x: P[i].x + S[i].x * lat, z: P[i].z + S[i].z * lat, y: 0, hopV: 0,
    h: headingAt(i), speed: 0, vx: 0, vz: 0, st: 0,
    drifting: false, air: false, rampH: 0, driftDir: 0, driftCharge: 0, boost: 0, spin: 0, spinDir: 1,
    item: null, bubble: 0, magnet: 0, rain: 0, react: null, reactT: 0, reactCd: 0, passCd: 0, dizzy: 0, aheadP: null, hogs: 0, maxHogs: AI_MAX_HOGS, hogCd: 0, safe: 0, shake: 0, crashCd: 0, pushX: 0, pushZ: 0, finished: false, finishTime: 0, place: 0, mul: 1, wrongT: 0,
  });
  // a touch slower than the player at the top speed, each with its own comfortable gap
  k.ai.skill = CC[cls()].ai * rnd(0.93, 0.97);
  k.ai.slack = kid ? 5 + slot * 3 : 12 + slot * 6;
  k.ai.surgeF = rnd(0.2, 0.32); k.ai.surgeP = rnd(0, 6.28);
  k.ai.itemT = 0;
  k.ai.hogT = rnd(8, 12);
  k.kid = false;
  syncKart(k, 0);
}
function placeGrid() {
  const order = karts.filter((k) => k.ch !== CHARS[selected]);
  order.splice(4, 0, karts.find((k) => k.ch === CHARS[selected]));
  order.forEach((k, slot) => resetKart(k, slot));
  player = karts.find((k) => k.ch === CHARS[selected]);
  player.maxHogs = MAX_HOGS;
  player.kid = kid;
  karts.forEach((k) => (k.isPlayer = k === player));
}

function syncKart(k, dt) {
  const v = k.v;
  v.root.position.set(k.x, k.y, k.z);
  v.root.rotation.y = k.h - (k.drifting ? k.driftDir * 0.28 : 0);
  const sf = clamp(Math.abs(k.speed) / 30, 0, 1);
  v.body.rotation.z += ((k.drifting ? k.driftDir : k.st) * 0.07 * sf - v.body.rotation.z) * Math.min(1, dt * 8);
  // rattle after a crash or a hit
  const sh = k.shake * k.shake;
  v.body.position.set(Math.sin(gTime * 57) * 0.14 * sh, Math.abs(Math.sin(gTime * 41)) * 0.1 * sh, 0);
  v.body.rotation.x = Math.sin(gTime * 47) * 0.09 * sh;
  v.head.rotation.set(0, -k.st * 0.25, k.st * 0.18);
  // a reaction: the head cheers, looks back or shakes
  if (k.react) {
    const t = (k.reactT += dt), e = Math.sin(clamp(t / REACT_T, 0, 1) * Math.PI);
    if (k.react === 'cheer') v.head.rotation.x = Math.sin(t * 18) * 0.2 * e;
    else if (k.react === 'bye') v.head.rotation.y += k.lookSide * 1.1 * e;
    else if (k.react === 'oops') v.head.rotation.y += Math.sin(t * 22) * 0.35 * e;
    else v.head.rotation.z += Math.sin(t * 16) * 0.3 * e;
    if (t >= REACT_T) k.react = null;
  }
  // dizzy after a hit: stars circle the head and it wobbles
  v.stars.visible = k.dizzy > 0;
  if (k.dizzy > 0) { k.dizzy -= dt; v.stars.rotation.y += dt * 6; v.head.rotation.z += Math.sin(gTime * 7) * 0.25; }
  // blinking while protected after a hit
  v.root.visible = !(k.safe > 0 && k.spin <= 0 && Math.floor(k.safe * 10) % 2);
  // the bubble wobbles and blinks when it is about to burst; the magnet spins over the driver's head
  v.bubble.visible = k.bubble > 0 && (k.bubble > 2 || Math.floor(k.bubble * 8) % 2 === 0);
  if (v.bubble.visible) {
    v.bubble.material.uniforms.t.value = gTime;
    v.bubble.scale.set(1 + Math.sin(gTime * 7) * 0.03, 1 + Math.sin(gTime * 7 + 2) * 0.03, 1 + Math.sin(gTime * 6 + 4) * 0.03);
  }
  v.beam.visible = dusk && k.y < 0.3;
  v.under.visible = k.y < 0.3;
  updateTurbo(v.turbo, k.boost > 0, dt);
  v.magnet.visible = k.magnet > 0;
  if (v.magnet.visible) { v.magnet.rotation.y += dt * 4; v.magnet.position.y = 3.9 + Math.sin(gTime * 5) * 0.15; }
  for (const w of v.wheels) w.rotation.x += (k.speed * dt) / 0.48;
  for (const p of v.pivots) p.rotation.y = -k.st * 0.45;
}

/* ================= Input ================= */
const keys = new Set();
const touch = { left: false, right: false, drift: false };
let firePressed = false, padFirePrev = false;
const isTouch = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
if (isTouch) document.body.classList.add('is-touch');

// the menu, the pause and the results are walked over with the same keys the kart is driven with
const MOVES = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right' };
const inPanel = () => paused || state === 'menu' || state === 'results';
// whoever is still firing in the finish must not skip the podium
const confirmPanel = () => { if (state !== 'results' || gTime - resultsAt > 1.2) menuOk(); };

addEventListener('keydown', (e) => {
  if (inPanel() && !e.altKey && !e.metaKey && !e.ctrlKey) {
    const ok = e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space';
    if (ok || MOVES[e.code]) {
      e.preventDefault();
      if (e.repeat) return;
      if (ok) confirmPanel(); else menuMove(MOVES[e.code]);
      return;
    }
  }
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  if (['Space', 'ControlLeft', 'ControlRight'].includes(e.code)) firePressed = true;
  if (e.code === 'Escape' || e.code === 'KeyP') togglePause();
  if (e.code === 'KeyM') toggleMute();
  if (e.code === 'KeyH') toggleMusic();
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());

// iPad: quick repeated taps and holds on the buttons would bring up the text magnifier, the callout menu
// or a double-tap zoom. Cancelling the touch events stops all of that; the pointer events still arrive.
for (const ev of ['touchstart', 'touchend', 'touchmove', 'dblclick', 'contextmenu', 'gesturestart']) {
  $('#touch').addEventListener(ev, (e) => e.preventDefault(), { passive: false });
}
document.querySelectorAll('.tbtn').forEach((b) => {
  const t = b.dataset.t;
  const on = (e) => { e.preventDefault(); if (t === 'fire') firePressed = true; else touch[t] = true; b.classList.add('on'); };
  const off = (e) => { e.preventDefault(); if (t in touch) touch[t] = false; b.classList.remove('on'); };
  b.addEventListener('pointerdown', on);
  b.addEventListener('pointerup', off);
  b.addEventListener('pointercancel', off);
  b.addEventListener('pointerleave', off);
});

function readPad() {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  for (const p of pads) if (p && p.connected) return p;
  return null;
}
// the gamepad outside of driving: start pauses, in the panels the D-pad or the stick moves and A confirms
function padMenu() {
  for (const p of padPresses(readPad())) {
    if (!inPanel()) { if (p === 'start') togglePause(); continue; }
    if (p === 'back' || (p === 'start' && paused)) { if (paused) togglePause(); }
    else if (p === 'start') { if (state === 'menu') start(); else confirmPanel(); }
    else if (p === 'ok') confirmPanel();
    else menuMove(p);
    // a button may have closed the panel, the rest belongs to the race
    if (!inPanel()) break;
  }
}
function playerInput() {
  const has = (...c) => c.some((x) => keys.has(x));
  let steer = (has('ArrowRight', 'KeyD') ? 1 : 0) - (has('ArrowLeft', 'KeyA') ? 1 : 0);
  let throttle = has('ArrowUp', 'KeyW');
  let brake = has('ArrowDown', 'KeyS');
  let drift = has('ShiftLeft', 'ShiftRight');
  if (isTouch) {
    steer += (touch.right ? 1 : 0) - (touch.left ? 1 : 0);
    // on a touch screen the kart always goes full throttle
    throttle = true;
    drift = drift || touch.drift;
  }
  const pad = readPad();
  if (pad) {
    const ax = pad.axes[0] || 0;
    if (Math.abs(ax) > 0.15) steer += ax;
    const b = (i) => pad.buttons[i] && (pad.buttons[i].pressed || pad.buttons[i].value > 0.3);
    throttle = throttle || b(7) || b(0);
    brake = brake || b(6) || b(1);
    drift = drift || b(5) || b(4);
    const fire = b(2) || b(3);
    if (fire && !padFirePrev) firePressed = true;
    padFirePrev = fire;
  }
  if (kid) return { steer: clamp(steer + kidAssist(player, steer), -1, 1), throttle: true, brake: false, drift: false };
  return { steer: clamp(steer, -1, 1), throttle, brake, drift };
}
// Kids' mode helper: a gentle pull towards the road ahead, strong when the child does not steer at all
function kidAssist(k, steer) {
  const ti = (k.idx + 14) % N, lane = clamp(k.lat, -W * 0.55, W * 0.55);
  let tx = P[ti].x + S[ti].x * lane, tz = P[ti].z + S[ti].z * lane;
  // in the shortcut the pull is along the dirt track instead
  const c = k.surf === SURF.dirt ? cutAt(k.x, k.z) : null;
  if (c) { const q = cutPts[Math.min(c.n + 4, cutPts.length - 1)]; tx = q.x; tz = q.z; }
  const diff = wrapA(Math.atan2(tx - k.x, tz - k.z) - k.h);
  return clamp(-diff * 1.6, -1, 1) * (steer ? 0.25 : 0.7);
}
// the throttle holds itself on a touch screen and in kids' mode, so there the rocket start is a tap on fire
const autoGas = () => isTouch || kid;
const NOINPUT = { steer: 0, throttle: false, brake: false, drift: false };

/* ================= Kart physics ================= */
function stepKart(k, inp, dt) {
  const base = CC[cls()].base;
  if (k.spin > 0) { k.spin -= dt; k.h += dt * 11 * k.spinDir; k.speed *= Math.pow(0.12, dt); k.drifting = false; inp = NOINPUT; }
  // kids get a slow, smooth wheel so a tap on a key never jerks the kart
  k.st += (inp.steer - k.st) * Math.min(1, dt * (k.kid ? 1.8 : 10));
  k.thr = inp.throttle;
  const surf = surfaceAt(k.idx, k.lat, k.x, k.z), off = surf.rumble > 0;
  k.surf = surf;
  let maxS = base * k.mul * surf.speed;
  // a turbo pad on the road
  if (surf.boost && k.y < 0.2 && k.spin <= 0) { if (k.isPlayer && k.boost <= 0) sfx.boost(); k.boost = Math.max(k.boost, surf.boost); }
  if (k.rain > 0) { k.rain -= dt; maxS *= 0.7; }
  if (k.boost > 0) { k.boost -= dt; maxS = Math.max(maxS, base * 1.38); k.speed += 55 * dt; }
  else if (inp.throttle && k.speed < maxS) k.speed += 25 * dt * (1 - 0.55 * Math.max(0, k.speed) / maxS);
  if (inp.brake) { k.speed -= (k.speed > 0 ? 45 : 14) * dt; if (k.speed < -11) k.speed = -11; }
  if (!inp.throttle && !inp.brake && k.boost <= 0) k.speed -= Math.sign(k.speed) * Math.min(Math.abs(k.speed), 9 * dt);
  if (k.speed > maxS) k.speed -= (k.speed - maxS) * Math.min(1, 2.5 * dt);
  if (!k.drifting && k.speed > 10) k.speed -= Math.abs(k.st) * k.speed * 0.1 * dt;

  if (inp.drift && !k.drifting && Math.abs(k.st) > 0.25 && k.speed > 12 && k.y <= 0.001) {
    k.drifting = true; k.driftDir = Math.sign(k.st); k.driftCharge = 0; k.hopV = 4.5;
  }
  if (k.drifting && (!inp.drift || k.speed < 8)) {
    if (k.driftCharge > DRIFT_BIG) k.boost = Math.max(k.boost, 1.2);
    else if (k.driftCharge > DRIFT_MINI) k.boost = Math.max(k.boost, 0.65);
    if (k.isPlayer && k.driftCharge > DRIFT_MINI) { sfx.boost(); }
    k.drifting = false;
  }
  const sf = clamp(Math.abs(k.speed) / 7, 0, 1) * (k.speed < 0 ? -1 : 1);
  let yaw;
  if (k.drifting) {
    const into = k.st * k.driftDir;
    yaw = k.driftDir * (1.3 + 0.75 * into);
    if (!off) k.driftCharge += dt * (1.5 + 0.6 * Math.max(0, into));
  } else yaw = k.st * 2.0 * (k.kid ? 0.5 : 1);
  k.h -= yaw * sf * dt;

  const fx = Math.sin(k.h), fz = Math.cos(k.h);
  // kids slide on ice only a little
  const sg = k.kid ? Math.max(0.6, surf.grip) : surf.grip;
  const grip = k.spin > 0 ? 1.2 : k.drifting ? 2.6 * Math.min(1, sg / 0.5) : 10 * sg;
  const g = 1 - Math.exp(-grip * dt);
  k.vx += (fx * k.speed - k.vx) * g;
  k.vz += (fz * k.speed - k.vz) * g;
  k.x += k.vx * dt; k.z += k.vz * dt;
  // a shove from a collision that dies away on its own, independent of the grip
  if (k.pushX || k.pushZ) {
    k.x += k.pushX * dt; k.z += k.pushZ * dt;
    const f = Math.exp(-5 * dt);
    k.pushX *= f; k.pushZ *= f;
    if (Math.abs(k.pushX) + Math.abs(k.pushZ) < 0.05) k.pushX = k.pushZ = 0;
  }
  // jumps: the kart rides up the wedge, and leaving its top edge at speed throws it into the air
  const lift = rampLift(k.x, k.z);
  if (lift > 0 && k.y <= lift + 0.25 && k.speed > 0) { k.y = lift; k.hopV = 0; k.rampH = lift; }
  else {
    if (k.rampH > 1.1 && k.speed > 12) takeOff(k);
    k.rampH = 0;
    if (k.hopV || k.y > 0) {
      k.y += k.hopV * dt; k.hopV -= (currentTrack().gravity || 24) * dt;
      if (k.y <= 0) { k.y = 0; k.hopV = 0; if (k.air) land(k); }
    }
  }

  const i = nearest(k.x, k.z, k.idx), p = P[i], sd = S[i];
  let lat = (k.x - p.x) * sd.x + (k.z - p.z) * sd.z;
  const c0 = Math.abs(lat) > LIM ? cutAt(k.x, k.z) : null, cut = c0 && c0.d < CUT_W + 6 ? c0 : null;
  if (cut && cut.d > CUT_W) {
    // inside the shortcut, but up against the hay bales along it
    const over = cut.d - CUT_W, impact = Math.max(0, k.vx * cut.nx + k.vz * cut.nz);
    k.x -= cut.nx * over; k.z -= cut.nz * over;
    if (impact > 6 && k.crashCd <= 0) crash(k, clamp(impact / 25, 0.3, 1), k.x + cut.nx * 1.2, k.z + cut.nz * 1.2);
    k.vx -= cut.nx * impact; k.vz -= cut.nz * impact; k.speed *= 0.85;
  } else if (Math.abs(lat) > LIM && !cut) {
    const c = Math.sign(lat) * LIM;
    k.x += sd.x * (c - lat); k.z += sd.z * (c - lat); lat = c;
    const impact = Math.abs(k.vx * sd.x + k.vz * sd.z);
    if (impact > 6 && k.crashCd <= 0) crash(k, clamp(impact / 25, 0.3, 1), k.x + sd.x * Math.sign(c) * 1.2, k.z + sd.z * Math.sign(c) * 1.2);
    k.speed *= 0.55; k.vx *= 0.4; k.vz *= 0.4;
  }
  k.lat = lat;
  if (k.idx - i > N / 2) k.lap++;
  else if (i - k.idx > N / 2) k.lap--;
  k.idx = i;
  k.prog = k.lap * N + i;

  // effects
  const rx = k.x - fx * 1.3, rz = k.z - fz * 1.3;
  // coloured sparks tell how far the drift is charged
  if (k.drifting && k.driftCharge > DRIFT_MINI && Math.random() < 0.9) {
    const c = k.driftCharge > DRIFT_BIG ? [1, 0.5, 0.12] : [0.3, 0.65, 1];
    for (const sgn of [-1, 1]) emit(rx + fz * sgn * 1.05, 0.3, rz - fx * sgn * 1.05, rnd(-2, 2), rnd(1, 4), rnd(-2, 2), c[0], c[1], c[2], 0.35, 12);
  }
  if (k.boost > 0) emit(k.x - fx * 1.9, 0.75 + k.y, k.z - fz * 1.9, -fx * 8 + rnd(-1, 1), rnd(0, 2), -fz * 8 + rnd(-1, 1), 1, rnd(0.35, 0.6), 0.1, 0.25);
  wheelTracks(k, gTime, dt);
}

function takeOff(k) {
  k.hopV = clamp(k.speed * 0.3, 5, 13); k.air = true; k.drifting = false;
  if (k.isPlayer) sfx.jump();
}
// touching down after a jump: a puff of dust, a little bounce and a short turbo as a reward
function land(k) {
  k.air = false; k.hopV = 2.2; k.shake = Math.max(k.shake, 0.4);
  k.boost = Math.max(k.boost, 0.45);
  landingDust(k);
  if (k.isPlayer) sfx.land();
}

// Rubber band: a player who drives well pulls ahead but only by a short lead, and after a stop the field
// slows down so the player catches up quickly. Distances are in metres along the road.
function paceMul(k) {
  if (k.finished) return 1;
  if (k.isPlayer) {
    let lead = 0;
    for (const o of karts) if (o !== k && !o.finished) lead = Math.max(lead, (o.prog - k.prog) * SEG);
    return 1 + clamp((lead - 25) / 250, 0, 0.15);
  }
  const gap = (player.prog - k.prog) * SEG;
  if (player.finished) return k.ai.skill;
  // kids' mode: the steady auto-throttle would keep everyone just behind, so each opponent has
  // slow waves of pace that now and then carry it past the player and then drop it back again
  const skill = k.ai.skill + (kid ? Math.sin(raceTime * k.ai.surgeF + k.ai.surgeP) * 0.15 : 0);
  // behind the player: easy-going at first so a lead is possible, then pressing harder and harder;
  // in kids' mode the catch-up bites much sooner and much harder, so even a small gap invites a real overtake
  if (gap > 0) return skill + clamp((gap - k.ai.slack) / (kid ? 40 : 90), 0, kid ? 0.6 : 0.45);
  // ahead of the player: wait up, but in kids' mode barely at all, so an opponent that gets in front
  // (by driving well or by landing a hedgehog) actually holds the lead and has to be raced back down
  return skill - clamp((-gap - 12) / (kid ? 400 : 120), 0, kid ? 0.1 : 0.5);
}

// The player's kart that is stuck against a fence with the throttle on (a touch screen has no reverse) or
// drives the wrong way is put back in the middle of the road after a moment, with a puff of cloud;
// in kids' mode also when it wanders far off the road
function rescue(k, dt) {
  const stuck = k.thr && Math.hypot(k.vx, k.vz) < 3 && Math.abs(k.lat) > W;
  const lost = stuck || k.wrongT > 1.5 || (k.kid && Math.abs(k.lat) > W + 6 && k.surf !== SURF.dirt);
  k.lostT = lost && k.spin <= 0 ? (k.lostT || 0) + dt : 0;
  if (k.lostT < 1.2) return;
  burst(k.x, 1.2, k.z, 24, 1, 1, 1);
  const i = k.idx, lat = clamp(k.lat, -W * 0.3, W * 0.3);
  Object.assign(k, {
    x: P[i].x + S[i].x * lat, z: P[i].z + S[i].z * lat, lat, h: headingAt(i),
    speed: Math.max(k.speed, 14) * 0.6, y: 0.8, hopV: 3, drifting: false, lostT: 0, wrongT: 0, safe: 1.5, pushX: 0, pushZ: 0,
  });
  k.vx = Math.sin(k.h) * k.speed; k.vz = Math.cos(k.h) * k.speed;
  if (k.isPlayer) { camH = k.h; sfx.pickup(); }
  burst(k.x, 1.2, k.z, 24, 1, 1, 1);
}

// Two karts knock into each other: both are shoved apart, turned away and bounced up a little.
// n points from A to B, v is the closing speed.
function bump(A, B, nx, nz, v) {
  const s = clamp(v / 12, 0.35, 1), shove = 5 + 9 * s, kick = 0.1 + 0.14 * s;
  for (const [k, sx, sz] of [[A, -nx, -nz], [B, nx, nz]]) {
    k.pushX += sx * shove; k.pushZ += sz * shove;
    // turn away from the other kart (the push points away from it); increasing h turns left
    const leftX = Math.cos(k.h), leftZ = -Math.sin(k.h);
    k.h += Math.sign(sx * leftX + sz * leftZ) * kick;
    if (k.y <= 0.001) k.hopV = 2.5 + 2 * s;
    k.shake = Math.max(k.shake, 0.45 + 0.45 * s); k.crashCd = 0.35;
  }
  const x = (A.x + B.x) / 2, z = (A.z + B.z) / 2;
  burst(x, 0.8, z, Math.round(10 + 12 * s), 1, 0.8, 0.35);
  for (let n = 0; n < 6; n++) emit(x, 1.4, z, rnd(-4, 4), rnd(3, 6), rnd(-4, 4), 1, 1, 0.55, 0.6, 10);
  if (A.isPlayer || B.isPlayer) sfx.bump(s);
}

// a kart that slams into the tyre wall: sparks, a thud, a bounce back and a good shake
function crash(k, s, x, z) {
  k.crashCd = 0.5; k.shake = Math.max(k.shake, 0.5 + 0.5 * s);
  const ax = k.x - x, az = k.z - z, al = Math.hypot(ax, az) || 1;
  k.pushX += (ax / al) * (4 + 8 * s); k.pushZ += (az / al) * (4 + 8 * s);
  burst(x, 0.7, z, Math.round(8 + 14 * s), 1, 0.75, 0.35);
  for (let n = 0; n < 7; n++) puff(x, 0.5, z, rnd(-3, 3), rnd(1, 3), rnd(-3, 3), 0.8, 0.77, 0.72, 0.4, 0.8, 2.6, rnd(0.5, 0.9));
  if (k.isPlayer) sfx.crash(s);
}

// kind: 'hog', 'fire' or 'ice'
// kind: 'cheer', 'bye', 'oops' or 'ouch'
function react(k, kind) {
  if (k.reactCd > 0 || k.finished) return;
  k.react = kind; k.reactT = 0; k.reactCd = REACT_GAP;
  // which way to look back: towards the player
  k.lookSide = Math.sign((player.x - k.x) * Math.cos(k.h) - (player.z - k.z) * Math.sin(k.h)) || 1;
}
function hitKart(k, by, kind) {
  if (k.spin > 0 || k.safe > 0) return;
  if (k.bubble > 0) { popBubble(k); return; }
  k.spin = 1.1; k.spinDir = Math.random() < 0.5 ? -1 : 1; k.drifting = false; k.boost = 0; k.shake = 1;
  if (k.isPlayer) k.safe = k.spin + SAFE_AFTER_HIT;
  burst(k.x, 1.2, k.z, 26, 1, 0.85, 0.2);
  k.dizzy = k.spin + 1.2;
  if (!k.isPlayer) react(k, 'ouch');
  if (by && by !== k) react(by, 'cheer');
  if (k.isPlayer) {
    sfx.hit(); sfx.hitBy(kind);
    // the whole picture wobbles and a tablet gives a little buzz
    camHit = 1;
    if (navigator.vibrate) navigator.vibrate([70, 50, 90]);
  } else if (by && by.isPlayer) sfx.score();
}

function popBubble(k) {
  k.bubble = 0; k.safe = Math.max(k.safe, 0.6);
  burst(k.x, 1.4, k.z, 30, 0.7, 0.9, 1);
  if (k.isPlayer || (player && Math.hypot(k.x - player.x, k.z - player.z) < 30)) sfx.pop();
}
// the rain cloud goes for whoever leads the race, or for the next one if that is the thrower
function leaderFor(k) { return ranked().find((o) => o !== k && !o.finished) || null; }
function targetAhead(k) {
  let best = null, bd = Infinity;
  for (const o of karts) { if (o === k || o.finished) continue; const d = o.prog - k.prog; if (d > 0 && d < bd) { bd = d; best = o; } }
  return best;
}
// the nearest karts in front of a flying projectile that can still be knocked over
function nextVictim(pr) {
  let best = null, bd = 90;
  for (const o of karts) {
    if (o === pr.owner || o.finished || o.spin > 0) continue;
    const d = (o.idx - pr.idx + N) % N;
    if (d < bd) { bd = d; best = o; }
  }
  return best;
}
function useItem(k) {
  const it = k.item;
  if (!it) return;
  k.item = null;
  if (it === 'turbo') { k.boost = Math.max(k.boost, 1.6); if (k.isPlayer) sfx.boost(); }
  if (it === 'bubble') { k.bubble = BUBBLE_T; if (k.isPlayer) sfx.bubble(); }
  if (it === 'magnet') { k.magnet = MAGNET_T; if (k.isPlayer) sfx.magnet(); }
  if (it === 'cloud') {
    const tg = leaderFor(k);
    if (tg) {
      rainClouds.push({ m: makeRainCloud(), tg, owner: k, x: k.x, y: k.y + 3, z: k.z, rain: 0, age: 0 });
      if (k.isPlayer) sfx.cloud();
    }
  }
  if (it === 'fire') {
    // three fireballs fanning out along the road. The road is far wider than three fireballs, so the
    // player's ones each pick one of the nearest karts ahead and home in on it, left ball to the
    // leftmost; the opponents' ones only fan out, so a player is never swamped by them.
    const near = k.isPlayer
      ? karts.filter((o) => o !== k && !o.finished && o.prog > k.prog && (o.prog - k.prog) * SEG < 160)
        .sort((a, b) => a.prog - b.prog).slice(0, 3).sort((a, b) => a.lat - b.lat)
      : [];
    [-1, 0, 1].forEach((s, i) => {
      const target = near.length ? near[Math.round((i * (near.length - 1)) / 2)] : null;
      projectiles.push({ kind: 'fire', idx: (k.idx + 2) % N, f: 0, lat: k.lat + s * 1.2, latV: s * 6, speed: Math.max(72, k.speed + 34), owner: k, life: 2.6, age: 0, target, mesh: makeFireball() });
    });
    if (k.isPlayer) sfx.fire();
  }
  if (it === 'icecream') {
    // lobbed in a high arc onto the road ahead, where everyone can see it land
    const m = makeIceCream();
    m.scale.setScalar(1.5);
    m.userData.splat.visible = false;
    projectiles.push({ kind: 'ice', idx: (k.idx + 2) % N, f: 0, lat: k.lat, speed: Math.max(46, k.speed + 20), owner: k, life: ICE_FLIGHT, age: 0, target: null, mesh: m });
    if (k.isPlayer) sfx.throwIce();
  }
}
function throwHog(k) {
  if (k.hogs <= 0 || k.hogCd > 0 || k.spin > 0) return;
  k.hogs--; k.hogCd = 0.3;
  projectiles.push({ kind: 'hog', idx: (k.idx + 2) % N, f: 0, lat: k.lat, speed: Math.max(58, k.speed + 24), owner: k, life: 5, age: 0, target: targetAhead(k), mesh: makeHog() });
  if (k.isPlayer) sfx.throwHog();
}
function rollItem(k) {
  const rank = karts.filter((o) => o.prog > k.prog).length + 1;
  // turbo is common, and more so the further back the kart is; the rest splits evenly
  const pT = 0.26 + 0.06 * (rank - 1);
  if (Math.random() < pT) return 'turbo';
  // a bubble helps most at the front; the rain cloud is for those who chase the leader
  const w = { fire: 1, icecream: 1, magnet: 0.8, bubble: rank <= 3 ? 1.1 : 0.6, cloud: rank === 1 ? 0 : rank >= 3 ? 1 : 0.4 };
  let r = Math.random() * Object.values(w).reduce((a, b) => a + b, 0);
  for (const [it, p] of Object.entries(w)) { r -= p; if (r <= 0) return it; }
  return 'fire';
}

function aiInput(k, dt) {
  const a = k.ai; a.t += dt;
  const look = 8 + Math.round(Math.max(0, k.speed) * 0.32);
  const ti = (k.idx + look) % N;
  const lane = Math.sin(a.t * a.freq + a.phase) * W * 0.5;
  const tx = P[ti].x + S[ti].x * lane, tz = P[ti].z + S[ti].z * lane;
  const diff = wrapA(Math.atan2(tx - k.x, tz - k.z) - k.h);
  const inp = { steer: clamp(-diff * 2.4, -1, 1), throttle: true, brake: false, drift: false };
  const ahead = (k.idx + 30) % N;
  const bend = Math.acos(clamp(T[k.idx].x * T[ahead].x + T[k.idx].z * T[ahead].z, -1, 1));
  if (bend > 0.85 && k.speed > CC[cls()].base * 0.78) inp.throttle = false;
  if (Math.abs(diff) > 0.9 && k.speed > 12) inp.brake = true;
  // the player is a target only when nobody else has had a go at them just now
  const fair = (tg) => tg && (!tg.isPlayer || (aiShotT <= 0 && tg.safe <= 0));
  const shotAt = (tg) => { if (tg.isPlayer) aiShotT = kid ? AI_SHOT_GAP * 1.8 : AI_SHOT_GAP; };
  if (k.item) {
    a.itemT -= dt;
    if (a.itemT <= 0) {
      if (k.item === 'fire') {
        const tg = targetAhead(k);
        if (fair(tg) && tg.prog - k.prog < 55) { useItem(k); shotAt(tg); }
        else if (a.itemT < -8 && !(tg && tg.isPlayer)) useItem(k);
      }
      else if (k.item === 'turbo') { if (bend < 0.3) useItem(k); }
      else if (k.item === 'cloud') { const tg = leaderFor(k); if (fair(tg)) { useItem(k); shotAt(tg); } }
      else useItem(k);
    }
  }
  a.hogT -= dt;
  if (k.hogs > 0 && a.hogT <= 0) {
    const tg = targetAhead(k);
    if (fair(tg) && tg.prog - k.prog < 60) { throwHog(k); shotAt(tg); a.hogT = kid ? rnd(9, 14) : rnd(5, 9); }
  }
  return inp;
}

/* ================= HUD ================= */
let hogPic = '';
const fireBtn = $('.tbtn--fire'), fireIcon = $('#fireIcon'), fireCount = $('#fireCount');
const el = { hogs: $('#hogs'), ammo: $('#ammo'), pos: $('#pos'), lap: $('#lap'), slot: $('#slot'), slotLabel: $('#slotLabel'), cd: $('#cd'), drift: $('#drift'), bolts: [1, 2].map((n) => $('#bolt' + n)) };
const fmt = (t) => { const m = Math.floor(t / 60), s = t - m * 60; return `${m}:${s.toFixed(2).padStart(5, '0')}`; };
let lastSlot = '', lastShot = '-', lastHud = {}, lastHogs = -1, lastDrift = 0;
{
  const pic = hedgehogPicture();
  hogPic = pic ? `<img src="${pic}" alt="">` : ICONS.hedgehog;
  $('#hogIcon').innerHTML = hogPic;
}
const itemPop = $('#itemPop'), flag = $('#flag');
let flagTimer = 0;
// the last lap: children cannot read yet, so a waving chequered flag says it instead of words
function waveFlag() {
  flag.hidden = true; void flag.offsetWidth; flag.hidden = false;
  clearTimeout(flagTimer);
  flagTimer = setTimeout(() => { flag.hidden = true; }, 2600);
  sfx.lastLap();
}
let itemPopTimer = 0;
function showItemPop(it) {
  $('#itemPopIcon').innerHTML = ICONS[it];
  itemPop.hidden = true; void itemPop.offsetWidth; itemPop.hidden = false;
  clearTimeout(itemPopTimer);
  itemPopTimer = setTimeout(() => { itemPop.hidden = true; }, 1400);
}
function setText(key, node, v) { if (lastHud[key] !== v) { node.textContent = v; lastHud[key] = v; } }
const ranked = () => karts.slice().sort((a, b) => (b.finished ? 1e9 - b.finishTime : b.prog) - (a.finished ? 1e9 - a.finishTime : a.prog));

function updateHud() {
  const rank = ranked().indexOf(player) + 1;
  setText('pos', el.pos, player.finished ? `${player.place}.` : `${rank}.`);
  setText('lap', el.lap, `${clamp(player.lap + 1, 1, LAPS)}/${LAPS}`);
  if (player.hogs !== lastHogs) {
    el.hogs.textContent = fireCount.textContent = String(player.hogs);
    el.ammo.classList.toggle('empty', player.hogs === 0);
    el.ammo.classList.toggle('full', player.hogs >= MAX_HOGS);
    if (player.hogs > lastHogs && lastHogs >= 0) { el.ammo.classList.remove('pop'); void el.ammo.offsetWidth; el.ammo.classList.add('pop'); }
    lastHogs = player.hogs;
  }
  const slot = player.item || '';
  if (slot !== lastSlot) {
    el.slot.innerHTML = slot ? ICONS[slot] : '';
    el.slotLabel.textContent = slot ? ITEM_NAMES[slot] : 'Prázdné';
    if (slot) { el.slot.classList.remove('pop'); void el.slot.offsetWidth; el.slot.classList.add('pop'); showItemPop(slot); }
    lastSlot = slot;
  }
  // the fire button shows what it does: the rocket start before the race, then the item or else a hedgehog
  const shot = state === 'countdown' ? 'turbo' : slot;
  if (shot !== lastShot) {
    fireIcon.innerHTML = shot ? ICONS[shot] : hogPic;
    fireBtn.classList.toggle('has-item', !!shot);
    fireIcon.classList.remove('pop'); void fireIcon.offsetWidth; fireIcon.classList.add('pop');
    lastShot = shot;
  }
  fireBtn.classList.toggle('empty', !shot && player.hogs === 0);
  const ch = player.drifting ? player.driftCharge : 0;
  el.drift.classList.toggle('on', player.drifting);
  const fills = [ch / DRIFT_MINI, (ch - DRIFT_MINI) / (DRIFT_BIG - DRIFT_MINI)];
  fills.forEach((f, n) => {
    const h = clamp(f, 0, 1) * 64, r = el.bolts[n].querySelector('rect');
    r.setAttribute('y', String(64 - h)); r.setAttribute('height', String(h));
  });
  const level = ch > DRIFT_BIG ? 2 : ch > DRIFT_MINI ? 1 : 0;
  if (level !== lastDrift) {
    el.bolts.forEach((b, n) => b.classList.toggle('lit', level > n));
    if (level > lastDrift) sfx.charge(level);
    lastDrift = level;
  }
  drawMini();
}

const mini = $('#mini'), mctx = mini.getContext('2d');
let mb = null;
function setupMini() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2), size = Math.round((mini.clientWidth || 200) * dpr);
  if (!size) return;
  mini.width = mini.height = size;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of P) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z); }
  const pad = size * 0.12, s = (size - pad * 2) / Math.max(maxX - minX, maxZ - minZ);
  mb = { s, maxX, maxZ, ox: (size - (maxX - minX) * s) / 2, oy: (size - (maxZ - minZ) * s) / 2, size, dpr, track: document.createElement('canvas') };
  mb.track.width = mb.track.height = size;
  const g = mb.track.getContext('2d');
  g.lineJoin = 'round';
  const path = () => { g.beginPath(); P.forEach((p, i) => { const [x, y] = mapPt(p.x, p.z); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.closePath(); };
  path(); g.strokeStyle = '#14213d'; g.lineWidth = 9 * dpr; g.stroke();
  path(); g.strokeStyle = '#ffffff'; g.lineWidth = 5 * dpr; g.stroke();
  // ice and sand patches
  for (const zn of currentTrack().zones) {
    g.beginPath();
    for (let i = zn.a, first = true; ; i = (i + 1) % N, first = false) { const [x, y] = mapPt(P[i].x, P[i].z); first ? g.moveTo(x, y) : g.lineTo(x, y); if (i === zn.b) break; }
    g.strokeStyle = { ice: '#7cc8f2', sand: '#e0a95c', water: '#35b8c4', dust: '#8f939e', boost: '#19c8f0' }[zn.s]; g.lineWidth = 5 * dpr; g.stroke();
  }
  // the shortcut as a dashed dirt path, the jumps as yellow bars
  if (cutPts.length) {
    g.beginPath(); cutPts.forEach((p, i) => { const [x, y] = mapPt(p.x, p.z); i ? g.lineTo(x, y) : g.moveTo(x, y); });
    g.setLineDash([5 * dpr, 4 * dpr]); g.strokeStyle = '#a0764a'; g.lineWidth = 4 * dpr; g.stroke(); g.setLineDash([]);
  }
  for (const r of currentTrack().ramps) {
    const i = r.i, [x0, y0] = mapPt(P[i].x - S[i].x * 9, P[i].z - S[i].z * 9), [x1, y1] = mapPt(P[i].x + S[i].x * 9, P[i].z + S[i].z * 9);
    g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.strokeStyle = '#ffc93c'; g.lineWidth = 3 * dpr; g.stroke();
  }
  const [sx, sy] = mapPt(P[0].x, P[0].z);
  g.fillStyle = '#ef476f'; g.fillRect(sx - 3 * dpr, sy - 6 * dpr, 6 * dpr, 12 * dpr);
}
function mapPt(x, z) { return [(mb.maxX - x) * mb.s + mb.ox, (mb.maxZ - z) * mb.s + mb.oy]; }
function drawMini() {
  if (!mb) return;
  mctx.clearRect(0, 0, mb.size, mb.size);
  mctx.drawImage(mb.track, 0, 0);
  mctx.fillStyle = '#8a5a30';
  for (const sp of hedgehogSpots) {
    if (!sp.here) continue;
    const [x, y] = mapPt(sp.x, sp.z);
    mctx.beginPath(); mctx.arc(x, y, 2.2 * mb.dpr, 0, Math.PI * 2); mctx.fill();
  }
  for (const k of karts.slice().sort((a, b) => (a.isPlayer ? 1 : 0) - (b.isPlayer ? 1 : 0))) {
    const [x, y] = mapPt(k.x, k.z), r = (k.isPlayer ? 7 : 5) * mb.dpr;
    mctx.beginPath(); mctx.arc(x, y, r, 0, Math.PI * 2);
    mctx.fillStyle = hex(k.ch.kart); mctx.fill();
    mctx.lineWidth = (k.isPlayer ? 3 : 2) * mb.dpr; mctx.strokeStyle = k.isPlayer ? '#14213d' : '#ffffff'; mctx.stroke();
  }
}

/* ================= Menu ================= */
const charsEl = $('#chars');
const PORTRAITS = makePortraits();
CHARS.forEach((ch, i) => {
  const b = document.createElement('button');
  b.className = 'char'; b.setAttribute('role', 'radio'); b.id = 'char-' + ch.id;
  b.style.setProperty('--kart', hex(ch.kart)); b.style.setProperty('--skin', hex(ch.skin));
  b.innerHTML = `<span class="face">${PORTRAITS[i] ? `<img src="${PORTRAITS[i]}" alt="">` : ''}</span>`;
  b.addEventListener('click', () => selectChar(i));
  charsEl.appendChild(b);
});
function selectChar(i) {
  selected = i;
  store.set('dk-char', String(i));
  charsEl.querySelectorAll('.char').forEach((b, j) => b.setAttribute('aria-checked', String(j === i)));
  placeGrid();
}
const tracksEl = $('#tracks');
TRACKS.forEach((tr, i) => {
  const b = document.createElement('button');
  b.className = 'track'; b.setAttribute('role', 'radio');
  b.innerHTML = `<canvas width="150" height="100"></canvas><b>${tr.name}</b>`;
  drawTrackPreview(b.querySelector('canvas'), tr);
  b.addEventListener('click', () => pickTrack(i));
  tracksEl.appendChild(b);
});
const checkTrack = (i) => tracksEl.querySelectorAll('.track').forEach((b, j) => b.setAttribute('aria-checked', String(j === i)));
// Building a circuit for the first time blocks the page for a while. So the menu first shows what was picked
// and that it is loading, and only then builds it. Of several taps in the meantime the last one counts.
let picked = null;
function pickTrack(i) {
  if (picked === null && i === trackIdx) return;
  const waiting = picked !== null;
  picked = i;
  checkTrack(i);
  tracksEl.querySelectorAll('.track').forEach((b, j) => b.classList.toggle('is-loading', j === i));
  // a frame gets painted between the two
  if (!waiting) requestAnimationFrame(() => setTimeout(loadPicked, 0));
}
function loadPicked() {
  if (picked !== null) selectTrack(picked);
}
// the outline of a circuit in its own colours, seen the same way round as on the minimap
function drawTrackPreview(cv, tr) {
  const g = cv.getContext('2d'), w = cv.width, h = cv.height;
  const pts = new THREE.CatmullRomCurve3(tr.ctrl.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'centripetal').getSpacedPoints(160);
  const xs = pts.map((p) => p.x), zs = pts.map((p) => p.z);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minZ = Math.min(...zs), maxZ = Math.max(...zs);
  const s = Math.min((w - 24) / (maxX - minX), (h - 24) / (maxZ - minZ));
  const ox = (w - (maxX - minX) * s) / 2, oy = (h - (maxZ - minZ) * s) / 2;
  const grd = g.createLinearGradient(0, 0, 0, h);
  grd.addColorStop(0, tr.theme.swatch[1]); grd.addColorStop(1, tr.theme.swatch[0]);
  g.fillStyle = grd; g.fillRect(0, 0, w, h);
  g.lineJoin = 'round';
  const path = () => { g.beginPath(); pts.forEach((p, i) => { const x = (maxX - p.x) * s + ox, y = (maxZ - p.z) * s + oy; i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.closePath(); };
  path(); g.strokeStyle = '#14213d'; g.lineWidth = 9; g.stroke();
  path(); g.strokeStyle = '#ffffff'; g.lineWidth = 5; g.stroke();
}
// remember: false while the cup goes from one circuit to the next
function selectTrack(i, remember = true) {
  picked = null;
  trackIdx = i;
  if (remember) store.set('dk-track', String(i));
  loadTrack(i);
  placeBoxes();
  placeHedgehogs([...BOX_ROWS.map((f) => Math.floor(N * f)), ...currentTrack().ramps.map((r) => r.i)]);
  checkTrack(i);
  placeGrid(); setupMini(); showBest();
  // the first frame of a new circuit still takes long, the sign stays until it is drawn
  requestAnimationFrame(() => requestAnimationFrame(() => { if (picked === null) tracksEl.querySelectorAll('.track').forEach((b) => b.classList.remove('is-loading')); }));
}
document.querySelectorAll('#cc button').forEach((b) => b.addEventListener('click', () => {
  ccIdx = Number(b.dataset.cc);
  store.set('dk-cc', String(ccIdx));
  document.querySelectorAll('#cc button').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
  showBest();
}));
document.querySelectorAll('#mode button').forEach((b) => b.addEventListener('click', () => setKid(b.dataset.kid === '1')));
document.querySelectorAll('#event button').forEach((b) => b.addEventListener('click', () => setCupMode(b.dataset.cup === '1')));
document.querySelectorAll('#dusk button').forEach((b) => b.addEventListener('click', () => setDusk(b.dataset.dusk === '1')));
function setCupMode(on) {
  cupMode = on;
  store.set('dk-cup', on ? '1' : '0');
  document.querySelectorAll('#event button').forEach((x) => x.setAttribute('aria-checked', String((x.dataset.cup === '1') === on)));
  show('#tracks', !on); show('#cupHint', on);
}
// day or evening, on every circuit
function setDusk(on) {
  dusk = on;
  store.set('dk-dusk', on ? '1' : '0');
  document.querySelectorAll('#dusk button').forEach((x) => x.setAttribute('aria-checked', String((x.dataset.dusk === '1') === on)));
  setEvening(on);
}
function setKid(on) {
  kid = on;
  store.set('dk-kid', kid ? '1' : '0');
  document.querySelectorAll('#mode button').forEach((x) => x.setAttribute('aria-checked', String((x.dataset.kid === '1') === kid)));
  document.body.classList.toggle('is-kid', kid);
  show('#ccBlock', !kid);
  placeGrid(); showBest();
}
// the first circuit keeps the key it had before there were more of them
const bestKey = () => 'dk-best-' + (trackIdx ? currentTrack().id + '-' : '') + cls();
function showBest() {
  const c = CC[cls()], b = store.get(bestKey()), tr = currentTrack();
  const t = b ? `Tvůj nejlepší čas ${tr.in} ${c.in}: ${fmt(Number(b))}` : `${tr.in} ${c.in} zatím nemáš zajetý čas.`;
  $('#best').textContent = t.charAt(0).toUpperCase() + t.slice(1);
}

// when the game was last changed and the commit id, so a parent can tell whether the tablet has the latest one
{
  const [iso, id] = (import.meta.env.APP_COMMIT || '').split(' ');
  const d = iso ? new Date(iso) : null;
  const when = d ? `${d.getDate()}. ${d.getMonth() + 1}. ${d.getFullYear()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}` : '';
  $('#version').textContent = [when, id].filter(Boolean).join(' · ');
}
function show(id, on) { $(id).hidden = !on; }
function clearField() {
  for (const p of projectiles) scene.remove(p.mesh);
  for (const h of hazards) scene.remove(h.m);
  for (const c of rainClouds) scene.remove(c.m);
  projectiles.length = hazards.length = rainClouds.length = 0;
  clearMarks();
}
function startRace() {
  initAudio();
  // the music plays in the menu and on the podium, never during the race
  stopSong(0.15);
  hidePodium();
  setGearBase(CC[cls()].base);
  placeGrid();
  clearField();
  for (const b of boxes) { b.respawn = 0; b.m.visible = true; }
  resetHedgehogs();
  clearParticles();
  finishCount = 0; raceTime = 0; aiShotT = 0; cdT = 3.6; cdShown = null; launchAt = null; doneT = 0;
  state = 'countdown'; paused = false;
  camH = player.h; camHit = 0;
  lastHud = {}; lastSlot = lastShot = '-'; firePressed = false; lastHogs = -1; lastDrift = 0;
  el.cd.hidden = true; itemPop.hidden = true; flag.hidden = true;
  show('#menu', false); show('#results', false); show('#pause', false); show('#hud', true); show('#touch', isTouch);
  requestAnimationFrame(setupMini);
}
function start() {
  // a circuit picked a moment ago and not loaded yet
  loadPicked();
  if (!cupMode) { startRace(); return; }
  cup = { round: 0, pts: new Map(karts.map((k) => [k, 0])), last: new Map() };
  selectTrack(0, false);
  startRace();
}
function nextRound() {
  cup.round++;
  selectTrack(cup.round, false);
  startRace();
}
function toMenu() {
  if (cup) { cup = null; selectTrack(clamp(Number(store.get('dk-track')) || 0, 0, TRACKS.length - 1)); }
  state = 'menu'; paused = false;
  hidePodium(); clearField();
  playSong('menu');
  show('#hud', false); show('#results', false); show('#pause', false); show('#touch', false); show('#menu', true);
  placeGrid(); showBest(); silenceEngine();
  $('#startBtn').focus();
}
function togglePause() {
  if (state !== 'race' && state !== 'countdown') return;
  paused = !paused;
  show('#pause', paused);
  if (paused) { silenceEngine(); $('#resumeBtn').focus(); }
}
$('#startBtn').addEventListener('click', start);
$('#resumeBtn').addEventListener('click', togglePause);
$('#restartBtn').addEventListener('click', startRace);
$('#quitBtn').addEventListener('click', toMenu);
// one button after the finish: back to the menu, which remembers everything, so the next race is one tap
// away; only in the middle of a cup it goes on to the next race instead
$('#resBtn').addEventListener('click', () => {
  if (cup && cup.round < TRACKS.length - 1) nextRound();
  else toMenu();
});
$('#pauseBtn').addEventListener('click', togglePause);
$('#muteBtn').addEventListener('click', toggleMute);
$('#musicBtn').addEventListener('click', () => { initAudio(); toggleMusic(); if (state === 'menu') playSong('menu'); });
// browsers only allow sound after the first click or key press, so the menu tune starts then
for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, () => { if (state === 'menu') { initAudio(); playSong('menu'); } }, { once: true });
document.addEventListener('visibilitychange', () => { if (document.hidden && !paused && (state === 'race' || state === 'countdown')) togglePause(); });

let resultsAt = 0;
function showResults() {
  state = 'results'; resultsAt = gTime;
  silenceEngine();
  show('#hud', false); show('#touch', false);
  const rows = karts.map((k) => ({ k, t: k.finished ? k.finishTime : raceTime + ((LAPS * N - k.prog) * SEG) / (CC[cls()].base * 0.85), est: !k.finished }));
  rows.sort((a, b) => a.t - b.t);
  // no names: children recognise the drivers by their faces
  const name = (k) => { const p = PORTRAITS[CHARS.indexOf(k.ch)]; return `<span class="face face--mini" style="--kart:${hex(k.ch.kart)}">${p ? `<img src="${p}" alt="">` : ''}</span>`; };
  const place = rows.findIndex((r) => r.k.isPlayer) + 1;
  const c = CC[cls()];
  const tr = currentTrack();
  $('#resTitle').textContent = `${place}. místo`;
  $('#resEyebrow').textContent = place === 1 ? `Vítězství · ${tr.name}` : `Cíl · ${tr.name} · ${c.label}`;
  $('#resBtn').textContent = 'Menu';
  if (cup) {
    rows.forEach((r, i) => { cup.pts.set(r.k, cup.pts.get(r.k) + CUP_POINTS[i]); cup.last.set(r.k, i); });
    // standings: most points first, a tie goes to whoever did better in this race
    const table = karts.slice().sort((a, b) => cup.pts.get(b) - cup.pts.get(a) || cup.last.get(a) - cup.last.get(b));
    const final = cup.round === TRACKS.length - 1, cupPlace = table.indexOf(player) + 1;
    $('#resHead').innerHTML = '<tr><th></th><th>Jezdec</th><th>Závod</th><th>Body</th></tr>';
    $('#resBody').innerHTML = table.map((k, i) =>
      `<tr class="${k.isPlayer ? 'me' : ''}"><td>${i + 1}.</td><td>${name(k)}</td><td class="plus">+${CUP_POINTS[cup.last.get(k)]}</td><td>${cup.pts.get(k)}</td></tr>`).join('');
    $('#resEyebrow').textContent = `Pohár · závod ${cup.round + 1} ze ${TRACKS.length} · ${tr.name}`;
    if (final) {
      $('#resTitle').textContent = ['Zlatý pohár!', 'Stříbrný pohár!', 'Bronzový pohár!'][cupPlace - 1] || `${cupPlace}. místo v poháru`;
      $('#resEyebrow').textContent = `Konec poháru · v posledním závodě ${place}. místo`;
    }
    if (!final) $('#resBtn').textContent = 'Další závod';
  } else {
    $('#resHead').innerHTML = '';
    $('#resBody').innerHTML = rows.map((r, i) =>
      `<tr class="${r.k.isPlayer ? 'me' : ''}"><td>${i + 1}.</td><td>${name(r.k)}</td><td class="${r.est ? 'est' : ''}">${r.est ? '≈ ' : ''}${fmt(r.t)}</td></tr>`).join('');
  }
  const key = bestKey(), prev = Number(store.get(key));
  if (!prev || player.finishTime < prev) { store.set(key, String(player.finishTime)); $('#resBest').textContent = `Nový osobní rekord ${tr.in} ${c.in}!`; }
  else $('#resBest').textContent = `Osobní rekord ${tr.in} ${c.in}: ${fmt(prev)}`;
  // the first three (of the race, or of the whole cup at its end) go up on the podium
  const order = cup && cup.round === TRACKS.length - 1
    ? karts.slice().sort((a, b) => cup.pts.get(b) - cup.pts.get(a) || cup.last.get(a) - cup.last.get(b))
    : rows.map((r) => r.k);
  clearField();
  showPodium(order, !!cup && cup.round === TRACKS.length - 1);
  podiumCamera(camera.position, camLook, camera.aspect);
  sfx.cheer(order.indexOf(player) < 3);
  playSong('podium');
  show('#results', true);
  $('#resBtn').focus();
}

function resize() {
  const w = stage.clientWidth, h = stage.clientHeight;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  setupMini();
  redrawPaused();
}
// a paused game is not redrawn, to save the battery, only when its picture may have been lost
function redrawPaused() { if (paused) { renderer.render(scene, camera); drawMini(); } }

/* ================= Main loop ================= */
let camH = 0, camHit = 0;
const camTarget = new THREE.Vector3(), camLook = new THREE.Vector3();

function simulate(dt) {
  if (state === 'countdown') {
    cdT -= dt;
    const pi = playerInput();
    if (autoGas()) { if (firePressed) launchAt = cdT; }
    else if (!pi.throttle) launchAt = null;
    else if (launchAt === null && cdT < 3) launchAt = cdT;
    firePressed = false;
    const n = Math.ceil(cdT);
    if (cdT > 0 && n <= 3 && n !== cdShown) { cdShown = n; el.cd.textContent = n; el.cd.hidden = false; el.cd.classList.remove('pop'); void el.cd.offsetWidth; el.cd.classList.add('pop'); sfx.beep(); }
    if (cdT <= 0) {
      // no words during the race, the start sound says go
      state = 'race'; sfx.go();
      el.cd.hidden = true;
      if (launchAt !== null && launchAt < 0.75) { player.boost = 1.2; sfx.boost(); }
    }
    setEngine(player, pi.throttle, dt, pi.throttle ? 0.72 + Math.sin(gTime * 6) * 0.1 : 0.1);
    return;
  }
  if (state !== 'race' && state !== 'done') return;
  raceTime += dt;
  if (aiShotT > 0) aiShotT -= dt;
  for (const k of karts) {
    k.mul = paceMul(k);
    let inp;
    if (k.isPlayer && !k.finished) {
      inp = playerInput();
      // one fire button: the item from a box goes first, otherwise a hedgehog
      if (firePressed) {
        if (k.item) useItem(k);
        else if (k.hogs > 0) throwHog(k);
      }
    } else inp = aiInput(k, dt);
    if (k.hogCd > 0) k.hogCd -= dt;
    if (k.reactCd > 0) k.reactCd -= dt;
    if (k.passCd > 0) k.passCd -= dt;
    if (k.bubble > 0) k.bubble -= dt;
    if (k.magnet > 0) { k.magnet -= dt; pullHedgehogs(k, dt); }
    if (k.safe > 0) k.safe -= dt;
    if (k.crashCd > 0) k.crashCd -= dt;
    if (k.shake > 0) k.shake = Math.max(0, k.shake - dt * 2.5);
    const lapBefore = k.lap;
    stepKart(k, inp, dt);
    if (k.isPlayer && k.lap > lapBefore && k.lap === LAPS - 1) waveFlag();
    if (!k.finished && k.lap >= LAPS) {
      k.finished = true; k.finishTime = raceTime; k.place = ++finishCount;
      if (k.isPlayer) {
        state = 'done'; doneT = 3.2; sfx.finish(); silenceEngine(0.4);
        // no words at the finish, just the place as a big number, the same way the countdown shows
        el.cd.textContent = `${k.place}.`; el.cd.hidden = false;
        el.cd.classList.remove('pop'); void el.cd.offsetWidth; el.cd.classList.add('pop');
      }
    }
    if (k.isPlayer && !k.finished) rescue(k, dt);
    if (k.isPlayer && !k.finished) {
      const dot = k.vx * T[k.idx].x + k.vz * T[k.idx].z;
      k.wrongT = dot < -4 ? k.wrongT + dt : 0;
    }
  }
  firePressed = false;

  // an opponent that overtakes the player waves "bye", one the player overtakes says "oops"
  if (!player.finished) {
    for (const k of karts) {
      if (k === player || k.finished) continue;
      const ahead = k.prog > player.prog;
      if (k.aheadP !== null && ahead !== k.aheadP && k.passCd <= 0 && Math.abs(k.prog - player.prog) < 20) { react(k, ahead ? 'bye' : 'oops'); k.passCd = PASS_GAP; }
      k.aheadP = ahead;
    }
  }

  // kart-to-kart bumps
  for (let a = 0; a < karts.length; a++) for (let b = a + 1; b < karts.length; b++) {
    const A = karts[a], B = karts[b], dx = B.x - A.x, dz = B.z - A.z, d2 = dx * dx + dz * dz;
    if (d2 < 2.4 * 2.4 && d2 > 1e-6) {
      const d = Math.sqrt(d2), nx = dx / d, nz = dz / d, push = (2.4 - d) / 2;
      A.x -= nx * push; A.z -= nz * push; B.x += nx * push; B.z += nz * push;
      const rv = (B.vx - A.vx) * nx + (B.vz - A.vz) * nz;
      if (rv < 0) { A.vx += rv * nx * 0.5; A.vz += rv * nz * 0.5; B.vx -= rv * nx * 0.5; B.vz -= rv * nz * 0.5; }
      if (rv < -1.5 && A.crashCd <= 0 && B.crashCd <= 0) bump(A, B, nx, nz, -rv);
    }
  }

  // item boxes
  for (const b of boxes) {
    if (!b.m.visible) { b.respawn -= dt; if (b.respawn <= 0) b.m.visible = true; continue; }
    for (const k of karts) {
      const dx = k.x - b.m.position.x, dz = k.z - b.m.position.z;
      if (dx * dx + dz * dz < 2.5 * 2.5) {
        b.m.visible = false; b.respawn = 2.5;
        burst(b.m.position.x, 1.3, b.m.position.z, 16, 1, 0.8, 0.5);
        if (!k.item) {
          k.item = rollItem(k);
          if (k.isPlayer) sfx.pickup();
          else k.ai.itemT = rnd(1, 4);
        }
        break;
      }
    }
  }

  // hedgehogs sitting on the road
  collectHedgehogs(karts, (k, sp) => {
    k.hogs++;
    burst(sp.x, 1, sp.z, 14, 0.75, 0.5, 0.25);
    if (k.isPlayer) sfx.hog();
  });

  // flying hedgehogs and fireballs
  for (let n = projectiles.length - 1; n >= 0; n--) {
    const pr = projectiles[n];
    pr.life -= dt; pr.age += dt;
    pr.f += (pr.speed * dt) / SEG;
    while (pr.f >= 1) { pr.f -= 1; pr.idx = (pr.idx + 1) % N; }
    const fire = pr.kind === 'fire';
    // a homing fireball whose kart is already spinning goes for the next one instead
    if (fire && pr.target && (pr.target.spin > 0 || pr.target.finished)) pr.target = nextVictim(pr);
    if (pr.target && !pr.target.finished) {
      const ahead = (pr.target.idx - pr.idx + N) % N, turn = (fire ? 30 : 16) * dt;
      if (ahead < 90) pr.lat += clamp(pr.target.lat - pr.lat, -turn, turn);
    }
    if (pr.kind === 'ice') {
      const i0 = pr.idx, i1 = (pr.idx + 1) % N, u = pr.age / ICE_FLIGHT;
      const x = P[i0].x + (P[i1].x - P[i0].x) * pr.f + S[i0].x * pr.lat, z = P[i0].z + (P[i1].z - P[i0].z) * pr.f + S[i0].z * pr.lat;
      pr.mesh.position.set(x, Math.max(0, 1.2 + 7 * u * (1 - u) - 1.2 * u), z);
      pr.mesh.rotation.y += dt * 9;
      if (Math.random() < 0.6) emit(x, pr.mesh.position.y + 0.4, z, rnd(-1, 1), rnd(-1, 1), rnd(-1, 1), 0.97, 0.55, 0.65, 0.35);
      if (pr.life <= 0) {
        pr.mesh.position.y = 0;
        // settles facing the karts coming up behind
        pr.mesh.rotation.set(0, headingAt(pr.idx) + Math.PI, 0);
        pr.mesh.userData.splat.visible = true;
        burst(x, 0.5, z, 18, 0.97, 0.6, 0.7);
        if (pr.owner.isPlayer) sfx.splat();
        // the thrower drives past their own ice cream
        hazards.push({ x, z, life: 30, m: pr.mesh, owner: pr.owner, ownerSafe: 3 });
        projectiles.splice(n, 1);
      }
      continue;
    }
    // a homing fireball only fans out for a moment, then its target steers it
    if (fire) pr.lat = clamp(pr.lat + (pr.target && pr.age > 0.12 ? 0 : pr.latV) * dt, -W - 3, W + 3);
    const i0 = pr.idx, i1 = (pr.idx + 1) % N;
    const x = P[i0].x + (P[i1].x - P[i0].x) * pr.f + S[i0].x * pr.lat, z = P[i0].z + (P[i1].z - P[i0].z) * pr.f + S[i0].z * pr.lat;
    if (fire) {
      const m = pr.mesh, dx = x - m.position.x, dz = z - m.position.z;
      if (pr.age > dt) m.rotation.y = Math.atan2(dx, dz);
      m.position.set(x, 1.05, z);
      animateFireball(m, pr.age);
      // flames licking backwards, and a few sparks that fall away
      const fx = Math.sin(m.rotation.y), fz = Math.cos(m.rotation.y);
      for (let e = 0; e < 3; e++) emit(x - fx * rnd(0.6, 1.6) + rnd(-0.4, 0.4), 1.05 + rnd(-0.4, 0.4), z - fz * rnd(0.6, 1.6) + rnd(-0.4, 0.4), rnd(-1.5, 1.5), rnd(1, 3.5), rnd(-1.5, 1.5), 1, rnd(0.25, 0.55), 0.05, rnd(0.25, 0.45));
      if (Math.random() < 0.5) emit(x, 1.05, z, rnd(-4, 4), rnd(2, 6), rnd(-4, 4), 1, 0.9, 0.5, rnd(0.3, 0.5), 14);
    } else {
      pr.mesh.position.set(x, 0.62, z);
      pr.mesh.rotation.y = headingAt(i0);
      pr.mesh.userData.roll.rotation.x += (pr.speed * dt) / 0.6;
      if (Math.random() < 0.5) emit(x, 0.2, z, rnd(-1, 1), rnd(0.5, 2), rnd(-1, 1), 0.4, 0.3, 0.18, 0.4, 2);
    }
    // tested against the whole path flown since the last frame, so a fast fireball on a slow tablet
    // cannot hop over a kart between two frames
    const px = pr.px ?? x, pz = pr.pz ?? z, sx = x - px, sz = z - pz, sl = sx * sx + sz * sz || 1;
    pr.px = x; pr.pz = z;
    let hit = false;
    for (const k of karts) {
      if ((k === pr.owner && pr.age < 1) || k.y > 1.2) continue;
      // a fireball flies through a kart that is already spinning and goes on to the next one
      if (fire && k.spin > 0) continue;
      const u = clamp(((k.x - px) * sx + (k.z - pz) * sz) / sl, 0, 1);
      if ((k.x - px - sx * u) ** 2 + (k.z - pz - sz * u) ** 2 < (fire ? 2.6 : 1.9) ** 2) { hitKart(k, pr.owner, pr.kind); hit = true; break; }
    }
    if (hit || pr.life <= 0) {
      if (fire) { burst(x, 1, z, 22, 1, 0.45, 0.08); burst(x, 1, z, 10, 1, 0.85, 0.4); }
      else if (!hit) burst(x, 0.6, z, 10, 0.6, 0.45, 0.3);
      scene.remove(pr.mesh); projectiles.splice(n, 1);
    }
  }

  // ice-cream hazards
  for (let n = hazards.length - 1; n >= 0; n--) {
    const h = hazards[n];
    h.life -= dt; h.ownerSafe -= dt;
    let hit = false;
    for (const k of karts) {
      if (k.y > 0.4 || (k === h.owner && h.ownerSafe > 0)) continue;
      if ((k.x - h.x) ** 2 + (k.z - h.z) ** 2 < 2.1 * 2.1) { hitKart(k, h.owner, 'ice'); hit = true; break; }
    }
    if (hit || h.life <= 0) { scene.remove(h.m); hazards.splice(n, 1); }
  }

  // rain clouds: fly high over the field to their target, then drizzle on it for a while
  for (let n = rainClouds.length - 1; n >= 0; n--) {
    const c = rainClouds[n], tg = c.tg, m = c.m;
    c.age += dt;
    if (!c.rain) {
      const dx = tg.x - c.x, dz = tg.z - c.z, d = Math.hypot(dx, dz);
      const step = Math.min(d, dt * Math.max(70, tg.speed + 35));
      c.x += (dx / (d || 1)) * step; c.z += (dz / (d || 1)) * step;
      c.y += ((d > 30 ? 14 : tg.y + 4.2) - c.y) * Math.min(1, dt * 3);
      m.rotation.y = Math.atan2(dx, dz);
      if (d < 1.5 && Math.abs(c.y - tg.y - 4.2) < 1.2) {
        if (tg.finished) c.rain = -1;
        else if (tg.bubble > 0) { popBubble(tg); c.rain = -1; }
        else {
          c.rain = RAIN_T; tg.rain = RAIN_T;
          if (tg.isPlayer) sfx.drizzle(); else if (c.owner.isPlayer) sfx.score();
          if (!tg.isPlayer) react(tg, 'oops');
          react(c.owner, 'cheer');
        }
      }
    } else if (c.rain > 0) {
      c.rain -= dt;
      // a little ahead of the driver, so from behind the kart it is in view but clear of the HUD
      c.x = tg.x + Math.sin(tg.h) * 1.5; c.z = tg.z + Math.cos(tg.h) * 1.5; c.y = tg.y + 4.2 + Math.sin(c.age * 3) * 0.2;
      // turned towards the camera, which sits behind the kart
      m.rotation.y = tg.h + Math.PI;
      for (let e = 0; e < 5; e++) emit(c.x + rnd(-1.3, 1.3), c.y - 0.6, c.z + rnd(-1.3, 1.3), tg.vx, -14, tg.vz, 0.15, 0.4, 1, 0.3);
    } else c.rain -= dt;
    m.position.set(c.x, c.y, c.z);
    // a cloud that is done floats up and shrinks away
    if (c.rain < 0) { c.y += dt * 6; m.scale.setScalar(Math.max(0.01, 0.75 * (1 + c.rain))); }
    if (c.rain <= -1 || c.age > 30) { scene.remove(m); rainClouds.splice(n, 1); }
  }

  if (state === 'done') { doneT -= dt; if (doneT <= 0) showResults(); }
  // after the finish line only the fanfare plays, the engines fade out
  if (state === 'race') {
    setEngine(player, player.thr, dt);
    updateOpponents(player, karts.filter((o) => o !== player), camH);
  }
}

function updateCamera(dt) {
  if (podiumOn()) {
    podiumCamera(camTarget, camLook, camera.aspect);
    camera.position.lerp(camTarget, 1 - Math.exp(-3 * dt));
    camera.lookAt(camLook);
    camera.fov += (50 - camera.fov) * Math.min(1, dt * 3);
    camera.updateProjectionMatrix();
    return;
  }
  if (state === 'menu') {
    const k = player, a = gTime * 0.35;
    camTarget.set(k.x + Math.sin(a) * 7.5, 3.2, k.z + Math.cos(a) * 7.5);
    camera.position.lerp(camTarget, 1 - Math.exp(-4 * dt));
    camLook.set(k.x, 1.3, k.z);
    camera.lookAt(camLook);
    camera.fov += (48 - camera.fov) * Math.min(1, dt * 3);
    camera.updateProjectionMatrix();
    return;
  }
  const k = player;
  if (k.spin <= 0) camH += wrapA(k.h - camH) * (1 - Math.exp(-5 * dt));
  const back = 8.8, up = 3.7;
  camTarget.set(k.x - Math.sin(camH) * back, k.y + up, k.z - Math.cos(camH) * back);
  camera.position.lerp(camTarget, 1 - Math.exp(-(state === 'countdown' ? 3 : 10) * dt));
  // after a hit on the player the camera shakes harder and rocks from side to side for a moment
  camHit = Math.max(0, camHit - dt * 1.4);
  const sh = k.shake * k.shake * 0.3 + camHit * camHit * 0.5;
  camera.position.x += Math.sin(gTime * 61) * sh; camera.position.y += Math.sin(gTime * 53) * sh * 0.6;
  camLook.set(k.x + Math.sin(camH) * 5, k.y + 1.5, k.z + Math.cos(camH) * 5);
  camera.lookAt(camLook);
  if (camHit > 0) camera.rotateZ(Math.sin(gTime * 14) * 0.07 * camHit);
  const fov = 64 + clamp(Math.abs(k.speed) / 40, 0, 1.4) * 8 + (k.boost > 0 ? 7 : 0);
  camera.fov += (fov - camera.fov) * Math.min(1, dt * 4);
  camera.updateProjectionMatrix();
}

function frameUpdate(dt) {
  gTime += dt;
  updateGlow(dt);
  for (const b of boxes) { b.m.rotation.y += dt * 1.2; b.m.rotation.x += dt * 0.6; b.m.position.y = 1.3 + Math.sin(gTime * 2 + b.m.position.x) * 0.2; }
  updateScenery(dt, camera.position);
  if (!paused) {
    const steps = dt > 1 / 50 ? 2 : 1;
    for (let s = 0; s < steps; s++) simulate(dt / steps);
    updateHedgehogs(dt, camera.position);
    if (podiumOn()) updatePodium(dt, gTime);
    else for (const k of karts) syncKart(k, state === 'menu' || state === 'countdown' ? 0 : dt);
    if (state === 'menu') player.v.head.rotation.y = Math.sin(gTime * 1.3) * 0.4;
    updateParticles(dt); updateMarks();
  }
  updateCamera(dt);
  sky.position.copy(camera.position);
  sun.position.set(player.x, 0, player.z).addScaledVector(sunDir, 165);
  sun.target.position.set(player.x, 0, player.z);
  if (state === 'race' || state === 'done' || state === 'countdown') updateHud();
}

let last = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  padMenu();
  if (paused) return;
  frameUpdate(dt);
  renderer.render(scene, camera);
}

// boot
ccIdx = clamp(Number(store.get('dk-cc') ?? 1) || 0, 0, 2);
document.querySelectorAll('#cc button').forEach((x) => x.setAttribute('aria-checked', String(Number(x.dataset.cc) === ccIdx)));
setDusk(dusk);
selectTrack(clamp(Number(store.get('dk-track')) || 0, 0, TRACKS.length - 1));
setCupMode(cupMode);
selectChar(clamp(Number(store.get('dk-char')) || 0, 0, CHARS.length - 1));
setKid(kid);
addEventListener('resize', resize);
document.addEventListener('visibilitychange', () => { if (!document.hidden) redrawPaused(); });
resize();
camera.position.set(player.x + 10, 5, player.z + 10);
requestAnimationFrame(loop);


// installable app: the service worker keeps the game playable offline (not in dev, where it would
// serve stale modules instead of the live ones)
if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
