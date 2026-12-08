/**
 * TurrisAlba — Minimalist Megastructure 3D White-Phosphor Pixel-CRT Renderer
 *
 * Restraint, silence, scale, weight.
 * Zero external JS dependencies (Node.js built-ins + ffmpeg).
 *
 * Design principles:
 *   - TRUE MEGASTRUCTURE CROP: Monolithic Anchor-Sword bleeds past BOTH top & bottom frame edges.
 *   - CLEAN ENDFIELD ANCHOR / AGGELOI FORM: Crisp flat-chiseled stacked ceramic-slate obelisk
 *     plates (no noisy static bump grain), ONE clean double-track concentric white-phosphor halo,
 *     ONE pinpoint suspended singularity core with whisper-thin horizontal anamorphic flare,
 *     and ONLY 6 slow-drifting octahedral fragments.
 *   - GLACIAL, WEIGHTY LIVING MOTION (~7.6s seamless loop):
 *       * Twin massive faceted serpents breathe & slither slowly in counter-phase around the blade
 *         (heavy muscular glide, radial constrict/expand tide, climbing inner-seam glow, slow
 *         poised breathing of the looming viper head — NEVER frantic spinning!)
 *       * Stacked Anchor-Sword drifts lazily (-180° seamless counter-turn over full ~7.6s cycle)
 *       * Faceted Celtic triquetra wings take one slow regal breath per cycle
 *       * Concentric angelic halo rotates serenely by 120° (exact 3-fold symmetry = 15°/s!)
 *   - PURE P4 WHITE PHOSPHOR PIXEL CRT: Isotropic 3x3 glowing square pixels, gentle 4x4 Bayer
 *     dithering, silky 3-tier HDR white optical bloom, ZERO red, ZERO horizontal scanlines.
 *
 * Usage:
 *   node scripts/render_crt.mjs --compare          # Compare low-angle vs high-angle cropped framing
 *   node scripts/render_crt.mjs --preview          # Render 4 glacial motion phases (0%, 25%, 50%, 75%)
 *   node scripts/render_crt.mjs                    # Render profile/assets/hero-crt.gif & emblem-3d.gif
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'profile', 'assets');

// ---------------------------------------------------------------------------
// Math helpers
// ---------------------------------------------------------------------------
const PI = Math.PI;
const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const fract = (x) => x - Math.floor(x);

function evalCatmullRom(pts, samplesPerSeg, closed = false) {
  const out = [];
  const n = pts.length;
  const segCount = closed ? n : n - 1;
  for (let i = 0; i < segCount; i++) {
    const p0 = pts[closed ? (i - 1 + n) % n : Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    const p3 = pts[closed ? (i + 2) % n : Math.min(n - 1, i + 2)];
    for (let s = 0; s < samplesPerSeg; s++) {
      if (i > 0 && s === 0) continue;
      const t = s / samplesPerSeg;
      const t2 = t * t;
      const t3 = t2 * t;
      const interp = (a, b, c, d) =>
        0.5 *
        (2 * b +
          (-a + c) * t +
          (2 * a - 5 * b + 4 * c - d) * t2 +
          (-a + 3 * b - 3 * c + d) * t3);
      out.push([
        interp(p0[0], p1[0], p2[0], p3[0]),
        interp(p0[1], p1[1], p2[1], p3[1]),
        interp(p0[2], p1[2], p2[2], p3[2]),
        Math.max(0.002, interp(p0[3], p1[3], p2[3], p3[3])),
        lerp(p1[4] ?? 0, p2[4] ?? 0, t),
      ]);
    }
  }
  if (!closed) {
    const last = pts[n - 1];
    out.push([last[0], last[1], last[2], last[3], last[4] ?? 1]);
  }
  return out;
}

function packTubeGroup(chains, pad = 0.03) {
  const segs = [];
  let minX = 1e9, minY = 1e9, minZ = 1e9;
  let maxX = -1e9, maxY = -1e9, maxZ = -1e9;
  for (const chain of chains) {
    for (let i = 0; i < chain.length - 1; i++) {
      const a = chain[i];
      const b = chain[i + 1];
      const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2];
      const len2 = bx * bx + by * by + bz * bz;
      if (len2 < 1e-10) continue;
      const rMax = Math.max(a[3], b[3]);
      const sxMin = Math.min(a[0], b[0]) - rMax, sxMax = Math.max(a[0], b[0]) + rMax;
      const syMin = Math.min(a[1], b[1]) - rMax, syMax = Math.max(a[1], b[1]) + rMax;
      const szMin = Math.min(a[2], b[2]) - rMax, szMax = Math.max(a[2], b[2]) + rMax;
      if (sxMin < minX) minX = sxMin;
      if (sxMax > maxX) maxX = sxMax;
      if (syMin < minY) minY = syMin;
      if (syMax > maxY) maxY = syMax;
      if (szMin < minZ) minZ = szMin;
      if (szMax > maxZ) maxZ = szMax;
      segs.push(
        a[0], a[1], a[2],
        bx, by, bz,
        1 / len2,
        a[3], b[3] - a[3],
        a[4] ?? 0, (b[4] ?? 0) - (a[4] ?? 0),
        syMin, syMax
      );
    }
  }
  return {
    data: new Float64Array(segs),
    count: segs.length / 13,
    minX: minX - pad, maxX: maxX + pad,
    minY: minY - pad, maxY: maxY + pad,
    minZ: minZ - pad, maxZ: maxZ + pad,
  };
}

function sdBoxBound(x, y, z, g) {
  const dx = Math.max(g.minX - x, 0, x - g.maxX);
  const dy = Math.max(g.minY - y, 0, y - g.maxY);
  const dz = Math.max(g.minZ - z, 0, z - g.maxZ);
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

// ---------------------------------------------------------------------------
// ONLY 7 Deliberate, Sculptural Floating Anchor Fragments (zero confetti!)
// Positioned thoughtfully beside the ruptured core halo like the Endfield photo
// ---------------------------------------------------------------------------
const SHARDS = [
  { ang:  0.45, rad: 0.36, y:  0.27, sx: 0.018, sy: 0.048, sz: 0.013, bob: 0.022, ph: 0.2 },
  { ang:  2.15, rad: 0.44, y:  0.19, sx: 0.014, sy: 0.036, sz: 0.011, bob: 0.018, ph: 1.7 },
  { ang: -0.78, rad: 0.41, y:  0.34, sx: 0.015, sy: 0.042, sz: 0.011, bob: 0.020, ph: 3.1 },
  { ang: -2.40, rad: 0.34, y:  0.12, sx: 0.012, sy: 0.034, sz: 0.010, bob: 0.016, ph: 4.5 },
  { ang:  1.28, rad: 0.29, y:  0.54, sx: 0.011, sy: 0.032, sz: 0.009, bob: 0.015, ph: 2.4 },
  { ang: -1.45, rad: 0.27, y: -0.22, sx: 0.012, sy: 0.038, sz: 0.009, bob: 0.018, ph: 5.2 },
  { ang:  0.12, rad: 0.56, y:  0.24, sx: 0.010, sy: 0.026, sz: 0.008, bob: 0.014, ph: 0.9 },
];

// Very sparse silent floating atmosphere specks (18 total — NOT a snowstorm!)
const DUST = [];
{
  let seed = 0x7a1b001;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };
  for (let i = 0; i < 18; i++) {
    DUST.push({
      x: (rand() - 0.5) * 1.9,
      y: (rand() - 0.5) * 1.9,
      z: (rand() - 0.5) * 1.1,
      ph: rand() * TAU,
      bright: 0.22 + rand() * 0.36,
    });
  }
}

// ---------------------------------------------------------------------------
// Per-Frame Glacial, Heavy, Monumental Geometry Builder
// ---------------------------------------------------------------------------
const CORE_Y = 0.23; // Ruptured Anchor singularity heart
let FRAME_STATE = null;

function buildDynamicFrameState(loopT) {
  const ph = loopT * TAU;

  // === 1. MONOLITHIC STACKED ANCHOR-SWORD: heavy stillness + glacial -180° reverse drift ===
  const swordBobY = 0.014 * Math.sin(ph);
  const swordYaw = -loopT * PI; // 180° symmetric obelisk => imperceptibly slow 22°/sec drift!
  const swordCos = Math.cos(-swordYaw);
  const swordSin = Math.sin(-swordYaw);
  const coreY = CORE_Y + swordBobY * 0.5;

  // === 2. TWIN MASSIVE FACETED SERPENTS: slow, heavy, hypnotic living slither & breath ===
  // NOTE: Do NOT spin frantically 360° like a drill bit!
  // Instead, keep the monumental iconic silhouette facing us across the frame while BOTH
  // massive porcelain-ceramic snakes visibly SLITHER, TWIST, CONSTRICT, BREATHE & GLIDE
  // independently around the central spire with heavy tectonic weight!
  const crestSwayYaw = 0.14 * Math.sin(ph); // subtle ±8° colossal sway
  const sc = Math.cos(crestSwayYaw), ss = Math.sin(crestSwayYaw);
  const rotCrest = (lx, ly, lz, r, u) => [
    lx * sc + lz * ss,
    ly,
    -lx * ss + lz * sc,
    r,
    u,
  ];

  function livingHelixPt(s, phaseOffset, strandSign) {
    // Runs continuously down past the bottom border of the frame (s=0 at y=+0.34 -> s=1 at y=-1.35!)
    let y = 0.34 - 1.69 * (0.78 * s + 0.22 * (1 - (1 - s) * (1 - s)));
    const env = smoothstep(0.0, 0.16, s);

    // Slow, heavy, unmistakable traveling climb wave (one full gentle tide per ~7.6s loop!)
    const waveArg = s * 3.0 * PI - ph + phaseOffset;
    y += 0.082 * env * Math.sin(waveArg);

    // Living counter-phase angular coiling glide: snakes visibly wrap & shift in opposite directions!
    const coilShift = 0.62 * env * Math.sin(s * 2.2 * PI - ph + (strandSign > 0 ? 0 : PI));
    const theta = s * 4.4 * PI + phaseOffset + coilShift;

    // Deep muscular radial breathing (one massive coil pulls wide out, the other hugs the tower tight!)
    const radialBreath = 1.0 + 0.21 * env * Math.sin(s * 2.4 * PI - ph + (strandSign > 0 ? 0 : PI));
    const rx = lerp(0.215, 0.115, Math.pow(s, 0.85)) * radialBreath;
    const rz = lerp(0.205, 0.115, Math.pow(s, 0.85)) * radialBreath;

    // Subtle heavy thickness swell traveling slowly upward
    const r = lerp(0.056, 0.030, Math.pow(s, 0.92)) * (1.0 + 0.09 * Math.sin(waveArg));
    const u = 0.72 * (1 - s);
    return rotCrest(rx * Math.sin(theta), y, rz * Math.cos(theta), r, u);
  }

  // Strand A: sweeps gracefully from front crossing (+0.34) and tapers cleanly into the shadow
  // beneath the looming viper jaw (no blunt stub!), breathing softly counter-phase to Strand B!
  const aBreath = Math.sin(ph + 0.8);
  const aDeep = Math.cos(ph);
  const strandACrest = [
    rotCrest(-0.246 - 0.022 * aBreath, 0.560 + 0.020 * aBreath, -0.025 + 0.024 * aDeep, 0.008, 0.88),
    rotCrest(-0.258 - 0.024 * aBreath, 0.515 + 0.020 * aBreath,  0.032 + 0.026 * aDeep, 0.027, 0.84),
    rotCrest(-0.242 - 0.018 * aBreath, 0.466 + 0.014 * aBreath,  0.095 + 0.020 * aDeep, 0.044, 0.80),
    rotCrest(-0.194 - 0.010 * aBreath, 0.422 + 0.008 * aBreath,  0.154 + 0.012 * aDeep, 0.052, 0.77),
    rotCrest(-0.114,                   0.380,                    0.192,                 0.055, 0.74),
  ];
  const N_HELIX = 46;
  const strandAHelix = [];
  for (let i = 0; i <= N_HELIX; i++) strandAHelix.push(livingHelixPt(i / N_HELIX, 0, +1));

  // Strand B: towering grand arched crest & poised, slowly breathing faceted viper head!
  const hoodBreath = Math.sin(ph);           // single slow majestic inhale/exhale per loop!
  const headPoise  = Math.sin(ph - 0.75);    // delayed heavy head dip/lift
  const headReach  = Math.cos(ph - 0.35);    // slow intimidating forward lean

  const hSnoutL = [-0.338 - 0.028 * headReach, 0.525 - 0.032 * headPoise,  0.105 + 0.032 * headReach];
  const hMidL   = [-0.254 - 0.018 * headReach, 0.708 + 0.022 * hoodBreath, 0.112 + 0.022 * headReach];
  const hCrownL = [-0.190 - 0.012 * headReach, 0.808 + 0.034 * hoodBreath, 0.116 + 0.012 * headReach];

  // Sweeps cleanly IN FRONT OF the infinite upper obelisk needle (z ≈ +0.125 at apex) — zero impale!
  const strandBHead = [
    rotCrest(hSnoutL[0], hSnoutL[1], hSnoutL[2], 0.005, 1.00),
    rotCrest(lerp(hSnoutL[0], hMidL[0], 0.46), lerp(hSnoutL[1], hMidL[1], 0.48), lerp(hSnoutL[2], hMidL[2], 0.5), 0.038, 0.98),
    rotCrest(hMidL[0], hMidL[1], hMidL[2], 0.064, 0.96),
    rotCrest(hCrownL[0], hCrownL[1], hCrownL[2], 0.069, 0.94),
    rotCrest(-0.098, 0.886 + 0.036 * hoodBreath,  0.124, 0.059, 0.91),
    rotCrest( 0.024, 0.922 + 0.034 * hoodBreath,  0.114, 0.057, 0.88),
    rotCrest( 0.160 + 0.014 * hoodBreath, 0.874 + 0.022 * hoodBreath,  0.068, 0.056, 0.85),
    rotCrest( 0.258 + 0.020 * hoodBreath, 0.762 + 0.010 * hoodBreath, -0.012, 0.056, 0.82),
    rotCrest( 0.280 + 0.016 * headReach,  0.620,                      -0.088, 0.056, 0.79),
    rotCrest( 0.228 + 0.008 * headReach,  0.486,                      -0.148, 0.056, 0.76),
    rotCrest( 0.126,                      0.394,                      -0.190, 0.056, 0.74),
  ];

  // Dynamic cheek-locked orthonormal eye frame
  const eyeCenter = rotCrest(hMidL[0], hMidL[1], hMidL[2], 0, 0);
  const snoutW = rotCrest(hSnoutL[0], hSnoutL[1], hSnoutL[2], 0, 0);
  const crownW = rotCrest(hCrownL[0], hCrownL[1], hCrownL[2], 0, 0);
  let tx = snoutW[0] - crownW[0], ty = snoutW[1] - crownW[1], tz = snoutW[2] - crownW[2];
  const it = 1 / (Math.sqrt(tx * tx + ty * ty + tz * tz) + 1e-9);
  tx *= it; ty *= it; tz *= it;
  let czx = ss, czy = 0, czz = sc;
  const dotTC = tx * czx + ty * czy + tz * czz;
  czx -= tx * dotTC; czy -= ty * dotTC; czz -= tz * dotTC;
  const icz = 1 / (Math.sqrt(czx * czx + czy * czy + czz * czz) + 1e-9);
  czx *= icz; czy *= icz; czz *= icz;
  const ux = ty * czz - tz * czy, uy = tz * czx - tx * czz, uz = tx * czy - ty * czx;

  const strandBHelix = [];
  for (let i = 0; i <= N_HELIX; i++) strandBHelix.push(livingHelixPt(i / N_HELIX, PI, -1));

  const serpA = packTubeGroup([evalCatmullRom([...strandACrest, ...strandAHelix], 2)], 0.035);
  const serpB = packTubeGroup([evalCatmullRom([...strandBHead, ...strandBHelix], 2)], 0.035);

  // === 3. TWIN FACETED CELTIC TRIQUETRA WINGS: one slow, regal, architectural breath ===
  const wingFlap = -0.34 + 0.11 * Math.sin(ph - 0.8); // calm ±6° solemn dihedral breath!
  const wingRoll = 0.035 * Math.sin(ph - 1.3);
  const wingLiftY = 0.018 * Math.sin(ph - 0.9);
  const fc = Math.cos(wingFlap), fs = Math.sin(wingFlap);
  const rc = Math.cos(wingRoll), rs = Math.sin(wingRoll);

  function buildWing(side) {
    const rw = 0.0185;
    const zw = 0.028;
    const hingeX = 0.275;
    const hingeY = 0.375;

    const mapPt = (lx, ly, lz, r = rw, u = 0.5) => {
      const dx0 = lx - hingeX, dy0 = ly - hingeY;
      const dx1 = dx0 * rc - dy0 * rs, dy1 = dx0 * rs + dy0 * rc;
      const dx2 = dx1 * fc - lz * fs, dz2 = dx1 * fs + lz * fc;
      return [side * (hingeX + dx2), hingeY + dy1 + wingLiftY, dz2 - 0.02, r, u];
    };

    const arc02 = evalCatmullRom([
      mapPt(0.680, 0.460,  0.000, rw * 0.72, 0.88),
      mapPt(0.562, 0.488,  zw,    rw,        0.78),
      mapPt(0.440, 0.468, -zw,    rw,        0.70),
      mapPt(0.362, 0.372,  zw,    rw,        0.62),
      mapPt(0.324, 0.244, -zw,    rw,        0.54),
      mapPt(0.294, 0.100,  0.000, rw * 0.72, 0.46),
    ], 4);
    const arc21 = evalCatmullRom([
      mapPt(0.294, 0.100,  0.000, rw * 0.72, 0.46),
      mapPt(0.396, 0.184,  zw,    rw,        0.54),
      mapPt(0.478, 0.292, -zw,    rw,        0.62),
      mapPt(0.494, 0.408,  zw,    rw,        0.70),
      mapPt(0.464, 0.506, -zw,    rw,        0.78),
      mapPt(0.398, 0.554,  0.000, rw * 0.76, 0.84),
    ], 4);
    const arc10 = evalCatmullRom([
      mapPt(0.398, 0.554,  0.000, rw * 0.76, 0.84),
      mapPt(0.322, 0.492,  zw,    rw,        0.78),
      mapPt(0.294, 0.378, -zw,    rw,        0.70),
      mapPt(0.354, 0.288,  zw,    rw,        0.64),
      mapPt(0.502, 0.304,  zw,    rw,        0.72),
      mapPt(0.606, 0.378, -zw,    rw,        0.80),
      mapPt(0.680, 0.460,  0.000, rw * 0.72, 0.88),
    ], 4);
    const innerBar = evalCatmullRom([
      mapPt(0.220, 0.375, -0.022,     rw * 0.78, 0.52),
      mapPt(0.328, 0.375,  zw * 0.72, rw * 0.88, 0.62),
      mapPt(0.418, 0.370, -zw * 0.95, rw * 0.88, 0.68),
      mapPt(0.530, 0.382, -zw * 0.70, rw * 0.84, 0.74),
      mapPt(0.604, 0.416,  0.004,     rw * 0.64, 0.80),
    ], 3);
    return [arc02, arc21, arc10, innerBar];
  }

  const wingLeft = packTubeGroup(buildWing(-1), 0.032);
  const wingRight = packTubeGroup(buildWing(1), 0.032);

  // === 4. ONLY 7 SCULPTURAL FLOATING ANCHOR FRAGMENTS (hovering calmly — zero fast tumbling!) ===
  const shardArr = new Float64Array(SHARDS.length * 12);
  let shMinX = 1e9, shMaxX = -1e9, shMinY = 1e9, shMaxY = -1e9, shMinZ = 1e9, shMaxZ = -1e9;
  for (let i = 0; i < SHARDS.length; i++) {
    const d = SHARDS[i];
    const ang = d.ang + 0.14 * Math.sin(ph + d.ph); // calm slow hover sway — NOT racing in circles!
    const cx = d.rad * Math.cos(ang);
    const cz = d.rad * Math.sin(ang);
    const cy = d.y + d.bob * Math.sin(ph + d.ph);
    const ay = d.ph + 0.35 * Math.sin(ph + d.ph);
    const ax = d.ph * 0.7 + 0.22 * Math.cos(ph + d.ph);
    const rb = Math.max(d.sx, d.sy, d.sz) * 1.18;
    const o = i * 12;
    shardArr[o] = cx; shardArr[o + 1] = cy; shardArr[o + 2] = cz;
    shardArr[o + 3] = 1 / d.sx; shardArr[o + 4] = 1 / d.sy; shardArr[o + 5] = 1 / d.sz;
    shardArr[o + 6] = Math.min(d.sx, d.sy, d.sz) * 0.58;
    shardArr[o + 7] = Math.cos(ay); shardArr[o + 8] = Math.sin(ay);
    shardArr[o + 9] = Math.cos(ax); shardArr[o + 10] = Math.sin(ax);
    shardArr[o + 11] = rb;
    if (cx - rb < shMinX) shMinX = cx - rb;
    if (cx + rb > shMaxX) shMaxX = cx + rb;
    if (cy - rb < shMinY) shMinY = cy - rb;
    if (cy + rb > shMaxY) shMaxY = cy + rb;
    if (cz - rb < shMinZ) shMinZ = cz - rb;
    if (cz + rb > shMaxZ) shMaxZ = cz + rb;
  }

  const minX = Math.min(-0.18, serpA.minX, serpB.minX, wingLeft.minX, wingRight.minX, shMinX) - 0.04;
  const maxX = Math.max( 0.18, serpA.maxX, serpB.maxX, wingLeft.maxX, wingRight.maxX, shMaxX) + 0.04;
  const minY = -2.25;
  const maxY =  2.25;
  const minZ = Math.min(-0.18, serpA.minZ, serpB.minZ, wingLeft.minZ, wingRight.minZ, shMinZ) - 0.04;
  const maxZ = Math.max( 0.18, serpA.maxZ, serpB.maxZ, wingLeft.maxZ, wingRight.maxZ, shMaxZ) + 0.04;

  const coreYaw = ph * 0.5; // slow dignified 180° diamond crystal turn (90°-symmetric octahedron!)

  return {
    ph, loopT,
    swordBobY, swordCos, swordSin,
    coreY, coreCos: Math.cos(coreYaw), coreSin: Math.sin(coreYaw),
    serpA, serpB, wingLeft, wingRight,
    shards: { data: shardArr, count: SHARDS.length, minX: shMinX - 0.02, maxX: shMaxX + 0.02, minY: shMinY - 0.02, maxY: shMaxY + 0.02, minZ: shMinZ - 0.02, maxZ: shMaxZ + 0.02 },
    eye: { cx: eyeCenter[0], cy: eyeCenter[1], cz: eyeCenter[2], tx, ty, tz, ux, uy, uz, czx, czy, czz },
    bbox: { minX, maxX, minY, maxY, minZ, maxZ },
  };
}

let _hitU = 0.5;
let _hitSeam = 0.0;
function evalTubeGroup(x, y, z, g, currentBest) {
  const bd = sdBoxBound(x, y, z, g);
  if (bd >= currentBest) return currentBest;
  const dArr = g.data;
  const n = g.count;
  let minD = currentBest;
  let bestU = _hitU;
  for (let i = 0; i < n; i++) {
    const o = i * 13;
    if (y < dArr[o + 11] - minD) continue;
    if (y > dArr[o + 12] + minD) continue;

    const pax = x - dArr[o], pay = y - dArr[o + 1], paz = z - dArr[o + 2];
    const bx = dArr[o + 3], by = dArr[o + 4], bz = dArr[o + 5];
    let h = (pax * bx + pay * by + paz * bz) * dArr[o + 6];
    if (h < 0) h = 0; else if (h > 1) h = 1;
    const dx = pax - bx * h, dy = pay - by * h, dz = paz - bz * h;
    const r = dArr[o + 7] + dArr[o + 8] * h;
    // Crisp, clean architectural bevel profile (silky cold carved porcelain-ceramic — NO noisy blobs!)
    const euclid = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const l1 = (Math.abs(dx) + Math.abs(dy) + Math.abs(dz)) * 0.61;
    const dist = lerp(euclid, l1, 0.20) - r;
    if (dist < minD) {
      minD = dist;
      bestU = dArr[o + 9] + dArr[o + 10] * h;
    }
  }
  _hitU = bestU;
  return minD;
}

// ---------------------------------------------------------------------------
// INFINITE-FEEL STACKED TWISTED-PLATE ENDFIELD ANCHOR OBELISK-SWORD
// Extends far past y = +2.2 (top) and y = -2.2 (bottom) so close-up crops feel 1,000m tall!
// ---------------------------------------------------------------------------
function sdAnchorSword(wx, wy, wz) {
  const st = FRAME_STATE;
  const y = wy - st.swordBobY;
  const r2 = wx * wx + wz * wz;
  if (r2 > 0.042 || y > 2.25 || y < -2.25) {
    const dr = Math.max(Math.sqrt(r2) - 0.13, 0);
    const dy = Math.max(-2.2 - y, 0, y - 2.2);
    return Math.sqrt(dr * dr + dy * dy);
  }
  const x0 = wx * st.swordCos + wz * st.swordSin;
  const z0 = -wx * st.swordSin + wz * st.swordCos;
  const ax = Math.abs(x0), az = Math.abs(z0);

  let d = 1e9;
  _hitSeam = 0;

  // Clean wide monumental stacked slanted basalt-porcelain slabs (exact Endfield Anchor rhythm!)
  const platePitch = 0.105;
  const shearY = y + x0 * 0.24 - z0 * 0.16;
  const plateIdx = Math.floor(shearY / platePitch);
  const plateFrac = fract(shearY / platePitch);
  const pTwist = plateIdx * 0.22 + Math.sin(plateIdx * 2.1) * 0.12;
  const tc = Math.cos(pTwist), ts = Math.sin(pTwist);
  const px = Math.abs(x0 * tc + z0 * ts);
  const pz = Math.abs(-x0 * ts + z0 * tc);

  const stepLip = 1.0 + 0.15 * (plateFrac - 0.5) + 0.06 * Math.sin(plateIdx * 3.1);
  const seamDist = Math.min(plateFrac, 1.0 - plateFrac) * platePitch;
  const seamGroove = seamDist < 0.008 ? (0.008 - seamDist) * 1.4 : 0.0;

  // --- A. Upper Tower Spire (soars past top frame edge y = +2.2!) + Diamond Pommel ---
  if (y > 0.28) {
    // 1. Towering stacked-plate obelisk shaft rising infinitely skyward above pommel
    if (y > 0.72) {
      const k = clamp((2.15 - y) / (2.15 - 0.72), 0, 1);
      const w = lerp(0.018, 0.072, Math.pow(k, 1.05)) * stepLip;
      const t = lerp(0.014, 0.056, Math.pow(k, 1.05)) * stepLip;
      const octa = (px / w + pz / t - 1.0) * Math.min(w, t) * 0.72;
      const spire = Math.max(octa + seamGroove, Math.max(y - 2.15, 0.74 - y));
      if (spire < d) { d = spire; _hitSeam = seamGroove > 0.003 ? 1.0 : 0.0; }
    }
    // 2. Iconic crisp faceted octahedral TurrisAlba diamond pommel (+0.615)
    {
      const dy = Math.abs(y - 0.615);
      const pom = (ax / 0.088 + dy / 0.102 + az / 0.072 - 1.0) * 0.038;
      if (pom < d) { d = pom; _hitSeam = dy < 0.009 ? 0.75 : 0.0; }
    }
    // 3. Upper ruptured collar right above the singularity core (+0.315 .. +0.525)
    if (y < 0.55) {
      const k = clamp((y - 0.315) / (0.525 - 0.315), 0, 1);
      const w = lerp(0.108, 0.042, k) * stepLip;
      const t = lerp(0.082, 0.034, k) * stepLip;
      const slab = (px / w + pz / t - 1.0) * Math.min(w, t) * 0.72;
      const neck = Math.max(slab + seamGroove, Math.max(0.318 - y, y - 0.520));
      if (neck < d) { d = neck; _hitSeam = (seamGroove > 0.003 || y < 0.332) ? 1.0 : 0.0; }
    }
  }

  // --- B. Lower Monumental Stacked Anchor-Blade (plunges past bottom edge to y = -2.15!) ---
  // Clean dark rupture gap at y in [+0.145, +0.318] framing the serene suspended white core!
  if (y < 0.17) {
    const k = clamp((0.148 - y) / (0.148 + 2.15), 0, 1);
    const w = lerp(0.122, 0.034, Math.pow(k, 0.85)) * stepLip;
    const t = lerp(0.080, 0.024, Math.pow(k, 0.85)) * stepLip;

    const swordPoly = (ax / w + az / (t * 1.32) - 1.0) * Math.min(w, t) * 0.72;
    const platePoly = (px / (w * 0.96) + pz / (t * 1.12) - 1.0) * Math.min(w, t) * 0.70;
    const shape = lerp(swordPoly, platePoly, 0.56);
    let blade = Math.max(shape + seamGroove, Math.max(y - 0.148, -2.15 - y));

    // Pierced hollow central fuller channel
    if (y < 0.11 && y > -1.45) {
      const fk = clamp((0.11 - y) / 1.56, 0, 1);
      const fw = lerp(0.028, 0.013, fk);
      const fdx = ax - fw;
      const fdy = Math.max(y - 0.10, -1.42 - y);
      const fuller = Math.min(Math.max(fdx, fdy), 0) +
        Math.sqrt(Math.max(fdx, 0) ** 2 + Math.max(fdy, 0) ** 2) - 0.003;
      blade = Math.max(blade, -fuller);
    }

    if (blade < d) {
      d = blade;
      _hitSeam = (seamGroove > 0.003 || y > 0.132) ? 1.0 : 0.0;
    }
  }

  return d;
}

// Serene suspended octahedral singularity crystal inside the dark rupture gap
function sdSingularityCore(wx, wy, wz) {
  const st = FRAME_STATE;
  const dy = wy - st.coreY;
  if (Math.abs(dy) > 0.10 || wx * wx + wz * wz > 0.012) return 0.2;
  const x = Math.abs(wx * st.coreCos + wz * st.coreSin);
  const z = Math.abs(-wx * st.coreSin + wz * st.coreCos);
  const r = 0.038 * (1.0 + 0.08 * Math.sin(st.ph));
  return (x + Math.abs(dy) * 0.90 + z - r) * 0.58;
}

function evalShards(x, y, z, currentBest) {
  const sg = FRAME_STATE.shards;
  const bd = sdBoxBound(x, y, z, sg);
  if (bd >= currentBest) return currentBest;
  const a = sg.data;
  const n = sg.count;
  let minD = currentBest;
  for (let i = 0; i < n; i++) {
    const o = i * 12;
    const dx = x - a[o], dy = y - a[o + 1], dz = z - a[o + 2];
    const rb = a[o + 11];
    if (Math.abs(dx) > rb + minD || Math.abs(dy) > rb + minD || Math.abs(dz) > rb + minD) continue;
    const rx = dx * a[o + 7] + dz * a[o + 8];
    const rz0 = -dx * a[o + 8] + dz * a[o + 7];
    const ry = dy * a[o + 9] + rz0 * a[o + 10];
    const rz = -dy * a[o + 10] + rz0 * a[o + 9];
    const dist = (Math.abs(rx) * a[o + 3] + Math.abs(ry) * a[o + 4] + Math.abs(rz) * a[o + 5] - 1.0) * a[o + 6];
    if (dist < minD) minD = dist;
  }
  return minD;
}

function sdEyeSlits(x, y, z) {
  const e = FRAME_STATE.eye;
  const rx = x - e.cx, ry = y - e.cy, rz = z - e.cz;
  if (rx * rx + ry * ry + rz * rz > 0.018) return 0.1;
  const lt = rx * e.tx + ry * e.ty + rz * e.tz;
  const lu = rx * e.ux + ry * e.uy + rz * e.uz;
  const lc = Math.abs(rx * e.czx + ry * e.czy + rz * e.czz) - 0.056;
  return (Math.sqrt((lu / 0.019) ** 2 + (lt / 0.040) ** 2 + (lc / 0.032) ** 2) - 1.0) * 0.015;
}

let _hitMat = 0;
function mapScene(x, y, z, wantDetails = false) {
  const st = FRAME_STATE;
  let d = sdAnchorSword(x, y, z);
  let mat = 1;
  let u = clamp((y - st.swordBobY + 1.5) / 3.0, 0, 1);
  let seam = _hitSeam;

  const dc = sdSingularityCore(x, y, z);
  if (dc < d) { d = dc; mat = 6; seam = 1.0; }

  const prevU1 = _hitU;
  const dsa = evalTubeGroup(x, y, z, st.serpA, d);
  if (dsa < d) {
    // Refined fine porcelain-ceramic armor seam lines (high-craft Aggeloi look, not banded bamboo!)
    const segPhase = fract(_hitU * 18.0 - st.loopT * 1.0);
    const groove = Math.min(segPhase, 1.0 - segPhase);
    const notch = groove < 0.046 ? (0.046 - groove) * 0.026 : 0;
    d = dsa + notch;
    mat = 2; u = _hitU;
    seam = groove < 0.046 ? 1.0 : 0.0;
  } else {
    _hitU = prevU1;
  }

  const prevU2 = _hitU;
  const dsb = evalTubeGroup(x, y, z, st.serpB, d);
  if (dsb < d) {
    const isHead = _hitU > 0.90;
    const segPhase = fract(_hitU * 18.0 - st.loopT * 1.0 + 0.5);
    const groove = Math.min(segPhase, 1.0 - segPhase);
    const notch = (!isHead && groove < 0.046) ? (0.046 - groove) * 0.026 : 0;
    d = dsb + notch;
    mat = 5; u = _hitU;
    seam = (!isHead && groove < 0.046) ? 1.0 : 0.0;
    if (y > 0.58 && y < 0.88) {
      const de = sdEyeSlits(x, y, z);
      if (-de > d) { d = -de; mat = 4; seam = 0; }
    }
  } else {
    _hitU = prevU2;
  }

  if (y > -0.02 && y < 0.72) {
    const dwl = evalTubeGroup(x, y, z, st.wingLeft, d);
    if (dwl < d) { d = dwl; mat = 3; u = _hitU; seam = 0; }
    const dwr = evalTubeGroup(x, y, z, st.wingRight, d);
    if (dwr < d) { d = dwr; mat = 3; u = _hitU; seam = 0; }
  }

  const dsh = evalShards(x, y, z, d);
  if (dsh < d) { d = dsh; mat = 7; seam = 0; }

  if (wantDetails) { _hitMat = mat; _hitU = u; _hitSeam = seam; }
  return d;
}

function calcNormal(x, y, z) {
  const e = 0.0020;
  const d1 = mapScene(x + e, y - e, z - e, false);
  const d2 = mapScene(x - e, y - e, z + e, false);
  const d3 = mapScene(x - e, y + e, z - e, false);
  const d4 = mapScene(x + e, y + e, z + e, false);
  let nx = d1 - d2 - d3 + d4;
  let ny = -d1 - d2 + d3 + d4;
  let nz = -d1 + d2 - d3 + d4;
  const inv = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) + 1e-12);
  return [nx * inv, ny * inv, nz * inv];
}

function calcAO(x, y, z, nx, ny, nz) {
  let occ = 0.0, sca = 1.0;
  const steps = [0.016, 0.042, 0.080, 0.132, 0.200];
  for (let i = 0; i < 5; i++) {
    const h = steps[i];
    const d = mapScene(x + nx * h, y + ny * h, z + nz * h, false);
    occ += Math.max(0, h - d) * sca;
    sca *= 0.64;
  }
  return clamp(1.0 - 4.6 * occ, 0.04, 1.0);
}

function calcSoftShadow(ox, oy, oz, lx, ly, lz) {
  let res = 1.0, t = 0.024;
  for (let i = 0; i < 14; i++) {
    const d = mapScene(ox + lx * t, oy + ly * t, oz + lz * t, false);
    if (d < 0.0012) return 0.14;
    res = Math.min(res, 7.5 * d / t);
    t += clamp(d, 0.018, 0.092);
    if (t > 0.72) break;
  }
  return clamp(res, 0.14, 1.0);
}

function intersectBBox(ox, oy, oz, dx, dy, dz, b) {
  let tmin = -1e9, tmax = 1e9;
  if (Math.abs(dx) > 1e-9) {
    const t1 = (b.minX - ox) / dx, t2 = (b.maxX - ox) / dx;
    tmin = Math.max(tmin, Math.min(t1, t2));
    tmax = Math.min(tmax, Math.max(t1, t2));
  } else if (ox < b.minX || ox > b.maxX) return null;

  if (Math.abs(dy) > 1e-9) {
    const t1 = (b.minY - oy) / dy, t2 = (b.maxY - oy) / dy;
    tmin = Math.max(tmin, Math.min(t1, t2));
    tmax = Math.min(tmax, Math.max(t1, t2));
  } else if (oy < b.minY || oy > b.maxY) return null;

  if (Math.abs(dz) > 1e-9) {
    const t1 = (b.minZ - oz) / dz, t2 = (b.maxZ - oz) / dz;
    tmin = Math.max(tmin, Math.min(t1, t2));
    tmax = Math.min(tmax, Math.max(t1, t2));
  } else if (oz < b.minZ || oz > b.maxZ) return null;

  if (tmax < Math.max(tmin, 0.0)) return null;
  return [Math.max(tmin, 0.0), tmax];
}

function makeCamera(eye, target, rollRad) {
  const norm = (v) => {
    const l = 1 / (Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) + 1e-12);
    return [v[0] * l, v[1] * l, v[2] * l];
  };
  const cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  const fwd = norm([target[0] - eye[0], target[1] - eye[1], target[2] - eye[2]]);
  const right0 = norm(cross(fwd, [0, 1, 0]));
  const up0 = cross(right0, fwd);
  const cr = Math.cos(rollRad), sr = Math.sin(rollRad);
  return {
    eye, fwd,
    right: [right0[0] * cr + up0[0] * sr, right0[1] * cr + up0[1] * sr, right0[2] * cr + up0[2] * sr],
    up:    [-right0[0] * sr + up0[0] * cr, -right0[1] * sr + up0[1] * cr, -right0[2] * sr + up0[2] * cr],
  };
}

// ---------------------------------------------------------------------------
// Whisper-Minimal Architectural Pixel Fonts (ONLY quiet corner signature)
// ---------------------------------------------------------------------------
const FONT_4X5 = {
  ' ': ['000','000','000','000','000'],
  'A': ['0110','1001','1111','1001','1001'],
  'B': ['1110','1001','1110','1001','1110'],
  'C': ['0111','1000','1000','1000','0111'],
  'D': ['1110','1001','1001','1001','1110'],
  'E': ['1111','1000','1110','1000','1111'],
  'H': ['1001','1001','1111','1001','1001'],
  'I': ['111','010','010','010','111'],
  'L': ['1000','1000','1000','1000','1111'],
  'N': ['1001','1101','1011','1001','1001'],
  'O': ['0110','1001','1001','1001','0110'],
  'P': ['1110','1001','1110','1000','1000'],
  'R': ['1110','1001','1110','1010','1001'],
  'S': ['0111','1000','0110','0001','1110'],
  'T': ['11111','00100','00100','00100','00100'],
  'U': ['1001','1001','1001','1001','0110'],
  'W': ['10001','10001','10101','11011','10001'],
  '0': ['0110','1011','1101','1001','0110'],
  '1': ['010','110','010','010','111'],
  '2': ['1110','0001','0110','1000','1111'],
  '6': ['0111','1000','1110','1001','0110'],
  '.': ['00','00','00','00','10'],
  '·': ['0','0','1','0','0'],
  '-': ['000','000','111','000','000'],
};

const FONT_PLATE = {
  'T': ['1111111','1001001','0001000','0001000','0001000','0001000','0001000','0001000','0011100'],
  'U': ['1100011','0100010','0100010','0100010','0100010','0100010','0100010','0110110','0011100'],
  'R': ['1111100','0100010','0100010','0100010','0111100','0101000','0100100','0100010','1100011'],
  'I': ['11111','00100','00100','00100','00100','00100','00100','00100','11111'],
  'S': ['0111110','1100010','1000000','1110000','0011100','0000110','0000001','0100011','0111110'],
  'A': ['0001000','0011100','0010100','0100010','0100010','1111111','1000001','1000001','1100011'],
  'L': ['111000','010000','010000','010000','010000','010000','010000','010001','111111'],
  'B': ['1111100','0100010','0100010','0111100','0100010','0100001','0100001','0100010','1111100'],
  ' ': ['0000','0000','0000','0000','0000','0000','0000','0000','0000'],
};

function drawBitmapText(grid, gw, gh, text, x0, y0, val, font = FONT_4X5, spacing = 1) {
  let cx = x0;
  for (const ch of text) {
    const g = font[ch] || font[' '];
    const h = g.length, w = g[0].length;
    for (let r = 0; r < h; r++) {
      const py = y0 + r;
      if (py < 0 || py >= gh) continue;
      const row = g[r];
      for (let c = 0; c < w; c++) {
        if (row[c] === '1') {
          const px = cx + c;
          if (px >= 0 && px < gw && val > grid[py * gw + px]) grid[py * gw + px] = val;
        }
      }
    }
    cx += w + spacing;
  }
  return cx;
}

function measureBitmapText(text, font = FONT_4X5, spacing = 1) {
  let w = 0;
  for (let i = 0; i < text.length; i++) {
    const g = font[text[i]] || font[' '];
    w += g[0].length + (i < text.length - 1 ? spacing : 0);
  }
  return w;
}

const BAYER_4X4 = [
   0/16 - 0.5,  8/16 - 0.5,  2/16 - 0.5, 10/16 - 0.5,
  12/16 - 0.5,  4/16 - 0.5, 14/16 - 0.5,  6/16 - 0.5,
   3/16 - 0.5, 11/16 - 0.5,  1/16 - 0.5,  9/16 - 0.5,
  15/16 - 0.5,  7/16 - 0.5, 13/16 - 0.5,  5/16 - 0.5,
];

// ---------------------------------------------------------------------------
// Separable Gaussian Blur for Silky 3-Tier P4 White Phosphor Halation
// ---------------------------------------------------------------------------
function makeGaussKernel(sigma) {
  const rad = Math.max(1, Math.ceil(sigma * 2.6));
  const k = new Float32Array(rad * 2 + 1);
  let sum = 0;
  const inv2s2 = 1 / (2 * sigma * sigma);
  for (let i = -rad; i <= rad; i++) {
    const v = Math.exp(-i * i * inv2s2);
    k[i + rad] = v;
    sum += v;
  }
  for (let i = 0; i < k.length; i++) k[i] /= sum;
  return { k, rad };
}

function blurSeparable(src, tmp, dst, w, h, kernel) {
  const { k, rad } = kernel;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let i = -rad; i <= rad; i++) {
        let sx = x + i;
        if (sx < 0) sx = 0; else if (sx >= w) sx = w - 1;
        acc += src[row + sx] * k[i + rad];
      }
      tmp[row + x] = acc;
    }
  }
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let i = -rad; i <= rad; i++) {
        let sy = y + i;
        if (sy < 0) sy = 0; else if (sy >= h) sy = h - 1;
        acc += tmp[sy * w + x] * k[i + rad];
      }
      dst[row + x] = acc;
    }
  }
}

function downsample2(src, w, h) {
  const hw = w >> 1, hh = h >> 1;
  const out = new Float32Array(hw * hh);
  for (let y = 0; y < hh; y++) {
    const y0 = y * 2, y1 = y0 + 1;
    for (let x = 0; x < hw; x++) {
      const x0 = x * 2, x1 = x0 + 1;
      out[y * hw + x] = 0.25 * (
        src[y0 * w + x0] + src[y0 * w + x1] +
        src[y1 * w + x0] + src[y1 * w + x1]
      );
    }
  }
  return out;
}

function sampleBilinear(src, w, h, u, v) {
  const x = clamp(u * w - 0.5, 0, w - 1.001);
  const y = clamp(v * h - 0.5, 0, h - 1.001);
  const x0 = x | 0, y0 = y | 0;
  const x1 = Math.min(x0 + 1, w - 1);
  const y1 = Math.min(y0 + 1, h - 1);
  const fx = x - x0, fy = y - y0;
  const r0 = y0 * w, r1 = y1 * w;
  return (
    (src[r0 + x0] * (1 - fx) + src[r0 + x1] * fx) * (1 - fy) +
    (src[r1 + x0] * (1 - fx) + src[r1 + x1] * fx) * fy
  );
}

// ---------------------------------------------------------------------------
// Virtual Phosphor Matrix Renderer — PURE MONUMENTAL STILLNESS & SCALE
// ---------------------------------------------------------------------------
function renderVirtualFrame(opts) {
  const { gw, gh, loopT, mode, anglePreset = 'low', supersample = 2 } = opts;
  const ph = loopT * TAU;

  FRAME_STATE = buildDynamicFrameState(loopT);
  const st = FRAME_STATE;

  const grid = new Float32Array(gw * gh);
  const zbuf = new Float32Array(gw * gh);
  zbuf.fill(1e9);

  // Heavy tripod-locked cinema lens with whisper-subtle breathing drift (±2°!)
  // Tight close-up so the towering Anchor-Caduceus BLEEDS OFF BOTH TOP & BOTTOM EDGES!
  let azmCam, pitchCam, camDist, rollRad, target, focal, fovScale, cx, cy;
  if (anglePreset === 'high') {
    // High-3/4 looming plunge looking down past the huge viper head & wings into the infinite abyss
    azmCam   = -0.44 + 0.045 * Math.sin(ph);
    pitchCam =  0.46 + 0.020 * Math.cos(ph); // +26° plunging down
    camDist  = mode === 'hero' ? 1.48 : 1.62;
    rollRad  = -0.14 + 0.010 * Math.sin(ph); // solemn -8° architectural cant
    target   = [0.00, 0.22, 0.0];
    focal    = 0.94;
    fovScale = mode === 'hero' ? 148 : 122;
    cx       = mode === 'hero' ? gw * 0.61 : gw * 0.50;
    cy       = mode === 'hero' ? gh * 0.49 : gh * 0.50;
  } else {
    // Worm's-eye low-angle looking UP (-22°) at a 1,000-meter White Tower monument soaring into darkness!
    azmCam   = -0.42 + 0.045 * Math.sin(ph);
    pitchCam = -0.39 + 0.020 * Math.cos(ph); // -22° awe-inspiring worm's-eye gaze UP!
    camDist  = mode === 'hero' ? 1.46 : 1.62;
    rollRad  = -0.13 + 0.010 * Math.sin(ph); // solemn -7.5° architectural cant
    target   = [0.00, 0.24, 0.0];
    focal    = 0.92;
    fovScale = mode === 'hero' ? 148 : 120;
    cx       = mode === 'hero' ? gw * 0.61 : gw * 0.50;
    cy       = mode === 'hero' ? gh * 0.52 : gh * 0.51;
  }

  const eye = [
    target[0] + camDist * Math.cos(pitchCam) * Math.sin(azmCam),
    target[1] + camDist * Math.sin(pitchCam),
    target[2] + camDist * Math.cos(pitchCam) * Math.cos(azmCam),
  ];
  const cam = makeCamera(eye, target, rollRad);

  // One serene, slow CRT luminance refresh wave ascending calmly up the tower (NO extra cluttered ring!)
  const scanY0 = lerp(-1.45, 1.55, loopT);

  // Clean, monumental chiaroscuro gallery lighting (strong side-top key + deep crisp obsidian shadow!)
  const norm3 = (x, y, z) => {
    const il = 1 / Math.sqrt(x * x + y * y + z * z);
    return [x * il, y * il, z * il];
  };
  const L1 = norm3(-0.66, 0.60, 0.44); // calm steady colossal key light
  const L2 = norm3( 0.78, 0.16, 0.22); // cool subtle rim fill
  const L3 = norm3( 0.05, -0.75, 0.28); // subtle upward bounce

  const projectPt = (wx, wy, wz) => {
    const vx = wx - cam.eye[0], vy = wy - cam.eye[1], vz = wz - cam.eye[2];
    const depth = vx * cam.fwd[0] + vy * cam.fwd[1] + vz * cam.fwd[2];
    if (depth <= 0.14) return null;
    const rx = vx * cam.right[0] + vy * cam.right[1] + vz * cam.right[2];
    const ry = vx * cam.up[0] + vy * cam.up[1] + vz * cam.up[2];
    return [
      cx + ((rx * focal) / depth) * fovScale,
      cy - ((ry * focal) / depth) * fovScale,
      depth,
    ];
  };

  // Horizontal scan window covering the towering off-center monument (y bleeds full top-to-bottom!)
  const pxMin = mode === 'hero' ? Math.floor(gw * 0.16) : 0;
  const pxMax = mode === 'hero' ? gw - 1 : gw - 1;
  const pyMin = 0;
  const pyMax = gh - 1;

  const raw3D = new Float32Array(gw * gh);
  const hitMask = new Float32Array(gw * gh);
  const invSS = 1 / (supersample * supersample);
  const [rox, roy, roz] = cam.eye;

  // === PASS 1: Raymarch Clean, Heavy, Faceted White-Porcelain Anchor-Caduceus ===
  for (let py = pyMin; py <= pyMax; py++) {
    for (let px = pxMin; px <= pxMax; px++) {
      let accLum = 0;
      let accCov = 0;
      let minHitDepth = 1e9;

      for (let sy = 0; sy < supersample; sy++) {
        for (let sx = 0; sx < supersample; sx++) {
          const u = (px + (sx + 0.5) / supersample - cx) / fovScale;
          const v = (cy - (py + (sy + 0.5) / supersample)) / fovScale;

          let rdx = cam.fwd[0] * focal + cam.right[0] * u + cam.up[0] * v;
          let rdy = cam.fwd[1] * focal + cam.right[1] * u + cam.up[1] * v;
          let rdz = cam.fwd[2] * focal + cam.right[2] * u + cam.up[2] * v;
          const invLen = 1 / Math.sqrt(rdx * rdx + rdy * rdy + rdz * rdz);
          rdx *= invLen; rdy *= invLen; rdz *= invLen;

          const bounds = intersectBBox(rox, roy, roz, rdx, rdy, rdz, st.bbox);
          if (!bounds) continue;

          let t = bounds[0];
          const tMax = Math.min(bounds[1], 4.2);
          let hit = false;

          for (let step = 0; step < 68; step++) {
            const d = mapScene(rox + rdx * t, roy + rdy * t, roz + rdz * t, false);
            if (d < 0.0014) { hit = true; break; }
            t += d * 0.86;
            if (t > tMax) break;
          }

          if (!hit) continue;
          const hx = rox + rdx * t, hy = roy + rdy * t, hz = roz + rdz * t;
          const hitDepth = (hx - rox) * cam.fwd[0] + (hy - roy) * cam.fwd[1] + (hz - roz) * cam.fwd[2];
          if (hitDepth < minHitDepth) minHitDepth = hitDepth;
          accCov += 1;

          mapScene(hx, hy, hz, true);
          const mat = _hitMat;
          const arcU = _hitU;
          const seam = _hitSeam;

          if (mat === 4) { accLum += 0.0; continue; }   // obsidian viper eye slit
          if (mat === 6) { accLum += 1.95; continue; }  // serene blinding white singularity crystal

          let [nx, ny, nz] = calcNormal(hx, hy, hz);

          // Subtle flat architectural facet quantization ONLY (zero messy random noise!)
          // Produces silky, heavy, monolithic Endfield carved ceramic-stone planes!
          if (mat === 1 || mat === 7) {
            const qx = Math.round(nx * 4.0) / 4.0;
            const qy = Math.round(ny * 4.0) / 4.0;
            const qz = Math.round(nz * 4.0) / 4.0;
            nx = lerp(nx, qx, 0.36);
            ny = lerp(ny, qy, 0.36);
            nz = lerp(nz, qz, 0.36);
            const il = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) + 1e-9);
            nx *= il; ny *= il; nz *= il;
          }

          const vx = -rdx, vy = -rdy, vz = -rdz;
          const ndv = clamp(nx * vx + ny * vy + nz * vz, 0, 1);
          const fresnel = Math.pow(1.0 - ndv, 2.5);
          const ao = calcAO(hx, hy, hz, nx, ny, nz);
          const aoDeep = Math.pow(ao, 1.75);
          const shad = calcSoftShadow(hx + nx * 0.005, hy + ny * 0.005, hz + nz * 0.005, L1[0], L1[1], L1[2]);

          // Gentle physical white point-light inside the ruptured Anchor Core
          const cdx = -hx, cdy = st.coreY - hy, cdz = -hz;
          const cDist2 = cdx * cdx + cdy * cdy + cdz * cdz;
          const cInvD = 1 / Math.sqrt(cDist2 + 1e-5);
          const coreNdl = clamp((nx * cdx + ny * cdy + nz * cdz) * cInvD, 0, 1);
          const coreLight = clamp((0.024 / (cDist2 + 0.048)) * (0.22 + 0.78 * coreNdl), 0, 0.44);

          const ndl1 = clamp(nx * L1[0] + ny * L1[1] + nz * L1[2], 0, 1);
          const diff1 = Math.pow(ndl1, 0.84) * (0.07 + 0.93 * shad);
          const diff2 = clamp(nx * L2[0] + ny * L2[1] + nz * L2[2], 0, 1);
          const diff3 = clamp(nx * L3[0] + ny * L3[1] + nz * L3[2], 0, 1);

          let h1x = L1[0] + vx, h1y = L1[1] + vy, h1z = L1[2] + vz;
          const ih1 = 1 / (Math.sqrt(h1x * h1x + h1y * h1y + h1z * h1z) + 1e-9);
          const ndh1 = clamp(nx * h1x * ih1 + ny * h1y * ih1 + nz * h1z * ih1, 0, 1);

          let h2x = L2[0] + vx, h2y = L2[1] + vy, h2z = L2[2] + vz;
          const ih2 = 1 / (Math.sqrt(h2x * h2x + h2y * h2y + h2z * h2z) + 1e-9);
          const ndh2 = clamp(nx * h2x * ih2 + ny * h2y * ih2 + nz * h2z * ih2, 0, 1);

          // Atmospheric scale mist: near foreground coils razor crisp, far soaring tip softens poetically
          const depthCue = clamp(1.12 - (hitDepth - (camDist - 0.55)) * 0.24, 0.48, 1.08);
          // Graceful fade toward extreme top/bottom infinity (+1.4 / -1.2)
          const vertFog = 1.0 - 0.35 * smoothstep(0.95, 1.75, Math.abs(hy - 0.15));

          let lum = 0;
          if (mat === 1) {
            // Clean heavy stacked twisted Anchor-Obelisk plates
            const spec = Math.pow(ndh1, 28) * 0.88 * shad + Math.pow(ndh2, 18) * 0.32;
            const seamCut = seam > 0.5 ? 0.32 : 1.0;
            const seamGlow = seam * 0.24;
            const pomBoost = (hy - st.swordBobY) > 0.52 && (hy - st.swordBobY) < 0.72 ? 0.18 : 0.0;
            lum = ((0.06 + 0.66 * diff1 + 0.19 * diff2 + 0.09 * diff3) * (0.08 + 0.92 * aoDeep) * seamCut
                + spec * (0.35 + 0.65 * ao)
                + fresnel * 0.68 * (0.26 + 0.74 * ao))
                + coreLight * 0.70
                + seamGlow
                + pomBoost;
          } else if (mat === 2 || mat === 5) {
            // Silky, monumental, articulated pale-porcelain twin serpents!
            const phaseShift = mat === 2 ? 0.0 : 0.5;
            const spec = Math.pow(ndh1, 18) * 0.68 * shad + Math.pow(ndh2, 14) * 0.22;
            const pulseArg = ((arcU - loopT * 1.0 + phaseShift) % 1 + 1) % 1;
            const pulse = Math.exp(-Math.pow((pulseArg - 0.5) / 0.11, 2)) * 0.28;
            const armorCut = seam > 0.5 ? (0.58 + 0.65 * pulse) : 1.0;
            const strandGain = mat === 5 ? 1.05 : 0.88;
            lum = (((0.09 + 0.84 * diff1 + 0.22 * diff2 + 0.10 * diff3) * (0.07 + 0.93 * aoDeep)
                + spec * (0.30 + 0.70 * ao)
                + fresnel * 0.76 * (0.24 + 0.76 * ao)) * armorCut
                + coreLight * 0.42
                + seam * pulse * 0.75
                + pulse * 0.24 * ao) * strandGain;
          } else if (mat === 3) {
            // Sculpted Celtic triquetra halo-wings (slightly receded brightness so snakes command focus!)
            const spec = Math.pow(ndh1, 22) * 0.48 * shad + Math.pow(ndh2, 14) * 0.20;
            lum = (0.06 + 0.60 * diff1 + 0.18 * diff2 + 0.08 * diff3) * (0.08 + 0.92 * aoDeep)
                + spec * ao
                + fresnel * 0.64 * ao
                + coreLight * 0.30;
          } else {
            // 7 quiet hovering monolithic debris shards
            const spec = Math.pow(ndh1, 18) * 0.85 + Math.pow(ndh2, 12) * 0.34;
            lum = (0.05 + 0.54 * diff1 + 0.18 * diff2) * (0.25 + 0.75 * ao)
                + spec
                + fresnel * 0.78
                + coreLight * 0.68;
          }

          // ONE calm, subtle ascending white-phosphor CRT scan wave directly on the sculpture surface
          // (ZERO horizontal scanlines, ZERO noisy extra dotted ring!)
          const dyScan = hy - scanY0;
          const scanWave = Math.exp(-(dyScan * dyScan) / (2 * 0.085 * 0.085));
          lum += scanWave * (0.26 + 0.34 * fresnel) * (0.35 + 0.65 * ao);

          accLum += lum * depthCue * vertFog;
        }
      }

      const idx = py * gw + px;
      if (accCov > 0) {
        const cov = accCov * invSS;
        hitMask[idx] = cov;
        raw3D[idx] = (accLum / accCov) * cov;
        zbuf[idx] = minHitDepth;
      }
    }
  }

  // === PASS 2: Composite 3D Monument with Clean 4x4 Ordered Bayer Pixel Shading ===
  for (let py = pyMin; py <= pyMax; py++) {
    const by = (py & 3) * 4;
    for (let px = pxMin; px <= pxMax; px++) {
      const idx = py * gw + px;
      const cov = hitMask[idx];
      if (cov <= 0) continue;
      let v = raw3D[idx];
      const bayer = BAYER_4X4[by + (px & 3)];
      if (cov < 0.80) {
        v = v + bayer * 0.14;
        if (v < 0.09) continue;
      } else {
        const qLevels = 7.5;
        const ditherAmt = 0.82 * (1.0 - smoothstep(0.95, 1.32, v));
        const q = Math.floor(v * qLevels + 0.5 + bayer * ditherAmt) / qLevels;
        v = lerp(v, q, 0.60);
      }
      grid[idx] = clamp(v, 0.0, 2.05);
    }
  }

  const putDepthBlend = (fx, fy, depth, val) => {
    const ix = Math.round(fx), iy = Math.round(fy);
    if (ix < 1 || ix >= gw - 1 || iy < 1 || iy >= gh - 1) return;
    const idx = iy * gw + ix;
    if (depth < zbuf[idx] - 0.015 || hitMask[idx] < 0.45) {
      grid[idx] = Math.min(2.0, Math.max(grid[idx], val));
    }
  };

  // === PASS 3: ONE ICONIC, RAZOR-CLEAN ENDFIELD DOUBLE CONCENTRIC WHITE HALO RING ===
  // Exact sculptural restraint of the uploaded Anchor photo — serene, crisp, zero visual soup!
  // Rotates by 120° (exact 3-fold symmetry = TAU/3) over ~7.6s => glacial 15°/sec majesty!
  const drawCleanHalo = (r, segs, rot, bright, arcGap = false, yOff = 0) => {
    for (let i = 0; i < segs; i++) {
      const u = i / segs;
      if (arcGap && fract(u * 3.0) > 0.80) continue;
      const a = u * TAU + rot;
      const wx = r * Math.cos(a), wz = r * Math.sin(a);
      const wy = st.coreY + yOff;
      const p = projectPt(wx, wy, wz);
      if (!p) continue;
      const dFade = clamp(1.30 - (p[2] - (camDist - 0.72)) * 0.36, 0.24, 1.18);
      const isFront = p[2] < camDist;
      const shim = 0.88 + 0.12 * Math.sin(a * 3.0 - ph);
      putDepthBlend(p[0], p[1], p[2], bright * shim * dFade * (isFront ? 1.05 : 0.58));
    }
  };

  // Inner sharp radiant ring + outer thin double-track companion halo — smooth continuous curve!
  drawCleanHalo(0.42, 460,  loopT * (TAU / 3), 0.96, false,  0.000);
  drawCleanHalo(0.45, 460, -loopT * (TAU / 3), 0.36, false,  0.006);
  drawCleanHalo(0.64, 520, -loopT * (TAU / 3), 0.68, true,  -0.004);

  // === PASS 4: ONE SERENE PINPOINT WHITE CORE STAR + WHISPER-THIN HORIZONTAL ANAMORPHIC FLARE ===
  const coreScreen = projectPt(0, st.coreY, 0);
  if (coreScreen) {
    const [fx0, fy0, cDepth] = coreScreen;
    const pRight = projectPt(0.5, st.coreY, 0.16);
    let ax = 1, ay = 0;
    if (pRight) {
      ax = pRight[0] - fx0; ay = pRight[1] - fy0;
      const al = 1 / (Math.sqrt(ax * ax + ay * ay) + 1e-9);
      ax *= al; ay *= al;
    }
    const cix = Math.round(fx0), ciy = Math.round(fy0);
    const occluded = (cix >= 0 && cix < gw && ciy >= 0 && ciy < gh && zbuf[ciy * gw + cix] < cDepth - 0.08);
    const vis = occluded ? 0.30 : 1.0;
    const breathe = 0.92 + 0.12 * Math.sin(ph);

    // Tight pinpoint core diamond star
    for (let oy = -2; oy <= 2; oy++) {
      const py = ciy + oy;
      if (py < 1 || py >= gh - 1) continue;
      for (let ox = -2; ox <= 2; ox++) {
        const px = cix + ox;
        if (px < 1 || px >= gw - 1) continue;
        const d = Math.sqrt(ox * ox + oy * oy);
        if (d > 2.4) continue;
        const v = Math.exp(-d * d * 0.80) * 1.40 * breathe * vis;
        grid[py * gw + px] = Math.min(2.1, Math.max(grid[py * gw + px], v));
      }
    }
    // Single razor-thin anamorphic white phosphor flare piercing left/right across the core
    const halfLen = mode === 'hero' ? 115 : 58;
    for (let s = -halfLen; s <= halfLen; s++) {
      const dist = Math.abs(s);
      const px = Math.round(fx0 + ax * s);
      const py = Math.round(fy0 + ay * s);
      if (px < 2 || px >= gw - 2 || py < 2 || py >= gh - 2) continue;
      const fall = Math.pow(1.0 - dist / (halfLen + 1), 2.75) * 1.10 * breathe * vis;
      if (fall > 0.07) {
        grid[py * gw + px] = Math.min(2.0, Math.max(grid[py * gw + px], grid[py * gw + px] * 0.72 + fall));
      }
    }
  }

  // === PASS 5: Sparse Silent Dust (18 quiet specks suspended in the void) ===
  for (const pt of DUST) {
    const p = projectPt(pt.x, pt.y + 0.025 * Math.sin(ph + pt.ph), pt.z);
    if (!p) continue;
    const tw = 0.55 + 0.45 * Math.sin(ph + pt.ph);
    putDepthBlend(p[0], p[1], p[2], pt.bright * tw * 0.65);
  }

  // === PASS 6: GALLERY-SILENT MINIMAL TYPOGRAPHY (NO dashboard noise!) ===
  // Whisper-faint 4px corner registration marks
  const cc = 0.28;
  const corner = (x, y, sx, sy) => {
    for (let i = 0; i < 4; i++) {
      grid[y * gw + (x + sx * i)] = Math.max(grid[y * gw + (x + sx * i)], cc);
      grid[(y + sy * i) * gw + x] = Math.max(grid[(y + sy * i) * gw + x], cc);
    }
  };
  corner(7, 7, 1, 1); corner(gw - 8, 7, -1, 1);
  corner(7, gh - 8, 1, -1); corner(gw - 8, gh - 8, -1, -1);

  if (mode === 'hero') {
    // Whisper micro index top-left
    drawBitmapText(grid, gw, gh, 'TA-01', 15, 8, 0.30, FONT_4X5, 1);

    // Quiet, luminous, museum-grade corner title lockup resting in vast empty dark space
    const lx = 18;
    drawBitmapText(grid, gw, gh, 'TURRIS ALBA', lx, gh - 34, 1.12, FONT_PLATE, 2);
    for (let x = lx; x <= lx + 34; x++) {
      grid[(gh - 20) * gw + x] = Math.max(grid[(gh - 20) * gw + x], 0.32);
    }
    drawBitmapText(grid, gw, gh, 'THE WHITE TOWER', lx, gh - 15, 0.44, FONT_4X5, 1);

    // Single whisper year mark bottom-right
    const yr = '2026';
    drawBitmapText(grid, gw, gh, yr, gw - 15 - measureBitmapText(yr, FONT_4X5, 1), gh - 13, 0.26, FONT_4X5, 1);
  } else {
    const bot = 'TURRIS ALBA';
    drawBitmapText(grid, gw, gh, bot, Math.round((gw - measureBitmapText(bot, FONT_4X5, 1)) / 2), gh - 12, 0.46, FONT_4X5, 1);
  }

  return grid;
}

// ---------------------------------------------------------------------------
// Isotropic 3x3 Glowing Phosphor Pixels + Silky 3-Tier P4 White Bloom (ZERO scanlines!)
// ---------------------------------------------------------------------------
function composeCRTFrame(grid, persistPrev, gw, gh, scale, outBuf, scratch) {
  const ow = gw * scale;
  const oh = gh * scale;
  const { hdr, tmp, bloomTight, bloomMid, kTight, kMid, kWide, glassBg, cornerRadius } = scratch;

  for (let gy = 0; gy < gh; gy++) {
    const grow = gy * gw;
    for (let gx = 0; gx < gw; gx++) {
      const idx = grow + gx;
      const vLive = grid[idx];
      // Very gentle persistence trail gives glacial slow-scan CRT fluidity without smearing!
      const vTrail = persistPrev ? persistPrev[idx] * 0.18 : 0;
      const v = Math.max(vLive, vTrail);

      if (v <= 0.004) {
        for (let sy = 0; sy < scale; sy++) {
          const orow = (gy * scale + sy) * ow + gx * scale;
          for (let sx = 0; sx < scale; sx++) hdr[orow + sx] = 0;
        }
        continue;
      }

      const swell = clamp(v * 0.88, 0, 1);
      const edgeGain = lerp(0.58, 0.96, swell);
      const cornerGain = lerp(0.36, 0.88, swell);

      for (let sy = 0; sy < scale; sy++) {
        const isEdgeY = sy === 0 || sy === scale - 1;
        const orow = (gy * scale + sy) * ow + gx * scale;
        for (let sx = 0; sx < scale; sx++) {
          const isEdgeX = sx === 0 || sx === scale - 1;
          let mask = 1.0;
          if (scale >= 3) {
            if (isEdgeX && isEdgeY) mask = cornerGain;
            else if (isEdgeX || isEdgeY) mask = edgeGain;
          }
          hdr[orow + sx] = v * mask;
        }
      }
    }
  }

  blurSeparable(hdr, tmp, bloomTight, ow, oh, kTight);
  blurSeparable(bloomTight, tmp, bloomMid, ow, oh, kMid);

  const d2 = downsample2(bloomMid, ow, oh);
  const w2 = ow >> 1, h2 = oh >> 1;
  const d4 = downsample2(d2, w2, h2);
  const w4 = w2 >> 1, h4 = h2 >> 1;
  const t4 = new Float32Array(w4 * h4);
  const b4 = new Float32Array(w4 * h4);
  blurSeparable(d4, t4, b4, w4, h4, kWide);

  const rOut = cornerRadius;
  const invOw = 1 / ow, invOh = 1 / oh;

  for (let y = 0; y < oh; y++) {
    const vCoord = (y + 0.5) * invOh;
    const ny = vCoord * 2 - 1;
    const row = y * ow;
    for (let x = 0; x < ow; x++) {
      const uCoord = (x + 0.5) * invOw;
      const nx = uCoord * 2 - 1;
      const i = row + x;

      const qx = Math.abs(x - (ow - 1) * 0.5) - ((ow - 1) * 0.5 - rOut);
      const qy = Math.abs(y - (oh - 1) * 0.5) - ((oh - 1) * 0.5 - rOut);
      const rDist = Math.min(Math.max(qx, qy), 0) +
        Math.sqrt(Math.max(qx, 0) ** 2 + Math.max(qy, 0) ** 2) - rOut;

      const o4 = i * 4;
      if (rDist > 0.75) {
        outBuf[o4] = 8; outBuf[o4 + 1] = 10; outBuf[o4 + 2] = 14; outBuf[o4 + 3] = 0;
        continue;
      }

      const core = hdr[i];
      const bt = bloomTight[i];
      const bm = bloomMid[i];
      const bw = sampleBilinear(b4, w4, h4, uCoord, vCoord);

      const vig = clamp(1.0 - 0.30 * (nx * nx * 0.65 + ny * ny * 0.85), 0.48, 1.0);
      const bg = glassBg[i];

      // Luminous, heavenly P4 white phosphor halation with velvety deep obsidian darks!
      const lumCore = core * 1.06 + Math.max(0, bt - 0.08) * 0.26;
      const lumMid  = bm * 0.66;
      const lumWide = bw * 1.02;

      const btL = x > 0 ? bloomTight[i - 1] : bt;
      const btR = x < ow - 1 ? bloomTight[i + 1] : bt;

      let r = bg * 0.92 + (lumCore + (btL - bt) * 0.04 + lumMid * 0.95 + lumWide * 0.91) * vig;
      let g = bg * 0.97 + (lumCore + lumMid * 0.98 + lumWide * 0.95) * vig;
      let b = bg * 1.07 + (lumCore + (btR - bt) * 0.06 + lumMid * 1.03 + lumWide * 1.05) * vig;

      const tonemap = (c) => {
        if (c <= 0) return 0;
        const x2 = c * 1.12;
        const m = x2 / (1.0 + x2 * 0.43);
        return clamp(Math.pow(m, 0.90), 0, 1);
      };

      r = tonemap(r);
      g = tonemap(g);
      b = tonemap(b);

      if (rDist > -1.8) {
        const topGlint = clamp(0.58 - ny * 0.44, 0.16, 0.95);
        const rimAlpha = smoothstep(-1.8, -0.4, rDist) * 0.32 * topGlint;
        r = lerp(r, 0.88, rimAlpha);
        g = lerp(g, 0.92, rimAlpha);
        b = lerp(b, 0.98, rimAlpha);
      }

      outBuf[o4] = Math.round(r * 255);
      outBuf[o4 + 1] = Math.round(g * 255);
      outBuf[o4 + 2] = Math.round(b * 255);
      outBuf[o4 + 3] = 255;
    }
  }
}

function createScratch(gw, gh, scale, cornerRadius = 14) {
  const ow = gw * scale, oh = gh * scale;
  const glassBg = new Float32Array(ow * oh);
  for (let y = 0; y < oh; y++) {
    const v = y / oh;
    for (let x = 0; x < ow; x++) {
      const u = x / ow;
      const dx = (u - 0.60) * (ow / oh);
      const dy = v - 0.48;
      // Soft atmospheric mist right behind the towering monument
      const pool = Math.exp(-(dx * dx + dy * dy) / 0.52) * 0.044;
      glassBg[y * ow + x] = 0.004 + pool;
    }
  }
  return {
    hdr: new Float32Array(ow * oh),
    tmp: new Float32Array(ow * oh),
    bloomTight: new Float32Array(ow * oh),
    bloomMid: new Float32Array(ow * oh),
    kTight: makeGaussKernel(1.4),
    kMid: makeGaussKernel(7.2),
    kWide: makeGaussKernel(9.2),
    glassBg,
    cornerRadius,
  };
}

// ---------------------------------------------------------------------------
// FFmpeg Encoders (Exact centisecond GIF frame rate for glacial stately tempo!)
// ---------------------------------------------------------------------------
function writeRawToFfmpeg(args, framesGenerator) {
  return new Promise((resolve, reject) => {
    const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', ...args], {
      stdio: ['pipe', 'inherit', 'pipe'],
    });
    let errText = '';
    ff.stderr.on('data', (c) => (errText += c.toString()));
    ff.on('error', reject);
    ff.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}: ${errText}`))));
    (async () => {
      try {
        for await (const buf of framesGenerator()) {
          if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
        }
        ff.stdin.end();
      } catch (e) { ff.kill(); reject(e); }
    })();
  });
}

async function saveSinglePNG(rgbaBuf, w, h, outPath) {
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  await writeRawToFfmpeg(
    ['-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${w}x${h}`, '-i', 'pipe:0', '-frames:v', '1', outPath],
    async function* () { yield rgbaBuf; }
  );
}

async function renderSequenceToGIF({ name, gw, gh, scale, frames, fpsExpr, anglePreset, mode, outPath, supersample = 2, maxColors = 40 }) {
  const ow = gw * scale, oh = gh * scale;
  const t0 = Date.now();
  console.log(`[${name}] Rendering ${frames} glacial frames (${gw}x${gh} -> ${ow}x${oh} px @ ${fpsExpr} fps, preset=${anglePreset})...`);

  const grids = new Array(frames);
  for (let f = 0; f < frames; f++) {
    grids[f] = renderVirtualFrame({ gw, gh, loopT: f / frames, mode, anglePreset, supersample });
    if ((f + 1) % 16 === 0 || f === frames - 1) {
      process.stdout.write(`  raymarched ${f + 1}/${frames} (${((Date.now() - t0) / 1000).toFixed(1)}s)\r`);
    }
  }
  console.log('');

  // Seamless circular phosphor persistence (2 wrap passes)
  const trails = new Array(frames);
  let cur = new Float32Array(gw * gh);
  const decay = 0.52;
  for (let pass = 0; pass < 2; pass++) {
    for (let f = 0; f < frames; f++) {
      const g = grids[f];
      const next = new Float32Array(gw * gh);
      for (let i = 0; i < g.length; i++) {
        const carry = cur[i] * decay;
        const src = g[i] > 0.45 ? g[i] : 0;
        next[i] = src > carry ? src : carry;
      }
      if (pass === 1) trails[f] = cur;
      cur = next;
    }
  }

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const tmpRaw = outPath + '.raw';
  const tmpPal = outPath + '.pal.png';
  const scratch = createScratch(gw, gh, scale, mode === 'hero' ? 14 : 18);
  const rgba = Buffer.allocUnsafe(ow * oh * 4);
  const ws = fs.createWriteStream(tmpRaw);

  for (let f = 0; f < frames; f++) {
    composeCRTFrame(grids[f], trails[f], gw, gh, scale, rgba, scratch);
    if (!ws.write(Buffer.from(rgba))) await new Promise((r) => ws.once('drain', r));
  }
  await new Promise((r) => ws.end(r));

  console.log(`[${name}] Encoding optimal P4 white-phosphor GIF (${maxColors} colors)...`);
  await new Promise((resolve, reject) => {
    const p = spawn('ffmpeg', [
      '-y', '-loglevel', 'error',
      '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${ow}x${oh}`, '-r', String(fpsExpr), '-i', tmpRaw,
      '-vf', `palettegen=max_colors=${maxColors}:reserve_transparent=1:stats_mode=full`,
      tmpPal,
    ]);
    let e = '';
    p.stderr.on('data', (c) => (e += c));
    p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(e))));
  });

  await new Promise((resolve, reject) => {
    const p = spawn('ffmpeg', [
      '-y', '-loglevel', 'error',
      '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${ow}x${oh}`, '-r', String(fpsExpr), '-i', tmpRaw,
      '-i', tmpPal,
      '-lavfi', 'paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle:alpha_threshold=128',
      '-gifflags', '+transdiff+offsetting',
      '-loop', '0',
      outPath,
    ]);
    let e = '';
    p.stderr.on('data', (c) => (e += c));
    p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(e))));
  });

  fs.unlinkSync(tmpRaw);
  fs.unlinkSync(tmpPal);

  const bytes = fs.statSync(outPath).size;
  console.log(`[${name}] Saved ${outPath} — ${(bytes / 1024 / 1024).toFixed(2)} MB (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
}

// ---------------------------------------------------------------------------
// Main CLI
// ---------------------------------------------------------------------------
async function main() {
  const args = new Set(process.argv.slice(2));
  const anglePreset = args.has('--high') ? 'high' : 'low';

  // 16:9 widescreen cinema ratio: 296 x 166 @ 3x3 = 888 x 498 px
  const HERO_CFG = { gw: 296, gh: 166, scale: 3, mode: 'hero' };
  const EMBLEM_CFG = { gw: 148, gh: 148, scale: 3, mode: 'emblem' };

  if (args.has('--compare')) {
    const dir = path.resolve('C:/Users/Administrator/.gemini/antigravity/brain/d848bc2a-e9e1-4204-83cd-d7d8548389fc/scratch/preview_mono');
    fs.mkdirSync(dir, { recursive: true });
    const { gw, gh, scale, mode } = HERO_CFG;
    const scratch = createScratch(gw, gh, scale, 14);
    const rgba = Buffer.allocUnsafe(gw * scale * gh * scale * 4);
    for (const preset of ['low', 'high']) {
      for (const t of [0.0, 0.5]) {
        const g = renderVirtualFrame({ gw, gh, loopT: t, mode, anglePreset: preset, supersample: 2 });
        composeCRTFrame(g, null, gw, gh, scale, rgba, scratch);
        const p = path.join(dir, `mono_${preset}_${Math.round(t * 100)}.png`);
        await saveSinglePNG(rgba, gw * scale, gh * scale, p);
        console.log('Saved:', p);
      }
    }
    return;
  }

  if (args.has('--preview')) {
    const dir = args.has('--out-scratch')
      ? path.resolve('C:/Users/Administrator/.gemini/antigravity/brain/d848bc2a-e9e1-4204-83cd-d7d8548389fc/scratch/preview_mono')
      : path.join(ROOT, '.preview');
    fs.mkdirSync(dir, { recursive: true });
    const { gw, gh, scale, mode } = HERO_CFG;
    const scratch = createScratch(gw, gh, scale, 14);
    const rgba = Buffer.allocUnsafe(gw * scale * gh * scale * 4);
    for (let k = 0; k < 4; k++) {
      const g = renderVirtualFrame({ gw, gh, loopT: k / 4, mode, anglePreset, supersample: 2 });
      composeCRTFrame(g, null, gw, gh, scale, rgba, scratch);
      const p = path.join(dir, `phase_${k}.png`);
      await saveSinglePNG(rgba, gw * scale, gh * scale, p);
      console.log('Saved:', p);
    }
    return;
  }

  const doHero = !args.has('--emblem-only');
  const doEmblem = !args.has('--hero-only');

  // 58 frames @ 100/14 fps (14cs per frame) => 8.12 SECOND GLACIAL, WEIGHTY CINEMA LOOP (<5MB Camo-safe!)
  if (doHero) {
    await renderSequenceToGIF({
      name: 'hero-crt',
      ...HERO_CFG,
      frames: 58,
      fpsExpr: '100/14',
      anglePreset,
      supersample: 2,
      maxColors: 32,
      outPath: path.join(OUT_DIR, 'hero-crt.gif'),
    });
  }

  if (doEmblem) {
    await renderSequenceToGIF({
      name: 'emblem-3d',
      ...EMBLEM_CFG,
      frames: 58,
      fpsExpr: '100/14',
      anglePreset,
      supersample: 2,
      maxColors: 32,
      outPath: path.join(OUT_DIR, 'emblem-3d.gif'),
    });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
