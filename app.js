/* Club booth animation: launch -> pierce the noosphere -> photos in space -> fall home -> repeat.
   Everything is drawn on one canvas. Photos come from photos.js (see update-photos.ps1). */
(() => {
'use strict';

const CFG = Object.assign({
  clubName: 'OUR CLUB',
  tagline: 'A JOURNEY THROUGH THE NOOSPHERE',
  bannerImage: '',
  bannerText: '',
  breachText: '',
  flagLeftImage: '',
  flagLeftCrop: [0, 0, 1, 1],
  photoFolder: 'photos/',
  secondsPerPhoto: 0,
}, window.CLUB_CONFIG || {});

const canvas = document.getElementById('stage');
const ctx = canvas.getContext('2d');
const FONT = '"Segoe UI", "Inter", system-ui, sans-serif';
const TAU = Math.PI * 2;

// ---------- helpers ----------
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = {
  inOut: t => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2,
  out: t => 1 - Math.pow(1 - t, 3),
  smooth: t => t * t * (3 - 2 * t),
};
const hex = c => { const n = parseInt(c.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const rgb = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
function rr(x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// ---------- photos ----------
function captionFrom(f) {
  return f.replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '')
    .replace(/^\d+\s*[-_.)]\s*/, '').replace(/_/g, ' ').trim();
}
const photos = (Array.isArray(window.PHOTOS) ? window.PHOTOS : [])
  .map(p => typeof p === 'string' ? { file: p } : p)
  .filter(p => p && p.file)
  .map(p => ({ file: p.file, caption: p.caption != null ? String(p.caption) : captionFrom(p.file), img: new Image(), ok: false }));
const photosLoaded = Promise.all(photos.map(p => new Promise(res => {
  p.img.onload = () => { p.ok = p.img.naturalWidth > 0; res(); };
  p.img.onerror = () => { console.warn('Could not load photo:', p.file); res(); };
  p.img.src = CFG.photoFolder + p.file.split('/').map(encodeURIComponent).join('/');
})));
// ---------- flags on the rocket (left: club flag from an image, right: Palestine) ----------
const FLAG_TW = 512, FLAG_TH = 256;
const flagTex = { left: null, right: null };
(function makePalestineFlag() {
  const c = document.createElement('canvas'); c.width = FLAG_TW; c.height = FLAG_TH;
  const g = c.getContext('2d'), s = FLAG_TH / 3;
  g.fillStyle = '#000000'; g.fillRect(0, 0, FLAG_TW, s + 1);
  g.fillStyle = '#FFFFFF'; g.fillRect(0, s, FLAG_TW, s + 1);
  g.fillStyle = '#009639'; g.fillRect(0, s * 2, FLAG_TW, s + 1);
  g.fillStyle = '#EE2A35';
  g.beginPath(); g.moveTo(0, 0); g.lineTo(FLAG_TW / 3, FLAG_TH / 2); g.lineTo(0, FLAG_TH); g.closePath(); g.fill();
  flagTex.right = c;
})();
if (CFG.flagLeftImage) {
  const im = new Image();
  im.onload = () => {
    const c = document.createElement('canvas'); c.width = FLAG_TW; c.height = FLAG_TH;
    const g = c.getContext('2d');
    g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, FLAG_TW, FLAG_TH);
    const [fx, fy, fw, fh] = CFG.flagLeftCrop || [0, 0, 1, 1];
    const sx = im.naturalWidth * fx, sy = im.naturalHeight * fy, sw = im.naturalWidth * fw, sh = im.naturalHeight * fh;
    const k = Math.min(FLAG_TW * .86 / sw, FLAG_TH * .8 / sh);
    g.drawImage(im, sx, sy, sw, sh, (FLAG_TW - sw * k) / 2, (FLAG_TH - sh * k) / 2, sw * k, sh * k);
    flagTex.left = c;
  };
  im.onerror = () => console.warn('Could not load flag image:', CFG.flagLeftImage);
  im.src = CFG.flagLeftImage;
}

let bannerImg = null;
if (CFG.bannerImage) {
  const im = new Image();
  im.onload = () => { bannerImg = im; };
  im.onerror = () => console.warn('Could not load banner image:', CFG.bannerImage);
  im.src = CFG.bannerImage;
}

// ---------- scene ----------
let W = 0, H = 0, DPR = 1;
let RH, RW, NOO, G, B, SPACE_CY, LAYER;
let clouds = [], stars = [], nodes = [], SKY = [];

// Layers below the noosphere. Each one is a step darker; the first three can carry a weather-balloon event.
const LAYER_NAMES = ['TROPOSPHERE', 'STRATOSPHERE', 'MESOSPHERE', 'THERMOSPHERE'];
const EVENT_LAYERS = 3;

function skyAt(h) {
  if (h <= SKY[0][0]) return [SKY[0][1], SKY[0][2]];
  for (let i = 1; i < SKY.length; i++) {
    if (h <= SKY[i][0]) {
      const t = (h - SKY[i - 1][0]) / (SKY[i][0] - SKY[i - 1][0]);
      return [mix(SKY[i - 1][1], SKY[i][1], t), mix(SKY[i - 1][2], SKY[i][2], t)];
    }
  }
  return [SKY[SKY.length - 1][1], SKY[SKY.length - 1][2]];
}

function buildScene() {
  RH = H * 0.24;            // rocket height
  RW = RH * 0.38;           // rocket width
  LAYER = H * 3.2;         // thickness of each atmosphere layer
  NOO = LAYER * LAYER_NAMES.length;   // the noosphere sits on top of the last layer
  // the sky darkens steadily from the moment of takeoff, reaching black at the noosphere
  SKY = [
    [0, '#2f7de1', '#bfe5ff'],               // ground: bright blue
    [LAYER, '#2264c8', '#86bdee'],           // top of the troposphere
    [LAYER * 2, '#154093', '#4b7fc4'],       // top of the stratosphere
    [LAYER * 3, '#0b1d55', '#234a8c'],       // top of the mesosphere
    [NOO * .95, '#070a24', '#1d1550'],       // thermosphere: almost dark
    [NOO, '#03020a', '#120726'],             // noosphere / space
  ].map(([a, t, b]) => [a, hex(t), hex(b)]);
  G = H * 0.86;             // screen y of the ground when the camera is at 0
  B = H * 0.09;             // how far the membrane stretches before it pops
  SPACE_CY = NOO + 0.52 * H;

  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  clouds = [];
  for (let i = 0; i < 34; i++) {
    const puffs = [];
    const n = 5 + Math.floor(rnd() * 3);
    for (let j = 0; j < n; j++) puffs.push({ dx: (j / (n - 1) - .5) * 2.6 + (rnd() - .5) * .4, dy: -Math.sin(j / (n - 1) * Math.PI) * (.5 + rnd() * .5), r: .55 + rnd() * .5 });
    const c = { x: rnd() * 1.3 - .15, wy: lerp(H * .3, LAYER * 1.7, Math.pow(rnd(), 1.3)), s: (.6 + rnd() * .9) * H * .055, puffs, speed: 0 };
    if (c.wy < H * 1.1) { c.x = rnd() < .5 ? .1 + rnd() * .1 : .8 + rnd() * .12; }   // keep the title area clear on the pad
    else c.speed = (rnd() - .5) * .012;
    clouds.push(c);
  }
  stars = [];
  for (let i = 0; i < 320; i++) stars.push({ x: rnd(), y: rnd(), r: rnd() < .08 ? 1.7 : .5 + rnd() * .9, d: [.25, .55, 1][i % 3], ph: rnd() * TAU });
  nodes = [];
  for (let i = 0; i < 72; i++) nodes.push({ fx: rnd() * 1.1 - .05, d: Math.pow(rnd(), .8) * H * .75 + 10, ph: rnd() * TAU });
}

function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  buildScene();
  if (TOTAL > 1) planLoop();   // sizes changed: rebuild the ascent profile
}

// ---------- timeline ----------
const ORDER = ['pad', 'ascent', 'pierce', 'space', 'fall', 'chute', 'land'];
// after the noosphere the ground scrolls one screen on, so the capsule comes down on a fresh
// patch of grass; the camera then pans one more screen to the next pad
const DESCENT = new Set(['space', 'fall', 'chute', 'land']);
let active = [], D = {}, starts = {}, TOTAL = 1, SP = {};
let flags = {};
let asc = { t: [0], h: [0] }, zones = [], layerEvents = [], spaceEvents = [];

// The rocket climbs at one steady, calm speed through the layers with events (so the clouds never rush by),
// then speeds up through the last layer to hit the noosphere hard.
const CRUISE = .3;                 // climbing speed, in screen-heights per second
const SIDE_SPAN = .825;            // how long (in screen-heights of climb) the rocket holds its side around each event
function zoneWeight(h) {           // 1 = away from any event, 0 = during one
  let w = 1;
  const half = H * SIDE_SPAN, blend = H * .3;
  for (const z of zones) w = Math.min(w, ease.smooth(clamp((Math.abs(h - z) - half) / blend)));
  return w;
}
function buildAscent() {
  const vc = H * CRUISE, vTop = H * 1.6, acc = H * .9;
  const speed = h => {
    const v = lerp(vc, vTop, ease.smooth(clamp((h - LAYER * 3) / (NOO - LAYER * 3))));
    return Math.max(H * .05, Math.min(v, Math.sqrt(2 * acc * h + (H * .08) ** 2)));
  };
  const end = NOO - RH / 2, dh = H * .01;
  asc = { t: [0], h: [RH / 2] };
  let t = 0, h = RH / 2;
  while (h < end) {
    const step = Math.min(dh, end - h);
    t += step / speed(h + step / 2); h += step;
    asc.t.push(t); asc.h.push(h);
  }
  return t;
}
// Rocket x during the climb: leaves the pad, goes left for the first event (shown on the right),
// right for the next (shown on the left), and so on. It only returns to the middle just before the noosphere.
const sideX = i => i % 2 ? W * .72 : W * .28;
const HOLD_MIDDLE = 3;             // seconds the rocket climbs straight up the middle after liftoff
const MOVE_SPAN = .6;              // screen-heights of climb spent drifting from the middle to the left
const holdAlt = () => ascAlt(HOLD_MIDDLE);
let xKeys = [], midFrom = 0, midTo = 1;   // midFrom..midTo: the final move to the middle
function buildXKeys() {
  const span = H * SIDE_SPAN;
  xKeys = [[RH / 2, W / 2], [holdAlt(), W / 2]];   // straight up the middle for the first seconds
  if (!zones.length) xKeys.push([holdAlt() + H * MOVE_SPAN, sideX(0)]);
  zones.forEach((z, i) => { xKeys.push([z - span, sideX(i)], [z + span, sideX(i)]); });
  const lastX = xKeys[xKeys.length - 1][1];
  // as soon as the last balloon is behind: MID_T seconds to reach the middle, then straight up
  midFrom = lastEventEnd();
  midTo = ascAlt(timeAtAlt(midFrom) + MID_T);
  xKeys.push([midFrom, lastX], [midTo, W / 2]);
}
const MID_T = 3;     // seconds to move into the middle after the last balloon event
const RUN_T = 2;     // seconds from the middle to the noosphere
const lastEventEnd = () => zones.length ? zones[zones.length - 1] + H * SIDE_SPAN : holdAlt() + H * MOVE_SPAN;
// Re-times the end of the climb: from the last balloon, the rocket accelerates evenly so it is in the
// middle MID_T seconds later and touches the noosphere RUN_T seconds after that.
function finishAscent() {
  const h0 = lastEventEnd(), end = NOO - RH / 2;
  const i = asc.h.findIndex(v => v >= h0);
  if (i < 1 || end - h0 < H * .5) return asc.t[asc.t.length - 1];
  asc.t.length = i + 1; asc.h.length = i + 1;
  const t0 = asc.t[i], hs = asc.h[i];
  const v0 = (hs - asc.h[i - 1]) / (t0 - asc.t[i - 1]);
  const T = MID_T + RUN_T, a = 2 * ((end - hs) - v0 * T) / (T * T);
  for (let k = 1; k <= 200; k++) {
    const t = T * k / 200;
    asc.t.push(t0 + t); asc.h.push(hs + v0 * t + a * t * t / 2);
  }
  return t0 + T;
}
function ascX(h) {
  if (h <= xKeys[0][0]) return xKeys[0][1];
  for (let i = 1; i < xKeys.length; i++) {
    if (h <= xKeys[i][0]) {
      const [h0, x0] = xKeys[i - 1], [h1, x1] = xKeys[i];
      return lerp(x0, x1, ease.inOut(clamp((h - h0) / (h1 - h0 || 1))));
    }
  }
  return xKeys[xKeys.length - 1][1];
}
function ascAlt(t) {
  const T = asc.t;
  if (t >= T[T.length - 1]) return asc.h[asc.h.length - 1];
  let lo = 0, hi = T.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (T[m] <= t) lo = m; else hi = m; }
  return lerp(asc.h[lo], asc.h[hi], (t - T[lo]) / (T[hi] - T[lo] || 1));
}
function timeAtAlt(h) {
  const i = asc.h.findIndex(v => v >= h);
  return i < 0 ? asc.t[asc.t.length - 1] : asc.t[i];
}

// ---------- the way back down ----------
// fall: thrusters cut out, the capsule hangs for a moment, then drops (still nose-up),
// rotates nose-down around the noosphere, and reaches the lower sky facing Earth.
// chute: the parachutes open, the capsule swings upright under them and floats down onto the grass.
const CHUTE_FALL_T = 3.6;    // seconds for the parachutes to sink onto the landed capsule
const PAN_AT = 1;            // seconds after touchdown when the camera starts panning to the next pad
const NOO_FALL_T = 4;        // seconds the capsule takes to fall from space down to the noosphere
const HOVER = 1.1;          // seconds the capsule hangs after the thrusters stop
const CHUTE_T = 6;           // seconds under the parachutes until touchdown
const CHUTE_K = 2.2;         // how hard the parachutes brake
let fallLU = { t: [0], h: [0] }, CHUTE_ALT = 0, LAND_CY = 0, FALL_V = 0, CHUTE_V = 0;
const chuteDrop = t => CHUTE_V * t + (FALL_V - CHUTE_V) * (1 - Math.exp(-CHUTE_K * t)) / CHUTE_K;
function buildFall() {
  const a = H * .4;
  FALL_V = H * 2.2; CHUTE_V = H * .17;
  LAND_CY = RH * .44;                           // nose-down, its tip just dug into the ground
  CHUTE_ALT = LAND_CY + chuteDrop(CHUTE_T);
  const dist = SPACE_CY - CHUTE_ALT, dd = H * .01;
  // 1) a slow, gentle drift from space down to the noosphere, taking exactly NOO_FALL_T seconds
  const d1 = SPACE_CY - NOO, a1 = 2 * d1 / (NOO_FALL_T * NOO_FALL_T), v1 = a1 * NOO_FALL_T;
  fallLU = { t: [0], h: [SPACE_CY] };
  for (let k = 1; k <= 120; k++) {
    const t = NOO_FALL_T * k / 120;
    fallLU.t.push(t); fallLU.h.push(SPACE_CY - a1 * t * t / 2);
  }
  // 2) below the noosphere it picks up speed toward Earth
  let t = NOO_FALL_T, d = d1;
  while (d < dist) {
    const step = Math.min(dd, dist - d), v = Math.min(FALL_V, Math.sqrt(v1 * v1 + 2 * a * (d + step / 2 - d1)));
    t += step / v; d += step;
    fallLU.t.push(t); fallLU.h.push(SPACE_CY - d);
  }
  return HOVER + t;
}
function fallAlt(t) {
  const T = fallLU.t;
  if (t <= 0) return SPACE_CY;
  if (t >= T[T.length - 1]) return CHUTE_ALT;
  let lo = 0, hi = T.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (T[m] <= t) lo = m; else hi = m; }
  return lerp(fallLU.h[lo], fallLU.h[hi], (t - T[lo]) / (T[hi] - T[lo] || 1));
}
let spaceKeys = [[0, 0]];
function spaceX(t) {
  if (t <= spaceKeys[0][0]) return spaceKeys[0][1];
  for (let i = 1; i < spaceKeys.length; i++) {
    if (t <= spaceKeys[i][0]) {
      const [t0, x0] = spaceKeys[i - 1], [t1, x1] = spaceKeys[i];
      return lerp(x0, x1, ease.inOut(clamp((t - t0) / (t1 - t0 || 1))));
    }
  }
  return spaceKeys[spaceKeys.length - 1][1];
}

function planLoop() {
  active = photos.filter(p => p.ok);
  const n = active.length;
  const P = CFG.secondsPerPhoto > 0 ? CFG.secondsPerPhoto : (n <= 12 ? 4.6 : n <= 30 ? 3.6 : 2.8);
  SP = { P, L: P * 1.4, intro: 2.5 };
  // the first photos ride weather balloons through the lower layers, the rest wait in space
  const nLayer = Math.min(EVENT_LAYERS, Math.floor(n / 2));
  buildAscent();
  // each balloon sits at the same height within its layer; the first one waits until the rocket
  // has held the middle and drifted left, while every balloon still stays inside its own layer
  const zoneOff = clamp(holdAlt() + H * (MOVE_SPAN + SIDE_SPAN), LAYER * .6, LAYER - H * SIDE_SPAN * 1.05);
  zones = [];
  for (let i = 0; i < nLayer; i++) zones.push(LAYER * i + zoneOff);
  // the third balloon comes sooner: just enough climb after the second for the rocket to switch sides
  if (zones.length > 2) zones[2] = Math.min(zones[2], zones[1] + H * (2 * SIDE_SPAN + .8));
  const ascentDur = finishAscent();
  buildXKeys();
  layerEvents = zones.map((z, i) => ({ p: active[i], i, type: i % 2 ? 'sondeL' : 'sonde', start: timeAtAlt(z) - SP.L / 2 }));
  // space events alternate sides (even: right, odd: left) and mix satellites and comets
  spaceEvents = active.slice(nLayer).map((p, i) => {
    const kind = (Math.floor(i / 2) + i) % 2 ? 'comet' : 'sat';
    return { p, i, type: kind + (i % 2 ? 'L' : ''), start: SP.intro + i * P };
  });
  const ns = spaceEvents.length;
  D = {
    pad: 4.5, ascent: ascentDur, pierce: POP_AT + 1.3,
    space: ns ? SP.intro + (ns - 1) * P + SP.L + 1 : 8,
    fall: buildFall(), chute: CHUTE_T, land: PAN_AT + 4.8,
  };
  // rocket x in space: opposite each event, slowly switching sides between them
  const hold = P * .25;
  spaceKeys = [[0, W / 2], [1.5, W / 2]];
  spaceEvents.forEach(ev => {
    const c = ev.start + SP.L / 2, x = ev.i % 2 ? W * .77 : W * .23;
    spaceKeys.push([c - hold, x], [c + hold, x]);
  });
  spaceKeys.push([D.space + 1, spaceKeys[spaceKeys.length - 1][1]]);
  // the sky starts turning purple at the second-to-last weather-balloon event
  // (it begins just before the second-to-last balloon comes into view)
  purpleFrom = zones.length >= 2 ? zones[zones.length - 2] - H * (SIDE_SPAN + .6) : LAYER * 2;
  let acc = 0;
  for (const k of ORDER) { starts[k] = acc; acc += D[k]; }
  TOTAL = acc;
  flags = {};
  // for testing from the browser console: boothTimeline()
  window.boothTimeline = () => ({ starts, D, TOTAL, balloons: layerEvents.map(e => starts.ascent + e.start + SP.L / 2) });
}
function phaseAt(t) {
  for (let i = ORDER.length - 1; i >= 0; i--) if (t >= starts[ORDER[i]]) return [ORDER[i], t - starts[ORDER[i]]];
  return ['pad', t];
}

const POP_AT = 1.5;          // seconds the rocket pushes against the membrane before it pops
const SEP_AT = .7;           // seconds into space: the lower stage separates
const FLAG_FADE = .6;        // seconds for the flags to be swept away after the pop
const NOO_FAR = .45;         // in space the noosphere shrinks to this size, as if left far behind
let purpleFrom = 0;
let nooK = 1;                // current apparent size of the noosphere (1 = close up)
// the noosphere recedes after the breach (shrinking to NOO_FAR) and comes back as the capsule falls toward it
function noosphereScale(ph, lt, s) {
  if (ph === "pierce") return lt < POP_AT ? 1 : lerp(1, NOO_FAR, ease.inOut(clamp((lt - POP_AT) / 3.5)));
  if (ph === "space") return lerp(1, NOO_FAR, ease.inOut(clamp((lt + D.pierce - POP_AT) / 3.5)));
  if (ph === "fall") return lerp(NOO_FAR, 1, ease.inOut(clamp((lt - HOVER) / NOO_FALL_T)));   // back to full size just as the capsule reaches it
  return 1;
}
function rocketState(ph, lt) {
  const s = { cx: W / 2, cy: RH / 2, ang: 0, thrust: 0, heat: 0, bulge: 0, bulgeX: W / 2, flags: 0, stage: 0, scale: 1 };
  // flags fly only below the noosphere: on the pad and on the way up.
  // When the membrane pops they are swept back by the blast and fade out (instead of vanishing at once).
  const flagGone = ph === 'pierce' ? ease.inOut(clamp((lt - POP_AT) / FLAG_FADE)) : 0;
  if (ph === 'pad' || ph === 'ascent' || ph === 'pierce') s.flags = 1 - flagGone;
  // flag angle: level while standing on the ground, 45 degrees down while flying
  s.flagTilt = (ph === 'pad' ? 0 : ph === 'ascent' ? ease.inOut(clamp(lt / 1.5)) : 1) + .7 * flagGone;
  // after separation only the upper capsule is left, flying on its own small thrusters
  if ((ph === 'space' && lt >= SEP_AT) || ph === 'fall' || ph === 'chute' || ph === 'land') s.stage = 1;
  switch (ph) {
    case 'pad':
      s.thrust = clamp((lt - (D.pad - .7)) / .7) * .7;
      break;
    case 'ascent': {
      s.cy = ascAlt(lt);
      const zw = zoneWeight(s.cy);
      s.cx = ascX(s.cy);
      const dh = H * .05, slope = (ascX(s.cy + dh) - ascX(s.cy - dh)) / (2 * dh);
      // full power for the run at the noosphere: the flame grows longer and wider while moving to the middle
      const boost = ease.smooth(clamp((s.cy - midFrom) / ((midTo - midFrom) * .5)));   // only once it heads for the middle
      s.thrust = lerp(.75, 1, zw) + .9 * boost;
      s.ang = clamp(slope * .35, -.35, .35) + Math.sin(lt * 1.7) * .02;   // lean into the turn
      break;
    }
    case 'pierce': {
      const base = NOO - RH / 2;
      s.thrust = 2.1 + .1 * Math.sin(lt * 30);
      if (lt < POP_AT) {
        // pressed against the membrane: it stretches slowly and strains for POP_AT seconds before giving way
        const u = lt / POP_AT;
        const k = ease.out(u) + Math.sin(lt * 22) * .035 * Math.sin(Math.PI * u);
        s.cy = base + B * k; s.bulge = B * k;
      } else {
        const tt = lt - POP_AT, k = ease.out(clamp(tt / 1.3));
        s.cy = lerp(base + B, SPACE_CY, k);
        s.bulge = B * Math.exp(-5 * tt) * Math.cos(16 * tt);
        s.thrust = lerp(1.9, .35, k);
      }
      break;
    }
    case 'space': {
      // zig-zag: the capsule moves to the side opposite each passing event
      const fade = clamp((D.space - lt) / 1.5);
      s.cx = spaceX(lt);
      const vx = (spaceX(lt + .05) - spaceX(lt - .05)) / .1;   // px per second
      s.cy = SPACE_CY + Math.sin(lt * .9) * H * .012 * fade;
      s.ang = clamp(vx / W * .9, -.3, .3) + Math.sin(lt * .6) * .03 * fade;   // lean into the move
      s.thrust = (lt >= SEP_AT ? .45 : .35) + clamp(Math.abs(vx) / W * 1.5, 0, .5) + .05 * Math.sin(lt * 9);
      break;
    }
    case 'fall': {
      const x0 = spaceX(D.space), dir = x0 < W / 2 ? 1 : -1;
      // 1) the thrusters stop
      s.thrust = .45 * (1 - clamp(lt / .5));
      // 2) it starts to fall, keeping its nose up; 3) it turns nose-down around the noosphere
      s.cy = fallAlt(lt - HOVER);
      const rot = ease.inOut(clamp((NOO + H * .3 - s.cy) / (H * 3.2)));
      s.ang = dir * Math.PI * rot;
      s.cx = lerp(x0, W / 2, ease.inOut(clamp((lt - HOVER * .6) / (D.fall * .6))));
      s.heat = rot * clamp(1 - Math.abs(s.cy / NOO - .72) / .3);
      s.dir = dir;
      break;
    }
    case 'chute': {
      // the parachutes open from the capsule's base; it keeps pointing nose-down as it floats down
      const dir = spaceX(D.space) < W / 2 ? 1 : -1;
      s.cx = W / 2 + Math.sin(lt * .9) * W * .01;
      s.cy = CHUTE_ALT - chuteDrop(lt);
      s.ang = dir * Math.PI + Math.sin(lt * 1.3) * .03;
      s.chute = ease.out(clamp((lt - .1) / 1.1));
      break;
    }
    case 'land': {
      // touchdown nose-first in the grass; the parachutes sink down beside the capsule
      const dir = spaceX(D.space) < W / 2 ? 1 : -1;
      s.cy = LAND_CY;
      s.ang = dir * Math.PI + Math.sin(lt * 7) * .05 * Math.exp(-lt * 3);
      s.chute = 1;
      // the canopies take their time to come down; the camera leaves before they reach the capsule
      const u = clamp(lt / CHUTE_FALL_T);
      s.collapse = u * u;
      break;
    }
  }
  return s;
}

// ---------- camera ----------
let camY = 0;
let camX = 0;      // sideways pan after landing, 0 -> W
let panBase = 0;   // total pan of all previous loops (keeps hills and clouds continuous)
let curPh = 'pad';
// how far the world has scrolled sideways: the landing site is one screen right of the launch pad,
// and the next pad one screen further
const worldPan = () => panBase + (DESCENT.has(curPh) ? W : 0) + camX;
const screenY = wy => G - (wy - camY);

// the separated lower stage, tumbling away
let stageObj = null;

// ---------- particles & effects ----------
const parts = [], ripples = [];
let layerText = { txt: '', at: -99 };
let flash = 0, shake = 0, popTextAt = -99, clock = 0, starScroll = 0, smokeAcc = 0, groundAcc = 0;

function addSmoke(x, wy, vx, vy, r, life, a = .5, col) {
  if (parts.length < 900) parts.push({ k: 0, x, wy, vx, vy, r, g: r * (a > .6 ? .35 : 1.5), life, max: life, a, col });
}
function burst(x, wy, scale) {
  const cols = ['#f5d0fe', '#c084fc', '#a855f7', '#ffffff', '#67e8f9'];
  for (let i = 0; i < 170 * scale; i++) {
    const a = Math.random() * TAU, sp = (.15 + Math.random() * .8) * H;
    parts.push({ k: 1, x, wy, vx: Math.cos(a) * sp * 1.7, vy: Math.sin(a) * sp * .7, life: .8 + Math.random() * 1.1, max: 1.9, col: cols[i % cols.length] });
  }
  for (let i = 0; i < 3; i++) ripples.push({ x, wy, t: -i * .16, life: 1.5, s: scale });
}

function events(ph, lt, s, dt) {
  const ground = rate => {
    groundAcc += rate * dt;
    while (groundAcc >= 1) {
      groundAcc--;
      const dir = Math.random() < .5 ? -1 : 1;
      addSmoke(s.cx + dir * RW * .4, Math.random() * H * .01, dir * (.12 + Math.random() * .45) * W, (.01 + Math.random() * .06) * H, RW * (.45 + Math.random() * .3), 2.5 + Math.random() * 1.5);
    }
  };
  if (ph === 'pad' && s.thrust > 0) { ground(70 * s.thrust); shake = Math.max(shake, .12 * s.thrust); }
  if (ph === 'ascent') {
    if (lt < 2.5) { ground(50 * (1 - lt / 2.5)); shake = Math.max(shake, .3 * (1 - lt / 2.5)); }
    if (s.cy < LAYER * 2) {
      smokeAcc += 45 * dt;
      while (smokeAcc >= 1) {
        smokeAcc--;
        addSmoke(s.cx + (Math.random() - .5) * RW * .5, s.cy - RH / 2 - RH * .35, (Math.random() - .5) * W * .04, -H * .05, RW * .4, 2.6);
      }
    }
  }
  if (ph === 'pierce') {
    if (lt < POP_AT) shake = Math.max(shake, .25);
    else if (!flags.pop) { flags.pop = true; burst(s.bulgeX, NOO + B, 1); flash = .9; shake = 1; popTextAt = clock; }
  }
  if (ph === 'space') {
    if (lt >= SEP_AT && !flags.sep) {
      // stage separation: the lower part drops away tumbling, with a puff of gas
      flags.sep = true;
      const py = s.cy - RH * .415 * s.scale;
      stageObj = { x: s.cx, wy: py, vx: (Math.random() < .5 ? -1 : 1) * W * .04, vy: -H * .2, ang: s.ang, scale: s.scale, va: (Math.random() < .5 ? -1 : 1) * .9, thrust: 1 };
      for (let i = 0; i < 26; i++) {
        const a = Math.random() * TAU;
        addSmoke(s.cx, s.cy - RH * .33, Math.cos(a) * W * .08, Math.sin(a) * H * .08, RW * .18, 1.2, .55);
      }
      shake = Math.max(shake, .5);
    }
  }
  if (ph === 'fall') {
    if (!flags.cut) {
      // thrusters cut out: a last little puff from each nozzle
      flags.cut = true;
      for (let i = 0; i < 14; i++) addSmoke(s.cx + (i % 2 ? 1 : -1) * RW * .3, s.cy - RH * .36, (i % 2 ? 1 : -1) * W * .02, -H * .05, RW * .12, 1, .45);
    }
    if (!flags.re && s.cy < NOO) { flags.re = true; burst(s.cx, NOO, .5); flash = .3; shake = .4; }
  }
  if (ph === 'chute' && !flags.chute) {
    flags.chute = true;
    shake = Math.max(shake, .35);
    for (let i = 0; i < 18; i++) {
      const a = Math.random() * TAU;
      addSmoke(s.cx, s.cy + RH * .45, Math.cos(a) * W * .03, Math.sin(a) * H * .03, RW * .14, 1, .4);
    }
  }
  if (ph === 'land' && !flags.land) {
    // a soft touchdown: a little dust kicked up from the grass
    flags.land = true;
    shake = .25;
    for (let i = 0; i < 26; i++) {
      const d = i % 2 ? 1 : -1;
      addSmoke(s.cx + d * RW * .4, H * .01, d * (.05 + Math.random() * .2) * W, (.01 + Math.random() * .04) * H, RW * (.25 + Math.random() * .2), 1.6 + Math.random(), .45, [196, 186, 160]);
    }
  }
}

function updateParticles(dt) {
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    p.life -= dt;
    if (p.life <= 0) { parts.splice(i, 1); continue; }
    p.x += p.vx * dt; p.wy += p.vy * dt;
    const drag = 1 - dt * (p.k ? 1.3 : .9);
    p.vx *= drag; p.vy *= drag;
    if (!p.k) p.r += p.g * dt;
  }
  for (let i = ripples.length - 1; i >= 0; i--) { ripples[i].t += dt; if (ripples[i].t > ripples[i].life) ripples.splice(i, 1); }
  if (stageObj) {
    const o = stageObj;
    o.vy -= H * .35 * dt; o.wy += o.vy * dt; o.x += o.vx * dt; o.ang += o.va * dt;
    o.thrust = Math.max(0, o.thrust - dt * 1.6);
    if (screenY(o.wy) > H * 2) stageObj = null;
  }
}

function drawSmoke() {
  for (const p of parts) {
    if (p.k) continue;
    const y = screenY(p.wy), x = p.x - camX;
    if (y < -p.r || y > H + p.r || x < -p.r || x > W + p.r) continue;
    const alt = clamp(p.wy / NOO);
    const c = p.col || mix([238, 238, 244], [150, 140, 190], alt);
    // big crash smoke stays thick for a while, then thins out
    const fade = p.a > .6 ? Math.min(1, (p.life / p.max) * 1.8) : p.life / p.max;
    if (p.a > .6) {
      // soft, billowing puff
      const g = ctx.createRadialGradient(x, y, 0, x, y, p.r);
      g.addColorStop(0, rgb(c, fade * p.a)); g.addColorStop(.55, rgb(c, fade * p.a * .75)); g.addColorStop(1, rgb(c, 0));
      ctx.fillStyle = g;
    } else ctx.fillStyle = rgb(c, fade * p.a);
    ctx.beginPath(); ctx.arc(x, y, p.r, 0, TAU); ctx.fill();
  }
}
function drawSparks() {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  for (const r of ripples) {
    if (r.t < 0) continue;
    const k = r.t / r.life, rx = W * .04 + W * .55 * r.s * ease.out(k);
    ctx.strokeStyle = `rgba(216,180,254,${(1 - k) * .8})`;
    ctx.lineWidth = 1 + 4 * (1 - k);
    ctx.beginPath(); ctx.ellipse(r.x, screenY(r.wy), rx, rx * .1, 0, 0, TAU); ctx.stroke();
  }
  for (const p of parts) {
    if (!p.k) continue;
    const y = screenY(p.wy), x = p.x - camX;
    ctx.strokeStyle = p.col;
    ctx.globalAlpha = clamp(p.life / p.max * 1.4);
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - p.vx * .04, y + p.vy * .04); ctx.stroke();
  }
  ctx.restore();
}

// ---------- background ----------
function drawSky(h) {
  let [top, bot] = skyAt(h);
  // purple creeps into the darkening sky from two events before the noosphere
  // (a clear first wash of violet as that event arrives, then it keeps deepening up to the noosphere)
  const pk = h <= purpleFrom ? 0 : .5 * ease.out(clamp((h - purpleFrom) / (H * 1.4))) + .5 * ease.smooth(clamp((h - purpleFrom) / (NOO - purpleFrom)));
  if (pk > 0) { top = mix(top, [52, 18, 120], pk * .6); bot = mix(bot, [120, 45, 195], pk * .6); }
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, rgb(top)); g.addColorStop(1, rgb(bot));
  ctx.fillStyle = g;
  ctx.fillRect(-60, -60, W + 120, H + 120);
  // violet clouds of light that grow as we get closer
  const neb = Math.max(pk * .8, clamp((h - NOO * .9) / (NOO * .1)));
  if (neb > 0) {
    for (const [nx, ny, nr] of [[.85, .12, .55], [.12, .3, .45], [.55, .75, .5]]) {
      const n = ctx.createRadialGradient(W * nx, H * ny, 0, W * nx, H * ny, W * nr);
      n.addColorStop(0, `rgba(126,34,206,${.22 * neb})`); n.addColorStop(1, 'rgba(126,34,206,0)');
      ctx.fillStyle = n; ctx.fillRect(0, 0, W, H);
    }
  }
}
function drawSun(h) {
  const a = 1 - clamp(h / (LAYER * 2));
  if (a <= 0) return;
  const x = W * .8, y = H * .16 + camY * .25, r = H * .05;
  const g = ctx.createRadialGradient(x, y, 0, x, y, r * 5);
  g.addColorStop(0, `rgba(255,250,225,${a})`); g.addColorStop(.2, `rgba(255,240,180,${.6 * a})`); g.addColorStop(1, 'rgba(255,240,180,0)');
  ctx.fillStyle = g; ctx.fillRect(x - r * 5, y - r * 5, r * 10, r * 10);
  ctx.fillStyle = `rgba(255,253,240,${a})`;
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
}
function drawLayerLines() {
  // a faint glowing seam where one layer ends and the next begins
  const R = W * 1.1;
  for (let i = 1; i < LAYER_NAMES.length; i++) {
    const sy = screenY(LAYER * i);
    if (sy < -60 || sy > H + 200) continue;
    ctx.save();
    ctx.beginPath();
    for (let x = -40; x <= W + 40; x += 16) {
      const y = sy + R - Math.sqrt(R * R - (x - W / 2) ** 2);
      x === -40 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    [[46, .05], [16, .09], [2, .35]].forEach(([w, a]) => { ctx.lineWidth = w; ctx.strokeStyle = `rgba(230,240,255,${a})`; ctx.stroke(); });
    ctx.restore();
  }
}
function drawStars(h) {
  const a = ease.smooth(clamp((h - LAYER * 3) / (NOO - LAYER * 3)));
  if (a <= 0) return;
  ctx.fillStyle = '#fff';
  for (const s of stars) {
    const y = (((s.y * H + (camY * .04 + starScroll) * s.d) % H) + H) % H;
    ctx.globalAlpha = a * (.55 + .45 * Math.sin(clock * 2 + s.ph));
    ctx.fillRect(s.x * W, y, s.r * 1.6, s.r * 1.6);
  }
  ctx.globalAlpha = 1;
}
function drawClouds() {
  for (const c of clouds) {
    const y = screenY(c.wy);
    if (y < -c.s * 3 || y > H + c.s * 3) continue;
    const alt = c.wy / NOO;
    const a = .92 * clamp(1 - alt / .6);
    if (a <= .01) continue;
    const pan = worldPan() * .6 / W;
    const x = ((((c.x + .15 + clock * c.speed - pan) % 1.3) + 1.3) % 1.3 - .15) * W;
    const tint = mix([255, 255, 255], [200, 190, 240], clamp(alt / .5));
    ctx.fillStyle = rgb(mix(tint, [170, 190, 220], .5), a * .7);
    for (const p of c.puffs) { ctx.beginPath(); ctx.arc(x + p.dx * c.s, y + p.dy * c.s + c.s * .18, p.r * c.s, 0, TAU); ctx.fill(); }
    ctx.fillStyle = rgb(tint, a);
    for (const p of c.puffs) { ctx.beginPath(); ctx.arc(x + p.dx * c.s, y + p.dy * c.s, p.r * c.s, 0, TAU); ctx.fill(); }
  }
}

// ---------- the noosphere ----------
function drawNoosphere(s) {
  const sy = screenY(NOO);
  if (sy > H * 1.7 || sy < -H * .9) return;
  const vis = clamp((sy + H * .9) / (H * .6));
  const R = W * 1.1, cx = W / 2, cy = sy + R;
  const bw = W * .06;
  const arcY = x => cy - Math.sqrt(Math.max(0, R * R - (x - cx) * (x - cx))) - s.bulge * Math.exp(-Math.pow((x - s.bulgeX) / bw, 2));

  ctx.save();
  ctx.globalAlpha = vis;
  // seen from far away (in space) the whole sphere looks smaller: shrink it around the top of its rim
  const k = nooK;
  // (it also sinks so that, at its smallest, only a low dome peeks up from the bottom edge)
  if (k < .999) { const f = (1 - k) / (1 - NOO_FAR); ctx.translate(cx, lerp(sy, H * .9, f)); ctx.scale(k, k); ctx.translate(-cx, -sy); }

  // violet haze just under the rim (the "atmosphere" side)
  let g = ctx.createRadialGradient(cx, cy, R - H * .45, cx, cy, R);
  g.addColorStop(0, 'rgba(76,29,149,0)'); g.addColorStop(.75, 'rgba(91,33,182,.22)'); g.addColorStop(1, 'rgba(139,61,255,.55)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.fill();

  // soft glow above the rim (space side)
  g = ctx.createRadialGradient(cx, cy, R, cx, cy, R + H * .22);
  g.addColorStop(0, 'rgba(168,85,247,.35)'); g.addColorStop(1, 'rgba(168,85,247,0)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.rect(-W * 3, -H * 4, W * 7, H * 9); ctx.arc(cx, cy, R, 0, TAU, true); ctx.fill('evenodd');

  // constellation network floating above the rim
  const np = nodes.map(n => {
    const x = n.fx * W + Math.sin(clock * .25 + n.ph) * W * .01;
    return [x, arcY(x) - n.d - Math.cos(clock * .2 + n.ph) * H * .008, n.ph];
  });
  const maxD = W * .11;
  ctx.lineWidth = 1;
  for (let i = 0; i < np.length; i++) {
    for (let j = i + 1; j < np.length; j++) {
      const dx = np[i][0] - np[j][0], dy = np[i][1] - np[j][1];
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < maxD) {
        ctx.strokeStyle = `rgba(196,165,255,${(1 - d / maxD) * .3})`;
        ctx.beginPath(); ctx.moveTo(np[i][0], np[i][1]); ctx.lineTo(np[j][0], np[j][1]); ctx.stroke();
      }
    }
  }
  for (const [x, y, ph] of np) {
    ctx.fillStyle = `rgba(233,213,255,${.45 + .45 * Math.sin(clock * 2 + ph)})`;
    ctx.beginPath(); ctx.arc(x, y, 1.8, 0, TAU); ctx.fill();
  }

  // the glowing rim itself
  ctx.globalCompositeOperation = 'lighter';
  ctx.beginPath();
  // (the whole upper half of the circle, so a shrunken sphere still shows a complete rim)
  const nSeg = 420;
  for (let i = 0; i <= nSeg; i++) {
    const a = Math.PI + Math.PI * i / nSeg, px = cx + Math.cos(a) * R;
    const py = cy + Math.sin(a) * R - s.bulge * Math.exp(-Math.pow((px - s.bulgeX) / bw, 2));
    i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
  }
  const pulse = .85 + .15 * Math.sin(clock * 1.5);
  [[30, 'rgba(124,58,237,.14)'], [14, 'rgba(157,77,255,.28)'], [5, 'rgba(201,155,255,.7)'], [1.6, 'rgba(250,240,255,1)']]
    .forEach(([w, c]) => { ctx.lineWidth = w * pulse; ctx.strokeStyle = c; ctx.stroke(); });
  ctx.restore();
}

// ---------- ground & pad ----------
function drawPad(px, gy, arm, crashed) {
  // launch platform
  ctx.fillStyle = crashed ? '#2b2f36' : '#4b5563'; ctx.fillRect(px - RW * 2.3, gy, RW * 4.6, H * .028);
  ctx.fillStyle = crashed ? '#3f3f46' : '#9ca3af'; ctx.fillRect(px - RW * 2.3, gy, RW * 4.6, 3);
  if (crashed) {
    // scorched crater and a few bits of wreckage
    const g = ctx.createRadialGradient(px, gy, 0, px, gy, RW * 3.2);
    g.addColorStop(0, 'rgba(20,15,15,.9)'); g.addColorStop(.6, 'rgba(40,30,25,.55)'); g.addColorStop(1, 'rgba(40,30,25,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(px, gy + 2, RW * 3.2, RW * .7, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#6b7280';
    for (const [dx, a, s] of [[-.9, .5, .35], [.7, -.6, .28], [1.6, .3, .2], [-1.8, -.2, .22]]) {
      ctx.save(); ctx.translate(px + dx * RW, gy - RW * .1); ctx.rotate(a);
      ctx.fillRect(-RW * s, -RW * s * .4, RW * s * 2, RW * s * .8); ctx.restore();
    }
  }
  // tower
  const tx = px - RW * 2, tw = RW * .55, th = RH * 1.15;
  ctx.strokeStyle = crashed ? '#71717a' : '#c0c7d4'; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(tx, gy); ctx.lineTo(tx, gy - th); ctx.moveTo(tx + tw, gy); ctx.lineTo(tx + tw, gy - th);
  for (let y = 0; y < th - 1; y += tw) {
    ctx.moveTo(tx, gy - y); ctx.lineTo(tx + tw, gy - y - tw);
    ctx.moveTo(tx + tw, gy - y); ctx.lineTo(tx, gy - y - tw);
  }
  if (arm) { ctx.moveTo(tx + tw, gy - th * .7); ctx.lineTo(px - RW * .5, gy - th * .7); }
  ctx.stroke();
  if (!crashed && Math.sin(clock * 4) > 0) {
    ctx.fillStyle = '#ef4444';
    ctx.beginPath(); ctx.arc(tx + tw / 2, gy - th - 5, 4, 0, TAU); ctx.fill();
  }
}
function drawGround(ph) {
  const gy = G + camY;
  if (gy > H + H * .25) return;
  const pan = worldPan();
  const hill = (base, amps, par, flatAt) => {
    ctx.beginPath(); ctx.moveTo(-50, H + 50);
    for (let x = -50; x <= W + 50; x += 16) {
      const u = (x + pan * par) / W;
      let h = base + amps[0] * Math.sin(u * 5 + 1.3) + amps[1] * Math.sin(u * 13 + .4);
      for (const fx of flatAt) h *= ease.smooth(clamp(Math.abs(x - fx) / (W * .16)));   // flat ground around each pad
      ctx.lineTo(x, gy - h * H);
    }
    ctx.lineTo(W + 50, H + 50); ctx.closePath(); ctx.fill();
  };
  // flat ground under the landing spot and under each pad
  const pads = ph === 'land' ? [W / 2 - camX, W * 1.5 - camX] : [W / 2];
  ctx.fillStyle = '#3F7D20'; hill(.1, [.04, .02], .5, []);       // back hills: dark green
  ctx.fillStyle = '#72B01D'; hill(.035, [.02, .01], 1, pads);    // front hills: bright green
  const g = ctx.createLinearGradient(0, gy, 0, gy + H * .2);
  g.addColorStop(0, '#72B01D'); g.addColorStop(1, '#3F7D20');
  ctx.fillStyle = g; ctx.fillRect(-60, gy, W + 120, H);

  if (ph === 'land') drawPad(W * 1.5 - camX, gy, true, false);   // the next pad, found by panning right
  else if (!DESCENT.has(ph)) drawPad(W / 2, gy, ph === 'pad', false);
  // (while coming down there is no pad: just grass)
  if (DESCENT.has(ph)) drawGrassTufts(gy);
}
function drawGrassTufts(gy) {
  // a few tufts so the landing spot reads as a grassy field
  ctx.strokeStyle = '#3F7D20'; ctx.lineWidth = 2; ctx.lineCap = 'round';
  ctx.beginPath();
  for (let i = 0; i < 26; i++) {
    const x = ((i * 0.137 + .05) % 1) * W * 1.15 - camX - W * .25, y = gy + H * (.01 + ((i * .29) % 1) * .1);
    if (x < -20 || x > W + 20) continue;
    for (const d of [-1, 0, 1]) { ctx.moveTo(x, y); ctx.lineTo(x + d * H * .008, y - H * (.012 + (d ? 0 : .006))); }
  }
  ctx.stroke();
}

// ---------- rocket ----------
function drawFlame(h, w, th) {
  const fl = .85 + .12 * Math.sin(clock * 40) + .08 * Math.random();
  const L = h * (.25 + .75 * th) * fl, y0 = h * .48;
  const xw = 1 + .55 * Math.max(0, th - 1);     // above normal power the plume also gets wider
  const gr = w * 1.8 * xw;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  let g = ctx.createRadialGradient(0, y0 + L * .2, 0, 0, y0 + L * .2, gr);
  g.addColorStop(0, `rgba(255,150,70,${.4 * Math.min(1.5, th)})`); g.addColorStop(1, 'rgba(255,150,70,0)');
  ctx.fillStyle = g; ctx.fillRect(-gr, y0 + L * .2 - gr, gr * 2, gr * 2);
  g = ctx.createLinearGradient(0, y0, 0, y0 + L);
  g.addColorStop(0, 'rgba(255,200,90,.95)'); g.addColorStop(.45, 'rgba(255,90,40,.7)'); g.addColorStop(1, 'rgba(160,40,255,0)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.moveTo(-w * .36, y0); ctx.quadraticCurveTo(-w * .5 * xw, y0 + L * .4, 0, y0 + L); ctx.quadraticCurveTo(w * .5 * xw, y0 + L * .4, w * .36, y0); ctx.fill();
  const L2 = L * .55;
  g = ctx.createLinearGradient(0, y0, 0, y0 + L2);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.5, 'rgba(255,240,170,.8)'); g.addColorStop(1, 'rgba(255,200,100,0)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.moveTo(-w * .22, y0); ctx.quadraticCurveTo(-w * .28 * xw, y0 + L2 * .4, 0, y0 + L2); ctx.quadraticCurveTo(w * .28 * xw, y0 + L2 * .4, w * .22, y0); ctx.fill();
  if (th > 1.2) {
    // shock diamonds: bright knots in the exhaust at full power
    const k = clamp((th - 1.2) / .6);
    for (let i = 1; i <= 3; i++) {
      const dy = y0 + L2 * .35 * i, r = w * .16 * (1 - i * .18) * xw;
      const dg = ctx.createRadialGradient(0, dy, 0, 0, dy, r * 2);
      dg.addColorStop(0, `rgba(255,255,240,${.9 * k})`); dg.addColorStop(1, 'rgba(255,220,140,0)');
      ctx.fillStyle = dg; ctx.beginPath(); ctx.ellipse(0, dy, r, r * 2, 0, 0, TAU); ctx.fill();
    }
  }
  ctx.restore();
}
function drawHeat(h, w, heat) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const ny = -h * .5;
  const g = ctx.createRadialGradient(0, ny, 0, 0, ny, w * 1.8);
  g.addColorStop(0, `rgba(255,220,160,${.9 * heat})`); g.addColorStop(.35, `rgba(255,90,60,${.55 * heat})`); g.addColorStop(1, 'rgba(150,60,255,0)');
  ctx.fillStyle = g; ctx.fillRect(-w * 1.8, ny - w * 1.8, w * 3.6, w * 3.6);
  for (const side of [-1, 1]) {
    const sg = ctx.createLinearGradient(0, ny, 0, h * .7);
    sg.addColorStop(0, `rgba(255,160,90,${.7 * heat})`); sg.addColorStop(1, 'rgba(168,85,247,0)');
    ctx.strokeStyle = sg; ctx.lineWidth = w * .18 * (1 + .3 * Math.sin(clock * 30 + side));
    ctx.beginPath(); ctx.moveTo(0, ny - w * .2); ctx.quadraticCurveTo(side * w * .9, ny + h * .1, side * w * .75, h * .7); ctx.stroke();
  }
  ctx.restore();
}
function mirrored(c) {
  const m = document.createElement('canvas'); m.width = c.width; m.height = c.height;
  const g = m.getContext('2d'); g.translate(c.width, 0); g.scale(-1, 1); g.drawImage(c, 0, 0);
  return m;
}
function drawFlags(h, w, alpha, tilt) {
  // each flag hangs close to the body from two strings; level on the ground, 45 degrees down in flight
  if (flagTex.left && !flagTex.leftM) flagTex.leftM = mirrored(flagTex.left);
  const FL = w * 1.1, FH = FL * .5, gap = w * .32, N = 32;
  const ang = tilt * Math.PI / 4;
  const amp = lerp(.06, .11, tilt), speed = lerp(5, 10, tilt);
  ctx.save();
  ctx.globalAlpha *= alpha;
  for (const d of [-1, 1]) {
    // the left flag is drawn in a mirrored frame with a mirrored picture, so it still reads correctly
    const tex = d < 0 ? flagTex.leftM : flagTex.right;
    ctx.save();
    ctx.scale(d, 1);
    ctx.translate(w * .48, -h * .06);   // attachment point on the side of the body
    ctx.rotate(ang);
    const wave0 = Math.sin(clock * speed + d) * FH * amp * .15;
    // two strings from the body to the top and bottom corners of the flag's edge
    ctx.strokeStyle = 'rgba(235,238,245,.9)'; ctx.lineWidth = Math.max(1.2, w * .025);
    ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(gap, -FH / 2 + wave0);
    ctx.moveTo(0, 0); ctx.lineTo(gap, FH / 2 + wave0);
    ctx.stroke();
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath(); ctx.arc(0, 0, w * .045, 0, TAU); ctx.fill();
    if (tex) {
      for (let k = 0; k < N; k++) {
        const a = k / N, m = (a + 1 / N / 2);
        const ph = clock * speed - m * 7 + d;
        const off = FH * amp * (.15 + m) * Math.sin(ph);
        const dx = gap + FL * a;
        ctx.drawImage(tex, a * FLAG_TW, 0, FLAG_TW / N, FLAG_TH, dx, -FH / 2 + off, FL / N + .7, FH);
        ctx.fillStyle = `rgba(0,0,0,${.1 * (1 + Math.cos(ph)) * m})`;   // fold shading
        ctx.fillRect(dx, -FH / 2 + off, FL / N + .7, FH);
      }
    }
    ctx.restore();
  }
  ctx.restore();
}
const SEP_Y = .33;   // where the rocket splits (fraction of its height below the centre)
function drawThrusters(h, w, th) {
  // the capsule's own small engines: two angled blue-violet jets at its base
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const d of [-1, 1]) {
    ctx.save();
    ctx.translate(d * w * .3, h * SEP_Y + h * .02); ctx.rotate(-d * .35);
    const L = h * (.1 + .28 * th) * (.85 + .15 * Math.sin(clock * 47 + d) + .08 * Math.random()), r = w * .13;
    const g = ctx.createLinearGradient(0, 0, 0, L);
    g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(.3, 'rgba(125,211,252,.8)'); g.addColorStop(1, 'rgba(168,85,247,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(-r, 0); ctx.quadraticCurveTo(-r * 1.3, L * .4, 0, L); ctx.quadraticCurveTo(r * 1.3, L * .4, r, 0); ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}
// part: 'all' (whole rocket), 'upper' (capsule after separation) or 'lower' (the dropped stage)
function drawRocket(s, sx, sy, part = 'all') {
  const h = RH, w = RW;
  ctx.save();
  ctx.translate(sx, sy); ctx.rotate(s.ang); ctx.scale(s.scale || 1, s.scale || 1);
  if (part === 'lower') ctx.translate(0, -h * .415);   // spin the dropped stage around its own middle
  if (part !== 'lower' && s.flags > .01) drawFlags(h, w, s.flags, s.flagTilt);
  if (part !== 'upper' && s.thrust > .01) drawFlame(h, w, s.thrust);
  if (part === 'upper' && s.thrust > .01) drawThrusters(h, w, s.thrust);
  if (part !== 'lower' && s.heat > .01) drawHeat(h, w, s.heat);

  ctx.save();
  if (part === 'upper') { ctx.beginPath(); ctx.rect(-w * 3, -h, w * 6, h + h * SEP_Y); ctx.clip(); }
  if (part === 'lower') { ctx.beginPath(); ctx.rect(-w * 3, h * SEP_Y, w * 6, h); ctx.clip(); }

  // side fins (on the lower stage)
  ctx.fillStyle = '#6d28d9';
  for (const d of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(d * w / 2, h * SEP_Y);
    ctx.quadraticCurveTo(d * w * 1.15, h * .38, d * w * 1.05, h * .5);
    ctx.lineTo(d * w / 2, h * .45);
    ctx.closePath(); ctx.fill();
  }
  // nozzle
  ctx.fillStyle = '#3a3f4f';
  ctx.beginPath(); ctx.moveTo(-w * .3, h * .4); ctx.lineTo(w * .3, h * .4); ctx.lineTo(w * .4, h * .5); ctx.lineTo(-w * .4, h * .5); ctx.closePath(); ctx.fill();
  // body
  ctx.beginPath();
  ctx.moveTo(-w / 2, h * .42); ctx.lineTo(-w / 2, -h * .2);
  ctx.bezierCurveTo(-w / 2, -h * .36, -w * .18, -h * .48, 0, -h / 2);
  ctx.bezierCurveTo(w * .18, -h * .48, w / 2, -h * .36, w / 2, -h * .2);
  ctx.lineTo(w / 2, h * .42); ctx.closePath();
  let g = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
  g.addColorStop(0, '#9aa3b8'); g.addColorStop(.45, '#ffffff'); g.addColorStop(.6, '#e6e9f2'); g.addColorStop(1, '#8c95ab');
  ctx.fillStyle = g; ctx.fill();
  ctx.save(); ctx.clip();
  g = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
  g.addColorStop(0, '#5b21b6'); g.addColorStop(.45, '#c084fc'); g.addColorStop(1, '#4c1d95');
  ctx.fillStyle = g;
  ctx.fillRect(-w, -h, w * 2, h * .72);          // nose cone
  ctx.fillRect(-w, h * .33, w * 2, h * .04);      // stripe
  ctx.restore();
  // window
  const wy = -h * .19, wr = w * .17;
  ctx.fillStyle = '#5b6275'; ctx.beginPath(); ctx.arc(0, wy, wr * 1.25, 0, TAU); ctx.fill();
  g = ctx.createRadialGradient(-wr * .3, wy - wr * .3, 0, 0, wy, wr);
  g.addColorStop(0, '#c4f1ff'); g.addColorStop(.5, '#3b82f6'); g.addColorStop(1, '#1e1b4b');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, wy, wr, 0, TAU); ctx.fill();
  // club banner area on the body (from y=-0.1h to 0.31h)
  const bL = h * .4, bT = w * .78, bc = h * .11;
  if (bannerImg && bannerImg.naturalWidth / bannerImg.naturalHeight <= 1.8) {
    // a compact emblem: upright patch, with the banner text underneath
    const pw = bT, ph = pw * bannerImg.naturalHeight / bannerImg.naturalWidth, py = -h * .085;
    ctx.save();
    rr(-pw / 2, py, pw, ph, pw * .08); ctx.clip();
    ctx.drawImage(bannerImg, -pw / 2, py, pw, ph);
    ctx.restore();
    rr(-pw / 2, py, pw, ph, pw * .08);
    ctx.strokeStyle = '#6d28d9'; ctx.lineWidth = Math.max(1.5, w * .02); ctx.stroke();
    const txt = String(CFG.bannerText || '').toUpperCase();
    if (txt) {
      ctx.font = `800 100px ${FONT}`;
      const size = Math.min(h * .06, 100 * bT * .96 / ctx.measureText(txt).width);
      ctx.font = `800 ${size}px ${FONT}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#1e2a78';
      ctx.fillText(txt, 0, py + ph + (h * .31 - py - ph) / 2);
    }
  } else {
  // a wide banner: painted along the body (reads bottom-to-top)
  ctx.save();
  ctx.translate(0, bc); ctx.rotate(-Math.PI / 2);
  if (bannerImg) {
    const k = Math.min(bL / bannerImg.naturalWidth, bT / bannerImg.naturalHeight);
    const iw = bannerImg.naturalWidth * k, ih = bannerImg.naturalHeight * k;
    ctx.drawImage(bannerImg, -iw / 2, -ih / 2, iw, ih);
  } else {
    const txt = String(CFG.bannerText || CFG.clubName || '').toUpperCase();
    if (txt) {
      ctx.font = `800 100px ${FONT}`;
      const size = Math.min(bT * .7, 100 * bL * .94 / ctx.measureText(txt).width);
      ctx.font = `800 ${size}px ${FONT}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#5b21b6';
      ctx.fillText(txt, 0, size * .05);
    }
  }
  ctx.restore();
  }
  // centre fin (front)
  ctx.fillStyle = '#4c1d95';
  ctx.fillRect(-w * .06, h * .38, w * .12, h * .12);
  ctx.restore();   // end of the part clip

  if (part === 'upper') {
    // the capsule's flat bottom (heat shield) and its two little engine bells
    ctx.fillStyle = '#374151'; ctx.fillRect(-w / 2, h * SEP_Y - h * .02, w, h * .025);
    ctx.fillStyle = '#4b5563';
    for (const d of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(d * w * .3 - w * .07, h * SEP_Y); ctx.lineTo(d * w * .3 + w * .07, h * SEP_Y);
      ctx.lineTo(d * w * .3 + w * .1, h * SEP_Y + h * .03); ctx.lineTo(d * w * .3 - w * .1, h * SEP_Y + h * .03);
      ctx.closePath(); ctx.fill();
    }
  }
  if (part === 'lower') {
    ctx.fillStyle = '#1f2937'; ctx.fillRect(-w / 2, h * SEP_Y, w, h * .02);   // open top of the dropped stage
  }
  ctx.restore();
}
function drawChutes(s, sx, sy) {
  // three parachutes on lines from the capsule's base (it hangs nose-down); after touchdown they sink onto the grass
  if (!s.chute || s.chute <= .01) return;
  const o = s.chute, c = s.collapse || 0, h = RH, by = h * (SEP_Y + .03);
  const ax = sx - Math.sin(s.ang) * by, ay = sy + Math.cos(s.ang) * by;

  const sway = Math.sin(clock * 1.3) * h * .06 * (1 - c);
  ctx.save();
  ctx.globalAlpha = clamp(o * 1.6);
  for (const f of [-1, 1, 0]) {
    let cw = h * .95 * o, ch = cw * .5;
    let cx = sx + sway + f * h * .72 * o, cy = ay - h * (.45 + .85 * o) + Math.abs(f) * h * .14;
    let tilt = f * .28 * (1 - c);
    if (c > 0) {
      // deflating: the canopies drift a little to the right, then sink down onto the capsule
      const tch = ch * .3, tx = sx + f * h * .18, ty = ay - tch * .4 - (1 - Math.abs(f)) * h * .04;
      cw = lerp(cw, h * .55, c); ch = lerp(ch, tch, c);
      cx = lerp(cx, tx, c) + Math.sin(Math.PI * c) * h * .35; cy = lerp(cy, ty, c);
    }
    // lines
    ctx.strokeStyle = `rgba(235,235,245,${.75 * (1 - c * .6)})`; ctx.lineWidth = 1.1;
    ctx.beginPath();
    for (const e of [-1, -.4, .4, 1]) {
      const ex = cx + Math.cos(tilt) * e * cw / 2, ey = cy + Math.sin(tilt) * e * cw / 2;
      ctx.moveTo(ex, ey); ctx.lineTo(ax, ay);
    }
    ctx.stroke();
    // canopy: purple and white gores
    ctx.save();
    ctx.translate(cx, cy); ctx.rotate(tilt);
    ctx.beginPath(); ctx.ellipse(0, 0, cw / 2, ch, 0, Math.PI, TAU);
    ctx.quadraticCurveTo(cw * .25, ch * .12, 0, 0); ctx.quadraticCurveTo(-cw * .25, ch * .12, -cw / 2, 0);
    ctx.closePath();
    ctx.save(); ctx.clip();
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = i % 2 ? '#f5f3ff' : '#8b5cf6';
      ctx.fillRect(-cw / 2 + i * cw / 6, -ch - 1, cw / 6 + 1, ch * 1.3 + 2);
    }
    const sh = ctx.createLinearGradient(0, -ch, 0, ch * .2);
    sh.addColorStop(0, 'rgba(255,255,255,.25)'); sh.addColorStop(1, 'rgba(40,10,80,.3)');
    ctx.fillStyle = sh; ctx.fillRect(-cw / 2, -ch - 1, cw, ch * 1.3 + 2);
    ctx.restore();
    ctx.restore();
  }
  ctx.restore();
}

// ---------- photo carriers ----------
function cardSize(p, sc, maxH = H * .46) {
  const ar = p.img.naturalWidth / p.img.naturalHeight || 1.5;
  let w = W * .36, h = w / ar;
  if (h > maxH) { h = maxH; w = h * ar; }
  return [w * sc, h * sc];
}
function drawCard(p, x, y, w, h, sc) {
  const pad = Math.max(6, w * .025);
  ctx.save();
  ctx.shadowColor = 'rgba(168,85,247,.9)'; ctx.shadowBlur = 34 * sc;
  rr(x - w / 2 - pad, y - h / 2 - pad, w + pad * 2, h + pad * 2, 14 * sc);
  ctx.fillStyle = 'rgba(18,8,40,.92)'; ctx.fill();
  ctx.shadowBlur = 0;
  ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(216,180,254,.9)'; ctx.stroke();
  ctx.save(); rr(x - w / 2, y - h / 2, w, h, 9 * sc); ctx.clip();
  ctx.drawImage(p.img, x - w / 2, y - h / 2, w, h);
  ctx.restore();

  // caption
  if (p.caption) {
    const fs = clamp(H * .032 * sc, 14, 46);
    ctx.font = `700 ${fs}px ${FONT}`;
    const tw = Math.min(ctx.measureText(p.caption).width, W * .6);
    const cy = y + h / 2 + pad + fs * .55 + 10;
    rr(x - tw / 2 - fs * .7, cy - fs * .55 - 6, tw + fs * 1.4, fs * 1.1 + 12, fs);
    ctx.fillStyle = 'rgba(12,5,30,.8)'; ctx.fill();
    ctx.strokeStyle = 'rgba(168,85,247,.7)'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(p.caption, x, cy, W * .6);
  }
  ctx.restore();
}
function drawSatellite(bx, by, u, i) {
  ctx.save();
  ctx.translate(bx, by); ctx.rotate(Math.sin(clock * .8 + i) * .08);
  ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-u * 2.6, 0); ctx.lineTo(u * 2.6, 0); ctx.stroke();
  for (const side of [-1, 1]) {
    const x0 = side > 0 ? u * .75 : -u * .75 - u * 1.9;
    const g = ctx.createLinearGradient(x0, -u * .35, x0 + u * 1.9, u * .35);
    g.addColorStop(0, '#312e81'); g.addColorStop(1, '#6d28d9');
    ctx.fillStyle = g; ctx.fillRect(x0, -u * .38, u * 1.9, u * .76);
    ctx.strokeStyle = 'rgba(196,181,253,.7)'; ctx.lineWidth = 1;
    ctx.strokeRect(x0, -u * .38, u * 1.9, u * .76);
    ctx.beginPath();
    for (let k = 1; k < 4; k++) { ctx.moveTo(x0 + k * u * 1.9 / 4, -u * .38); ctx.lineTo(x0 + k * u * 1.9 / 4, u * .38); }
    ctx.moveTo(x0, 0); ctx.lineTo(x0 + u * 1.9, 0); ctx.stroke();
  }
  const g = ctx.createLinearGradient(-u * .55, -u * .55, u * .55, u * .55);
  g.addColorStop(0, '#fde68a'); g.addColorStop(.5, '#f59e0b'); g.addColorStop(1, '#92400e');
  rr(-u * .55, -u * .55, u * 1.1, u * 1.1, 3); ctx.fillStyle = g; ctx.fill();
  ctx.strokeStyle = '#78350f'; ctx.lineWidth = 1; ctx.stroke();
  ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(0, -u * .55); ctx.lineTo(0, -u * .85); ctx.stroke();
  ctx.fillStyle = '#e5e7eb'; ctx.beginPath(); ctx.ellipse(0, -u * .9, u * .45, u * .16, 0, 0, TAU); ctx.fill();
  if (Math.sin(clock * 5 + i) > .6) { ctx.fillStyle = '#f87171'; ctx.beginPath(); ctx.arc(u * .35, -u * .35, 3, 0, TAU); ctx.fill(); }
  ctx.restore();
}
function drawCometTail(hx, hy, dir, sc) {
  // a slim trail that starts at the size of the icy ball and fades to a point
  // (replaces the old wide rectangular beam)
  const L = H * .26 * sc, r0 = H * .02 * sc;
  const nx = -dir[1], ny = dir[0];
  const ex = hx - dir[0] * L, ey = hy - dir[1] * L;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createLinearGradient(hx, hy, ex, ey);
  g.addColorStop(0, 'rgba(186,230,253,.55)'); g.addColorStop(.5, 'rgba(167,139,250,.18)'); g.addColorStop(1, 'rgba(167,139,250,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(hx + nx * r0, hy + ny * r0);
  ctx.quadraticCurveTo(hx - dir[0] * L * .4 + nx * r0 * .7, hy - dir[1] * L * .4 + ny * r0 * .7, ex, ey);
  ctx.quadraticCurveTo(hx - dir[0] * L * .4 - nx * r0 * .7, hy - dir[1] * L * .4 - ny * r0 * .7, hx - nx * r0, hy - ny * r0);
  ctx.closePath(); ctx.fill();
  // a few glinting crumbs left behind
  ctx.fillStyle = 'rgba(224,231,255,.7)';
  const a0 = ctx.globalAlpha;
  for (let k = 1; k <= 4; k++) {
    const d = L * (.18 * k + .05 * Math.sin(clock * 3 + k)), w = Math.sin(k * 2.3) * r0 * .5;
    ctx.globalAlpha = a0 * (1 - k / 5);
    ctx.beginPath(); ctx.arc(hx - dir[0] * d + nx * w, hy - dir[1] * d + ny * w, r0 * .14, 0, TAU); ctx.fill();
  }
  ctx.restore();
}
function drawCometHead(hx, hy, sc) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const r = H * .055 * sc;
  const g = ctx.createRadialGradient(hx, hy, 0, hx, hy, r);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.3, 'rgba(186,230,253,.8)'); g.addColorStop(1, 'rgba(139,92,246,0)');
  ctx.fillStyle = g; ctx.fillRect(hx - r, hy - r, r * 2, r * 2);
  ctx.restore();
  // solid icy nucleus
  const nr = H * .02 * sc;
  ctx.save();
  ctx.shadowColor = 'rgba(186,230,253,.9)'; ctx.shadowBlur = nr * 1.5;
  const ng = ctx.createRadialGradient(hx - nr * .35, hy - nr * .35, nr * .1, hx, hy, nr);
  ng.addColorStop(0, '#ffffff'); ng.addColorStop(.45, '#bae6fd'); ng.addColorStop(1, '#6d8fd8');
  ctx.fillStyle = ng;
  ctx.beginPath(); ctx.arc(hx, hy, nr, 0, TAU); ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = 'rgba(70,90,150,.35)';   // a couple of craters so it reads as a rock
  ctx.beginPath(); ctx.arc(hx + nr * .35, hy + nr * .2, nr * .22, 0, TAU); ctx.arc(hx - nr * .15, hy + nr * .5, nr * .14, 0, TAU); ctx.fill();
  ctx.restore();
}

function drawSonde(x, top, i) {
  // weather balloon -> string -> radar reflector -> string -> photo (the payload)
  const sway = Math.sin(clock * .9 + i) * W * .008;
  const bx = x + sway, r = H * .058, by = top - H * .21;
  const rx = x + sway * .5, ry = top - H * .075, d = H * .03;
  ctx.strokeStyle = 'rgba(245,245,250,.85)'; ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(bx, by + r * 1.5); ctx.quadraticCurveTo(bx, (by + r + ry) / 2, rx, ry - d * .72);
  ctx.moveTo(rx, ry + d * .72); ctx.lineTo(x, top);
  ctx.moveTo(bx - r * .22, by + r * 1.02); ctx.lineTo(bx, by + r * 1.5); ctx.lineTo(bx + r * .22, by + r * 1.02);
  ctx.stroke();
  ctx.fillStyle = '#e11d48';
  ctx.beginPath(); ctx.arc(bx, by + r * 1.02, r * .09, 0, TAU); ctx.fill();
  // radar reflector (diamond)
  ctx.save();
  ctx.translate(rx, ry); ctx.rotate(Math.PI / 4 + Math.sin(clock * .7 + i) * .15);
  const g = ctx.createLinearGradient(-d / 2, -d / 2, d / 2, d / 2);
  g.addColorStop(0, '#e5e7eb'); g.addColorStop(.5, '#6b7280'); g.addColorStop(1, '#d1d5db');
  ctx.fillStyle = g; ctx.fillRect(-d / 2, -d / 2, d, d);
  ctx.strokeStyle = '#374151'; ctx.lineWidth = 1;
  ctx.strokeRect(-d / 2, -d / 2, d, d);
  ctx.beginPath(); ctx.moveTo(-d / 2, -d / 2); ctx.lineTo(d / 2, d / 2); ctx.moveTo(d / 2, -d / 2); ctx.lineTo(-d / 2, d / 2); ctx.stroke();
  ctx.restore();
  // balloon
  const bg = ctx.createRadialGradient(bx - r * .35, by - r * .35, r * .1, bx, by, r);
  bg.addColorStop(0, '#ffffff'); bg.addColorStop(.7, '#f1f1f4'); bg.addColorStop(1, '#c9cdd8');
  ctx.fillStyle = bg;
  ctx.beginPath(); ctx.ellipse(bx, by, r, r * 1.03, 0, 0, TAU); ctx.fill();
}

// Every event drifts from the top of the screen to the bottom (the rocket is flying up past it),
// slowing down in the middle. Cards keep the same size the whole way.
function drawEvents(list, lt) {
  const paths = {
    sat: [[W * .68, -H * .65], [W * .62, H * .45], [W * .56, H * 1.7]],      // right side (rocket on the left)
    comet: [[W * .56, -H * .65], [W * .62, H * .45], [W * .68, H * 1.7]],
    satL: [[W * .32, -H * .65], [W * .38, H * .45], [W * .44, H * 1.7]],     // left side (rocket on the right)
    cometL: [[W * .44, -H * .65], [W * .38, H * .45], [W * .32, H * 1.7]],
    sonde: [[W * .64, -H * .75], [W * .66, H * .53], [W * .68, H * 1.8]],    // right side (rocket on the left)
    sondeL: [[W * .36, -H * .75], [W * .34, H * .53], [W * .32, H * 1.8]],   // left side (rocket on the right)
  };
  const sc = 1;
  for (const ev of list) {
    const u = (lt - ev.start) / SP.L;
    if (u <= 0 || u >= 1) continue;
    const { p, i, type } = ev;
    const [S, M, E] = paths[type];
    const v = 2 * u - 1;
    const s = .3 * u + .7 * (.5 + .5 * v * v * v);           // slows down in the middle
    const a = s < .5 ? s * 2 : (s - .5) * 2;
    const [P0, P1] = s < .5 ? [S, M] : [M, E];
    const x = lerp(P0[0], P1[0], a), y = lerp(P0[1], P1[1], a);
    const isSonde = type === 'sonde' || type === 'sondeL';
    const [w, h] = cardSize(p, 1, isSonde ? H * .4 : H * .46);
    const pad = Math.max(6, w * .025);
    ctx.save();
    ctx.globalAlpha = clamp(u / .06) * clamp((1 - u) / .06);
    if (isSonde) {
      drawSonde(x, y - h / 2 - pad, i);
      drawCard(p, x, y, w, h, sc);
    } else if (type.startsWith('sat')) {
      const by = y - h / 2 - pad - H * .075 * sc;
      ctx.strokeStyle = 'rgba(226,232,240,.55)'; ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x, by); ctx.lineTo(x - w / 2 - pad, y - h / 2 - pad);
      ctx.moveTo(x, by); ctx.lineTo(x + w / 2 + pad, y - h / 2 - pad);
      ctx.stroke();
      drawCard(p, x, y, w, h, sc);
      drawSatellite(x, by, H * .04 * sc, i);
    } else {
      const dl = Math.hypot(E[0] - S[0], E[1] - S[1]);
      const dir = [(E[0] - S[0]) / dl, (E[1] - S[1]) / dl];
      const hx = x - w / 2 - pad - H * .06 * sc, hy = y + h * .35;
      drawCometTail(hx, hy, dir, sc);
      ctx.strokeStyle = 'rgba(226,232,240,.55)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(x - w / 2 - pad, y + h / 2 + pad); ctx.moveTo(hx, hy); ctx.lineTo(x - w / 2 - pad, y - h / 2 - pad); ctx.stroke();
      drawCard(p, x, y, w, h, sc);
      drawCometHead(hx, hy, sc);
    }
    ctx.restore();
  }
}

// ---------- text overlays ----------
function spacedText(txt, x, y, spacing) {
  if ('letterSpacing' in ctx) { ctx.letterSpacing = spacing + 'px'; ctx.fillText(txt, x + spacing / 2, y); ctx.letterSpacing = '0px'; }
  else ctx.fillText(txt, x, y);
}
function gradientText(txt, x, y, size, alpha, spacing = 0) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = `800 ${size}px ${FONT}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const tw = ctx.measureText(txt).width + spacing * txt.length;
  const g = ctx.createLinearGradient(x - tw / 2, 0, x + tw / 2, 0);
  g.addColorStop(0, '#ffffff'); g.addColorStop(.5, '#e9d5ff'); g.addColorStop(1, '#a855f7');
  ctx.shadowColor = 'rgba(60,10,120,.5)'; ctx.shadowBlur = size * .3;
  ctx.fillStyle = g;
  spacedText(txt, x, y, spacing);
  ctx.restore();
}
function drawOverlays(ph, lt) {
  // title
  let ta = 0;
  if (ph === 'pad') ta = Math.min(1, clock / .8);
  else if (ph === 'ascent') ta = 1 - clamp(lt / 1.6);
  else if (ph === 'land') ta = clamp((lt - (D.land - 1.6)) / 1.3);
  if (ta > 0) {
    gradientText(CFG.clubName, W / 2, H * .17, Math.min(H * .1, W * .08), ta);
    ctx.save();
    ctx.globalAlpha = ta * .9;
    ctx.font = `600 ${Math.max(12, H * .022)}px ${FONT}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff';
    ctx.shadowColor = 'rgba(20,10,60,.85)'; ctx.shadowBlur = 10;
    spacedText(CFG.tagline, W / 2, H * .17 + Math.min(H * .1, W * .08) * .8, H * .006);
    ctx.restore();
  }
  // countdown
  if (ph === 'pad') {
    const rem = D.pad - lt;
    if (rem <= 3) {
      const num = Math.max(1, Math.ceil(rem)), k = 1 - (rem - (num - 1));
      gradientText(String(num), W / 2, H * .43, H * .14 * (1.4 - .4 * ease.out(Math.min(1, k * 3))), 1 - Math.pow(k, 3));
    }
  }
  if (ph === 'ascent' && lt < 1.4) gradientText('LIFTOFF', W / 2, H * .43, H * .09, 1 - lt / 1.4, H * .01);
  // noosphere text
  const pt = clock - popTextAt;
  if (CFG.breachText && pt >= 0 && pt < 3.6) gradientText(String(CFG.breachText), W / 2, H * .11, Math.min(H * .085, W * .07), clamp(pt / .4) * clamp((3.6 - pt) / .8), H * .01);
}

// ---------- main loop ----------
let loopT = 0, last = performance.now(), paused = false, prevPh = '';

function render(dt) {
  const [ph, lt] = phaseAt(loopT);
  const s = rocketState(ph, lt);
  nooK = noosphereScale(ph, lt, s);
  events(ph, lt, s, dt);
  updateParticles(dt);
  curPh = ph;
  camY = Math.max(0, s.cy - .48 * H);
  // after landing the camera slides right, onto the next pad
  camX = ph === 'land' ? W * ease.inOut(clamp((lt - PAN_AT) / 3)) : 0;
  const alt = s.cy;
  starScroll += dt * (ph === 'space' ? 45 : ph === 'pierce' ? 90 : 0);
  shake = Math.max(0, shake - dt * 1.6);
  flash = Math.max(0, flash - dt * 1.4);

  ctx.save();
  if (shake > 0) ctx.translate((Math.random() - .5) * shake * H * .025, (Math.random() - .5) * shake * H * .025);
  drawSky(alt);
  drawStars(alt);
  drawSun(alt);
  drawClouds();
  drawLayerLines();
  drawNoosphere(s);
  if (ph === 'ascent') drawEvents(layerEvents, lt);
  if (ph === 'space') drawEvents(spaceEvents, lt);
  drawGround(ph);
  if (stageObj) {
    const o = stageObj;
    drawRocket({ ang: o.ang, thrust: o.thrust, flags: 0, heat: 0, scale: o.scale }, o.x, screenY(o.wy), 'lower');
  }
  if (ph === 'land') {
    // the next rocket, already waiting on the new pad
    drawRocket({ ang: 0, thrust: 0, flags: 1, flagTilt: 0, heat: 0 }, W * 1.5 - camX, screenY(RH / 2));
  }
  drawSmoke();
  drawRocket(s, s.cx - camX, screenY(s.cy), s.stage ? 'upper' : 'all');
  drawChutes(s, s.cx - camX, screenY(s.cy));   // on top, so they can drape over the capsule
  drawSparks();
  ctx.restore();

  if (flash > 0) { ctx.fillStyle = `rgba(240,225,255,${flash})`; ctx.fillRect(0, 0, W, H); }
  const vg = ctx.createRadialGradient(W / 2, H / 2, Math.max(W, H) * .4, W / 2, H / 2, Math.max(W, H) * .8);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.35)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
  drawOverlays(ph, lt);
  prevPh = ph;
}

// for testing from the browser console: boothStep(seconds) runs the animation forward exactly
window.boothStep = sec => { for (let i = 0; i < sec * 60; i++) { advance(1 / 60); render(1 / 60); } };
function frame(now) {
  const dt = Math.min(.05, (now - last) / 1000);
  last = now;
  if (!paused) advance(dt);
  render(paused ? 0 : dt);
  requestAnimationFrame(frame);
}
function advance(dt) {
  clock += dt;
  loopT += dt;
  if (loopT >= TOTAL) {
    // the camera has panned one screen to the right: re-centre everything on the new pad
    loopT -= TOTAL;
    // (the landing site was one screen past the launch pad, the new pad one more)
    for (const p of parts) p.x -= W;
    panBase += W * 2;
    stageObj = null;
    planLoop();
  }
}

// ---------- controls ----------
function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen().catch(() => {});
}
canvas.addEventListener('click', toggleFullscreen);
document.addEventListener('fullscreenchange', () => document.body.classList.toggle('fs', !!document.fullscreenElement));
const btnPause = document.getElementById('btnPause');
const btnRestart = document.getElementById('btnRestart');
const ICON_PAUSE = '<svg viewBox="0 0 24 24"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg>';
const ICON_PLAY = '<svg viewBox="0 0 24 24"><path d="M7 4l13 8-13 8z"/></svg>';
function setPaused(v) {
  paused = v;
  btnPause.innerHTML = v ? ICON_PLAY : ICON_PAUSE;
  btnPause.title = v ? 'Play (Space)' : 'Pause (Space)';
  btnPause.setAttribute('aria-label', v ? 'Play' : 'Pause');
}
function restart() {
  planLoop();
  loopT = 0;
  parts.length = 0; ripples.length = 0; stageObj = null;
  flash = 0; shake = 0; popTextAt = -99; layerText.at = -99;
  setPaused(false);
}
setPaused(false);
btnPause.addEventListener('click', () => { setPaused(!paused); btnPause.blur(); });
btnRestart.addEventListener('click', () => { restart(); btnRestart.blur(); });

window.addEventListener('keydown', e => {
  if (e.target.tagName === 'BUTTON') return;
  if (e.key === 'f' || e.key === 'F') toggleFullscreen();
  else if (e.key === 'r' || e.key === 'R') restart();
  else if (e.key === ' ') { setPaused(!paused); e.preventDefault(); }
  else if (e.key === 'ArrowRight') skipEvent(1);
  else if (e.key === 'ArrowLeft') skipEvent(-1);
});

// ---------- skipping between events ----------
// stops: the launch, every photo event, the breach, the trip home and the landing
function eventStops() {
  const t = [0];
  for (const ev of layerEvents) t.push(starts.ascent + ev.start + SP.L * .22);
  t.push(starts.pierce - 2.5);
  for (const ev of spaceEvents) t.push(starts.space + ev.start + SP.L * .22);
  t.push(starts.fall, starts.chute - 1.5);
  return t.filter(x => x >= 0 && x < TOTAL).sort((a, b) => a - b);
}
function jumpTo(t) {
  loopT = clamp(t, 0, TOTAL - .01);
  // start clean, and mark the one-off moments that are already behind us so they don't replay
  parts.length = 0; ripples.length = 0; stageObj = null; flash = 0; shake = 0;
  const [ph, lt] = phaseAt(loopT), past = k => loopT >= starts[k];
  flags = {};
  if (loopT >= starts.pierce + POP_AT) flags.pop = true;
  if (loopT >= starts.space + SEP_AT) flags.sep = true;
  if (past('fall')) flags.cut = true;
  if (past('chute') || (ph === 'fall' && fallAlt(lt - HOVER) < NOO)) flags.re = true;
  if (past('chute')) flags.chute = true;
  if (past('land')) flags.land = true;
}
function skipEvent(dir) {
  const stops = eventStops();
  if (dir > 0) {
    const nx = stops.find(x => x > loopT + .5);
    if (nx !== undefined) jumpTo(nx);
    else { advance(TOTAL - loopT + .001); jumpTo(0); }   // past the last stop: on to the next launch
  } else {
    // within the first 2 s of a stop, go to the one before it; otherwise back to its start
    const prev = stops.filter(x => x < loopT - 2);
    jumpTo(prev.length ? prev[prev.length - 1] : 0);
  }
}
const btnPrev = document.getElementById('btnPrev'), btnNext = document.getElementById('btnNext');
btnPrev.addEventListener('click', () => { skipEvent(-1); btnPrev.blur(); });
btnNext.addEventListener('click', () => { skipEvent(1); btnNext.blur(); });
window.boothSkip = skipEvent;   // for testing from the console
let idleTimer;
window.addEventListener('mousemove', () => {
  document.body.classList.remove('idle');
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => document.body.classList.add('idle'), 2500);
});
window.addEventListener('resize', resize);

resize();
// wait for photos (max 5 s) so the first loop already knows how many there are
Promise.race([photosLoaded, new Promise(r => setTimeout(r, 5000))]).then(() => {
  planLoop();
  const m = location.hash.match(/t=([\d.]+)/);   // e.g. index.html#t=30 to jump ahead (testing)
  if (m) loopT = Math.min(TOTAL - .01, parseFloat(m[1]));
  last = performance.now();
  requestAnimationFrame(frame);
});
})();
