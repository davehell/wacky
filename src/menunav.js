/* ================= Menu by keyboard and gamepad ================= */
// The arrows, the D-pad or the stick walk over the buttons of the open panel (menu, pause, results) row by
// row. Among the options of one choice the move itself picks, so the driver on the track changes at once.

const panel = () => document.querySelector('.overlay:not([hidden])');
const group = (b) => b.closest('[role="radiogroup"]');
const middle = (b) => { const r = b.getBoundingClientRect(); return r.left + r.width / 2; };

// the visible buttons in rows, as they stand on the screen
function rows() {
  const out = [];
  let parent = null, top = 0;
  for (const b of panel().querySelectorAll('button')) {
    if (!b.offsetParent) continue;
    const y = b.getBoundingClientRect().top;
    if (b.parentElement !== parent || Math.abs(y - top) > 8) out.push([]);
    out[out.length - 1].push(b);
    parent = b.parentElement; top = y;
  }
  return out;
}
function focus(b) {
  b.focus({ preventScroll: true });
  if (b.closest('.menu-scroll')) b.scrollIntoView({ block: 'center', behavior: 'smooth' });
}
const current = () => { const b = document.activeElement; return panel()?.contains(b) && b.tagName === 'BUTTON' ? b : null; };
const checked = (b) => group(b)?.querySelector('[aria-checked="true"]');

function menuMove(dir) {
  if (!panel()) return;
  // the ring around the chosen button shows only to those who use it
  document.body.classList.add('is-nav');
  const all = rows(), now = current();
  // nothing chosen yet: begin with the first choice, or with the main button where there is none
  if (!now) { focus(panel().querySelector('[role="radio"][aria-checked="true"]') || panel().querySelector('.big')); return; }
  const r = all.findIndex((row) => row.includes(now)), c = all[r].indexOf(now);
  let to;
  if (dir === 'left' || dir === 'right') to = all[r][c + (dir === 'left' ? -1 : 1)];
  else {
    const row = all[r + (dir === 'up' ? -1 : 1)];
    // past the last row there is only the help to read
    if (!row) { const s = panel().querySelector('.menu-scroll'); if (s) s.scrollTo({ top: dir === 'up' ? 0 : s.scrollHeight, behavior: 'smooth' }); return; }
    const x = middle(now), near = row.reduce((a, b) => (Math.abs(middle(b) - x) < Math.abs(middle(a) - x) ? b : a));
    // coming to another choice, start from what is picked there
    to = group(near) !== group(now) && checked(near) || near;
  }
  if (!to) return;
  focus(to);
  if (group(to) && group(to) === group(now)) to.click();
}

// Confirm: presses the chosen button. On an option that is already picked, or with nothing chosen, it is the
// main button of the panel, so a race is one press away from anywhere in the menu.
function menuOk() {
  if (!panel()) return;
  const b = current();
  (b && checked(b) !== b ? b : panel().querySelector('.big')).click();
}
addEventListener('pointerdown', () => document.body.classList.remove('is-nav'));

/* ---------- Gamepad ---------- */
// what is newly pressed since the last call: up, down, left, right, ok (A), back (B), start
let held = {};
function padPresses(pad) {
  if (!pad) { held = {}; return []; }
  const b = (i) => !!pad.buttons[i]?.pressed, x = pad.axes[0] || 0, y = pad.axes[1] || 0;
  // a pushed stick has to come back further than where it switched on, so one push is one step
  const lim = (k) => (held[k] ? 0.35 : 0.6);
  const on = {
    up: b(12) || y < -lim('up'), down: b(13) || y > lim('down'), left: b(14) || x < -lim('left'), right: b(15) || x > lim('right'),
    ok: b(0), back: b(1), start: b(9),
  };
  // a stick held askew goes only the way it leans more
  if (on.up || on.down) { if (Math.abs(y) < Math.abs(x)) on.up = on.down = false; else if (Math.abs(x) > 0.35) on.left = on.right = false; }
  const news = Object.keys(on).filter((k) => on[k] && !held[k]);
  held = on;
  return news;
}

export { menuMove, menuOk, padPresses };
