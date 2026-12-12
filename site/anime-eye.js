// anime-eye.js — a close-up of one anime eye in coloured ASCII: hair, skin, makeup, and an eye that follows the pointer.
// After the idea of excepterr/asciieye (an ASCII eye that tracks the cursor); this is a separate implementation.
//   pointer → the eye jumps to it in quick saccades, follows smoothly when it moves slowly, and the head leans after it
//   press   → the eye closes and stays closed while held; release → it opens as the next kind of eye
//   touch   → the eye follows the dragging finger; down the lower half of the screen the lids close with it, and at the
//             bottom they are shut: let go there → it opens as the next kind of eye; let go higher up → the same one
//   shake   → shaking the pointer left and right makes the character lean right up to the screen to look at you
// Every character cell is shaded in face space (x right, y up, 1 unit = half the eye's width). Brightness picks the
// glyph and colour tints it. Black lines (lash line, lashes, hair outlines) are empty cells.
(() => {
  'use strict';
  const cv = document.getElementById('eye');
  const gv = document.getElementById('eyeGlow');
  if (!cv) return;
  // With a real GPU, every cell is shaded there (see "GPU shading") and each pixel looks up its cell's glyph and colour.
  // Otherwise the cells are shaded in JavaScript; phones without a real GPU (no WebGL, or WebGL emulated in software) draw
  // them on a 2D canvas. Either way the frame cost is watched and quality steps down if needed.
  const GL_OPTS = { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, failIfMajorPerformanceCaveat: true };
  const softwareGL = (c) => {
    try {
      const ext = c.getExtension('WEBGL_debug_renderer_info');
      return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(String(c.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : c.RENDERER) || ''));
    } catch (e) { return false; }
  };
  const probe = document.createElement('canvas').getContext('webgl', GL_OPTS);
  const gl = probe && !softwareGL(probe) ? cv.getContext('webgl', GL_OPTS) : null;
  if (probe) { const lose = probe.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext(); }
  const g = gl ? null : cv.getContext('2d');
  const gg = gv ? gv.getContext('2d') : null;
  const mctx = document.createElement('canvas').getContext('2d');
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------------------------------------------------------------- glyphs
  const RAMPS = { classic: ' .:-=+*xX#%@', soft: ' .,:;ox%#@', block: ' .:░▒▓█', digital: ' .:+01#' };
  const GLITCH = '01<>/\\|#%&$?';
  const ATLAS = Array.from(new Set((Object.values(RAMPS).join('') + GLITCH + "/\\|*+-;,'=").split(''))).join('');
  const GI = new Map(ATLAS.split('').map((c, i) => [c, i]));
  const idxOf = (s) => s.split('').map((c) => GI.get(c));
  const GLITCH_I = idxOf(GLITCH);
  const SKIN_I = idxOf('+xX%#');
  const SLASH_I = GI.get('/'), BSLASH_I = GI.get('\\'), BAR_I = GI.get('|'), STAR_I = GI.get('*'), DASH_I = GI.get('-');

  // ---------------------------------------------------------------- colours
  const rgb = (hex) => { const v = parseInt(hex.slice(1), 16); return [(v >> 16) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255]; };
  const WHITE = rgb('#ffffff'), BLACK = [0, 0, 0];
  const LID_SHADE = rgb('#8a8cc4'), CARUNCLE = rgb('#ff8f96');
  const POOL = rgb('#8fe3ff'), TEAR = rgb('#7fd6ff'), TEAR_DROP = rgb('#c4f4ff');
  const BLUSH = rgb('#ff5f93'), CIRCLES = rgb('#6b4a8a');
  const STRIPE = rgb('#ff4a1c'), STRIPE_EDGE = rgb('#c4200c');
  const SPARK = rgb('#fff2c0');

  // ---------------------------------------------------------------- the kinds of eye, in the order a click steps through them
  // shape: hUp/hLow = upper/lower lid height, tilt = outer corner lift, peak = where each lid is highest, open = how far it opens
  const DEF = {
    shape: { hUp: 0.76, hLow: 0.42, tilt: 0.08, peak: 0, pow: 0.66, peakL: 0.15, powL: 0.85, open: 1 },
    rx: 0.47, ry: 0.6, pat: 'rays', pupil: 'oval', hl: 'blob', pcol: '#06081a',
    line: null, liner: null, lowLiner: null,
    lash: { n: 5, len: 0.22, curl: 0.8 }, lowLash: 3, wing: 0.36,
    shadow: null, lowShadow: true, glitter: false, blush: false, sparkles: false, tears: null, circles: false, twitch: false, mole: false,
    skin: '#f6d2c6', ramp: 'classic', sclera: '#f3f1ff', hairDo: { bangs: 'long', cross: false, side: 2 }, mouth: 'line', face: 'round',
  };
  const SPECS = [
    { name: 'solar', face: 'sharp', shape: { hUp: 0.72, hLow: 0.36, tilt: 0.2, peak: -0.05, pow: 0.62, peakL: 0.25 },
      iris: ['#8a4200', '#ffe85a', '#3a1400'], pcol: '#1a0600', liner: '#e8381e', lowLiner: '#e8381e',
      lash: { n: 5, len: 0.22, curl: 0.9 }, lowLash: 2, wing: 0.42,
      shadow: ['#ff5a2a', '#b8142a'], tears: 'stripe', skin: '#ffa890', hair: ['#e9a62a', '#8a3a10', '#ffe48a'], hairDo: { tip: 'point', bangs: 'long', cross: true, side: 2 }, mouth: 'line' },
    { name: 'moe', shape: { hUp: 0.84, hLow: 0.5, tilt: 0.03, pow: 0.72, peakL: 0.05, powL: 0.8 }, rx: 0.5, ry: 0.64,
      iris: ['#0c2a8a', '#6fe6ff', '#06123a'], hl: 'glass', line: '#5a2a18', lash: { n: 4, len: 0.16, curl: 0.6 },
      wing: 0.24, blush: true, skin: '#ffcdb8', hair: ['#8a5532', '#2e170c', '#d8a876'], hairDo: { tip: 'round', bangs: 'tips', cross: false, side: 1 }, mouth: 'smile', ramp: 'soft' },
    { name: 'sakura', shape: { hUp: 0.78, tilt: 0.1 }, iris: ['#6e2208', '#ffcf6a', '#331004'], pcol: '#240a02',
      lash: { n: 7, len: 0.3, curl: 1 }, wing: 0.38, shadow: ['#ff5fae', '#9a5bff'], lowShadow: false, glitter: true,
      sparkles: true, skin: '#ffc4bc', hair: ['#ff9ac8', '#a8306a', '#ffe0f0'], hairDo: { tip: 'round', bangs: 'swept', cross: false, side: 2 }, mouth: 'smile' },
    { name: 'yandere', face: 'sharp', shape: { hUp: 0.74, hLow: 0.4, tilt: 0.06, open: 0.62 }, iris: ['#221530', '#86599f', '#0c0612'],
      pat: 'hollow', pupil: 'dot', pcol: '#08000c', hl: 'none',
      shadow: ['#4a1238', '#1a0614'], circles: true, twitch: true, skin: '#f2cdd6', hair: ['#2c2234', '#08060c', '#6a5a84'], hairDo: { tip: 'blunt', bangs: 'long', cross: true, side: 3 }, mouth: 'grin',
      sclera: '#e6e0ea' },
    { name: 'idol', shape: { hUp: 0.8, hLow: 0.46, tilt: 0.08 }, iris: ['#24106a', '#4fe8ff', '#0c0630'], pupil: 'star',
      pcol: '#ffd84a', line: '#3a2a8a', sparkles: true, skin: '#ffd2c6', hair: ['#cfd6e6', '#5a6078', '#ffffff'], hairDo: { tip: 'round', bangs: 'none', cross: false, side: 1 }, mouth: 'smile', ramp: 'block' },
    { name: 'heart', shape: { hUp: 0.7, hLow: 0.44, tilt: -0.08, peak: 0.1 }, iris: ['#4a0640', '#ff5ec4', '#1a0016'],
      pupil: 'heart', pcol: '#ffe4f6', hl: 'heart', blush: true, wing: 0.26, shadow: ['#ff7ab8', '#c43a8a'],
      skin: '#ffbfb2', hair: ['#ff6a7a', '#8a1a3a', '#ffc0c8'], hairDo: { tip: 'point', bangs: 'swept', cross: false, side: 1 }, mouth: 'cat', ramp: 'soft' },
    { name: 'sigil', face: 'sharp', shape: { hUp: 0.58, hLow: 0.3, tilt: 0.14, pow: 0.5, powL: 0.7 }, rx: 0.44, ry: 0.56,
      iris: ['#003838', '#30ffd4', '#001414'], pat: 'sigil', pupil: 'diamond', pcol: '#001a1a', hl: 'small',
      liner: '#2ad8ff', shadow: ['#2ad8ff', '#2337ff'],
      skin: '#eacbdc', hair: ['#2a3a6a', '#0a0f24', '#6a8ad0'], hairDo: { tip: 'blunt', bangs: 'long', cross: false, side: 2 }, mouth: 'line', ramp: 'digital', sclera: '#e8f6f6' },
    { name: 'cat', face: 'sharp', shape: { hUp: 0.66, hLow: 0.34, tilt: 0.24, peak: -0.15, pow: 0.6 }, iris: ['#2e5200', '#ecff5c', '#0a1a00'],
      pupil: 'slit', pcol: '#020600', hl: 'small', pat: 'rings', lash: { n: 4, len: 0.3, curl: 0.7 }, wing: 0.62,
      shadow: ['#5a8a3a', '#14261a'],
      skin: '#ffc8b0', hair: ['#2c2c38', '#08080c', '#7a7a9a'], hairDo: { tip: 'point', bangs: 'none', cross: true, side: 2 }, mouth: 'cat' },
    { name: 'teary', shape: { hUp: 0.76, hLow: 0.46, tilt: -0.1, peak: 0.05 }, iris: ['#0a4636', '#80ffb4', '#03180f'],
      pcol: '#031a10', hl: 'teary', tears: 'water', wing: 0.22,
      skin: '#ffcbbd', hair: ['#8ad4ff', '#2a6a9a', '#e6f8ff'], hairDo: { tip: 'round', bangs: 'tips', cross: true, side: 2 }, mouth: 'frown', ramp: 'soft' },
    // a cool, grown-up ice queen: narrow lifted eye, crystal-faceted iris, silver hair cut straight, a beauty mark
    { name: 'frost', face: 'sharp', shape: { hUp: 0.62, hLow: 0.32, tilt: 0.18, peak: -0.05, pow: 0.55, powL: 0.75 }, rx: 0.45, ry: 0.58,
      iris: ['#174a7e', '#d8fbff', '#06182c'], pat: 'shards', pupil: 'dot', pcol: '#061428', hl: 'small', liner: '#8fd8ff',
      lash: { n: 6, len: 0.26, curl: 0.85 }, wing: 0.5, shadow: ['#a8c4ff', '#5a6acc'], lowShadow: false, mole: true,
      skin: '#f3dce0', hair: ['#e2eaf8', '#66779a', '#ffffff'], hairDo: { tip: 'blunt', bangs: 'swept', cross: true, side: 3 }, mouth: 'line',
      sclera: '#f4f8ff' },
    // a dreamy girl with a galaxy in her eye: swirling colour and twinkling stars
    { name: 'nebula', shape: { hUp: 0.82, hLow: 0.48, tilt: 0.05, pow: 0.7 }, rx: 0.52, ry: 0.66,
      iris: ['#1c0846', '#ff86dc', '#08021a'], pat: 'nebula', pcol: '#05001a', hl: 'glass', line: '#3a1a6a',
      shadow: ['#8a6aff', '#2a1a8a'], sparkles: true, skin: '#ffd6d0',
      hair: ['#7a6ad8', '#241a5a', '#dcd4ff'], hairDo: { tip: 'round', bangs: 'long', cross: false, side: 2 }, mouth: 'smile', ramp: 'soft' },
    // sleepy and soft: heavy half-closed lids, honey eyes, blush
    { name: 'sleepy', shape: { hUp: 0.74, hLow: 0.44, tilt: -0.04, open: 0.55 }, iris: ['#5a3412', '#ffd99a', '#2a1406'],
      pcol: '#1e0c02', lash: { n: 4, len: 0.18, curl: 0.5 }, wing: 0.18, blush: true, lowLash: 2,
      skin: '#ffd4c4', hair: ['#f6c48e', '#9a6434', '#fff0d8'], hairDo: { tip: 'round', bangs: 'tips', cross: false, side: 1 }, mouth: 'line', ramp: 'soft' },
    // a vampire: red iris with a hollow ring for a pupil, dark lashes, black hair
    { name: 'crimson', face: 'sharp', shape: { hUp: 0.7, hLow: 0.36, tilt: 0.16, peak: -0.1, pow: 0.6 }, iris: ['#4a0010', '#ff4040', '#180004'],
      pat: 'rings', pupil: 'ring', pcol: '#12000a', hl: 'small', liner: '#b0102a', lowLiner: '#b0102a',
      lash: { n: 6, len: 0.28, curl: 0.9 }, wing: 0.55, shadow: ['#8a0a2a', '#2a0010'], skin: '#f6dcdc', sclera: '#f6eef0',
      hair: ['#2a2026', '#050304', '#6a5a68'], hairDo: { tip: 'point', bangs: 'long', cross: true, side: 3 }, mouth: 'grin' },
  ];
  const STYLES = SPECS.map((s) => {
    const o = { ...DEF, ...s, shape: { ...DEF.shape, ...s.shape }, lash: { ...DEF.lash, ...s.lash } };
    o.TOP = rgb(o.iris[0]); o.BOT = rgb(o.iris[1]); o.RING = rgb(o.iris[2]); o.PCOL = rgb(o.pcol);
    o.LINE = o.line ? rgb(o.line) : null;
    o.LINER = o.liner ? rgb(o.liner) : null;
    o.LOWL = o.lowLiner ? rgb(o.lowLiner) : null;
    o.SH0 = o.shadow ? rgb(o.shadow[0]) : null; o.SH1 = o.shadow ? rgb(o.shadow[1]) : null;
    o.HAIR = rgb(o.hair[0]); o.HDARK = rgb(o.hair[1]); o.HSHINE = rgb(o.hair[2]);
    o.SKIN = rgb(o.skin); o.SCL = rgb(o.sclera);
    o.RAMP_I = idxOf(RAMPS[o.ramp]);
    o.LINE_G = o.RAMP_I[o.RAMP_I.length - 2];
    return o;
  });

  // ---------------------------------------------------------------- helpers
  const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
  const sstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const hyp = (a, b) => Math.sqrt(a * a + b * b);   // Math.hypot is much slower in the per-cell code
  const hash = (x, y, s) => { const v = Math.sin(x * 12.9898 + y * 78.233 + s * 37.719) * 43758.5453; return v - Math.floor(v); };
  const mix3 = (a, b, t, out) => { out[0] = a[0] + (b[0] - a[0]) * t; out[1] = a[1] + (b[1] - a[1]) * t; out[2] = a[2] + (b[2] - a[2]) * t; return out; };
  const copy3 = (a, out) => { out[0] = a[0]; out[1] = a[1]; out[2] = a[2]; return out; };
  // a bell that is 1 at x = p and 0 at x = ±1 (lopsided when p ≠ 0)
  const bump = (x, p, pw) => { const u = x < p ? (x - p) / (1 + p) : (x - p) / (1 - p); const k = 1 - u * u; return k > 0 ? Math.pow(k, pw) : 0; };
  const easeOutBack = (p) => { const s = 1.2, q = p - 1; return 1 + (s + 1) * q * q * q + s * q * q; };
  // saccade profile: speeds up, travels, lands with a small overshoot
  const sacEase = (p) => easeOutBack(p * p * (3 - 2 * p) * 0.35 + p * 0.65);

  // ---------------------------------------------------------------- state
  let W = 0, H = 0, dpr = 1, cw = 8, ch = 10, cols = 0, rows = 0, cwD = 8, chD = 10;   // cell size in CSS px and device px
  let GLYA = null, fbImg = null, fb32 = null;
  let atlas = null, COV = null, NOISE = null, SPK = null, nSpk = 0, colCanvas = null, colCtx = null, img = null, rowShift = new Int16Array(0);
  let COL = new Uint8Array(0), GLY = new Uint8Array(0);   // per cell: rgb + alpha, glyph index (255 = empty)
  let ECX = 0, ECY = 0, E = 100, LW = 0.05, LWX = 0.03;   // eye centre, px per unit, one cell's height / width in units

  let styleIdx = Math.floor(Math.random() * STYLES.length), st = STYLES[styleIdx];   // a different eye on each visit

  // gaze (iris offset in units): saccades to the target, smooth pursuit in between
  let gx = 0, gy = 0, tx = 0, ty = 0, mx = 0, my = 0, gxR = 0, gyR = 0;
  let EGX = 0, HS = 1;   // the eye being shaded: its iris x in its own (mirrored) units, which side the light is on
  let sac = null, lastSac = -1, nextMicro = 1, wanderAt = 0, wx = 0, wy = 0, wasActive = false;
  let px = -1e4, py = -1e4, pointerOn = false, lastPointer = -1e9;
  let pupil = 1, pupilGoal = 1;
  // head: a soft spring that leans toward the pointer, plus sway and breathing
  let hx = 0, hy = 0, hvx = 0, hvy = 0, roll = 0;
  // lids: lid 0 open → 1 closed
  let lid = 0, mode = 'open', closeDur = 0.07, openDur = 0.15, closedFor = 0, nextBlink = 2.5;
  let pressed = false, pendingSwitch = false, squeeze = 0, surprise = 0, twitchT = 0, nextTwitch = 3;
  let glitch = 0, last = 0, T = 0, o = 1;
  // touch: how far the finger has pulled the lids down (goal, and the lids following it). Letting go at the bottom
  // sets dragShut: the lids finish closing if the finger was faster than them, and the eye changes.
  let drag = null, dragGoal = 0, dragLid = 0, dragShut = false, dragFresh = false, dragHold = 0;
  // ---------------------------------------------------------------- the whole face (face units; the main eye is at 0, 0)
  // Normally the camera shows only the main eye; the rest of the face shows at the edges and when it leans in close.
  // The main eye's outer corner points right, so it is the character's left eye; the other eye sits mirrored to its left.
  const XL = -3.5, XC = XL / 2;                  // the other eye's centre, the face's centre line
  const CHIN = -3.25, MOUTH_Y = -2.15, NOSE_Y = -1.3;
  // half-width of the face at height Y: straight cheeks, then the jaw narrows to a small chin
  const faceHW0 = (Y) => {
    if (Y >= -0.7) return 3.7;
    const t = Math.min(1, (-0.7 - Y) / (-0.7 - CHIN));
    return 0.3 + 3.4 * Math.pow(1 - Math.pow(t, 1.9), 0.55);
  };
  // the same, from a table (it is looked up for every cell)
  const FHW_N = 512, FHW = new Float32Array(FHW_N + 1);
  for (let i = 0; i <= FHW_N; i++) FHW[i] = faceHW0(-0.7 + (CHIN + 0.7) * (i / FHW_N));
  const faceHW = (Y) => {
    if (Y >= -0.7) return 3.7;
    const f = ((Y + 0.7) / (CHIN + 0.7)) * FHW_N;
    if (f >= FHW_N) return FHW[FHW_N];
    const i = f | 0;
    return FHW[i] + (FHW[i + 1] - FHW[i]) * (f - i);
  };

  // Shake the pointer left and right fast → the character lunges in to look at you up close: the middle bulges toward
  // you, the hair in front grows faster than the face, its eyes converge and flick between your two eyes while it
  // squints, a slow blink, then it settles back.
  const ZMAX = 1.85;
  const P_IN = 0.55, P_HOLD = 2.4, P_BACK = 0.95;
  let zoomT = -1, zoomReady = 0, Z = 1, zf = 0, zTilt = 1, squint = 0, nextExam = 0, examI = 0, examBlink = false;
  let AX = 0, AY = 0, EZ = 100, FX = 0, FY = 0, BULGE = 0;   // per frame: screen anchor, px per unit, face point at the anchor
  const ease3 = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);

  // ---------------------------------------------------------------- hair: tapering clumps hanging in front of the face
  // Laid out on the whole head: bangs across the forehead (styled per character), a lock down each cheek, and for some a
  // thin strand across the main eye's outer corner. Behind the face, long hair falls on both sides.
  let STR = [], HAIR_LO = 0;   // HAIR_LO: no strand reaches below this
  const HAIR_TOP = 3.1, SHINE_Y = 2.15;
  const TAPER = new Float32Array(257);   // (1 - t)^0.7, how a strand narrows toward its tip
  for (let i = 0; i <= 256; i++) TAPER[i] = Math.pow(1 - Math.min(1, i / 255), 0.7);
  // How a clump ends: in a point, round (soft, cloudy bangs) or cut straight across (a hime cut).
  // Width along the strand for each, t = 0 at the top, 1 at the tip.
  const TIP_ROUND = new Float32Array(257), TIP_BLUNT = new Float32Array(257);
  for (let i = 0; i <= 256; i++) {
    const t = Math.min(1, i / 255);
    TIP_ROUND[i] = t <= 0.8 ? 1 - 0.06 * t : 0.952 * Math.sqrt(Math.max(0, 1 - ((t - 0.8) / 0.2) ** 2));
    TIP_BLUNT[i] = (1 - 0.12 * t) * (t < 0.97 ? 1 : Math.max(0, 1 - (t - 0.97) / 0.03));
  }
  const TIPS = ['point', 'round', 'blunt'], PROFILES = [TAPER, TIP_ROUND, TIP_BLUNT];
  // the band of shine across the hair; zero (and skipped) away from it
  const shine = (X, Y) => {
    const d = Y - SHINE_Y;
    if (d > 0.35 || d < -0.35) return 0;
    const e = (d - 0.05 * Math.sin(X * 4.7)) / 0.06;
    return Math.exp(-e * e);
  };
  function buildHair() {
    const hd = st.hairDo, tipK = Math.max(0, TIPS.indexOf(hd.tip)), even = tipK === 2 ? 0.2 : 1;   // a straight cut keeps the ends level
    const list = [];   // [x at y = yRef, yRef, tip y, slant, sway, half-width]; earlier ones are in front
    if (hd.cross) list.push([1.03, 0, -0.95, -0.27, 0.04, 0.1]);
    const bang = (n, x0, x1, tip, tipVar, slant, spread, w) => {
      for (let i = 0; i < n; i++) {
        const u = n === 1 ? 0 : i / (n - 1), x = x0 + (x1 - x0) * u;
        list.push([x, tip, tip + (i % 2 ? tipVar : -tipVar) * even, slant + spread * (u - 0.5), 0.05, w * (tipK === 1 ? 1.3 : 1)]);
      }
    };
    if (hd.bangs === 'long') bang(9, XC - 3.1, XC + 3.1, 0.72, 0.1, 0, 0.3, 0.46);          // down to the lashes
    else if (hd.bangs === 'swept') bang(8, XC - 3.3, XC + 2.7, 0.95, 0.1, 0.42, 0.1, 0.5);  // swept toward the main eye's side
    else if (hd.bangs === 'tips') bang(9, XC - 3.0, XC + 3.0, 1.35, 0.08, 0, 0.25, 0.42);   // short bangs
    // a lock down each cheek, thicker for some
    const sw = 0.26 + 0.1 * hd.side;
    list.push([XC + 3.4, 0, -2.9, -0.05, 0.1, sw]);
    list.push([XC - 3.4, 0, -2.7, 0.05, 0.1, sw]);
    const si = styleIdx + 1;
    STR = list.map(([xr, yr, y1, a, amp, w], i) => {
      const j = (k) => hash(i + 1, si, k) * 2 - 1;
      const thin = w <= 0.1, yy1 = y1 + j(1) * 0.08 * even, aa = a + (thin ? 0 : j(3) * 0.03);
      return {
        x0: xr + (thin ? 0 : j(2) * 0.06) - aa * (HAIR_TOP - yr), y1: yy1, len: HAIR_TOP - yy1, a: aa,
        amp, w: w * (1 + j(4) * 0.12), ph: hash(i, si, 5) * 6.28, tone: j(6) * 0.12, tip: thin ? 0 : tipK,
      };
    });
    HAIR_LO = Math.min(...STR.map((s) => s.y1));
  }
  // the hairline: high in the middle of the forehead, down at the temples
  const hairline = (X) => {
    const u = (X - XC) / 4.0;
    return 2.55 - 0.9 * u * u + 0.05 * Math.sin(X * 5.3 + styleIdx);
  };
  const hairlineLow = (X) => { const u = (X - XC) / 4.0; return 2.5 - 0.9 * u * u; };   // never above hairline(X)

  // ---------------------------------------------------------------- layout
  const MAX_CELLS = gl ? 52000 : 14000;
  let qScale = 1;   // grows (bigger characters, fewer cells) if frames are too slow on this device
  let dprCap = gl ? 3 : 2;   // drops if drawing the pixels is what's too slow
  function measure() {
    W = window.innerWidth;
    H = window.innerHeight;
    dpr = Math.min(dprCap, window.devicePixelRatio || 1);
    // character size follows the screen; bigger on huge screens so the cell count stays affordable
    let fs = Math.max(7, Math.min(13, Math.floor(Math.min(W / 105, H / 54)))) * qScale;
    let font = '';
    for (let pass = 0; pass < 2; pass++) {
      font = `700 ${fs * dpr}px ui-monospace, "SF Mono", "JetBrains Mono", Menlo, Consolas, monospace`;
      mctx.font = font;
      cwD = Math.max(2, Math.round(mctx.measureText('M').width));
      chD = Math.max(4, Math.round(fs * 1.2 * dpr));
      cols = Math.ceil((W * dpr) / cwD);
      rows = Math.ceil((H * dpr) / chD);
      if (cols * rows <= MAX_CELLS) break;
      fs *= Math.sqrt((cols * rows) / MAX_CELLS) * 1.02;
    }
    cw = cwD / dpr;
    ch = chD / dpr;

    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
    if (gv) { gv.width = Math.max(1, Math.round(W / 6)); gv.height = Math.max(1, Math.round(H / 6)); }

    // glyph atlas: one row of cells, white on transparent, drawn at device resolution
    atlas = document.createElement('canvas');
    atlas.width = cwD * ATLAS.length;
    atlas.height = chD;
    const a = atlas.getContext('2d');
    a.font = font;
    a.fillStyle = '#fff';
    a.textAlign = 'center';
    a.textBaseline = 'middle';
    for (let i = 0; i < ATLAS.length; i++) a.fillText(ATLAS[i], i * cwD + cwD / 2, chD / 2);
    // how much of its cell each glyph covers, for the glow
    const ad = a.getImageData(0, 0, atlas.width, atlas.height).data;
    COV = new Float32Array(ATLAS.length);
    for (let i = 0; i < ATLAS.length; i++) {
      let sum = 0;
      for (let y = 0; y < chD; y++) for (let x = 0; x < cwD; x++) sum += ad[(y * atlas.width + i * cwD + x) * 4 + 3];
      COV[i] = sum / (255 * cwD * chD);
    }
    if (!gl) {   // the fallback copies glyph pixels itself: keep each glyph's coverage, and one frame-sized image
      GLYA = new Uint8Array(ATLAS.length * cwD * chD);
      for (let i = 0; i < ATLAS.length; i++)
        for (let y = 0; y < chD; y++) for (let x = 0; x < cwD; x++) GLYA[(i * chD + y) * cwD + x] = ad[(y * atlas.width + i * cwD + x) * 4 + 3];
      fbImg = g.createImageData(cv.width, cv.height);
      fb32 = new Uint32Array(fbImg.data.buffer);
    }

    COL = new Uint8Array(cols * rows * 4);
    GLY = new Uint8Array(cols * rows);
    NOISE = new Float32Array(cols * rows);   // fixed per-cell grain, so it isn't recomputed every frame
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) NOISE[r * cols + c] = hash(c, r, 1);
    SPK = new Uint8Array(cols * rows).fill(255); nSpk = 0;
    colCanvas = document.createElement('canvas');
    colCanvas.width = cols;
    colCanvas.height = rows;
    colCtx = colCanvas.getContext('2d');
    img = colCtx.createImageData(cols, rows);
    rowShift = new Int16Array(rows);
    if (gl && !glLost) glResize();

    // wide screens: the eye a little right of centre, the text bottom-left; phones: the eye in the upper part
    // the eye fills the screen: corner to wing tip across the width
    if (W > 760) { ECX = W * 0.46; ECY = H * 0.53; E = Math.min(W * 0.38, H * 0.55); }
    else { ECX = W * 0.46; ECY = H * 0.36; E = Math.min(W * 0.41, H * 0.25); }
    LW = ch / E;
    LWX = cw / E;
    buildHair();
  }

  // ---------------------------------------------------------------- motion
  const nextStyle = () => { styleIdx = (styleIdx + 1) % STYLES.length; st = STYLES[styleIdx]; buildHair(); };
  function blink(dur) { if (mode !== 'close') { mode = 'close'; closedFor = 0; closeDur = dur; } }

  function update(dt) {
    T += dt;

    // ---- lids
    if (mode === 'close') {
      lid = Math.min(1, lid + dt / closeDur);
      if (lid >= 1) {
        closedFor += dt;
        if (pendingSwitch) {
          if (!pressed && closedFor >= 0.06) {
            nextStyle();
            pendingSwitch = false; mode = 'open'; openDur = 0.26;
            glitch = reduce ? 0 : 1; pupil = 1.35; surprise = 1;
            nextBlink = 2.5 + Math.random() * 3;
          }
        } else if (closedFor >= 0.035) { mode = 'open'; openDur = 0.15; }
      }
    } else {
      lid = Math.max(0, lid - dt / openDur);
      if (lid <= 0 && zoomT < 0 && dragLid < 0.02) {   // no blinking while it stares through the screen
        nextBlink -= dt;
        if (nextBlink <= 0) {
          blink(0.07);
          nextBlink = Math.random() < 0.15 ? 0.22 : 2 + Math.random() * 4;   // sometimes a double blink
        }
      }
    }
    const dg = dragShut ? 1 : dragGoal;
    dragLid += (dg - dragLid) * (1 - Math.exp(-dt / (drag || dragShut ? 0.04 : 0.09)));
    if (Math.abs(dg - dragLid) < 0.015) dragLid = dg;
    if (dragShut && dragLid >= 1) {
      dragHold += dt;
      if (dragHold >= 0.06) {
        nextStyle();
        dragShut = false; dragFresh = true; glitch = reduce ? 0 : 1;
      }
    }
    if (dragFresh && dragLid < 0.9) {   // the new one opens its eyes
      dragFresh = false; pupil = 1.35; surprise = 1; nextBlink = 2.5 + Math.random() * 3;
    }
    const shut = Math.max(lid, dragLid);
    o = 1 - shut * shut * (3 - 2 * shut);
    squeeze += (((pressed && lid >= 1) || dragLid >= 1 ? 1 : 0) - squeeze) * (1 - Math.exp(-dt / 0.12));
    surprise *= Math.exp(-dt / 0.5);
    // ---- the camera: normal (the main eye fills the screen), close (leaning right up to the screen)
    const t3 = P_IN, t4 = t3 + P_HOLD, t5 = t4 + P_BACK;
    const CAM_N = [0, ECX, ECY, 0, 0], CAM_C = [Math.log(ZMAX), W / 2, H / 2, 0, 0.05];
    let ca = CAM_N, cb = CAM_N, ce = 0, breathe = 0;
    if (zoomT >= 0) {
      zoomT += dt;
      if (zoomT < t3) { ca = CAM_N; cb = CAM_C; ce = sacEase(zoomT / P_IN); }                       // lunges in
      else if (zoomT < t4) {                                                                        // looks you over
        ca = cb = CAM_C; breathe = 0.02 * Math.sin((zoomT - t3) * 1.7);
        if (!examBlink && zoomT - t3 > 1.2) { examBlink = true; blink(0.13); }
      } else if (zoomT < t5) { ca = CAM_C; cb = CAM_N; ce = ease3((zoomT - t4) / P_BACK); }         // settles back
      else { zoomT = -1; zoomReady = T + 0.8; nextBlink = 1.5; }
      if (zoomT >= 0 && zoomT < 0.12) surprise = Math.max(surprise, 0.5);
    }
    Z = Math.exp(ca[0] + (cb[0] - ca[0]) * ce + breathe);
    AX = ca[1] + (cb[1] - ca[1]) * ce; AY = ca[2] + (cb[2] - ca[2]) * ce;
    FX = ca[3] + (cb[3] - ca[3]) * ce; FY = ca[4] + (cb[4] - ca[4]) * ce;
    zf = Z > 1 ? clamp01(Math.log(Z) / Math.log(ZMAX)) : 0;          // how close it has come
    squint += ((zoomT >= t3 - 0.1 && zoomT < t4 ? 1 : 0) - squint) * (1 - Math.exp(-dt / 0.25));
    glitch *= Math.exp(-dt / 0.12);
    if (glitch < 0.02) glitch = 0;
    if (st.twitch && !reduce) {
      if (T >= nextTwitch) { twitchT = 0.18; nextTwitch = T + 1.5 + Math.random() * 3.5; }
      twitchT = Math.max(0, twitchT - dt);
    } else twitchT = 0;

    // ---- where to look: the pointer, or wander once it has been still (or gone) for a while.
    // When the pointer leaves the window the eye keeps looking where it left, then drifts off on its own.
    const active = pointerOn && (drag || T - lastPointer < 4);
    if (!active && wasActive) { wx = tx; wy = ty; wanderAt = T + 1.2 + Math.random() * 1.5; }
    wasActive = active;
    if (active) {
      const dx = (px - ECX) / E, dy = -(py - ECY) / E;
      const hyp = Math.sqrt(dx * dx + dy * dy + 2.2 * 2.2);
      tx = (dx / hyp) * 0.5;
      ty = (dy / hyp) * 0.3;
      pupilGoal = Math.hypot(dx, dy) < 1.2 ? 0.8 : 1;
    } else {
      if (T >= wanderAt) {
        const center = Math.random() < 0.3;   // now and then it looks straight at you
        wx = center ? 0 : (Math.random() * 2 - 1) * 0.34;
        wy = center ? 0 : (Math.random() * 2 - 1) * 0.16;
        wanderAt = T + 0.8 + Math.random() * 1.8;
      }
      tx = wx; ty = wy; pupilGoal = 1.05;
    }
    if (zoomT >= 0) {
      // up close it looks you over: its gaze hops between your two eyes, now and then down a little
      if (zoomT >= t3 - 0.05 && zf > 0.6) {
        if (T >= nextExam) { examI++; nextExam = T + 0.35 + Math.random() * 0.4; }
        const k = examI % 5;
        tx = k === 4 ? 0 : (examI & 1 ? 0.09 : -0.09);
        ty = k === 4 ? -0.08 : 0.01;
      } else { tx = 0; ty = 0; }
      pupilGoal = 1 - 0.28 * zf;   // up close the pupils narrow, as for anything near
    }
    // micro-saccades: small hops while fixating
    if (!reduce && T >= nextMicro) {
      const amp = st.twitch ? 0.06 : 0.022;
      mx = (Math.random() * 2 - 1) * amp;
      my = (Math.random() * 2 - 1) * amp * 0.6;
      nextMicro = T + (st.twitch ? 0.15 + Math.random() * 0.5 : 0.6 + Math.random() * 1.4);
    }
    const gxT = tx + mx, gyT = ty + my;
    if (reduce) {
      const k = 1 - Math.exp(-dt / 0.12);
      gx += (gxT - gx) * k; gy += (gyT - gy) * k;
    } else if (sac) {
      sac.t += dt;
      const p = Math.min(1, sac.t / sac.d), e = sacEase(p);
      gx = sac.x0 + (sac.x1 - sac.x0) * e;
      gy = sac.y0 + (sac.y1 - sac.y0) * e;
      if (p >= 1) sac = null;
    } else {
      const err = Math.hypot(gxT - gx, gyT - gy);
      if (err > 0.07 && T - lastSac > 0.09) {
        // a saccade: a quick jump whose duration grows with its size. A long one (say the pointer left on one side and
        // came back on the other) covers most of the way, and a second, smaller one finishes it.
        const f = err > 0.3 ? 0.78 : 1, amp = err * f;
        sac = { x0: gx, y0: gy, x1: gx + (gxT - gx) * f, y1: gy + (gyT - gy) * f, t: 0, d: 0.03 + 0.2 * amp };
        lastSac = T;
      } else {
        const k = 1 - Math.exp(-dt / 0.06);   // smooth pursuit
        gx += (gxT - gx) * k; gy += (gyT - gy) * k;
      }
    }
    // tremor
    gxR = gx + (reduce ? 0 : 0.003 * Math.sin(T * 41) + 0.002 * Math.sin(T * 67));
    gyR = gy + (reduce ? 0 : 0.002 * Math.sin(T * 47 + 1) + 0.002 * Math.sin(T * 71));

    pupil += (pupilGoal - pupil) * (1 - Math.exp(-dt / 0.3));

    // ---- head
    const hxT = reduce ? 0 : tx * 0.14 + 0.025 * Math.sin(T * 0.43) + 0.01 * Math.sin(T * 1.13);
    const hyT = reduce ? 0 : ty * 0.12 + 0.014 * Math.sin(T * 1.6) - squeeze * 0.025;
    for (let left = dt; left > 0; left -= 1 / 240) {
      const h = Math.min(left, 1 / 240);
      hvx += (18 * (hxT - hx) - 7 * hvx) * h; hvy += (18 * (hyT - hy) - 7 * hvy) * h;
      hx += hvx * h; hy += hvy * h;
    }
    roll = reduce ? 0 : -hx * 0.55 + 0.014 * Math.sin(T * 0.31) + zTilt * 0.13 * zf;   // tilts its head
  }

  // ---------------------------------------------------------------- per-frame geometry: lid curves, lashes, wing
  const TN = 421, TX0 = -2;                      // x from -2 to 2.2 in steps of 0.01
  const UP = new Float32Array(TN), LO = new Float32Array(TN), UP0 = new Float32Array(TN), LO0 = new Float32Array(TN), TH = new Float32Array(TN);
  const ti = (X) => { const i = Math.round((X - TX0) * 100); return i < 0 ? 0 : i >= TN ? TN - 1 : i; };
  const SEG = new Float32Array(6 * 32);
  let nSeg = 0;
  const WING = new Float32Array(6);
  const addSeg = (ax, ay, bx, by, wa, wb) => { const k = nSeg++ * 6; SEG[k] = ax; SEG[k + 1] = ay; SEG[k + 2] = bx; SEG[k + 3] = by; SEG[k + 4] = wa; SEG[k + 5] = wb; };

  let OMV = 1;   // how far the lids open this frame
  function buildGeometry() {
    const sh = st.shape;
    const om = OMV = Math.max(0.2, (sh.open + surprise * 0.07 + (twitchT > 0 ? 0.07 * Math.sin(T * 70) : 0)) * (1 - 0.1 * squint));
    for (let i = 0; i < TN; i++) {
      const x = TX0 + i / 100;
      const b = -0.02 + (sh.tilt + 0.02) * (x + 1) / 2;
      const bu = bump(x, sh.peak, sh.pow), bl = bump(x, sh.peakL, sh.powL);
      const up0 = b + sh.hUp * bu, lo0 = b - sh.hLow * bl;
      const upO = b + sh.hUp * bu * om + gyR * 0.35 * bu;          // the upper lid follows the gaze up and down
      const loO = lo0 + gyR * 0.12 * bl + squint * 0.1 * bl;   // squinting: the lower lid rises
      const cl = b - sh.hLow * (0.3 + 0.08 * squeeze) * bl;          // closed: a downward curve
      const lo = loO + (cl - loO) * (1 - o);
      UP[i] = lo + (upO - lo) * o; LO[i] = lo; UP0[i] = up0; LO0[i] = lo0;
      TH[i] = Math.max(LW * 1.5, 0.06 + 0.1 * sstep(-0.7, 1, x)) + squeeze * 0.02;
    }
    // upper lashes: two segments each, flicking outward; they point down when the eye is closed
    nSeg = 0;
    const { n, len: L, curl } = st.lash;
    const dir = -0.55 + 1.55 * o;
    for (let i = 0; i < n; i++) {
      const s = n === 1 ? 1 : i / (n - 1);
      const x0 = 0.18 + 0.76 * s, k = ti(x0);
      const y0 = UP[k] + TH[k] * 0.55;
      const ang = 1.3 - 0.9 * s;
      const dx = Math.cos(ang), dy = Math.sin(ang) * dir;
      const len = L * (0.55 + 0.45 * s) * (0.55 + 0.45 * o);
      const mxp = x0 + dx * len * 0.55, myp = y0 + dy * len * 0.55;
      const rot = -curl * 0.5 * (dir >= 0 ? 1 : -1), ca = Math.cos(rot), sa = Math.sin(rot);
      const ex = mxp + (dx * ca - dy * sa) * len * 0.45, ey = myp + (dx * sa + dy * ca) * len * 0.45;
      const w0 = Math.max(LW * 0.75, 0.04);
      addSeg(x0, y0, mxp, myp, w0, w0 * 0.55);
      addSeg(mxp, myp, ex, ey, w0 * 0.55, LW * 0.2);
    }
    // lower lashes
    const LX = [0.5, 0.7, 0.88];
    for (let i = 0; i < st.lowLash; i++) {
      const x0 = LX[i], y0 = LO[ti(x0)] - LW * 0.5, len = (0.08 + 0.03 * i) * o;
      if (len > 0.01) addSeg(x0, y0, x0 + 0.29 * len, y0 - 0.96 * len, LW * 0.6, LW * 0.15);
    }
    // the winged tip
    const k = ti(0.9), b1 = -0.02 + (sh.tilt + 0.02);
    WING[0] = 0.9; WING[1] = UP[k] + TH[k] * 0.45;
    WING[2] = 1 + st.wing; WING[3] = b1 + 0.08 + st.wing * 0.42 - (1 - o) * 0.03;
    WING[4] = TH[k] * 0.65; WING[5] = LW * 0.15;
  }

  // distance test against a tapered segment; SEG_T is how far along it the closest point is
  let SEG_T = 0;
  function segHit(X, Y, s, k, pad) {
    const ax = s[k], ay = s[k + 1], dx = s[k + 2] - ax, dy = s[k + 3] - ay;
    const t = clamp01(((X - ax) * dx + (Y - ay) * dy) / (dx * dx + dy * dy || 1e-6));
    SEG_T = t;
    const ex = X - ax - dx * t, ey = Y - ay - dy * t;
    const w = s[k + 4] + (s[k + 5] - s[k + 4]) * t + pad;
    return ex * ex + ey * ey < w * w;
  }

  // ---------------------------------------------------------------- shading output
  let OR = 0, OG = 0, OB = 0, OL = 0, OGLYPH = -1, OA = -1, SHADE = 1;   // SHADE: the face's own shadow, dims the whole cell
  const tmp = [0, 0, 0], tmp2 = [0, 0, 0];
  const set = (c, l, glyph = -1, alpha = -1) => { OR = c[0]; OG = c[1]; OB = c[2]; OL = l; OGLYPH = glyph; OA = alpha; };
  const line = () => { if (st.LINE) set(st.LINE, 0.5, st.LINE_G); else set(BLACK, 0); };

  // per-frame values the per-cell eye code needs (see prepEye)
  let PUP = 1, HL_SH = 1, IRX = [0, 0], IRY = 0;
  function prepEye() {
    PUP = pupil * (1 + (reduce ? 0 : 0.035 * Math.sin(T * 1.1) + 0.02 * Math.sin(T * 2.7)));   // hippus
    HL_SH = 1 + (reduce ? 0 : 0.06 * Math.sin(T * 4.3));
    IRY = st.ry * Math.sqrt(1 - Math.min(0.8, (gyR / 0.95) ** 2));
  }
  function pupilHit(ux, uy, r, p = PUP) {
    switch (st.pupil) {
      case 'ring': return r > 0.2 * p && r < 0.33 * p;
      case 'slit': { const k = 1 - (uy / (0.86 * p)) ** 2; return k > 0 && Math.abs(ux) < 0.13 * p * Math.sqrt(k); }
      case 'dot': return r < 0.15 * p;
      case 'diamond': return Math.abs(ux) + Math.abs(uy) * 0.75 < 0.25 * p;
      case 'star': {
        const a = Math.atan2(uy, ux) - Math.PI / 2;
        return r < 0.14 * p + 0.2 * p * Math.pow(0.5 + 0.5 * Math.cos(5 * a), 3);
      }
      case 'heart': {
        const hx = ux / (0.4 * p), hy = (uy + 0.06) / (0.4 * p);
        const q = hx * hx + hy * hy - 1;
        return q * q * q - hx * hx * hy * hy * hy < 0;
      }
      default: return (ux / (0.36 * p)) ** 2 + (uy / (0.42 * p)) ** 2 < 1;
    }
  }

  // highlights sit on the cornea, so they move only part of the way with the iris
  function highlight(X, Y, rx, ry) {
    const h = st.hl;
    if (h === 'none') return false;
    const sh = HL_SH;
    const cx = EGX * 0.75, cy = gyR * 0.75 + 0.05;
    const ax = cx - rx * 0.36 * HS, ay = cy + ry * 0.42;
    const bx = cx + rx * 0.4 * HS, by = cy - ry * 0.46;
    if (h === 'heart') {
      const hx = (X - ax) / (0.13 * sh), hy = (Y - ay + 0.01) / (0.13 * sh);
      const q = hx * hx + hy * hy - 1;
      return q * q * q - hx * hx * hy * hy * hy < 0 || hyp(X - bx, Y - by) < 0.05;
    }
    if (h === 'small') return hyp((X - ax) / 0.07, (Y - ay) / 0.08) < sh || hyp(X - bx, Y - by) < 0.035;
    if (h === 'teary') {
      if (hyp((X - ax) / 0.16, (Y - ay) / 0.18) < sh) return true;
      for (let i = 0; i < 4; i++) {
        const a = -Math.PI * (0.2 + i * 0.2) + Math.sin(T * 2.3 + i) * 0.06;
        const qx = cx + Math.cos(a) * rx * 0.72, qy = cy + Math.sin(a) * ry * 0.72;
        if (hyp(X - qx, Y - qy) < 0.035 + 0.012 * Math.sin(T * 3 + i * 2)) return true;
      }
      return false;
    }
    if (hyp((X - ax) / 0.12, (Y - ay) / 0.15) < sh || hyp(X - bx, Y - by) < 0.06) return true;
    if (h === 'glass') {
      // glassy: a thin arc along the lower right and a few small dots
      const ex = (X - cx) / rx, ey = (Y - cy) / ry, rr = hyp(ex, ey), a = Math.atan2(ey, ex);
      if (rr > 0.74 && rr < 0.84 && a < -0.15 && a > -1.25) return true;
      return hyp(X - (cx - rx * 0.05), Y - (cy + ry * 0.68)) < 0.03 || hyp(X - (cx + rx * 0.56), Y - (cy + ry * 0.22)) < 0.035;
    }
    return false;
  }

  // ---- inside the opening: sclera, iris, pupil, highlights
  function interior(X, Y, up, lo) {
    const rx = st.rx * Math.sqrt(1 - Math.min(0.8, (EGX / 0.95) ** 2));   // the iris flattens as it turns away
    const ry = IRY;
    const cx = EGX, cy = gyR + 0.05;
    const ux = (X - cx) / rx, uy = (Y - cy) / ry, r = hyp(ux, uy);
    const underLid = sstep(0, 0.28, up - Y);           // 0 right under the upper lid → 1 further down

    if (st.tears === 'water' && Y < lo + 0.07) {        // tears pooling on the lower lid
      const wob = 0.5 + 0.5 * Math.sin(X * 18 + T * 4);
      set(mix3(POOL, WHITE, wob * 0.5, tmp), 0.85 + 0.15 * wob);
      return;
    }
    if (highlight(X, Y, rx, ry)) { set(WHITE, 1); return; }

    if (r < 1) {
      if (pupilHit(ux, uy, r)) {
        if (st.pupil === 'star' || st.pupil === 'heart') { set(st.PCOL, 0.95); return; }
        set(st.PCOL, 0.1 + 0.08 * underLid);
        return;
      }
      const shaped = st.pupil === 'star' || st.pupil === 'heart';
      if (shaped && pupilHit(ux, uy, r, PUP * 1.17)) { set(st.RING, 0.14); return; }   // a dark rim so a bright shape reads
      if (st.pupil === 'ring' && r < 0.2 * PUP) { set(mix3(st.BOT, WHITE, 0.5, tmp2), 0.9 + 0.1 * Math.sin(T * 3)); return; }   // a glowing core
      const t = clamp01(0.5 - uy * 0.62);
      const col = mix3(st.TOP, st.BOT, t * (0.85 + 0.15 * t), tmp);   // ≈ t^1.15
      let bright = 1;
      if (st.pat === 'rays') { const q = Math.sin(Math.atan2(uy, ux) * 11 + r * 3); bright *= 0.8 + 0.2 * q * q; }
      else if (st.pat === 'rings') bright *= 0.75 + 0.25 * Math.abs(Math.sin(r * 16 - T * 0.8));
      else if (st.pat === 'hollow') {
        bright *= 0.55;
        if ((r * 7 + 0.2) % 1 < 0.14) bright = 1.1;
      } else if (st.pat === 'shards') {   // crystal facets: wedges of different brightness in two tiers, with bright seams
        const tier = r < 0.58 ? 0 : 1, n = tier ? 9 : 7;
        const u = (Math.atan2(uy, ux) / (Math.PI * 2) + 0.5) * n + tier * 0.5 + r * 0.8;
        bright *= 0.45 + 0.7 * hash(Math.floor(u) % n, tier, 3);
        if (u - Math.floor(u) < 0.07 || Math.abs(r - 0.58) < 0.025) bright = 1.15;
      } else if (st.pat === 'nebula') {   // swirling gas and twinkling stars
        const sw = Math.sin(Math.atan2(uy, ux) * 2 + r * 7 - T * 0.25);
        mix3(col, st.BOT, 0.3 * (0.5 + 0.5 * sw), col);
        bright *= 0.78 + 0.22 * sw;
        const gx = Math.floor(ux * 4 + 8), gy = Math.floor(uy * 4 + 8), h = hash(gx, gy, 9);
        if (h > 0.6) {
          const fx = ux * 4 + 8 - gx - 0.2 - 0.6 * hash(gx, gy, 4), fy = uy * 4 + 8 - gy - 0.2 - 0.6 * hash(gx, gy, 5);
          if (hyp(fx, fy) < 0.1 + 0.12 * (0.5 + 0.5 * Math.sin(T * 2.6 + h * 40))) { set(mix3(st.BOT, WHITE, 0.75, tmp2), 1); return; }
        }
      } else if (st.pat === 'sigil') {
        bright *= 0.7;
        const seg = ((((Math.atan2(uy, ux) - T * 0.7) / (Math.PI * 2)) * 6) % 1 + 1) % 1;
        if ((r > 0.62 && r < 0.7) || (r > 0.36 && r < 0.4)) { set(mix3(st.BOT, WHITE, 0.55, tmp2), 1); return; }
        if (r > 0.42 && r < 0.6 && seg < 0.1) { set(mix3(st.BOT, WHITE, 0.35, tmp2), 0.95); return; }
      }
      const dc = (r - 0.52) / 0.06;
      if (dc < 4 && dc > -4) bright *= 1 + 0.22 * Math.exp(-dc * dc);                 // collarette
      const dq = uy + 0.62;
      if (r < 0.92 && dq < 0.6 && dq > -0.6) mix3(col, mix3(st.BOT, WHITE, 0.4, tmp2), Math.exp(-dq * dq / 0.05) * 0.6, col);   // bright crescent at the bottom
      if (r > 0.86) mix3(col, st.RING, sstep(0.86, 1, r) * 0.9, col);              // dark limbal ring
      bright *= 0.28 + 0.72 * underLid;                                            // the upper lid's shadow
      set(col, clamp01((0.25 + 0.75 * Math.max(col[0], col[1], col[2])) * bright));
      return;
    }
    // sclera: white, a soft shadow under the upper lid, darker toward the corners, pink at the inner corner
    const col = mix3(mix3(LID_SHADE, st.SCL, 0.3, tmp2), st.SCL, underLid, tmp);
    if (X < -0.8) mix3(col, CARUNCLE, sstep(-0.8, -0.95, X) * 0.8, col);
    const corner = sstep(0.55, 1, Math.abs(X));
    set(col, (0.36 + 0.6 * underLid) * (1 - 0.3 * corner) * (0.85 + 0.15 * sstep(0, 0.08, Y - lo)));
  }

  // ---- the eye: lines first, then the opening
  function eye(X, Y) {
    if (X < -1.1 || X > 1.2 + st.wing || Y < -0.8 || Y > 1.3) return false;
    const inside = X > -1 && X < 1;
    const i = ti(X);
    const up = UP[i], lo = LO[i], th = TH[i];
    if (inside) {
      if (Y >= up - LW * 0.3 && Y < up + th) { line(); return true; }                         // upper lash line
      if (st.LINER && X > -0.55 && Y >= up + th && Y < up + th + 0.035 + 0.05 * sstep(-0.3, 1, X)) {
        set(st.LINER, 0.7); return true;                                                      // coloured liner
      }
      const lw = LW * 0.8 * (0.6 + 0.6 * sstep(-0.35, 1, X));
      if (X > -0.35 && Y <= lo + LW * 0.2 && Y > lo - lw) { line(); return true; }            // lower lash line
      if (st.LOWL && X > 0.15 && Y <= lo - lw && Y > lo - lw - 0.055 * sstep(0.15, 1, X)) { set(st.LOWL, 0.7); return true; }
      if (o > 0.25 && X > -0.6 && X < 0.85) {                                                 // crease
        const cy = UP0[i] + 0.16 + (up - UP0[i]) * 0.35;
        if (Y > cy && Y < cy + LW * 0.75) { if (st.LINE) set(st.LINE, 0.28, DASH_I); else set(BLACK, 0); return true; }
      }
    }
    if (segHit(X, Y, WING, 0, 0)) { line(); return true; }
    if (st.LINER && segHit(X, Y, WING, 0, 0.04)) { set(st.LINER, 0.7); return true; }
    const open = inside && Y < up && Y > lo;
    // lashes point up and out from the lid lines, so inside the opening they can only be hit while the eye closes
    if (!open || o < 0.36) for (let k = 0; k < nSeg; k++) if (segHit(X, Y, SEG, k * 6, 0)) { line(); return true; }
    if (open) { interior(X, Y, up, lo); return true; }
    return false;
  }

  // ---- hair (in hair space: it sits in front of the face, so it shifts a little more as the head moves)
  function hair(X, Y) {
    if (Y < HAIR_LO && Y <= hairlineLow(X)) return false;   // most cells: below every strand and the hairline
    for (let i = 0; i < STR.length; i++) {
      const s = STR[i];
      if (Y > HAIR_TOP || Y < s.y1) continue;
      const dY = HAIR_TOP - Y;
      if (Math.abs(X - s.x0 - s.a * dY) > s.w + s.amp + 0.02) continue;
      const t = dY / s.len;
      const ph = t * 3 + s.ph + (reduce ? 0 : T * 0.6);
      const xc = s.x0 + s.a * dY + s.amp * Math.sin(ph) * t;
      const w = s.w * PROFILES[s.tip][(t * 255) | 0] + 0.006;
      const u = (X - xc) / w, au = Math.abs(u);
      if (au >= 1) continue;
      if (w > 2.2 * LWX && au > 1 - LWX / w) { set(BLACK, 0); return true; }       // dark outline between clumps
      const sb = shine(X, Y);                                                      // the shine band
      const col = mix3(st.HAIR, st.HDARK, clamp01(sstep(0.2, 1, au) * 0.7 + t * 0.25 + s.tone), tmp);
      mix3(col, st.HSHINE, sb * 0.85 * (1 - au * 0.6), col);
      const sl = s.a + s.amp * (3 * t * Math.cos(ph) + Math.sin(ph)) / s.len;
      set(col, 0.45 + 0.22 * (1 - au) + 0.35 * sb, sb > 0.45 ? -1 : sl > 0.2 ? BSLASH_I : sl < -0.2 ? SLASH_I : BAR_I);
      return true;
    }
    if (Y > hairline(X)) {                         // the hair mass above the forehead
      const sb = shine(X, Y) * 0.7;
      const col = mix3(st.HAIR, st.HDARK, 0.55, tmp);
      mix3(col, st.HSHINE, sb * 0.7, col);
      set(col, 0.32 + 0.35 * sb, sb > 0.45 ? -1 : X < -0.6 ? SLASH_I : X > 0.6 ? BSLASH_I : BAR_I);
      return true;
    }
    return false;
  }

  // ---- the rest of the face (the other eye, nose, mouth, jaw), seen at the edges and up close
  const LIP = rgb('#8a3036');
  const NOSE_SEG = new Float32Array([0.04, NOSE_Y + 0.14, 0.17, NOSE_Y - 0.03, 0.02, 0.012]);
  function nose(dx, Y) {
    if (Math.abs(dx) > 0.3 || Math.abs(Y - NOSE_Y) > 0.25) return false;
    NOSE_SEG[4] = Math.max(0.035, LW * 0.6); NOSE_SEG[5] = Math.max(0.02, LW * 0.4);
    if (!segHit(dx, Y, NOSE_SEG, 0, 0)) return false;
    set(mix3(st.SKIN, LIP, 0.6, tmp2), 0.42);
    return true;
  }
  function mouth(dx, Y) {
    if (Math.abs(Y - MOUTH_Y) > 0.4 || Math.abs(dx) > 0.75) return false;
    const m = st.mouth, half = m === 'grin' ? 0.6 : m === 'cat' ? 0.34 : 0.42;
    const u = dx / half;
    if (Math.abs(u) > 1) return false;
    let yc;
    if (m === 'cat') yc = MOUTH_Y + 0.07 * (1 - Math.abs(Math.sin(u * Math.PI)));       // :3
    else {
      const k = m === 'grin' ? 0.2 : m === 'smile' ? 0.1 : m === 'frown' ? -0.09 : 0.025;
      yc = MOUTH_Y + k * (u * u - 0.3) + (m === 'frown' ? 0.012 * Math.sin(u * 9 + T * 7) : 0);   // a trembling frown
    }
    if (Math.abs(Y - yc) > Math.max(0.035, LW * 0.75) * (1 - 0.6 * u * u * u * u)) return false;
    set(LIP, 0.5);
    return true;
  }
  // outside the face: the neck in the jaw's shadow, long hair behind the head, then darkness
  function backdrop(dx, Y, c, r) {
    const ax = Math.abs(dx);
    const nw = 1.05 + 0.12 * sstep(CHIN, CHIN - 2, Y);
    if (Y < CHIN + 0.6 && ax < nw && Y > -8) {
      const L = 0.5 * (0.5 + 0.5 * sstep(CHIN - 0.1, CHIN - 1.1, Y)) * (0.75 + 0.25 * (1 - ax / nw)) * (0.95 + 0.05 * NOISE[r * cols + c]);
      set(st.SKIN, L, SKIN_I[Math.max(0, Math.min(4, Math.floor((L - 0.2) * 12)))]);
      return;
    }
    if (ax < 5.6 && Y > -5.6 + 0.5 * Math.sin(dx * 1.3)) {
      const s = 0.5 + 0.5 * Math.sin(dx * 11 + Math.sin(Y * 1.7 + dx) * 0.9);
      set(mix3(st.HAIR, st.HDARK, 0.5 + 0.35 * (1 - s), tmp2), 0.2 + 0.16 * s, BAR_I);
      return;
    }
    set(BLACK, 0);
  }

  // ---- skin, makeup and marks around the eye
  const TEARS = [0.12, 0, 0.95, 0.66, 0.45, 0.6];   // water tears: x under the lid, phase, length of the wet trail
  const STRIPES = [[0.02, 0.3, -2.4, 0.095, 0.05], [0.42, 0.56, -1.6, 0.05, 0.03]];   // x top, x bottom, y bottom, width, bend
  // How the face is modelled around the eye and down the midface (a light factor; X is mirrored, so the nose is at XC).
  // A cute round face is soft and full: a puffy band right under the lower lashes (aegyo-sal, 卧蚕) and a round, lit
  // apple cheek between the eye and the nose, no lines. A sharp, mature face keeps the midface flat and a little in shade,
  // and moves the light out onto a high cheekbone with a hollow under it. No lines run down from the inner corner, as
  // they would read as the side of the nose.
  const bell = (x, c, w) => { const u = (x - c) / w; return u > -3 && u < 3 ? Math.exp(-u * u) : 0; };
  function segDist(X, Y, ax, ay, bx, by) {   // distance to a segment; SEG_T says where along it
    const dx = bx - ax, dy = by - ay, t = clamp01(((X - ax) * dx + (Y - ay) * dy) / (dx * dx + dy * dy));
    SEG_T = t;
    return hyp(X - ax - dx * t, Y - ay - dy * t);
  }
  function underEye(X, Y, lo0, up) {
    if (X < -1.8 || X > 2.4 || Y > up + 0.9 || Y < -2.4) return 1;
    let k = 1;
    if (st.face === 'sharp') {
      if (X > -1.3 && X < 0.3 && Y > up + 0.2) k *= 1 - 0.14 * bell(Y, up + 0.5, 0.22) * (1 - sstep(-0.6, 0.3, X)) * sstep(-1.3, -1, X);   // deep-set at the brow
      const m = ((X + 0.55) / 0.95) ** 2 + ((Y + 1.05) / 0.6) ** 2;              // flat midface, a little in shade
      if (m < 1) k *= 1 - 0.13 * (1 - m) * (1 - m) * sstep(lo0 - 0.05, lo0 - 0.3, Y);
      const ridge = segDist(X, Y, 0.35, -0.8, 1.9, -0.6);                         // high cheekbone: lit
      if (ridge < 0.4) k *= 1 + 0.34 * (1 - sstep(0.04, 0.4, ridge)) * sstep(0, 0.25, SEG_T);
      const cb = segDist(X, Y, 2.0, -1.05, 0.85, -1.85);                           // hollow under the cheekbone
      if (cb < 0.45) k *= 1 - 0.3 * (1 - sstep(0.05, 0.42, cb)) * sstep(0, 0.25, SEG_T);
    } else {
      const d = lo0 - Y;   // depth below the lower lid line
      if (X > -0.85 && X < 0.95 && d > 0 && d < 0.32) {
        const across = sstep(-0.85, -0.45, X) * (1 - sstep(0.6, 0.95, X));
        k *= 1 + across * (0.17 * bell(d, 0.1, 0.055) - 0.13 * bell(d, 0.2, 0.03));
      }
      const e = ((X + 0.3) / 0.85) ** 2 + ((Y + 1.0) / 0.55) ** 2;               // apple cheek
      if (e < 1) k *= 1 + 0.22 * (1 - e) * (1 - e);
      const cbn = segDist(X, Y, 0.55, -0.85, 1.9, -0.72);                         // a soft, rounder cheekbone
      if (cbn < 0.45) k *= 1 + 0.18 * (1 - sstep(0.05, 0.45, cbn)) * sstep(0, 0.3, SEG_T);
    }
    return k;
  }
  // On phones the face below the eye falls into shadow, so the eye stands out from the empty lower half, shaped by
  // the face: a round face stays lit over the full cheek and darkens around it; a sharp face darkens from the line under
  // the cheekbone, high at the outside and slanting down toward the nose.
  function lowerShade(X, Y) {
    if (Y > -0.3) return 1;
    if (st.face === 'sharp') {
      const below = ((-0.5 + (X - 2.2) * 0.266) - Y) / 1.035;   // distance under the line (2.2, -0.5)–(-1.75, -1.55)
      return 1 - 0.88 * sstep(0.05, 0.55, below);
    }
    const ex = X / 1.75, ey = (Y + 0.75) / 0.95;
    return 1 - 0.88 * sstep(0.9, 1.5, Math.sqrt(ex * ex + ey * ey));
  }
  function face(Xw, Y, c, r, xc, yc) {
    const dxF = Xw - XC, hw = faceHW(Y);
    if (Y < CHIN || Math.abs(dxF) > hw) { backdrop(dxF, Y, c, r); return; }
    const X = Xw < XC ? XL - Xw : Xw;   // makeup and marks are placed around the nearer eye (mirrored for the other one)
    const i = ti(X);
    const up = UP[i], lo = LO[i];
    const col = copy3(st.SKIN, tmp);
    // light from the upper left, the hair's shadow, darker toward the face's edge, a soft vignette on the screen
    let L = (0.56 + 0.05 * NOISE[r * cols + c]) * (0.82 + 0.3 * clamp01(0.5 - dxF * 0.1 + Y * 0.08));
    if (hairlineLow(Xw) - Y < 0.3) L *= 0.6 + 0.4 * sstep(0, 0.3, hairline(Xw) - Y);
    L *= 0.62 + 0.38 * sstep(0, 0.55, hw - Math.abs(dxF));
    // the nose: a shadow down the right side of the bridge
    if (dxF > 0.02 && dxF < 0.4 && Y < -0.4 && Y > NOSE_Y - 0.15) L *= 1 - 0.2 * sstep(-0.4, NOSE_Y + 0.15, Y) * (1 - sstep(0.12, 0.4, dxF));
    L *= underEye(X, Y, LO0[i], up);
    if (W <= 760) SHADE = lowerShade(X, Y);
    const vx = xc / W * 2 - 1, vy = yc / H * 2 - 1;
    L *= 1 - 0.35 * sstep(0.4, 1.3, vx * vx * 0.7 + vy * vy);
    if (nose(dxF, Y) || mouth(dxF, Y)) return;
    let makeup = 0;

    // eyeshadow on the lid, strongest at the lash line and toward the outer corner
    if (st.SH0 && X > -1.45 && X < 1.7 && Y > up - 0.02 && Y < up + 0.65) {
      const h = Y - up;
      const amt = (1 - sstep(0, 0.55, h)) * (0.45 + 0.55 * sstep(-1.1, 1.1, X)) * sstep(-1.4, -0.8, X) * (1 - sstep(1.25, 1.65, X));
      if (amt > 0.01) {
        mix3(col, mix3(st.SH0, st.SH1, sstep(0, 0.42, h), tmp2), Math.min(1, amt * 1.4), col);
        L += (0.6 - L) * amt;
        makeup = amt;
        if (st.glitter && amt > 0.25 && hash(c, r, Math.floor(T * 5)) > 0.965) { set(WHITE, 1, STAR_I); return; }
      }
    }
    // smoky shadow under the outer lower lid
    if (st.SH0 && st.lowShadow && Y < lo && X > -0.2 && X < 1.3) {
      const amt = (1 - sstep(0, 0.16, lo - Y)) * sstep(-0.2, 0.8, X) * 0.8;
      if (amt > 0.01) { mix3(col, st.SH0, amt, col); L += (0.45 - L) * amt; makeup = Math.max(makeup, amt); }
    }
    // tear marks: crisp painted stripes from under the eye down the cheek
    if (st.tears === 'stripe') {
      for (let k = 0; k < STRIPES.length; k++) {
        const S = STRIPES[k], x0 = S[0], x1 = S[1], y1 = S[2], w0 = S[3], bend = S[4];
        const yt = Math.max(LO0[ti(x0)], LO[ti(x0)]) + 0.03;   // tucked under the lid edge (it rises as the eye closes)
        if (Y > yt || Y < y1) continue;
        const t = (yt - Y) / (yt - y1);
        const d = Math.abs(X - (x0 + (x1 - x0) * t + bend * Math.sin(t * Math.PI)));
        const w = w0 * Math.pow(1 - t, 0.6);
        if (d < w) { const edge = w > 1.6 * LWX && d > w - LWX * 0.8; set(edge ? STRIPE_EDGE : STRIPE, edge ? 0.6 : 0.85); return; }
      }
    }
    // water tears running down from the lower lid
    // A wet trail that stays on the cheek (skin seen through cool water, a glint down its lit edge), and a drop that
    // slides down it, swells, and drips off the end.
    if (st.tears === 'water') {
      for (let k = 0; k < 2; k++) {
        const xs = TEARS[k * 3], ph = TEARS[k * 3 + 1], len = TEARS[k * 3 + 2];
        const it = ti(xs), depth = LO0[it] - 0.02 - Y;   // measured from the open lid, so the trail stays put on the cheek
        if (depth < Math.min(0, LO0[it] - LO[it]) || depth > len + 0.3) continue;   // but reaches up to the lid as it closes
        const dc = Math.max(0, depth);
        const dx = X - xs - 0.06 * dc * dc - 0.012 * Math.sin(dc * 7 + xs * 5);   // bends out over the cheek
        const fall = ((T * 0.2 + ph) % 1) * (len + 0.25), dy = depth - fall;
        const rd = Math.max(0.022 + 0.008 * Math.min(1, fall / len), LWX * 0.75);   // a small bead, a little wider than the trail
        const half = dy >= 0 ? rd * Math.sqrt(Math.max(0, 1 - (dy / (rd * 1.1)) ** 2)) : rd * Math.max(0, 1 + dy / (rd * 2)) ** 1.5;
        if (Math.abs(dx) < half) {   // the drop: pointed on top, round below, brightest at the top
          set(dy < 0 ? mix3(TEAR_DROP, WHITE, 0.6, col) : TEAR_DROP, 1); return;
        }
        if (depth > len) continue;
        const w = Math.max(LWX * 0.7, (0.026 + 0.014 * dc / len) * (1 - 0.6 * sstep(len * 0.75, len, depth)));
        if (Math.abs(dx) < w) {
          if (dx < -w + Math.max(LWX * 0.9, w * 0.35)) { set(mix3(TEAR_DROP, WHITE, 0.45, col), 0.95); return; }   // glint
          mix3(col, TEAR, 0.45, col); L = L * 1.1 + 0.1;
        } else if (dx > 0 && dx < w + LWX) L *= 0.8;   // the water's shadow on the far side
      }
    }
    // a beauty mark under the outer corner of the main eye
    if (st.mole && Xw >= XC && hyp(X - 0.72, Y - LO0[ti(0.72)] + 0.36) < Math.max(0.03, LWX * 0.6)) { set(BLACK, 0); return; }
    // blush: slanted strokes on the cheek
    if (st.blush) {
      const e = ((X - 0.6) / 0.52) ** 2 + ((Y + 0.78) / 0.16) ** 2;
      if (e < 1 && c % 3 === 0) { set(BLUSH, 0.75, SLASH_I); return; }
    }
    // dark circles: vertical hatching under the eye
    if (st.circles && Y < LO0[i] - 0.06 && Y > LO0[i] - 0.26 && X > -0.8 && X < 0.8 && c % 2 === 0) {
      set(CIRCLES, 0.5, BAR_I); return;
    }
    // bare skin
    if (makeup > 0.3) set(col, L);
    else set(col, L, SKIN_I[Math.max(0, Math.min(4, Math.floor((L - 0.28) * 12)))]);   // dense glyphs, so it reads as a surface
  }

  // ---------------------------------------------------------------- sparkles: a star with arms that grow and shrink
  const SPARKS = [[1.55, 0.72], [-1.3, 0.8], [1.35, -0.62], [-1.45, -0.42], [0.3, 1.0], [-0.55, -0.95]];
  // painted into a per-cell map each frame (a few cells), so the shading loop only does one lookup
  const SPK_AT = new Int32Array(SPARKS.length * 7);
  function markSpark(c, r, g) {
    if (c < 0 || c >= cols || r < 0 || r >= rows) return;
    const i = r * cols + c;
    SPK[i] = g; SPK_AT[nSpk++] = i;
  }
  function buildSparks(cr, sr) {
    for (let k = 0; k < nSpk; k++) SPK[SPK_AT[k]] = 255;
    nSpk = 0;
    if (!st.sparkles) return;
    for (let i = SPARKS.length - 1; i >= 0; i--) {   // the first spark wins where two overlap
      const X = SPARKS[i][0], Y = SPARKS[i][1];
      const X0 = X * cr - Y * sr, Y0 = X * sr + Y * cr;
      const s = 0.5 + 0.5 * Math.sin(T * 2.1 + i * 1.9);
      const arm = s < 0.25 ? -1 : s > 0.75 ? 2 : s > 0.5 ? 1 : 0;
      if (arm < 0) continue;
      const cc = Math.floor((AX + (X0 + hx - FX) * EZ) / cw), rc = Math.floor((AY - (Y0 + hy - FY) * EZ) / ch);
      for (let d = 1; d <= arm; d++) { markSpark(cc, rc - d, BAR_I); markSpark(cc, rc + d, BAR_I); }
      for (let d = 1; d <= arm * 2; d++) { markSpark(cc - d, rc, DASH_I); markSpark(cc + d, rc, DASH_I); }
      markSpark(cc, rc, STAR_I);
    }
  }

  // ---------------------------------------------------------------- renderers
  let glLost = false, uGlowOn = null, prog = null, tCol = null, tGly = null, tAtlas = null, uGrid = null, uCell = null, uH = null, uN = null;
  function glInit() {
    const VS = 'attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }';
    const FS = `
      #ifdef GL_FRAGMENT_PRECISION_HIGH
      precision highp float;
      #else
      precision mediump float;
      #endif
      uniform sampler2D uCol, uGly, uAtlas, uGlow;
      uniform vec2 uGrid, uCell;
      uniform float uH, uN, uGlowOn;
      void main() {
        vec2 p = vec2(gl_FragCoord.x, uH - gl_FragCoord.y);
        vec2 cell = floor(p / uCell);
        vec2 uv = (cell + 0.5) / uGrid;
        // the glow behind the glyphs (GPU shading only; otherwise it is a separate blurred canvas)
        vec4 g = uGlowOn > 0.5 ? texture2D(uGlow, p / uCell / uGrid) * 0.3 : vec4(0.0);
        float gi = floor(texture2D(uGly, uv).a * 255.0 + 0.5);
        if (gi > 254.0) { if (uGlowOn < 0.5) discard; gl_FragColor = g; return; }
        vec2 f = p - cell * uCell;
        float a = texture2D(uAtlas, vec2((gi * uCell.x + f.x) / (uN * uCell.x), f.y / uCell.y)).a;
        vec4 c = texture2D(uCol, uv);
        float k = a * c.a;
        gl_FragColor = vec4(c.rgb * k, k) + (1.0 - k) * g;
      }`;
    const sh = (type, src) => { const o = gl.createShader(type); gl.shaderSource(o, src); gl.compileShader(o); return o; };
    prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
    gl.bindAttribLocation(prog, 0, 'p');
    gl.linkProgram(prog);
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const tex = (unit, name) => {
      const t = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.uniform1i(gl.getUniformLocation(prog, name), unit);
      return t;
    };
    tCol = tex(0, 'uCol'); tGly = tex(1, 'uGly'); tAtlas = tex(2, 'uAtlas');
    gl.uniform1i(gl.getUniformLocation(prog, 'uGlow'), 3);
    uGlowOn = gl.getUniformLocation(prog, 'uGlowOn');
    uGrid = gl.getUniformLocation(prog, 'uGrid'); uCell = gl.getUniformLocation(prog, 'uCell');
    uH = gl.getUniformLocation(prog, 'uH'); uN = gl.getUniformLocation(prog, 'uN');
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.clearColor(0, 0, 0, 0);
  }
  function glResize() {
    gl.useProgram(prog);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tCol);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tGly);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.ALPHA, cols, rows, 0, gl.ALPHA, gl.UNSIGNED_BYTE, null);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, tAtlas);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas);
    gl.uniform2f(uGrid, cols, rows);
    gl.uniform2f(uCell, cwD, chD);
    gl.uniform1f(uH, cv.height);
    gl.uniform1f(uN, ATLAS.length);
    if (gpu) gpuResize();
  }
  function glDraw() {
    gl.useProgram(prog);
    gl.viewport(0, 0, cv.width, cv.height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, tAtlas);
    if (gpu) {   // the cells were shaded on the GPU: read its render targets
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, gpu.col.t);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, gpu.gly.t);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, gpu.g0.t);
      gl.uniform1f(uGlowOn, 1);
    } else {
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tCol);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, cols, rows, gl.RGBA, gl.UNSIGNED_BYTE, COL);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tGly);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, cols, rows, gl.ALPHA, gl.UNSIGNED_BYTE, GLY);
      gl.uniform1f(uGlowOn, 0);
    }
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  // fallback (no GPU): copy each cell's glyph pixels, tinted, straight into one image. One putImageData per frame is far
  // cheaper than a drawImage per cell on the slow phones that end up here.
  function draw2d() {
    const Wd = cv.width, Hd = cv.height, n = cwD * chD;
    for (let r = 0; r < rows; r++) {
      const y0 = r * chD, h = Math.min(chD, Hd - y0);
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c, x0 = c * cwD, w = Math.min(cwD, Wd - x0), gi = GLY[i];
        let o = y0 * Wd + x0;
        if (gi === 255) {
          for (let y = 0; y < h; y++, o += Wd) fb32.fill(0, o, o + w);
          continue;
        }
        const p = i * 4, rgb = (COL[p + 2] << 16) | (COL[p + 1] << 8) | COL[p], al = COL[p + 3];
        let k = gi * n;
        for (let y = 0; y < h; y++, o += Wd, k += cwD) {
          for (let x = 0; x < w; x++) {
            const a = (GLYA[k + x] * al + 255) >> 8;   // ≈ coverage × alpha / 255
            fb32[o + x] = a ? (a << 24) | rgb : 0;     // RGBA bytes, little-endian
          }
        }
      }
    }
    g.putImageData(fbImg, 0, 0);
  }

  // ---------------------------------------------------------------- GPU shading
  // The same shading as above (pupilHit … face and the cell loop), written in GLSL so the graphics chip shades every
  // cell at once into two cell-sized textures (colour + alpha, glyph). The glow is blurred there too. Used when the GPU
  // has full-precision floats and enough uniforms; otherwise the JavaScript above does the work.
  // Keep the two in step: a change to the look goes in both.
  const MAXSEG = 20, MAXSTR = 12;
  const PUPILS = ['oval', 'slit', 'dot', 'diamond', 'star', 'heart', 'ring'], HLS = ['none', 'blob', 'heart', 'small', 'teary', 'glass'];
  const PATS = ['', 'rays', 'rings', 'hollow', 'sigil', 'shards', 'nebula'], TEAR_KINDS = [null, 'stripe', 'water'];
  const MOUTHS = ['line', 'smile', 'grin', 'frown', 'cat'], FACES = ['round', 'sharp'];
  const f = (x) => (Number.isInteger(x) ? x.toFixed(1) : String(x));
  const v3 = (c) => `vec3(${f(c[0])}, ${f(c[1])}, ${f(c[2])})`;
  const pick = (name, list) => `float ${name}(float k) {\n${list.map((g, i) => `  if (k < ${f(i + 0.5)}) return ${f(g)};`).join('\n')}\n  return ${f(list[list.length - 1])};\n}`;
  const SHADE_FS = `
precision highp float;
uniform vec4 uF[11];
uniform vec4 uS[7];
uniform vec3 uC[14];
uniform float uRampF[12];
uniform vec4 uWing[2];
uniform vec4 uSegA[${MAXSEG}];
uniform vec4 uSegW[${MAXSEG / 2}];
uniform vec4 uStrA[${MAXSTR}];
uniform vec4 uStrB[${MAXSTR}];
uniform vec4 uSpk[6];
uniform float uPass;
// per frame
#define T uF[0].x
#define O uF[0].y
#define SQUINT uF[0].z
#define SQUEEZE uF[0].w
#define OM uF[1].x
#define GX uF[1].y
#define GY uF[1].z
#define CONV uF[1].w
#define PUP uF[2].x
#define HLSH uF[2].y
#define IRY uF[2].z
#define LW uF[2].w
#define LWX uF[3].x
#define AX uF[3].y
#define AY uF[3].z
#define EZ uF[3].w
#define BULGE uF[4].x
#define R2 uF[4].y
#define FX uF[4].z
#define FY uF[4].w
#define HX uF[5].x
#define HY uF[5].y
#define CR uF[5].z
#define SR uF[5].w
#define HAIRSHIFT uF[6].x
#define HK uF[6].y
#define WW uF[6].z
#define HH uF[6].w
#define CW uF[7].x
#define CH uF[7].y
#define GLITCH uF[8].x
#define SEED uF[8].y
#define NSEG uF[8].z
#define NSTR uF[8].w
#define MOBILE uF[9].x
#define REDUCE uF[9].y
#define HAIRLO uF[9].z
#define GLITSEED uF[9].w
// per style
#define TILT uS[0].x
#define HUP uS[0].y
#define HLOW uS[0].z
#define PEAK uS[0].w
#define POW uS[1].x
#define PEAKL uS[1].y
#define POWL uS[1].z
#define RX uS[1].w
#define WINGLEN uS[2].x
#define PUPIL uS[2].y
#define HL uS[2].z
#define PAT uS[2].w
#define TEARS uS[3].x
#define MOUTH uS[3].y
#define FACE uS[3].z
#define STYLEIDX uS[3].w
#define HASLINE uS[4].x
#define LINEG uS[4].y
#define HASLINER uS[4].z
#define HASLOWL uS[4].w
#define HASSH uS[5].x
#define LOWSHADOW uS[5].y
#define GLITTER uS[5].z
#define BLUSHON uS[5].w
#define CIRCLESON uS[6].x
#define MAXI uS[6].y
#define MOLEON uS[6].z
#define C_SKIN uC[0]
#define C_HAIR uC[1]
#define C_HDARK uC[2]
#define C_HSHINE uC[3]
#define C_TOP uC[4]
#define C_BOT uC[5]
#define C_RING uC[6]
#define C_PCOL uC[7]
#define C_SCL uC[8]
#define C_LINE uC[9]
#define C_LINER uC[10]
#define C_LOWL uC[11]
#define C_SH0 uC[12]
#define C_SH1 uC[13]
const float PI = 3.14159265;
const float XL = ${f(XL)}, XC = ${f(XC)}, CHIN = ${f(CHIN)}, MOUTH_Y = ${f(MOUTH_Y)}, NOSE_Y = ${f(NOSE_Y)};
const float HAIR_TOP = ${f(HAIR_TOP)}, SHINE_Y = ${f(SHINE_Y)};
const float SLASH_I = ${f(SLASH_I)}, BSLASH_I = ${f(BSLASH_I)}, BAR_I = ${f(BAR_I)}, STAR_I = ${f(STAR_I)}, DASH_I = ${f(DASH_I)};
const vec3 WHITE = vec3(1.0), BLACK = vec3(0.0);
const vec3 LID_SHADE = ${v3(LID_SHADE)}, CARUNCLE = ${v3(CARUNCLE)}, POOL = ${v3(POOL)}, TEAR = ${v3(TEAR)}, TEAR_DROP = ${v3(TEAR_DROP)};
const vec3 BLUSH = ${v3(BLUSH)}, CIRCLES = ${v3(CIRCLES)}, STRIPE = ${v3(STRIPE)}, STRIPE_EDGE = ${v3(STRIPE_EDGE)};
const vec3 SPARK = ${v3(SPARK)}, LIP = ${v3(LIP)};
${pick('skinGlyph', SKIN_I)}
${pick('glitchGlyph', GLITCH_I)}

vec3 OC; float OL, OGL, OA, SHADE, EGX, HS, SEG_T;
void set(vec3 c, float l) { OC = c; OL = l; OGL = -1.0; OA = -1.0; }
void setg(vec3 c, float l, float g) { OC = c; OL = l; OGL = g; OA = -1.0; }
void line() { if (HASLINE > 0.5) setg(C_LINE, 0.5, LINEG); else set(BLACK, 0.0); }
float sstep(float a, float b, float x) { float t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
float sq(float x) { return x * x; }
float hash3(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float rampAt(float j) {
  for (int i = 0; i < 12; i++) if (float(i) == j) return uRampF[i];
  return uRampF[0];
}
float bump(float x, float p, float pw) {
  float u = x < p ? (x - p) / (1.0 + p) : (x - p) / (1.0 - p);
  float k = 1.0 - u * u;
  return k > 0.0 ? pow(k, pw) : 0.0;
}
// the lid lines at x (the JavaScript keeps these in tables over -2 … 2.2)
void lids(float x, out float up, out float lo, out float up0, out float lo0, out float th) {
  x = clamp(x, -2.0, 2.2);
  float b = -0.02 + (TILT + 0.02) * (x + 1.0) / 2.0;
  float bu = bump(x, PEAK, POW), bl = bump(x, PEAKL, POWL);
  up0 = b + HUP * bu; lo0 = b - HLOW * bl;
  float upO = b + HUP * bu * OM + GY * 0.35 * bu;
  float loO = lo0 + GY * 0.12 * bl + SQUINT * 0.1 * bl;
  float cl = b - HLOW * (0.3 + 0.08 * SQUEEZE) * bl;
  lo = loO + (cl - loO) * (1.0 - O);
  up = lo + (upO - lo) * O;
  th = max(LW * 1.5, 0.06 + 0.1 * sstep(-0.7, 1.0, x)) + SQUEEZE * 0.02;
}
bool segHit(float X, float Y, vec4 s, float w0, float w1, float pad) {
  vec2 d = s.zw - s.xy, q = vec2(X, Y) - s.xy;
  float t = clamp(dot(q, d) / max(dot(d, d), 1e-12), 0.0, 1.0);
  SEG_T = t;
  vec2 e = q - d * t;
  float w = w0 + (w1 - w0) * t + pad;
  return dot(e, e) < w * w;
}
float segDist(float X, float Y, vec2 a, vec2 b) {
  vec2 d = b - a, q = vec2(X, Y) - a;
  float t = clamp(dot(q, d) / dot(d, d), 0.0, 1.0);
  SEG_T = t;
  return length(q - d * t);
}

bool pupilHit(float ux, float uy, float r, float p) {
  if (PUPIL == 6.0) return r > 0.2 * p && r < 0.33 * p;
  if (PUPIL == 1.0) { float k = 1.0 - sq(uy / (0.86 * p)); return k > 0.0 && abs(ux) < 0.13 * p * sqrt(k); }
  if (PUPIL == 2.0) return r < 0.15 * p;
  if (PUPIL == 3.0) return abs(ux) + abs(uy) * 0.75 < 0.25 * p;
  if (PUPIL == 4.0) { float q = 0.5 + 0.5 * cos(5.0 * (atan(uy, ux) - PI / 2.0)); return r < 0.14 * p + 0.2 * p * q * q * q; }
  if (PUPIL == 5.0) {
    float hx = ux / (0.4 * p), hy = (uy + 0.06) / (0.4 * p), q = hx * hx + hy * hy - 1.0;
    return q * q * q - hx * hx * hy * hy * hy < 0.0;
  }
  return sq(ux / (0.36 * p)) + sq(uy / (0.42 * p)) < 1.0;
}
bool highlight(float X, float Y, float rx, float ry) {
  if (HL == 0.0) return false;
  float sh = HLSH;
  float cx = EGX * 0.75, cy = GY * 0.75 + 0.05;
  float ax = cx - rx * 0.36 * HS, ay = cy + ry * 0.42;
  float bx = cx + rx * 0.4 * HS, by = cy - ry * 0.46;
  if (HL == 2.0) {
    float hx = (X - ax) / (0.13 * sh), hy = (Y - ay + 0.01) / (0.13 * sh), q = hx * hx + hy * hy - 1.0;
    return q * q * q - hx * hx * hy * hy * hy < 0.0 || length(vec2(X - bx, Y - by)) < 0.05;
  }
  if (HL == 3.0) return length(vec2((X - ax) / 0.07, (Y - ay) / 0.08)) < sh || length(vec2(X - bx, Y - by)) < 0.035;
  if (HL == 4.0) {
    if (length(vec2((X - ax) / 0.16, (Y - ay) / 0.18)) < sh) return true;
    for (int i = 0; i < 4; i++) {
      float fi = float(i);
      float a = -PI * (0.2 + fi * 0.2) + sin(T * 2.3 + fi) * 0.06;
      if (length(vec2(X - cx - cos(a) * rx * 0.72, Y - cy - sin(a) * ry * 0.72)) < 0.035 + 0.012 * sin(T * 3.0 + fi * 2.0)) return true;
    }
    return false;
  }
  if (length(vec2((X - ax) / 0.12, (Y - ay) / 0.15)) < sh || length(vec2(X - bx, Y - by)) < 0.06) return true;
  if (HL == 5.0) {
    float ex = (X - cx) / rx, ey = (Y - cy) / ry, rr = length(vec2(ex, ey)), a = atan(ey, ex);
    if (rr > 0.74 && rr < 0.84 && a < -0.15 && a > -1.25) return true;
    return length(vec2(X - (cx - rx * 0.05), Y - (cy + ry * 0.68))) < 0.03 || length(vec2(X - (cx + rx * 0.56), Y - (cy + ry * 0.22))) < 0.035;
  }
  return false;
}
void interior(float X, float Y, float up, float lo) {
  float rx = RX * sqrt(1.0 - min(0.8, sq(EGX / 0.95)));
  float ry = IRY;
  float cx = EGX, cy = GY + 0.05;
  float ux = (X - cx) / rx, uy = (Y - cy) / ry, r = length(vec2(ux, uy));
  float underLid = sstep(0.0, 0.28, up - Y);
  if (TEARS == 2.0 && Y < lo + 0.07) {
    float wob = 0.5 + 0.5 * sin(X * 18.0 + T * 4.0);
    set(mix(POOL, WHITE, wob * 0.5), 0.85 + 0.15 * wob);
    return;
  }
  if (highlight(X, Y, rx, ry)) { set(WHITE, 1.0); return; }
  if (r < 1.0) {
    if (pupilHit(ux, uy, r, PUP)) {
      if (PUPIL == 4.0 || PUPIL == 5.0) set(C_PCOL, 0.95); else set(C_PCOL, 0.1 + 0.08 * underLid);
      return;
    }
    if ((PUPIL == 4.0 || PUPIL == 5.0) && pupilHit(ux, uy, r, PUP * 1.17)) { set(C_RING, 0.14); return; }
    if (PUPIL == 6.0 && r < 0.2 * PUP) { set(mix(C_BOT, WHITE, 0.5), 0.9 + 0.1 * sin(T * 3.0)); return; }
    float t = clamp(0.5 - uy * 0.62, 0.0, 1.0);
    vec3 col = mix(C_TOP, C_BOT, t * (0.85 + 0.15 * t));
    float bright = 1.0;
    if (PAT == 1.0) { float q = sin(atan(uy, ux) * 11.0 + r * 3.0); bright *= 0.8 + 0.2 * q * q; }
    else if (PAT == 2.0) bright *= 0.75 + 0.25 * abs(sin(r * 16.0 - T * 0.8));
    else if (PAT == 3.0) { bright *= 0.55; if (fract(r * 7.0 + 0.2) < 0.14) bright = 1.1; }
    else if (PAT == 5.0) {
      float tier = r < 0.58 ? 0.0 : 1.0, n = tier > 0.5 ? 9.0 : 7.0;
      float u = (atan(uy, ux) / (2.0 * PI) + 0.5) * n + tier * 0.5 + r * 0.8;
      bright *= 0.45 + 0.7 * hash3(vec3(mod(floor(u), n), tier, 3.0));
      if (fract(u) < 0.07 || abs(r - 0.58) < 0.025) bright = 1.15;
    }
    else if (PAT == 6.0) {
      float sw = sin(atan(uy, ux) * 2.0 + r * 7.0 - T * 0.25);
      col = mix(col, C_BOT, 0.3 * (0.5 + 0.5 * sw));
      bright *= 0.78 + 0.22 * sw;
      vec2 gp = vec2(ux, uy) * 4.0 + 8.0, gc = floor(gp);
      float h = hash3(vec3(gc, 9.0));
      if (h > 0.6) {
        vec2 f = gp - gc - 0.2 - 0.6 * vec2(hash3(vec3(gc, 4.0)), hash3(vec3(gc, 5.0)));
        if (length(f) < 0.1 + 0.12 * (0.5 + 0.5 * sin(T * 2.6 + h * 40.0))) { set(mix(C_BOT, WHITE, 0.75), 1.0); return; }
      }
    }
    else if (PAT == 4.0) {
      bright *= 0.7;
      float seg = fract((atan(uy, ux) - T * 0.7) / (2.0 * PI) * 6.0);
      if ((r > 0.62 && r < 0.7) || (r > 0.36 && r < 0.4)) { set(mix(C_BOT, WHITE, 0.55), 1.0); return; }
      if (r > 0.42 && r < 0.6 && seg < 0.1) { set(mix(C_BOT, WHITE, 0.35), 0.95); return; }
    }
    float dc = (r - 0.52) / 0.06;
    bright *= 1.0 + 0.22 * exp(-dc * dc);
    float dq = uy + 0.62;
    if (r < 0.92) col = mix(col, mix(C_BOT, WHITE, 0.4), exp(-dq * dq / 0.05) * 0.6);
    if (r > 0.86) col = mix(col, C_RING, sstep(0.86, 1.0, r) * 0.9);
    bright *= 0.28 + 0.72 * underLid;
    set(col, clamp((0.25 + 0.75 * max(col.r, max(col.g, col.b))) * bright, 0.0, 1.0));
    return;
  }
  vec3 col = mix(mix(LID_SHADE, C_SCL, 0.3), C_SCL, underLid);
  if (X < -0.8) col = mix(col, CARUNCLE, sstep(-0.8, -0.95, X) * 0.8);
  float corner = sstep(0.55, 1.0, abs(X));
  set(col, (0.36 + 0.6 * underLid) * (1.0 - 0.3 * corner) * (0.85 + 0.15 * sstep(0.0, 0.08, Y - lo)));
}
bool eye(float X, float Y) {
  if (X < -1.1 || X > 1.2 + WINGLEN || Y < -0.8 || Y > 1.3) return false;
  bool inside = X > -1.0 && X < 1.0;
  float up, lo, up0, lo0, th;
  lids(X, up, lo, up0, lo0, th);
  if (inside) {
    if (Y >= up - LW * 0.3 && Y < up + th) { line(); return true; }
    if (HASLINER > 0.5 && X > -0.55 && Y >= up + th && Y < up + th + 0.035 + 0.05 * sstep(-0.3, 1.0, X)) { set(C_LINER, 0.7); return true; }
    float lw = LW * 0.8 * (0.6 + 0.6 * sstep(-0.35, 1.0, X));
    if (X > -0.35 && Y <= lo + LW * 0.2 && Y > lo - lw) { line(); return true; }
    if (HASLOWL > 0.5 && X > 0.15 && Y <= lo - lw && Y > lo - lw - 0.055 * sstep(0.15, 1.0, X)) { set(C_LOWL, 0.7); return true; }
    if (O > 0.25 && X > -0.6 && X < 0.85) {
      float cy = up0 + 0.16 + (up - up0) * 0.35;
      if (Y > cy && Y < cy + LW * 0.75) { if (HASLINE > 0.5) setg(C_LINE, 0.28, DASH_I); else set(BLACK, 0.0); return true; }
    }
  }
  if (segHit(X, Y, uWing[0], uWing[1].x, uWing[1].y, 0.0)) { line(); return true; }
  if (HASLINER > 0.5 && segHit(X, Y, uWing[0], uWing[1].x, uWing[1].y, 0.04)) { set(C_LINER, 0.7); return true; }
  bool open = inside && Y < up && Y > lo;
  if (!open || O < 0.36) {
    for (int k = 0; k < ${MAXSEG}; k++) {
      if (float(k) >= NSEG) break;
      vec4 w = uSegW[k / 2];
      vec2 ww = k - (k / 2) * 2 == 0 ? w.xy : w.zw;
      if (segHit(X, Y, uSegA[k], ww.x, ww.y, 0.0)) { line(); return true; }
    }
  }
  if (open) { interior(X, Y, up, lo); return true; }
  return false;
}
float hairline(float X) { float u = (X - XC) / 4.0; return 2.55 - 0.9 * u * u + 0.05 * sin(X * 5.3 + STYLEIDX); }
float hairlineLow(float X) { float u = (X - XC) / 4.0; return 2.5 - 0.9 * u * u; }
float shine(float X, float Y) {
  float d = Y - SHINE_Y;
  if (abs(d) > 0.35) return 0.0;
  float e = (d - 0.05 * sin(X * 4.7)) / 0.06;
  return exp(-e * e);
}
bool hair(float X, float Y) {
  if (Y < HAIRLO && Y <= hairlineLow(X)) return false;
  for (int i = 0; i < ${MAXSTR}; i++) {
    if (float(i) >= NSTR) break;
    vec4 A = uStrA[i], B = uStrB[i];   // A: x0, tip y, length, slant; B: sway, half-width, phase, tone
    if (Y > HAIR_TOP || Y < A.y) continue;
    float dY = HAIR_TOP - Y;
    if (abs(X - A.x - A.w * dY) > B.y + B.x + 0.02) continue;
    float t = dY / A.z;
    float ph = t * 3.0 + B.z + (REDUCE > 0.5 ? 0.0 : T * 0.6);
    float xc = A.x + A.w * dY + B.x * sin(ph) * t;
    float tipK = floor(B.w / 4.0 + 0.5), tone = B.w - 4.0 * tipK, pr;   // B.w carries the tip shape (x4) and the tone
    if (tipK < 0.5) pr = pow(max(1.0 - t, 0.0), 0.7);
    else if (tipK < 1.5) pr = t <= 0.8 ? 1.0 - 0.06 * t : 0.952 * sqrt(max(0.0, 1.0 - sq((t - 0.8) / 0.2)));
    else pr = (1.0 - 0.12 * t) * (t < 0.97 ? 1.0 : max(0.0, 1.0 - (t - 0.97) / 0.03));
    float w = B.y * pr + 0.006;
    float au = abs((X - xc) / w);
    if (au >= 1.0) continue;
    if (w > 2.2 * LWX && au > 1.0 - LWX / w) { set(BLACK, 0.0); return true; }
    float sb = shine(X, Y);
    vec3 col = mix(C_HAIR, C_HDARK, clamp(sstep(0.2, 1.0, au) * 0.7 + t * 0.25 + tone, 0.0, 1.0));
    col = mix(col, C_HSHINE, sb * 0.85 * (1.0 - au * 0.6));
    float sl = A.w + B.x * (3.0 * t * cos(ph) + sin(ph)) / A.z;
    setg(col, 0.45 + 0.22 * (1.0 - au) + 0.35 * sb, sb > 0.45 ? -1.0 : sl > 0.2 ? BSLASH_I : sl < -0.2 ? SLASH_I : BAR_I);
    return true;
  }
  if (Y > hairline(X)) {
    float sb = shine(X, Y) * 0.7;
    setg(mix(mix(C_HAIR, C_HDARK, 0.55), C_HSHINE, sb * 0.7), 0.32 + 0.35 * sb, sb > 0.45 ? -1.0 : X < -0.6 ? SLASH_I : X > 0.6 ? BSLASH_I : BAR_I);
    return true;
  }
  return false;
}
float faceHW(float Y) {
  if (Y >= -0.7) return 3.7;
  float t = min(1.0, (-0.7 - Y) / (-0.7 - CHIN));
  return 0.3 + 3.4 * pow(max(1.0 - pow(t, 1.9), 0.0), 0.55);
}
bool nose(float dx, float Y) {
  if (abs(dx) > 0.3 || abs(Y - NOSE_Y) > 0.25) return false;
  if (!segHit(dx, Y, vec4(0.04, NOSE_Y + 0.14, 0.17, NOSE_Y - 0.03), max(0.035, LW * 0.6), max(0.02, LW * 0.4), 0.0)) return false;
  set(mix(C_SKIN, LIP, 0.6), 0.42);
  return true;
}
bool mouth(float dx, float Y) {
  if (abs(Y - MOUTH_Y) > 0.4 || abs(dx) > 0.75) return false;
  float u = dx / (MOUTH == 2.0 ? 0.6 : MOUTH == 4.0 ? 0.34 : 0.42);
  if (abs(u) > 1.0) return false;
  float yc;
  if (MOUTH == 4.0) yc = MOUTH_Y + 0.07 * (1.0 - abs(sin(u * PI)));
  else {
    float k = MOUTH == 2.0 ? 0.2 : MOUTH == 1.0 ? 0.1 : MOUTH == 3.0 ? -0.09 : 0.025;
    yc = MOUTH_Y + k * (u * u - 0.3) + (MOUTH == 3.0 ? 0.012 * sin(u * 9.0 + T * 7.0) : 0.0);
  }
  if (abs(Y - yc) > max(0.035, LW * 0.75) * (1.0 - 0.6 * u * u * u * u)) return false;
  set(LIP, 0.5);
  return true;
}
void backdrop(float dx, float Y, float noise) {
  float ax = abs(dx);
  float nw = 1.05 + 0.12 * sstep(CHIN, CHIN - 2.0, Y);
  if (Y < CHIN + 0.6 && ax < nw && Y > -8.0) {
    float L = 0.5 * (0.5 + 0.5 * sstep(CHIN - 0.1, CHIN - 1.1, Y)) * (0.75 + 0.25 * (1.0 - ax / nw)) * (0.95 + 0.05 * noise);
    setg(C_SKIN, L, skinGlyph(clamp(floor((L - 0.2) * 12.0), 0.0, 4.0)));
    return;
  }
  if (ax < 5.6 && Y > -5.6 + 0.5 * sin(dx * 1.3)) {
    float s = 0.5 + 0.5 * sin(dx * 11.0 + sin(Y * 1.7 + dx) * 0.9);
    setg(mix(C_HAIR, C_HDARK, 0.5 + 0.35 * (1.0 - s)), 0.2 + 0.16 * s, BAR_I);
    return;
  }
  set(BLACK, 0.0);
}
float bell(float x, float c, float w) { float u = (x - c) / w; return exp(-u * u); }
float underEye(float X, float Y, float lo0, float up) {
  if (X < -1.8 || X > 2.4 || Y > up + 0.9 || Y < -2.4) return 1.0;
  float k = 1.0;
  if (FACE == 1.0) {
    if (X > -1.3 && X < 0.3 && Y > up + 0.2) k *= 1.0 - 0.14 * bell(Y, up + 0.5, 0.22) * (1.0 - sstep(-0.6, 0.3, X)) * sstep(-1.3, -1.0, X);
    float m = sq((X + 0.55) / 0.95) + sq((Y + 1.05) / 0.6);
    if (m < 1.0) k *= 1.0 - 0.13 * (1.0 - m) * (1.0 - m) * sstep(lo0 - 0.05, lo0 - 0.3, Y);
    float ridge = segDist(X, Y, vec2(0.35, -0.8), vec2(1.9, -0.6));
    if (ridge < 0.4) k *= 1.0 + 0.34 * (1.0 - sstep(0.04, 0.4, ridge)) * sstep(0.0, 0.25, SEG_T);
    float cb = segDist(X, Y, vec2(2.0, -1.05), vec2(0.85, -1.85));
    if (cb < 0.45) k *= 1.0 - 0.3 * (1.0 - sstep(0.05, 0.42, cb)) * sstep(0.0, 0.25, SEG_T);
  } else {
    float d = lo0 - Y;
    if (X > -0.85 && X < 0.95 && d > 0.0 && d < 0.32) {
      float across = sstep(-0.85, -0.45, X) * (1.0 - sstep(0.6, 0.95, X));
      k *= 1.0 + across * (0.17 * bell(d, 0.1, 0.055) - 0.13 * bell(d, 0.2, 0.03));
    }
    float e = sq((X + 0.3) / 0.85) + sq((Y + 1.0) / 0.55);
    if (e < 1.0) k *= 1.0 + 0.22 * (1.0 - e) * (1.0 - e);
    float cbn = segDist(X, Y, vec2(0.55, -0.85), vec2(1.9, -0.72));
    if (cbn < 0.45) k *= 1.0 + 0.18 * (1.0 - sstep(0.05, 0.45, cbn)) * sstep(0.0, 0.3, SEG_T);
  }
  return k;
}
float lowerShade(float X, float Y) {
  if (Y > -0.3) return 1.0;
  if (FACE == 1.0) return 1.0 - 0.88 * sstep(0.05, 0.55, ((-0.5 + (X - 2.2) * 0.266) - Y) / 1.035);
  return 1.0 - 0.88 * sstep(0.9, 1.5, length(vec2(X / 1.75, (Y + 0.75) / 0.95)));
}
void face(float Xw, float Y, float c, float r, float xc, float yc) {
  float noise = hash3(vec3(c, r, 1.0));
  float dxF = Xw - XC, hw = faceHW(Y);
  if (Y < CHIN || abs(dxF) > hw) { backdrop(dxF, Y, noise); return; }
  float X = Xw < XC ? XL - Xw : Xw;
  float up, lo, up0, lo0, th;
  lids(X, up, lo, up0, lo0, th);
  vec3 col = C_SKIN;
  float L = (0.56 + 0.05 * noise) * (0.82 + 0.3 * clamp(0.5 - dxF * 0.1 + Y * 0.08, 0.0, 1.0));
  if (hairlineLow(Xw) - Y < 0.3) L *= 0.6 + 0.4 * sstep(0.0, 0.3, hairline(Xw) - Y);
  L *= 0.62 + 0.38 * sstep(0.0, 0.55, hw - abs(dxF));
  if (dxF > 0.02 && dxF < 0.4 && Y < -0.4 && Y > NOSE_Y - 0.15) L *= 1.0 - 0.2 * sstep(-0.4, NOSE_Y + 0.15, Y) * (1.0 - sstep(0.12, 0.4, dxF));
  L *= underEye(X, Y, lo0, up);
  if (MOBILE > 0.5) SHADE = lowerShade(X, Y);
  float vx = xc / WW * 2.0 - 1.0, vy = yc / HH * 2.0 - 1.0;
  L *= 1.0 - 0.35 * sstep(0.4, 1.3, vx * vx * 0.7 + vy * vy);
  if (nose(dxF, Y) || mouth(dxF, Y)) return;
  float makeup = 0.0;
  if (HASSH > 0.5 && X > -1.45 && X < 1.7 && Y > up - 0.02 && Y < up + 0.65) {
    float h = Y - up;
    float amt = (1.0 - sstep(0.0, 0.55, h)) * (0.45 + 0.55 * sstep(-1.1, 1.1, X)) * sstep(-1.4, -0.8, X) * (1.0 - sstep(1.25, 1.65, X));
    if (amt > 0.01) {
      col = mix(col, mix(C_SH0, C_SH1, sstep(0.0, 0.42, h)), min(1.0, amt * 1.4));
      L += (0.6 - L) * amt;
      makeup = amt;
      if (GLITTER > 0.5 && amt > 0.25 && hash3(vec3(c, r, GLITSEED)) > 0.965) { setg(WHITE, 1.0, STAR_I); return; }
    }
  }
  if (HASSH > 0.5 && LOWSHADOW > 0.5 && Y < lo && X > -0.2 && X < 1.3) {
    float amt = (1.0 - sstep(0.0, 0.16, lo - Y)) * sstep(-0.2, 0.8, X) * 0.8;
    if (amt > 0.01) { col = mix(col, C_SH0, amt); L += (0.45 - L) * amt; makeup = max(makeup, amt); }
  }
  if (TEARS == 1.0) {
    for (int k = 0; k < 2; k++) {
      float x0 = k == 0 ? 0.02 : 0.42, x1 = k == 0 ? 0.3 : 0.56, y1 = k == 0 ? -2.4 : -1.6, w0 = k == 0 ? 0.095 : 0.05, bend = k == 0 ? 0.05 : 0.03;
      float u_, l_, u0_, l0_, t_;
      lids(x0, u_, l_, u0_, l0_, t_);
      float yt = max(l0_, l_) + 0.03;
      if (Y > yt || Y < y1) continue;
      float t = (yt - Y) / (yt - y1);
      float d = abs(X - (x0 + (x1 - x0) * t + bend * sin(t * PI)));
      float w = w0 * pow(max(1.0 - t, 0.0), 0.6);
      if (d < w) { bool edge = w > 1.6 * LWX && d > w - LWX * 0.8; set(edge ? STRIPE_EDGE : STRIPE, edge ? 0.6 : 0.85); return; }
    }
  }
  if (TEARS == 2.0) {
    for (int k = 0; k < 2; k++) {
      float xs = k == 0 ? 0.12 : 0.66, ph = k == 0 ? 0.0 : 0.45, len = k == 0 ? 0.95 : 0.6;
      float u_, l_, u0_, l0_, t_;
      lids(xs, u_, l_, u0_, l0_, t_);
      float depth = l0_ - 0.02 - Y;
      if (depth < min(0.0, l0_ - l_) || depth > len + 0.3) continue;
      float dc = max(0.0, depth);
      float dx = X - xs - 0.06 * dc * dc - 0.012 * sin(dc * 7.0 + xs * 5.0);
      float fall = fract(T * 0.2 + ph) * (len + 0.25), dy = depth - fall;
      float rd = max(0.022 + 0.008 * min(1.0, fall / len), LWX * 0.75);
      float half_ = dy >= 0.0 ? rd * sqrt(max(0.0, 1.0 - sq(dy / (rd * 1.1)))) : rd * pow(max(0.0, 1.0 + dy / (rd * 2.0)), 1.5);
      if (abs(dx) < half_) {
        set(dy < 0.0 ? mix(TEAR_DROP, WHITE, 0.6) : TEAR_DROP, 1.0); return;
      }
      if (depth > len) continue;
      float w = max(LWX * 0.7, (0.026 + 0.014 * dc / len) * (1.0 - 0.6 * sstep(len * 0.75, len, depth)));
      if (abs(dx) < w) {
        if (dx < -w + max(LWX * 0.9, w * 0.35)) { set(mix(TEAR_DROP, WHITE, 0.45), 0.95); return; }
        col = mix(col, TEAR, 0.45); L = L * 1.1 + 0.1;
      } else if (dx > 0.0 && dx < w + LWX) L *= 0.8;
    }
  }
  if (MOLEON > 0.5 && Xw >= XC) {
    float mu, ml, mu0, ml0, mt;
    lids(0.72, mu, ml, mu0, ml0, mt);
    if (length(vec2(X - 0.72, Y - ml0 + 0.36)) < max(0.03, LWX * 0.6)) { set(BLACK, 0.0); return; }
  }
  if (BLUSHON > 0.5 && sq((X - 0.6) / 0.52) + sq((Y + 0.78) / 0.16) < 1.0 && mod(c, 3.0) < 0.5) { setg(BLUSH, 0.75, SLASH_I); return; }
  if (CIRCLESON > 0.5 && Y < lo0 - 0.06 && Y > lo0 - 0.26 && X > -0.8 && X < 0.8 && mod(c, 2.0) < 0.5) { setg(CIRCLES, 0.5, BAR_I); return; }
  if (makeup > 0.3) set(col, L);
  else setg(col, L, skinGlyph(clamp(floor((L - 0.28) * 12.0), 0.0, 4.0)));
}
float sparkAt(float c, float r) {
  for (int i = 0; i < 6; i++) {
    vec4 s = uSpk[i];
    if (s.z < 0.0) continue;
    if (c == s.x && r == s.y) return STAR_I;
    if (r == s.y && abs(c - s.x) <= s.z * 2.0) return DASH_I;
    if (c == s.x && abs(r - s.y) <= s.z) return BAR_I;
  }
  return -1.0;
}
void main() {
  // one fragment per cell; texture row 0 is the top row of cells, as in the JavaScript arrays
  float c = floor(gl_FragCoord.x), r = floor(gl_FragCoord.y);
  float shift = 0.0;
  if (GLITCH > 0.0 && hash3(vec3(r, SEED, 7.0)) < GLITCH * 0.3) shift = floor((hash3(vec3(r, SEED, 11.0)) * 2.0 - 1.0) * 8.0 + 0.5);
  float yc = (r + 0.5) * CH, dy = yc - AY;
  float xc = (c + 0.5 + shift) * CW, dx = xc - AX;
  float mag = BULGE > 0.0 ? EZ * (1.0 + BULGE / (1.0 + 2.5 * (dx * dx + dy * dy) * R2)) : EZ;
  float X0 = dx / mag + FX - HX, Y0 = -dy / mag + FY - HY;
  float X = X0 * CR + Y0 * SR, Y = -X0 * SR + Y0 * CR;
  SHADE = 1.0; OC = vec3(0.0); OL = 0.0; OGL = -1.0; OA = -1.0;
  float gi = -1.0, L = 0.0, alpha = -1.0;
  float sp = sparkAt(c, r);
  if (sp >= 0.0) { gi = sp; L = 1.0; OC = SPARK; }
  else {
    bool other = X < XC;   // the other eye, mirrored
    EGX = other ? -(GX + CONV) : GX - CONV; HS = other ? -1.0 : 1.0;
    if (!hair((X - HAIRSHIFT - FX) * HK + FX, (Y - FY) * HK + FY) && !eye(other ? XL - X : X, Y)) face(X, Y, c, r, xc, yc);
    L = OL; alpha = OA;
    if (OGL >= 0.0) gi = OGL;
    else if (L > 0.04) gi = rampAt(min(MAXI, max(1.0, floor(L * MAXI + 0.5))));
    if (gi >= 0.0 && GLITCH > 0.0 && hash3(vec3(c, r, SEED)) < GLITCH * 0.15) gi = glitchGlyph(floor(hash3(vec3(c, r, SEED + 5.0)) * ${f(GLITCH_I.length)}));
  }
  if (gi < 0.0) { gl_FragColor = vec4(0.0, 0.0, 0.0, uPass > 0.5 ? 1.0 : 0.0); return; }   // glyph 255: empty
  float m = max(max(OC.r, OC.g), max(OC.b, 0.001));
  float k = (0.45 + 0.55 * L) / m;
  float al = (alpha >= 0.0 ? min(1.0, alpha) : L < 0.3 ? 0.55 + 1.5 * L : 1.0) * SHADE;
  gl_FragColor = uPass > 0.5 ? vec4(0.0, 0.0, 0.0, gi / 255.0) : vec4(min(OC * k, vec3(1.0)), al);
}`;
  // the glow: each glyph's colour × how much of its cell it covers, then a blur across and down
  const GLOW_FS = `
precision mediump float;
uniform sampler2D uCol, uGly, uCov;
uniform vec2 uGrid;
uniform float uNG;
void main() {
  vec2 uv = gl_FragCoord.xy / uGrid;
  float gi = floor(texture2D(uGly, uv).a * 255.0 + 0.5);
  if (gi > 254.0) { gl_FragColor = vec4(0.0); return; }
  vec4 c = texture2D(uCol, uv);
  gl_FragColor = vec4(min(c.rgb * c.a * texture2D(uCov, vec2((gi + 0.5) / uNG, 0.5)).a * 2.2, vec3(1.0)), 1.0);
}`;
  const BLUR_FS = `
precision mediump float;
uniform sampler2D uSrc;
uniform vec2 uGrid, uDir;
void main() {
  vec2 uv = gl_FragCoord.xy / uGrid;
  vec4 s = vec4(0.0);
  float n = 0.0;
  for (int i = -6; i <= 6; i++) {
    float x = float(i) * 0.5, w = exp(-0.5 * x * x);
    s += texture2D(uSrc, uv + uDir * x / uGrid) * w;
    n += w;
  }
  gl_FragColor = s / n;
}`;

  let gpu = null;   // the GPU shading programs and their cell-sized render targets, or null to shade in JavaScript
  function program(fs) {
    const sh = (type, src) => { const o = gl.createShader(type); gl.shaderSource(o, src); gl.compileShader(o); return o; };
    const vs = sh(gl.VERTEX_SHADER, 'attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }');
    const fsh = sh(gl.FRAGMENT_SHADER, fs);
    const pr = gl.createProgram();
    gl.attachShader(pr, vs); gl.attachShader(pr, fsh);
    gl.bindAttribLocation(pr, 0, 'p');
    gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) {
      console.warn('anime-eye: GPU shading unavailable', gl.getShaderInfoLog(fsh) || gl.getProgramInfoLog(pr));
      return null;
    }
    const u = {};
    const n = gl.getProgramParameter(pr, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const name = gl.getActiveUniform(pr, i).name.replace(/\[0\]$/, ''); u[name] = gl.getUniformLocation(pr, name); }
    return { pr, u };
  }
  function gpuInit() {
    gpu = null;
    if (gv) gv.style.display = '';
    const hp = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT);
    if (!hp || hp.precision < 23 || gl.getParameter(gl.MAX_FRAGMENT_UNIFORM_VECTORS) < 128) return;
    const shade = program(SHADE_FS), glow = program(GLOW_FS), blur = program(BLUR_FS);
    if (!shade || !glow || !blur) return;
    gl.activeTexture(gl.TEXTURE6);   // a unit of its own, so the display's textures stay bound
    const tex = (filter) => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    };
    const target = (filter) => ({ t: tex(filter), fb: gl.createFramebuffer() });
    gpu = { shade, glow, blur, col: target(gl.NEAREST), gly: target(gl.NEAREST), g0: target(gl.LINEAR), g1: target(gl.LINEAR), cov: tex(gl.NEAREST),
      F: new Float32Array(44), S: new Float32Array(28), C: new Float32Array(42), RA: new Float32Array(12), WG: new Float32Array(8),
      SA: new Float32Array(MAXSEG * 4), SW: new Float32Array(MAXSEG * 2), TA: new Float32Array(MAXSTR * 4), TB: new Float32Array(MAXSTR * 4), SP: new Float32Array(24) };
    if (gv) gv.style.display = 'none';   // the glow is drawn by the GPU too
  }
  function gpuResize() {
    gl.activeTexture(gl.TEXTURE6);
    for (const k of ['col', 'gly', 'g0', 'g1']) {
      gl.bindTexture(gl.TEXTURE_2D, gpu[k].t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, gpu[k].fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, gpu[k].t, 0);
    }
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const cov = new Uint8Array(ATLAS.length);
    for (let i = 0; i < ATLAS.length; i++) cov[i] = Math.round(COV[i] * 255);
    gl.bindTexture(gl.TEXTURE_2D, gpu.cov);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.ALPHA, ATLAS.length, 1, 0, gl.ALPHA, gl.UNSIGNED_BYTE, cov);
    if (!ok) { gpu = null; if (gv) gv.style.display = ''; }
  }
  const put = (a, i, ...v) => { for (let k = 0; k < v.length; k++) a[i + k] = v[k]; };
  function gpuShade(cr, sr, hairShift, hk, conv) {
    const { F, S, C, RA, WG, SA, SW, TA, TB, SP } = gpu;
    put(F, 0, T, o, squint, squeeze, OMV, gxR, gyR, conv, PUP, HL_SH, IRY, LW, LWX, AX, AY, EZ, BULGE, 1 / (0.36 * (W * W + H * H)), FX, FY,
      hx, hy, cr, sr, hairShift, hk, W, H, cw, ch, cols, rows, glitch, Math.floor(Math.random() * 997), nSeg, Math.min(MAXSTR, STR.length),
      W <= 760 ? 1 : 0, reduce ? 1 : 0, HAIR_LO, Math.floor(T * 5) % 997);
    const sh = st.shape;
    put(S, 0, sh.tilt, sh.hUp, sh.hLow, sh.peak, sh.pow, sh.peakL, sh.powL, st.rx, st.wing, PUPILS.indexOf(st.pupil), HLS.indexOf(st.hl),
      Math.max(0, PATS.indexOf(st.pat)), TEAR_KINDS.indexOf(st.tears), MOUTHS.indexOf(st.mouth), FACES.indexOf(st.face), styleIdx,
      st.LINE ? 1 : 0, st.LINE_G, st.LINER ? 1 : 0, st.LOWL ? 1 : 0, st.SH0 ? 1 : 0, st.lowShadow ? 1 : 0, st.glitter ? 1 : 0, st.blush ? 1 : 0,
      st.circles ? 1 : 0, st.RAMP_I.length - 1, st.mole ? 1 : 0, 0);
    [st.SKIN, st.HAIR, st.HDARK, st.HSHINE, st.TOP, st.BOT, st.RING, st.PCOL, st.SCL, st.LINE || BLACK, st.LINER || BLACK, st.LOWL || BLACK,
      st.SH0 || BLACK, st.SH1 || BLACK].forEach((c, i) => put(C, i * 3, c[0], c[1], c[2]));
    RA.fill(0); st.RAMP_I.forEach((g, i) => { RA[i] = g; });
    WG.set(WING.subarray(0, 4)); WG[4] = WING[4]; WG[5] = WING[5];
    const n = Math.min(nSeg, MAXSEG);
    for (let k = 0; k < n; k++) { put(SA, k * 4, SEG[k * 6], SEG[k * 6 + 1], SEG[k * 6 + 2], SEG[k * 6 + 3]); put(SW, k * 2, SEG[k * 6 + 4], SEG[k * 6 + 5]); }
    for (let i = 0; i < Math.min(MAXSTR, STR.length); i++) { const s = STR[i]; put(TA, i * 4, s.x0, s.y1, s.len, s.a); put(TB, i * 4, s.amp, s.w, s.ph, s.tone + 4 * s.tip); }
    SP.fill(-1);
    if (st.sparkles) {
      for (let i = 0; i < SPARKS.length; i++) {
        const X = SPARKS[i][0], Y = SPARKS[i][1], X0 = X * cr - Y * sr, Y0 = X * sr + Y * cr;
        const s = 0.5 + 0.5 * Math.sin(T * 2.1 + i * 1.9);
        put(SP, i * 4, Math.floor((AX + (X0 + hx - FX) * EZ) / cw), Math.floor((AY - (Y0 + hy - FY) * EZ) / ch), s < 0.25 ? -1 : s > 0.75 ? 2 : s > 0.5 ? 1 : 0, 0);
      }
    }
    const { pr, u } = gpu.shade;
    gl.useProgram(pr);
    gl.uniform4fv(u.uF, F); gl.uniform4fv(u.uS, S); gl.uniform3fv(u.uC, C); gl.uniform1fv(u.uRampF, RA);
    gl.uniform4fv(u.uWing, WG); gl.uniform4fv(u.uSegA, SA); gl.uniform4fv(u.uSegW, SW);
    gl.uniform4fv(u.uStrA, TA); gl.uniform4fv(u.uStrB, TB); gl.uniform4fv(u.uSpk, SP);
    gl.viewport(0, 0, cols, rows);
    gl.bindFramebuffer(gl.FRAMEBUFFER, gpu.col.fb); gl.uniform1f(u.uPass, 0); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, gpu.gly.fb); gl.uniform1f(u.uPass, 1); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    // glow: source → g0, blur across → g1, blur down → g0 (σ ≈ 12 CSS px)
    const bind = (unit, t) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); };
    gl.useProgram(gpu.glow.pr);
    bind(4, gpu.col.t); bind(5, gpu.gly.t); bind(6, gpu.cov);
    gl.uniform1i(gpu.glow.u.uCol, 4); gl.uniform1i(gpu.glow.u.uGly, 5); gl.uniform1i(gpu.glow.u.uCov, 6);
    gl.uniform2f(gpu.glow.u.uGrid, cols, rows); gl.uniform1f(gpu.glow.u.uNG, ATLAS.length);
    gl.bindFramebuffer(gl.FRAMEBUFFER, gpu.g0.fb); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.useProgram(gpu.blur.pr);
    gl.uniform2f(gpu.blur.u.uGrid, cols, rows); gl.uniform1i(gpu.blur.u.uSrc, 7);
    bind(7, gpu.g0.t); gl.uniform2f(gpu.blur.u.uDir, 12 / cw, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, gpu.g1.fb); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    bind(7, gpu.g1.t); gl.uniform2f(gpu.blur.u.uDir, 0, 12 / ch);
    gl.bindFramebuffer(gl.FRAMEBUFFER, gpu.g0.fb); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    bind(7, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  // ---------------------------------------------------------------- draw
  // shade every cell in JavaScript (no GPU shading): fills COL/GLY, then draws them and the glow canvas
  function shadeCPU(cr, sr, hairShift, R2, hk, conv) {
    for (let r = 0; r < rows; r++) rowShift[r] = glitch && Math.random() < glitch * 0.3 ? Math.round((Math.random() * 2 - 1) * 8) : 0;
    const ramp = st.RAMP_I, maxI = ramp.length - 1;
    const glow = img.data;

    for (let r = 0; r < rows; r++) {
      const yc = (r + 0.5) * ch;
      const dy = yc - AY;
      for (let c = 0; c < cols; c++) {
        const xc = (c + 0.5 + rowShift[r]) * cw;
        const dx = xc - AX;
        const mag = BULGE ? EZ * (1 + BULGE / (1 + 2.5 * (dx * dx + dy * dy) * R2)) : EZ;
        const X0 = dx / mag + FX - hx, Y0 = -dy / mag + FY - hy;
        const X = X0 * cr + Y0 * sr, Y = -X0 * sr + Y0 * cr;
        const idx = r * cols + c, p = idx * 4;
        let gi = -1, L = 0, alpha = -1;
        SHADE = 1;
        const sp = SPK[idx];
        if (sp !== 255) { gi = sp; L = 1; OR = SPARK[0]; OG = SPARK[1]; OB = SPARK[2]; }
        else {
          const other = X < XC;   // the other eye, mirrored; both look the same way and turn in a little up close
          EGX = other ? -(gxR + conv) : gxR - conv; HS = other ? -1 : 1;
          if (!hair((X - hairShift - FX) * hk + FX, (Y - FY) * hk + FY) && !eye(other ? XL - X : X, Y)) face(X, Y, c, r, xc, yc);
          L = OL; alpha = OA;
          if (OGLYPH >= 0) gi = OGLYPH;
          else if (L > 0.04) gi = ramp[Math.min(maxI, Math.max(1, Math.round(L * maxI)))];
          if (gi >= 0 && glitch && Math.random() < glitch * 0.15) gi = GLITCH_I[(Math.random() * GLITCH_I.length) | 0];
        }
        if (gi < 0) { GLY[idx] = 255; glow[p] = glow[p + 1] = glow[p + 2] = glow[p + 3] = 0; continue; }
        // keep the hue, let the glyph carry most of the brightness
        const m = Math.max(OR, OG, OB, 0.001);
        const k = ((0.45 + 0.55 * L) / m) * 255;
        const al = (alpha >= 0 ? Math.min(1, alpha) : L < 0.3 ? 0.55 + 1.5 * L : 1) * SHADE;
        const R = Math.min(255, OR * k), G = Math.min(255, OG * k), B = Math.min(255, OB * k);
        GLY[idx] = gi;
        COL[p] = R; COL[p + 1] = G; COL[p + 2] = B; COL[p + 3] = al * 255;
        const q = al * COV[gi] * 2.2;
        glow[p] = R * q; glow[p + 1] = G * q; glow[p + 2] = B * q; glow[p + 3] = 255;
      }
    }
    if (!gl) draw2d(); else if (!glLost) glDraw();

    colCtx.putImageData(img, 0, 0);
    if (gg) {
      gg.clearRect(0, 0, gv.width, gv.height);
      gg.filter = 'blur(2px)';
      gg.imageSmoothingEnabled = true;
      gg.drawImage(colCanvas, 0, 0, gv.width, gv.height);
      gg.filter = 'none';
    }
  }

  let ema = 0, iv = 0.016, nWork = 0, halfRate = false, skip = false;
  function frame(ts) {
    if (halfRate && (skip = !skip)) { requestAnimationFrame(frame); return; }   // last resort on slow phones: 30 fps
    // 120 Hz+ screens: draw every other refresh (~60 fps); twice the work would look no different here
    if (last && ts / 1000 - last < 0.01) { requestAnimationFrame(frame); return; }
    const w0 = performance.now();
    const t = ts / 1000;
    const dt = last ? Math.min(0.1, Math.max(0.001, t - last)) : 0.016;
    last = t;
    update(dt);
    // zoom about the eye's centre, sliding it to the middle of the screen; the cell size in units shrinks with it
    EZ = E * Z; BULGE = reduce ? 0 : 0.32 * zf;
    LW = ch / (EZ * (1 + BULGE * 0.6)); LWX = cw / (EZ * (1 + BULGE * 0.6));
    buildGeometry();
    const cr = Math.cos(roll), sr = Math.sin(roll);
    buildSparks(cr, sr);
    prepEye();

    const hairShift = hx * 0.35;
    // near the camera the middle swells toward you; the hair in front is nearer still, so it grows faster
    const R2 = 1 / (0.36 * (W * W + H * H)), hk = 1 / (1 + 0.4 * zf), conv = 0.06 * zf;
    if (gpu && !glLost) { gpuShade(cr, sr, hairShift, hk, conv); glDraw(); }
    else shadeCPU(cr, sr, hairShift, R2, hk, conv);
    // watch the cost: if frames stay too slow, use bigger characters, then halve the frame rate
    const work = performance.now() - w0;
    ema = nWork ? ema * 0.9 + work * 0.1 : work;
    if (!halfRate) iv = nWork ? iv * 0.9 + dt * 0.1 : dt;
    if (++nWork > 40 && !document.hidden) {
      if (ema > 14) {   // the CPU can't keep up: fewer pixels to copy (fallback), then bigger characters, then 30 fps
        if (!gl && dpr > 1) { dprCap = 1; measure(); }
        else if (qScale < 1.7) { qScale *= 1.25; measure(); }
        else halfRate = true;
        nWork = 0;
      } else if (gl && dpr > 2 && iv > 0.026) { dprCap = 2; measure(); nWork = 0; }   // cheap on the CPU yet slow: the GPU
    }
    requestAnimationFrame(frame);
  }

  // ---------------------------------------------------------------- input
  const onLink = (e) => e.target.closest && e.target.closest('a');
  const point = (e) => { px = e.clientX; py = e.clientY; pointerOn = true; lastPointer = T; };
  // shake detection: count fast direction changes of the horizontal motion within a short window
  let sx0 = null, st0 = 0, sDir = 0, sAcc = 0, segT = 0;
  const revs = [];
  function shake(e) {
    const x = e.clientX, t = e.timeStamp;
    if (sx0 === null || t - st0 > 200) { sx0 = x; st0 = t; sDir = 0; sAcc = 0; segT = t; return; }
    const dx = x - sx0;
    sx0 = x; st0 = t;
    if (Math.abs(dx) < 1) return;
    const dir = dx > 0 ? 1 : -1;
    if (dir === sDir) { sAcc += Math.abs(dx); return; }
    // a turn: count it if the stroke before it was long and fast enough
    if (sDir !== 0 && sAcc > 40 && sAcc / Math.max(1, t - segT) > 0.7) revs.push(t);
    sDir = dir; sAcc = Math.abs(dx); segT = t;
    while (revs.length && t - revs[0] > 900) revs.shift();
    if (revs.length >= 4) {
      revs.length = 0;
      if (zoomT < 0 && T >= zoomReady && !reduce) { zoomT = 0; zTilt = Math.random() < 0.5 ? -1 : 1; examBlink = false; examI = 0; nextExam = 0; }
    }
  }
  // the lids start to close at the middle of the screen (or where the finger came down, if that is lower) and are shut
  // a little above the bottom edge, which phones keep for their own gestures
  function pull(y) {
    drag.from = Math.max(H * 0.5, Math.min(drag.from, y));
    dragGoal = clamp01((y - drag.from) / Math.max(H * 0.9 - drag.from, H * 0.1));
  }
  window.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' && !e.isPrimary) return;
    point(e); shake(e);
    if (drag && e.pointerId === drag.id) pull(e.clientY);
  });
  window.addEventListener('pointerdown', (e) => {
    if (onLink(e) || (e.pointerType === 'mouse' ? e.button !== 0 : !e.isPrimary)) return;
    point(e);
    if (e.pointerType !== 'mouse') {
      drag = { id: e.pointerId, from: e.clientY };
      pull(e.clientY);
      return;
    }
    pressed = true;
    pendingSwitch = true;
    pupil = Math.min(pupil, 0.75);
    blink(0.11);
  });
  const release = (e) => {
    if (drag && (e.type === 'blur' || e.pointerId === drag.id)) {
      if (e.type === 'pointerup') {   // not when the system takes the touch away
        pull(e.clientY);
        if (dragGoal >= 1) { dragShut = true; dragHold = 0; }
      }
      drag = null; dragGoal = 0; lastPointer = T;
    }
    pressed = false;
  };
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);
  window.addEventListener('blur', release);
  // leaving the window: remember the exit point (fast moves skip the last few pointermoves) and keep looking there
  document.addEventListener('pointerout', (e) => { if (!e.relatedTarget && e.pointerType === 'mouse') point(e); });

  let rt;
  window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(measure, 120); });

  if (gl) {
    glInit();
    gpuInit();
    // the GPU can drop the context (sleep/wake, GPU switch or reset, too many pages using WebGL): ask for it back and rebuild
    cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); glLost = true; });
    cv.addEventListener('webglcontextrestored', () => { glInit(); gpuInit(); glLost = false; glResize(); });
  }
  measure();
  requestAnimationFrame(frame);
})();
