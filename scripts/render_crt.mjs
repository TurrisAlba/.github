/**
 * TurrisAlba — Endfield Anchor / Aggeloi Inspired 3D White-Phosphor Pixel-CRT Renderer
 *
 * Zero external JS dependencies (Node.js built-ins + ffmpeg for GIF encoding).
 * Aesthetic:
 *   - Pure P4 White-Phosphor HDR optical bloom (halation), ZERO red, ZERO horizontal scanlines
 *   - Isotropic glowing square phosphor cells + gentle 4x4 ordered Bayer dithering
 *   - Monumental megastructure composition (~92% towering diagonal 3D emblem, ~8% micro telemetry)
 *   - Inspired by Arknights: Endfield Anchors & Aggeloi (palecore / paletent / palesent / agtrinit):
 *       * Fractured stacked twisted-plate monolithic sword-obelisk with glowing seam leaks
 *       * Ruptured central singularity core + piercing white anamorphic lens flare needle
 *       * Triple-layer concentric depth-tested 3D angelic halo rings with trinity nodes
 *       * Faceted articulated armor-plate twin 3D serpents with luminous inner energy seams
 *       * 26 independently orbiting & tumbling fractured 3D polyhedral debris shards
 *       * Ethereal ascending/descending Bayer-dithered phosphor erosion filaments (wisps)
 *       * 5-layer polyrhythmic seamless animation:
 *           1. Twin serpents crawling +360° with counter-phase radial constrict waves,
 *              axial surge, nodding/darting faceted viper head & whipping barbed tails
 *           2. Segmented Anchor-Sword levitating + counter-rotating (-180° seamless)
 *           3. Faceted 3D Celtic triquetra wings breathing with dihedral wingbeat & tip roll
 *           4. Tumbling fractured orbital shards + counter-rotating triple halo rings
 *           5. Precessing volumetric 3D CRT tomography scan wave + circular afterglow trails
 *
 * Usage:
 *   node scripts/render_crt.mjs --preview          # Fast 4-phase hero inspection PNGs
 *   node scripts/render_crt.mjs                    # Render hero-crt.gif & emblem-3d.gif
 *   node scripts/render_crt.mjs --hero-only        # Render hero-crt.gif only
 *   node scripts/render_crt.mjs --emblem-only      # Render emblem-3d.gif only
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

function packTubeGroup(chains, pad = 0.025) {
  const segs = [];
  let minX = 1e9, minY = 1e9, minZ = 1e9;
  let maxX = -1e9, maxY = -1e9, maxZ = -1e9;
  for (const chain of chains) {
    for (let i = 0; i < chain.length - 1; i++) {
      const a = chain[i];
      const b = chain[i + 1];
      const bx = b[0] - a[0];
      const by = b[1] - a[1];
      const bz = b[2] - a[2];
      const len2 = bx * bx + by * by + bz * bz;
      if (len2 < 1e-10) continue;
      const invLen2 = 1 / len2;
      const rMax = Math.max(a[3], b[3]);
      const sxMin = Math.min(a[0], b[0]) - rMax;
      const sxMax = Math.max(a[0], b[0]) + rMax;
      const syMin = Math.min(a[1], b[1]) - rMax;
      const syMax = Math.max(a[1], b[1]) + rMax;
      const szMin = Math.min(a[2], b[2]) - rMax;
      const szMax = Math.max(a[2], b[2]) + rMax;
      if (sxMin < minX) minX = sxMin;
      if (sxMax > maxX) maxX = sxMax;
      if (syMin < minY) minY = syMin;
      if (syMax > maxY) maxY = syMax;
      if (szMin < minZ) minZ = szMin;
      if (szMax > maxZ) maxZ = szMax;
      segs.push(
        a[0], a[1], a[2],
        bx, by, bz,
        invLen2,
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

// Deterministic 3D mineral fracture noise for crisp brutalist Aggeloi basalt-porcelain texture
function hash3(ix, iy, iz) {
  let n = (ix * 374761393 + iy * 668265263 + iz * 2147483647) | 0;
  n = (n ^ (n >> 13)) * 1274126177;
  return ((n ^ (n >> 16)) >>> 0) / 4294967295;
}
function noise3(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const uz = fz * fz * (3 - 2 * fz);
  return lerp(
    lerp(
      lerp(hash3(ix, iy, iz), hash3(ix + 1, iy, iz), ux),
      lerp(hash3(ix, iy + 1, iz), hash3(ix + 1, iy + 1, iz), ux),
      uy
    ),
    lerp(
      lerp(hash3(ix, iy, iz + 1), hash3(ix + 1, iy, iz + 1), ux),
      lerp(hash3(ix, iy + 1, iz + 1), hash3(ix + 1, iy + 1, iz + 1), ux),
      uy
    ),
    uz
  );
}

// ---------------------------------------------------------------------------
// Deterministic Fractured Floating Debris Shards (26 Endfield Anchor Splinters!)
// ---------------------------------------------------------------------------
const SHARD_DEFS = [];
{
  let seed = 0xe9df1e1d;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };
  for (let i = 0; i < 26; i++) {
    const isCoreCluster = i < 14;
    const isUpper = i >= 14 && i < 20;
    const baseY = isCoreCluster
      ? 0.28 + (rand() - 0.5) * 0.44
      : isUpper
        ? 0.62 + rand() * 0.42
        : -0.15 - rand() * 0.80;
    const rad = isCoreCluster
      ? 0.24 + rand() * 0.36
      : 0.16 + rand() * 0.30;
    SHARD_DEFS.push({
      ang0: rand() * TAU,
      rad,
      baseY,
      orbitSpeed: (rand() < 0.55 ? 1 : -1) * (rand() < 0.72 ? 1 : 2), // integer harmonic!
      bobAmp: 0.025 + rand() * 0.045,
      bobPhase: rand() * TAU,
      spinX: (rand() < 0.5 ? 1 : -1) * (1 + (rand() < 0.4 ? 1 : 0)),
      spinY: (rand() < 0.5 ? 1 : -1) * 1,
      sx: 0.014 + rand() * 0.022,
      sy: 0.032 + rand() * 0.056, // elongated jagged obsidian-marble wedge splinter!
      sz: 0.010 + rand() * 0.016,
      phase0: rand() * TAU,
      glowSeam: rand() < 0.35,
    });
  }
}

// Deterministic floating phosphor dust motes
const DUST = [];
{
  let seed = 0x7a1ba99;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };
  for (let i = 0; i < 72; i++) {
    DUST.push({
      ang: rand() * TAU,
      rad: 0.28 + rand() * 1.12,
      y: -1.35 + rand() * 2.65,
      speed: (rand() < 0.5 ? 1 : -1) * (rand() < 0.75 ? 1 : 2),
      phase: rand() * TAU,
      bright: 0.20 + rand() * 0.62,
    });
  }
}

// Ethereal Endfield erosion wisp tendrils streaming off upper & lower fractured spire tips
const WISPS = [];
{
  let seed = 0xa99e101;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };
  // 8 rising wisps above core + 8 descending wisps hugging lower fractured blade
  for (let i = 0; i < 16; i++) {
    const upper = i < 8;
    WISPS.push({
      upper,
      ang0: (i % 8) * (TAU / 8) + (rand() - 0.5) * 0.45,
      rBase: upper ? 0.14 + rand() * 0.14 : 0.10 + rand() * 0.14,
      rSpread: upper ? 0.24 + rand() * 0.16 : 0.05 + rand() * 0.10,
      yStart: upper ? 0.34 + rand() * 0.14 : 0.18 - rand() * 0.16,
      yEnd: upper ? 0.96 + rand() * 0.42 : -1.12 - rand() * 0.24,
      waveFreq: 2.0 + rand() * 2.0,
      phase: rand() * TAU,
      bright: 0.22 + rand() * 0.30,
    });
  }
}

// ---------------------------------------------------------------------------
// Per-Frame Polyrhythmic 3D Geometry Builder (Anchor-Sword + Aggeloi Serpents + Shards)
// ---------------------------------------------------------------------------
const CORE_Y = 0.295; // Ruptured Anchor singularity heart right at the crossguard plane!
let FRAME_STATE = null;

function buildDynamicFrameState(loopT) {
  const ph = loopT * TAU;

  // === LAYER 1: Fractured Monolithic Anchor-Sword (levitation + seamless -180° counter-spin) ===
  const swordBobY = 0.028 * Math.sin(ph);
  const swordYaw = -loopT * PI;
  const swordCos = Math.cos(-swordYaw);
  const swordSin = Math.sin(-swordYaw);
  const coreY = CORE_Y + swordBobY * 0.55; // inner singularity lags gently inside the rupture!

  // === LAYER 2: Twin Living Articulated Aggeloi Serpents (+360° crawl + counter-phase writhing!) ===
  const serpOrbit = ph;
  const sc = Math.cos(serpOrbit), ss = Math.sin(serpOrbit);
  const rotSerp = (lx, ly, lz, r, u) => [
    lx * sc + lz * ss,
    ly,
    -lx * ss + lz * sc,
    r,
    u,
  ];

  function livingHelixPt(s, phaseOffset, strandSign) {
    // Stretches gracefully from neck crossing (+0.34) down the towering lower obelisk (-0.70)!
    let y = 0.345 - 1.045 * (0.72 * s + 0.28 * (1 - (1 - s) * (1 - s)));
    const midEnv = Math.sin(clamp(s, 0, 1) * PI);
    const bodyEnv = smoothstep(0.0, 0.12, s);

    // Bold climbing axial surge — coils visibly crawl & bunch up the fractured spire!
    y += 0.068 * midEnv * Math.sin(s * 2.6 * PI + ph * 2.0 + phaseOffset);

    // Organic sinuous angular slither (NEVER a rigid helix!)
    const twistWave = 0.54 * bodyEnv * Math.sin(s * 2.2 * PI + ph * 2.0 + phaseOffset);
    const theta = s * 3.35 * PI + phaseOffset + twistWave;

    // Counter-phase radial constrict / expand breathing wave (one snake flares out while the other hugs tight!)
    const breathWave = 1.0
      + 0.26 * midEnv * Math.sin(s * 2.2 * PI + ph * 2.0 + (strandSign > 0 ? 0 : PI))
      + 0.08 * bodyEnv * Math.sin(s * 4.0 * PI + ph * 1.0 + phaseOffset);

    // Generous muscular radius clearing the wide faceted Anchor obelisk plates
    const rx = lerp(0.205, 0.082, Math.pow(s, 0.86)) * breathWave;
    const rz = lerp(0.192, 0.082, Math.pow(s, 0.86)) * breathWave;

    // Articulated armored thickness wave
    const rPulse = 1.0 + 0.14 * Math.sin(s * 3.0 * PI + ph * 2.0 + phaseOffset);
    const r = lerp(0.047, 0.019, Math.pow(s, 1.05)) * rPulse;

    const u = 0.72 * (1 - s);
    return rotSerp(rx * Math.sin(theta), y, rz * Math.cos(theta), r, u);
  }

  // --- STRAND A: Counter-arching coiled neck flexing beneath the viper head's jaw ---
  const aFlex = Math.sin(ph * 2.0 + 0.85);
  const aSway = Math.cos(ph);
  const strandACrest = [
    rotSerp(-0.204 - 0.042 * aFlex, 0.528 + 0.040 * aFlex, 0.016 + 0.044 * aSway, 0.014, 0.87),
    rotSerp(-0.232 - 0.030 * aFlex, 0.478 + 0.026 * aFlex, 0.070 + 0.030 * aSway, 0.039, 0.82),
    rotSerp(-0.196 - 0.015 * aFlex, 0.426 + 0.014 * aFlex, 0.128 + 0.014 * aSway, 0.045, 0.78),
    rotSerp(-0.114,                 0.382,                 0.168,                 0.047, 0.74),
  ];
  const N_HELIX = 40;
  const strandAHelix = [];
  for (let i = 0; i <= N_HELIX; i++) strandAHelix.push(livingHelixPt(i / N_HELIX, 0, +1));

  const tWA = Math.sin(ph * 2.0), tWA2 = Math.cos(ph * 2.0);
  const strandATail = [
    rotSerp(-0.058 - 0.022 * tWA, -0.746 + 0.014 * tWA2, -0.072 + 0.026 * tWA2, 0.016, 0.06),
    rotSerp(-0.108 - 0.048 * tWA, -0.808 + 0.024 * tWA2, -0.038 + 0.044 * tWA2, 0.012, 0.03),
    rotSerp(-0.136 - 0.072 * tWA, -0.878 + 0.034 * tWA2, -0.010 + 0.060 * tWA2, 0.0035, 0.00),
  ];
  const barbLeft = evalCatmullRom([
    rotSerp(-0.094 - 0.040 * tWA, -0.796 + 0.020 * tWA2, -0.042 + 0.038 * tWA2, 0.0095, 0.03),
    rotSerp(-0.070 - 0.030 * tWA, -0.830 + 0.026 * tWA2, -0.024 + 0.032 * tWA2, 0.006, 0.02),
    rotSerp(-0.052 - 0.022 * tWA, -0.844 + 0.030 * tWA2, -0.012 + 0.024 * tWA2, 0.003, 0.01),
  ], 4);

  // --- STRAND B: Grand arched Ouroboros crest + fierce faceted Aggeloi viper head! ---
  const hoodLift  = Math.sin(ph * 2.0);
  const headNod   = Math.sin(ph * 2.0 - 0.72);
  const headDart  = Math.cos(ph * 2.0 - 0.42);
  const headSwayZ = Math.sin(ph + 0.55);

  const hSnoutL = [-0.312 - 0.048 * headDart, 0.518 - 0.052 * headNod,  0.058 + 0.048 * headSwayZ];
  const hMidL   = [-0.236 - 0.030 * headDart, 0.684 + 0.034 * hoodLift, 0.046 + 0.032 * headSwayZ];
  const hCrownL = [-0.180 - 0.018 * headDart, 0.774 + 0.052 * hoodLift, 0.032 + 0.018 * headSwayZ];

  const strandBHead = [
    rotSerp(hSnoutL[0], hSnoutL[1], hSnoutL[2], 0.0045, 1.00),
    rotSerp(lerp(hSnoutL[0], hMidL[0], 0.46), lerp(hSnoutL[1], hMidL[1], 0.48), lerp(hSnoutL[2], hMidL[2], 0.5), 0.032, 0.98),
    rotSerp(hMidL[0], hMidL[1], hMidL[2], 0.055, 0.96),
    rotSerp(hCrownL[0], hCrownL[1], hCrownL[2], 0.060, 0.94),
    rotSerp(-0.098, 0.846 + 0.054 * hoodLift,  0.016 + 0.008 * headSwayZ, 0.051, 0.91),
    rotSerp( 0.018, 0.880 + 0.052 * hoodLift, -0.004,                     0.049, 0.88),
    rotSerp( 0.142 + 0.020 * hoodLift, 0.838 + 0.034 * hoodLift, -0.028,  0.048, 0.85),
    rotSerp( 0.230 + 0.030 * hoodLift, 0.736 + 0.016 * hoodLift, -0.060,  0.048, 0.82),
    rotSerp( 0.252 + 0.026 * headDart, 0.606,                    -0.096,  0.048, 0.79),
    rotSerp( 0.208 + 0.012 * headDart, 0.482,                    -0.134,  0.047, 0.76),
    rotSerp( 0.118,                    0.394,                    -0.166,  0.047, 0.74),
  ];

  // Dynamic cheek-locked orthonormal frame for fierce carved viper eye slits
  const eyeCenter = rotSerp(hMidL[0], hMidL[1], hMidL[2], 0, 0);
  const snoutW = rotSerp(hSnoutL[0], hSnoutL[1], hSnoutL[2], 0, 0);
  const crownW = rotSerp(hCrownL[0], hCrownL[1], hCrownL[2], 0, 0);
  let tx = snoutW[0] - crownW[0], ty = snoutW[1] - crownW[1], tz = snoutW[2] - crownW[2];
  const it = 1 / (Math.sqrt(tx * tx + ty * ty + tz * tz) + 1e-9);
  tx *= it; ty *= it; tz *= it;
  let czx = ss, czy = 0, czz = sc;
  const dotTC = tx * czx + ty * czy + tz * czz;
  czx -= tx * dotTC; czy -= ty * dotTC; czz -= tz * dotTC;
  const icz = 1 / (Math.sqrt(czx * czx + czy * czy + czz * czz) + 1e-9);
  czx *= icz; czy *= icz; czz *= icz;
  const ux = ty * czz - tz * czy;
  const uy = tz * czx - tx * czz;
  const uz = tx * czy - ty * czx;

  const strandBHelix = [];
  for (let i = 0; i <= N_HELIX; i++) strandBHelix.push(livingHelixPt(i / N_HELIX, PI, -1));

  const tWB = Math.sin(ph * 2.0 + PI), tWB2 = Math.cos(ph * 2.0 + PI);
  const strandBTail = [
    rotSerp( 0.058 + 0.022 * tWB, -0.746 + 0.014 * tWB2,  0.072 - 0.026 * tWB2, 0.016, 0.06),
    rotSerp( 0.108 + 0.048 * tWB, -0.808 + 0.024 * tWB2,  0.038 - 0.044 * tWB2, 0.012, 0.03),
    rotSerp( 0.136 + 0.072 * tWB, -0.878 + 0.034 * tWB2,  0.010 - 0.060 * tWB2, 0.0035, 0.00),
  ];
  const barbRight = evalCatmullRom([
    rotSerp( 0.094 + 0.040 * tWB, -0.796 + 0.020 * tWB2,  0.042 - 0.038 * tWB2, 0.0095, 0.03),
    rotSerp( 0.070 + 0.030 * tWB, -0.830 + 0.026 * tWB2,  0.024 - 0.032 * tWB2, 0.006, 0.02),
    rotSerp( 0.052 + 0.022 * tWB, -0.844 + 0.030 * tWB2,  0.012 - 0.024 * tWB2, 0.003, 0.01),
  ], 4);

  const serpA = packTubeGroup([evalCatmullRom([...strandACrest, ...strandAHelix, ...strandATail], 2), barbLeft], 0.030);
  const serpB = packTubeGroup([evalCatmullRom([...strandBHead, ...strandBHelix, ...strandBTail], 2), barbRight], 0.030);

  // === LAYER 3: Twin Faceted 3D Celtic Triquetra Halo-Wings (independent dihedral wingbeat!) ===
  const wingYaw   = 0.22 * Math.sin(ph);
  const wingFlap  = -0.34 + 0.34 * Math.sin(ph - 0.65);
  const wingRoll  = 0.11 * Math.sin(ph - 1.25);
  const wingLiftY = 0.040 * Math.sin(ph - 0.85);
  const wc = Math.cos(wingYaw), ws = Math.sin(wingYaw);
  const fc = Math.cos(wingFlap), fs = Math.sin(wingFlap);
  const rc = Math.cos(wingRoll), rs = Math.sin(wingRoll);

  function buildWing(side) {
    const rw = 0.0165;
    const zw = 0.028;
    const hingeX = 0.285;
    const hingeY = 0.365;

    const mapPt = (lx, ly, lz, r = rw, u = 0.5) => {
      const dx0 = lx - hingeX;
      const dy0 = ly - hingeY;
      const dx1 = dx0 * rc - dy0 * rs;
      const dy1 = dx0 * rs + dy0 * rc;
      const dx2 = dx1 * fc - lz * fs;
      const dz2 = dx1 * fs + lz * fc;
      const wx0 = side * (hingeX + dx2);
      const wy0 = hingeY + dy1 + wingLiftY;
      const wz0 = dz2 - 0.012;
      return [wx0 * wc + wz0 * ws, wy0, -wx0 * ws + wz0 * wc, r, u];
    };

    const arc02 = evalCatmullRom([
      mapPt(0.625, 0.440,  0.000, rw * 0.72, 0.88),
      mapPt(0.525, 0.464,  zw,    rw,        0.78),
      mapPt(0.422, 0.448, -zw,    rw,        0.70),
      mapPt(0.356, 0.362,  zw,    rw,        0.62),
      mapPt(0.324, 0.252, -zw,    rw,        0.54),
      mapPt(0.298, 0.126,  0.000, rw * 0.72, 0.46),
    ], 4);

    const arc21 = evalCatmullRom([
      mapPt(0.298, 0.126,  0.000, rw * 0.72, 0.46),
      mapPt(0.384, 0.198,  zw,    rw,        0.54),
      mapPt(0.454, 0.292, -zw,    rw,        0.62),
      mapPt(0.468, 0.392,  zw,    rw,        0.70),
      mapPt(0.442, 0.478, -zw,    rw,        0.78),
      mapPt(0.386, 0.520,  0.000, rw * 0.76, 0.84),
    ], 4);

    const arc10 = evalCatmullRom([
      mapPt(0.386, 0.520,  0.000, rw * 0.76, 0.84),
      mapPt(0.322, 0.466,  zw,    rw,        0.78),
      mapPt(0.298, 0.368, -zw,    rw,        0.70),
      mapPt(0.348, 0.288,  zw,    rw,        0.64),
      mapPt(0.474, 0.302,  zw,    rw,        0.72),
      mapPt(0.562, 0.368, -zw,    rw,        0.80),
      mapPt(0.625, 0.440,  0.000, rw * 0.72, 0.88),
    ], 4);

    const innerBar = evalCatmullRom([
      mapPt(0.278, 0.366,  0.000,     rw * 0.78, 0.56),
      mapPt(0.328, 0.366,  zw * 0.72, rw * 0.88, 0.62),
      mapPt(0.402, 0.362, -zw * 0.95, rw * 0.88, 0.68),
      mapPt(0.498, 0.372, -zw * 0.70, rw * 0.84, 0.74),
      mapPt(0.560, 0.402,  0.004,     rw * 0.64, 0.80),
    ], 3);

    return [arc02, arc21, arc10, innerBar];
  }

  const wingLeft = packTubeGroup(buildWing(-1), 0.030);
  const wingRight = packTubeGroup(buildWing(1), 0.030);

  // === LAYER 4: 26 Independently Orbiting & Tumbling Fractured Anchor Shards ===
  // Packed Float64Array: cx, cy, cz, invSx, invSy, invSz, minS, cY, sY, cX, sX, rBound, glowFlag
  const shardArr = new Float64Array(SHARD_DEFS.length * 13);
  let shMinX = 1e9, shMaxX = -1e9, shMinY = 1e9, shMaxY = -1e9, shMinZ = 1e9, shMaxZ = -1e9;
  for (let i = 0; i < SHARD_DEFS.length; i++) {
    const d = SHARD_DEFS[i];
    const ang = d.ang0 + ph * d.orbitSpeed;
    const rad = d.rad * (1.0 + 0.08 * Math.sin(ph * 2.0 + d.bobPhase));
    const cx = rad * Math.cos(ang);
    const cz = rad * Math.sin(ang);
    const cy = d.baseY + d.bobAmp * Math.sin(ph + d.bobPhase);
    const ax = d.phase0 + ph * d.spinX;
    const ay = d.phase0 * 1.7 + ph * d.spinY;
    const rb = Math.max(d.sx, d.sy, d.sz) * 1.15;
    const o = i * 13;
    shardArr[o]     = cx;
    shardArr[o + 1] = cy;
    shardArr[o + 2] = cz;
    shardArr[o + 3] = 1 / d.sx;
    shardArr[o + 4] = 1 / d.sy;
    shardArr[o + 5] = 1 / d.sz;
    shardArr[o + 6] = Math.min(d.sx, d.sy, d.sz) * 0.58;
    shardArr[o + 7] = Math.cos(ay);
    shardArr[o + 8] = Math.sin(ay);
    shardArr[o + 9] = Math.cos(ax);
    shardArr[o + 10] = Math.sin(ax);
    shardArr[o + 11] = rb;
    shardArr[o + 12] = d.glowSeam ? 1 : 0;
    if (cx - rb < shMinX) shMinX = cx - rb;
    if (cx + rb > shMaxX) shMaxX = cx + rb;
    if (cy - rb < shMinY) shMinY = cy - rb;
    if (cy + rb > shMaxY) shMaxY = cy + rb;
    if (cz - rb < shMinZ) shMinZ = cz - rb;
    if (cz + rb > shMaxZ) shMaxZ = cz + rb;
  }

  const minX = Math.min(-0.18, serpA.minX, serpB.minX, wingLeft.minX, wingRight.minX, shMinX) - 0.04;
  const maxX = Math.max( 0.18, serpA.maxX, serpB.maxX, wingLeft.maxX, wingRight.maxX, shMaxX) + 0.04;
  const minY = Math.min(-1.26 + swordBobY, serpA.minY, serpB.minY, wingLeft.minY, wingRight.minY, shMinY) - 0.04;
  const maxY = Math.max( 1.24 + swordBobY, serpA.maxY, serpB.maxY, wingLeft.maxY, wingRight.maxY, shMaxY) + 0.04;
  const minZ = Math.min(-0.18, serpA.minZ, serpB.minZ, wingLeft.minZ, wingRight.minZ, shMinZ) - 0.04;
  const maxZ = Math.max( 0.18, serpA.maxZ, serpB.maxZ, wingLeft.maxZ, wingRight.maxZ, shMaxZ) + 0.04;

  // Inner spinning singularity crystal orientation
  const coreYaw = ph * 2.0;

  return {
    ph, loopT,
    swordBobY, swordCos, swordSin,
    coreY, coreCos: Math.cos(coreYaw), coreSin: Math.sin(coreYaw),
    serpA, serpB, wingLeft, wingRight,
    shards: { data: shardArr, count: SHARD_DEFS.length, minX: shMinX - 0.02, maxX: shMaxX + 0.02, minY: shMinY - 0.02, maxY: shMaxY + 0.02, minZ: shMinZ - 0.02, maxZ: shMaxZ + 0.02 },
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

    const pax = x - dArr[o];
    const pay = y - dArr[o + 1];
    const paz = z - dArr[o + 2];
    const bx = dArr[o + 3];
    const by = dArr[o + 4];
    const bz = dArr[o + 5];
    let h = (pax * bx + pay * by + paz * bz) * dArr[o + 6];
    if (h < 0) h = 0;
    else if (h > 1) h = 1;
    const dx = pax - bx * h;
    const dy = pay - by * h;
    const dz = paz - bz * h;
    const r = dArr[o + 7] + dArr[o + 8] * h;
    // Slight polygonal/octahedral facet pinch (Endfield Aggeloi chiseled mineral silhouette!)
    const euclid = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const l1 = (Math.abs(dx) + Math.abs(dy) + Math.abs(dz)) * 0.62;
    const dist = lerp(euclid, l1, 0.24) - r;
    if (dist < minD) {
      minD = dist;
      bestU = dArr[o + 9] + dArr[o + 10] * h;
    }
  }
  _hitU = bestU;
  return minD;
}

// ---------------------------------------------------------------------------
// ENDFIELD ANCHOR MONOLITHIC SWORD-OBELISK SDF
// Stacked, twisted, slanted faceted armor plates + dark glowing fracture seams
// + ruptured central core cavity housing a suspended blazing diamond singularity!
// ---------------------------------------------------------------------------
function sdAnchorSword(wx, wy, wz) {
  const st = FRAME_STATE;
  const y = wy - st.swordBobY;
  const r2 = wx * wx + wz * wz;
  if (r2 > 0.036 || y > 1.30 || y < -1.30) {
    const dr = Math.max(Math.sqrt(r2) - 0.11, 0);
    const dy = Math.max(-1.24 - y, 0, y - 1.22);
    return Math.sqrt(dr * dr + dy * dy);
  }
  const x0 = wx * st.swordCos + wz * st.swordSin;
  const z0 = -wx * st.swordSin + wz * st.swordCos;

  let d = 1e9;
  _hitSeam = 0;

  // Stacked slanted plate index (exact signature Endfield Anchor twisted-plate obelisk!)
  const platePitch = 0.086;
  const shearY = y + x0 * 0.26 - z0 * 0.18;
  const plateIdx = Math.floor(shearY / platePitch);
  const plateFrac = fract(shearY / platePitch); // [0, 1) within each stacked plate
  // Sharp alternating rotation twist per stacked armor slab!
  const pTwist = plateIdx * 0.26 + Math.sin(plateIdx * 2.3) * 0.18;
  const tc = Math.cos(pTwist), ts = Math.sin(pTwist);
  const px = Math.abs(x0 * tc + z0 * ts);
  const pz = Math.abs(-x0 * ts + z0 * tc);
  const ax = Math.abs(x0);
  const az = Math.abs(z0);

  // Subtle jagged step lip between adjacent stacked slabs
  const stepLip = 1.0 + 0.14 * (plateFrac - 0.5) + 0.09 * Math.sin(plateIdx * 3.7);
  // Razor fracture gap carved cleanly between plates!
  const seamDist = Math.min(plateFrac, 1.0 - plateFrac) * platePitch;
  const seamGroove = seamDist < 0.0085 ? (0.0085 - seamDist) * 1.45 : 0.0;

  // --- A. Upper Tower Spire Needle + Suspended Octahedral Diamond Pommel (y in [+0.365, +1.22]) ---
  if (y > 0.34 && y < 1.26) {
    // 1. Towering stacked-plate obelisk tip piercing skyward (Endfield Anchor silhouette!)
    if (y > 0.69) {
      const k = clamp((1.22 - y) / (1.22 - 0.69), 0, 1);
      const w = lerp(0.002, 0.056, Math.pow(k, 1.08)) * stepLip;
      const t = lerp(0.002, 0.044, Math.pow(k, 1.08)) * stepLip;
      const octa = (px / Math.max(w, 0.002) + pz / Math.max(t, 0.002) - 1.0) * Math.min(w, t) * 0.72;
      const clip = Math.max(y - 1.22, 0.71 - y);
      const spire = Math.max(octa + seamGroove, clip);
      if (spire < d) { d = spire; _hitSeam = seamGroove > 0.003 ? 1.0 : 0.0; }
    }

    // 2. Iconic TurrisAlba faceted diamond pommel crystal suspended at y = +0.605
    {
      const dy = Math.abs(y - 0.605);
      const pom = (ax / 0.078 + dy / 0.090 + az / 0.064 - 1.0) * 0.036;
      if (pom < d) { d = pom; _hitSeam = dy < 0.010 ? 0.85 : 0.0; }
    }

    // 3. Upper segmented collar rising above the ruptured Anchor Core (+0.370 .. +0.525)
    if (y < 0.55) {
      const k = clamp((y - 0.370) / (0.525 - 0.370), 0, 1);
      const w = lerp(0.088, 0.032, k) * stepLip;
      const t = lerp(0.068, 0.026, k) * stepLip;
      const slab = (px / Math.max(w, 0.002) + pz / Math.max(t, 0.002) - 1.0) * Math.min(w, t) * 0.72;
      const clip = Math.max(0.372 - y, y - 0.522);
      const neck = Math.max(slab + seamGroove, clip);
      if (neck < d) { d = neck; _hitSeam = seamGroove > 0.003 || y < 0.386 ? 1.0 : 0.0; }
    }
  }

  // --- B. Lower Fractured Plunging Anchor-Blade Obelisk (y in [-1.22, +0.225]) ---
  // Notice clean open RUPTURE CAVITY at y in [+0.225, +0.372] right where the blazing white core hovers!
  if (y < 0.25 && y > -1.26) {
    let w, t;
    if (y > -0.82) {
      const k = (0.222 - y) / (0.222 + 0.82);
      w = lerp(0.104, 0.044, Math.pow(k, 0.90)) * stepLip;
      t = lerp(0.066, 0.030, Math.pow(k, 0.90)) * stepLip;
    } else {
      const k = clamp((y + 1.22) / (-0.82 + 1.22), 0, 1);
      w = lerp(0.0018, 0.044, Math.pow(k, 0.92)) * lerp(1.0, stepLip, k);
      t = lerp(0.0018, 0.030, Math.pow(k, 0.92)) * lerp(1.0, stepLip, k);
    }

    // Blend sharp sword 6-facet bevel with twisted Anchor monolith plate facets!
    const swordPoly = (ax / Math.max(w, 0.002) + az / Math.max(t * 1.35, 0.002) - 1.0) * Math.min(w, t) * 0.72;
    const platePoly = (px / Math.max(w * 0.96, 0.002) + pz / Math.max(t * 1.15, 0.002) - 1.0) * Math.min(w, t) * 0.70;
    const shape = lerp(swordPoly, platePoly, 0.52);
    const yClip = Math.max(y - 0.222, -1.22 - y);
    let blade = Math.max(shape + seamGroove, yClip);

    // Classic TurrisAlba pierced hollow central fuller channel carved down the fractured spire!
    if (y < 0.18 && y > -0.86) {
      const k = clamp((0.18 - y) / (0.18 + 0.86), 0, 1);
      const fw = lerp(0.024, 0.012, k);
      const fdx = ax - fw;
      const fdy = Math.max(y - 0.175, -0.84 - y);
      const fuller = Math.min(Math.max(fdx, fdy), 0) +
        Math.sqrt(Math.max(fdx, 0) ** 2 + Math.max(fdy, 0) ** 2) - 0.003;
      blade = Math.max(blade, -fuller);
    }

    if (blade < d) {
      d = blade;
      _hitSeam = (seamGroove > 0.003 || y > 0.206) ? 1.0 : 0.0;
    }
  }

  return d;
}

// Blazing suspended octahedral singularity crystal inside the ruptured Anchor Core!
function sdSingularityCore(wx, wy, wz) {
  const st = FRAME_STATE;
  const dy = wy - st.coreY;
  if (Math.abs(dy) > 0.12 || wx * wx + wz * wz > 0.015) return 0.2;
  const x = Math.abs(wx * st.coreCos + wz * st.coreSin);
  const z = Math.abs(-wx * st.coreSin + wz * st.coreCos);
  const pulse = 1.0 + 0.14 * Math.sin(st.ph * 2.0);
  const r = 0.044 * pulse;
  return (x + Math.abs(dy) * 0.88 + z - r) * 0.58;
}

// Fast 26 floating faceted octahedral/wedge Anchor debris shards
function evalShards(x, y, z, currentBest) {
  const sg = FRAME_STATE.shards;
  const bd = sdBoxBound(x, y, z, sg);
  if (bd >= currentBest) return currentBest;
  const a = sg.data;
  const n = sg.count;
  let minD = currentBest;
  for (let i = 0; i < n; i++) {
    const o = i * 13;
    const dx = x - a[o], dy = y - a[o + 1], dz = z - a[o + 2];
    const rb = a[o + 11];
    if (Math.abs(dx) > rb + minD || Math.abs(dy) > rb + minD || Math.abs(dz) > rb + minD) continue;
    // Rotate into shard local frame
    const rx = dx * a[o + 7] + dz * a[o + 8];
    const rz0 = -dx * a[o + 8] + dz * a[o + 7];
    const ry = dy * a[o + 9] + rz0 * a[o + 10];
    const rz = -dy * a[o + 10] + rz0 * a[o + 9];
    // Sharp scaled octahedral crystal splinter!
    const dist = (Math.abs(rx) * a[o + 3] + Math.abs(ry) * a[o + 4] + Math.abs(rz) * a[o + 5] - 1.0) * a[o + 6];
    if (dist < minD) {
      minD = dist;
      _hitSeam = a[o + 12];
    }
  }
  return minD;
}

function sdEyeSlits(x, y, z) {
  const e = FRAME_STATE.eye;
  const rx = x - e.cx, ry = y - e.cy, rz = z - e.cz;
  if (rx * rx + ry * ry + rz * rz > 0.014) return 0.1;
  const lt = rx * e.tx + ry * e.ty + rz * e.tz;
  const lu = rx * e.ux + ry * e.uy + rz * e.uz;
  const lc = Math.abs(rx * e.czx + ry * e.czy + rz * e.czz) - 0.047;
  return (Math.sqrt((lu / 0.017) ** 2 + (lt / 0.034) ** 2 + (lc / 0.030) ** 2) - 1.0) * 0.014;
}

// mat: 1=anchorSword, 2=serpA, 5=serpB, 3=wing, 4=eye, 6=singularityCore, 7=floatingShard
let _hitMat = 0;
function mapScene(x, y, z, wantDetails = false) {
  const st = FRAME_STATE;
  let d = sdAnchorSword(x, y, z);
  let mat = 1;
  let u = clamp((y - st.swordBobY + 1.22) / 2.44, 0, 1);
  let seam = _hitSeam;

  const dc = sdSingularityCore(x, y, z);
  if (dc < d) { d = dc; mat = 6; seam = 1.0; }

  const prevU1 = _hitU;
  const dsa = evalTubeGroup(x, y, z, st.serpA, d);
  if (dsa < d) {
    // Articulated Aggeloi chevron armor plate groove!
    const segPhase = fract(_hitU * 26.0 - st.loopT * 2.0);
    const groove = Math.min(segPhase, 1.0 - segPhase);
    const notch = groove < 0.09 ? (0.09 - groove) * 0.045 : 0;
    d = dsa + notch;
    mat = 2; u = _hitU;
    seam = groove < 0.09 ? 1.0 : 0.0;
  } else {
    _hitU = prevU1;
  }

  const prevU2 = _hitU;
  const dsb = evalTubeGroup(x, y, z, st.serpB, d);
  if (dsb < d) {
    const isHead = _hitU > 0.91;
    const segPhase = fract(_hitU * 26.0 - st.loopT * 2.0 + 0.5);
    const groove = Math.min(segPhase, 1.0 - segPhase);
    const notch = (!isHead && groove < 0.09) ? (0.09 - groove) * 0.045 : 0;
    d = dsb + notch;
    mat = 5; u = _hitU;
    seam = (!isHead && groove < 0.09) ? 1.0 : 0.0;
    if (y > 0.56 && y < 0.84) {
      const de = sdEyeSlits(x, y, z);
      if (-de > d) { d = -de; mat = 4; seam = 0; }
    }
  } else {
    _hitU = prevU2;
  }

  if (y > 0.02 && y < 0.68) {
    const dwl = evalTubeGroup(x, y, z, st.wingLeft, d);
    if (dwl < d) { d = dwl; mat = 3; u = _hitU; seam = 0; }
    const dwr = evalTubeGroup(x, y, z, st.wingRight, d);
    if (dwr < d) { d = dwr; mat = 3; u = _hitU; seam = 0; }
  }

  const prevSeam = _hitSeam;
  const dsh = evalShards(x, y, z, d);
  if (dsh < d) { d = dsh; mat = 7; seam = _hitSeam; }
  else _hitSeam = prevSeam;

  if (wantDetails) {
    _hitMat = mat;
    _hitU = u;
    _hitSeam = seam;
  }
  return d;
}

function calcNormal(x, y, z) {
  const e = 0.0022;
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
  const steps = [0.015, 0.038, 0.072, 0.118, 0.178];
  for (let i = 0; i < 5; i++) {
    const h = steps[i];
    const d = mapScene(x + nx * h, y + ny * h, z + nz * h, false);
    occ += Math.max(0, h - d) * sca;
    sca *= 0.64;
  }
  return clamp(1.0 - 5.0 * occ, 0.03, 1.0);
}

function calcSoftShadow(ox, oy, oz, lx, ly, lz) {
  let res = 1.0, t = 0.022;
  for (let i = 0; i < 12; i++) {
    const d = mapScene(ox + lx * t, oy + ly * t, oz + lz * t, false);
    if (d < 0.0012) return 0.14;
    res = Math.min(res, 7.5 * d / t);
    t += clamp(d, 0.018, 0.090);
    if (t > 0.62) break;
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
// Crisp Minimal Industrial Fonts (Endfield / Brutalist Scale Telemetry — ZERO clutter!)
// ---------------------------------------------------------------------------
const FONT_4X5 = {
  ' ': ['000','000','000','000','000'],
  'A': ['0110','1001','1111','1001','1001'],
  'B': ['1110','1001','1110','1001','1110'],
  'C': ['0111','1000','1000','1000','0111'],
  'D': ['1110','1001','1001','1001','1110'],
  'E': ['1111','1000','1110','1000','1111'],
  'F': ['1111','1000','1110','1000','1000'],
  'G': ['0111','1000','1011','1001','0111'],
  'H': ['1001','1001','1111','1001','1001'],
  'I': ['111','010','010','010','111'],
  'K': ['1001','1010','1100','1010','1001'],
  'L': ['1000','1000','1000','1000','1111'],
  'M': ['10001','11011','10101','10001','10001'],
  'N': ['1001','1101','1011','1001','1001'],
  'O': ['0110','1001','1001','1001','0110'],
  'P': ['1110','1001','1110','1000','1000'],
  'R': ['1110','1001','1110','1010','1001'],
  'S': ['0111','1000','0110','0001','1110'],
  'T': ['11111','00100','00100','00100','00100'],
  'U': ['1001','1001','1001','1001','0110'],
  'V': ['1001','1001','1001','0110','0110'],
  'W': ['10001','10001','10101','11011','10001'],
  'X': ['1001','0110','0110','0110','1001'],
  'Y': ['10001','01010','00100','00100','00100'],
  'Z': ['1111','0010','0100','1000','1111'],
  '0': ['0110','1011','1101','1001','0110'],
  '1': ['010','110','010','010','111'],
  '2': ['1110','0001','0110','1000','1111'],
  '3': ['1110','0001','0110','0001','1110'],
  '4': ['1001','1001','1111','0001','0001'],
  '5': ['1111','1000','1110','0001','1110'],
  '6': ['0111','1000','1110','1001','0110'],
  '7': ['1111','0001','0010','0100','0100'],
  '8': ['0110','1001','0110','1001','0110'],
  '9': ['0110','1001','0111','0001','1110'],
  '.': ['00','00','00','00','10'],
  '·': ['0','0','1','0','0'],
  ':': ['0','1','0','1','0'],
  '-': ['000','000','111','000','000'],
  '+': ['000','010','111','010','000'],
  '/': ['001','001','010','100','100'],
  '°': ['010','101','010','000','000'],
  '[': ['11','10','10','10','11'],
  ']': ['11','01','01','01','11'],
  '◇': ['00100','01010','10001','01010','00100'],
};

// Sleek sharp compact serif-brutalist 7x9 wordmark ONLY for corner "TURRIS ALBA" plate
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
// Separable Gaussian Blur for 3-Tier HDR P4 Phosphor Halation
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
        if (sx < 0) sx = 0;
        else if (sx >= w) sx = w - 1;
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
        if (sy < 0) sy = 0;
        else if (sy >= h) sy = h - 1;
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
// Virtual Phosphor Matrix Renderer — ENDFIELD ANCHOR MEGASTRUCTURE SHOT
// ---------------------------------------------------------------------------
function renderVirtualFrame(opts) {
  const { gw, gh, loopT, mode, supersample = 2 } = opts;
  const ph = loopT * TAU;

  FRAME_STATE = buildDynamicFrameState(loopT);
  const st = FRAME_STATE;

  const grid = new Float32Array(gw * gh);
  const zbuf = new Float32Array(gw * gh);
  zbuf.fill(1e9);

  // === COLOSSAL MEGASTRUCTURE 20mm WIDE-ANGLE HIGH-3/4 SLASH CAMERA ===
  // Positioned off-center right-of-middle (cx = 0.54) so bottom-left breathes quietly for the tiny
  // industrial scale plate "TURRIS ALBA", while the GIGANTIC Endfield Anchor Double-Serpent spire
  // slices diagonally across the ENTIRE 888x444 frame!
  // Steep ~27° oblique pitch + bold -42° Dutch cant (wider dramatic widescreen sweep!)
  // Wide focal = 0.96 puts the camera CLOSE to the floating fractured core, concentric angelic halo rings,
  // & leaping faceted twin serpents — true towering megastructure intimidation!
  const azmCam   = (mode === 'hero' ? -0.40 : -0.32) + 0.14 * Math.sin(ph);
  const pitchCam = (mode === 'hero' ?  0.46 :  0.44) + 0.065 * Math.cos(ph);
  const camDist  = mode === 'hero' ? 1.88 : 2.12;
  const rollRad  = (mode === 'hero' ? -0.74 : -0.42) + 0.032 * Math.sin(ph - 0.7);

  const target = mode === 'hero' ? [0.00, 0.08, 0.0] : [0.0, 0.06, 0.0];
  const eye = [
    target[0] + camDist * Math.cos(pitchCam) * Math.sin(azmCam),
    target[1] + camDist * Math.sin(pitchCam),
    target[2] + camDist * Math.cos(pitchCam) * Math.cos(azmCam),
  ];
  const cam = makeCamera(eye, target, rollRad);

  const focal = mode === 'hero' ? 0.98 : 1.04;
  const fovScale = mode === 'hero' ? 140 : 112;
  const cx = mode === 'hero' ? gw * 0.595 : gw * 0.50;
  const cy = mode === 'hero' ? gh * 0.495 : gh * 0.50;

  // Precessing volumetric 3D CRT tomography scan plane (ZERO scanlines!)
  const scanPhase = (loopT + 0.05) % 1.0;
  const scanY0 = lerp(1.38, -1.38, scanPhase);
  const scanSlopeX = 0.15 * Math.sin(ph);
  const scanSlopeZ = 0.14 * Math.cos(ph);

  // Brutalist chiaroscuro lighting: harsh overhead key + blazing internal Core point light + abyss rim!
  const norm3 = (x, y, z) => {
    const il = 1 / Math.sqrt(x * x + y * y + z * z);
    return [x * il, y * il, z * il];
  };
  const L1 = norm3(-0.62 + 0.14 * Math.sin(ph), 0.70, 0.40); // cold overhead dramatic sun
  const L2 = norm3( 0.80, 0.10 + 0.10 * Math.cos(ph), 0.28); // metallic edge fill
  const L3 = norm3( 0.05, -0.82, -0.34);                     // deep void rim kicker

  const projectPt = (wx, wy, wz) => {
    const vx = wx - cam.eye[0], vy = wy - cam.eye[1], vz = wz - cam.eye[2];
    const depth = vx * cam.fwd[0] + vy * cam.fwd[1] + vz * cam.fwd[2];
    if (depth <= 0.16) return null;
    const rx = vx * cam.right[0] + vy * cam.right[1] + vz * cam.right[2];
    const ry = vx * cam.up[0] + vy * cam.up[1] + vz * cam.up[2];
    return [
      cx + ((rx * focal) / depth) * fovScale,
      cy - ((ry * focal) / depth) * fovScale,
      depth,
    ];
  };

  // Tight projected AABB bounds
  let pxMin = gw - 1, pxMax = 0, pyMin = gh - 1, pyMax = 0;
  const b = st.bbox;
  for (const bx of [b.minX, b.maxX]) {
    for (const by of [b.minY, b.maxY]) {
      for (const bz of [b.minZ, b.maxZ]) {
        const p = projectPt(bx, by, bz);
        if (!p) { pxMin = 0; pxMax = gw - 1; pyMin = 0; pyMax = gh - 1; break; }
        if (p[0] < pxMin) pxMin = p[0];
        if (p[0] > pxMax) pxMax = p[0];
        if (p[1] < pyMin) pyMin = p[1];
        if (p[1] > pyMax) pyMax = p[1];
      }
    }
  }
  pxMin = Math.max(0, Math.floor(pxMin) - 2);
  pxMax = Math.min(gw - 1, Math.ceil(pxMax) + 2);
  pyMin = Math.max(0, Math.floor(pyMin) - 2);
  pyMax = Math.min(gh - 1, Math.ceil(pyMax) + 2);

  const raw3D = new Float32Array(gw * gh);
  const hitMask = new Float32Array(gw * gh);
  const invSS = 1 / (supersample * supersample);
  const [rox, roy, roz] = cam.eye;

  // === PASS 1: Raymarch Fractured Endfield Anchor-Caduceus + Floating Shards ===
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
          const tMax = bounds[1];
          let hit = false;

          for (let step = 0; step < 66; step++) {
            const d = mapScene(rox + rdx * t, roy + rdy * t, roz + rdz * t, false);
            if (d < 0.0015) { hit = true; break; }
            t += d * 0.85;
            if (t > tMax) break;
          }

          if (!hit) continue;
          const hx = rox + rdx * t;
          const hy = roy + rdy * t;
          const hz = roz + rdz * t;
          const hitDepth = (hx - rox) * cam.fwd[0] + (hy - roy) * cam.fwd[1] + (hz - roz) * cam.fwd[2];
          if (hitDepth < minHitDepth) minHitDepth = hitDepth;
          accCov += 1;

          mapScene(hx, hy, hz, true);
          const mat = _hitMat;
          const arcU = _hitU;
          const seam = _hitSeam;

          if (mat === 4) {
            // Pitch-black obsidian viper eye slit!
            accLum += 0.0;
            continue;
          }
          if (mat === 6) {
            // Crisp blinding pinpoint white Anchor Singularity Crystal Core
            accLum += 1.95;
            continue;
          }

          let [nx, ny, nz] = calcNormal(hx, hy, hz);

          // Cold weathered mineral / brutalist porcelain-basalt facet perturbation (Endfield Aggeloi texture!)
          if (mat === 1 || mat === 2 || mat === 5 || mat === 7) {
            const freq = mat === 1 ? 28.0 : 22.0;
            const m1 = noise3(hx * freq, hy * freq, hz * freq) - 0.5;
            const m2 = noise3(hx * freq + 17.3, hy * freq + 9.1, hz * freq) - 0.5;
            // Crisp angular normal quantization produces dramatic flat-chiseled Endfield mineral planes!
            const qAmt = mat === 1 || mat === 7 ? 0.44 : 0.30;
            const qx = Math.round(nx * 3.0) / 3.0;
            const qy = Math.round(ny * 3.0) / 3.0;
            const qz = Math.round(nz * 3.0) / 3.0;
            nx = lerp(nx, qx, qAmt) + m1 * 0.17;
            ny = lerp(ny, qy, qAmt) + m2 * 0.17;
            nz = lerp(nz, qz, qAmt) + (m1 - m2) * 0.12;
            const il = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) + 1e-9);
            nx *= il; ny *= il; nz *= il;
          }

          const vx = -rdx, vy = -rdy, vz = -rdz;
          const ndv = clamp(nx * vx + ny * vy + nz * vz, 0, 1);
          const fresnel = Math.pow(1.0 - ndv, 2.55);
          const ao = calcAO(hx, hy, hz, nx, ny, nz);
          const aoDeep = Math.pow(ao, 1.85);
          const shad = calcSoftShadow(hx + nx * 0.005, hy + ny * 0.005, hz + nz * 0.005, L1[0], L1[1], L1[2]);

          // Controlled physical white point-light inside the ruptured Anchor Core —
          // illuminates adjacent fractured plate rims cleanly WITHOUT blowing out chest geometry!
          const cdx = -hx, cdy = st.coreY - hy, cdz = -hz;
          const cDist2 = cdx * cdx + cdy * cdy + cdz * cdz;
          const cInvD = 1 / Math.sqrt(cDist2 + 1e-5);
          const coreNdl = clamp((nx * cdx + ny * cdy + nz * cdz) * cInvD, 0, 1);
          const coreLight = clamp((0.026 / (cDist2 + 0.045)) * (0.20 + 0.80 * coreNdl), 0, 0.52);

          const ndl1 = clamp(nx * L1[0] + ny * L1[1] + nz * L1[2], 0, 1);
          const diff1 = Math.pow(ndl1, 0.90) * (0.06 + 0.94 * shad);
          const diff2 = clamp(nx * L2[0] + ny * L2[1] + nz * L2[2], 0, 1);
          const diff3 = clamp(nx * L3[0] + ny * L3[1] + nz * L3[2], 0, 1);

          let h1x = L1[0] + vx, h1y = L1[1] + vy, h1z = L1[2] + vz;
          const ih1 = 1 / (Math.sqrt(h1x * h1x + h1y * h1y + h1z * h1z) + 1e-9);
          const ndh1 = clamp(nx * h1x * ih1 + ny * h1y * ih1 + nz * h1z * ih1, 0, 1);

          let h2x = L2[0] + vx, h2y = L2[1] + vy, h2z = L2[2] + vz;
          const ih2 = 1 / (Math.sqrt(h2x * h2x + h2y * h2y + h2z * h2z) + 1e-9);
          const ndh2 = clamp(nx * h2x * ih2 + ny * h2y * ih2 + nz * h2z * ih2, 0, 1);

          // Heavy chiseled mineral striation grain across stacked basalt-porcelain slabs
          const grain = 0.82 + 0.30 * noise3(hx * 44.0, hy * 18.0, hz * 44.0);
          const depthCue = clamp(1.06 - (hitDepth - (camDist - 0.72)) * 0.28, 0.52, 1.04);

          let lum = 0;
          if (mat === 1) {
            // Stacked twisted Endfield Anchor obelisk: stark dark shadow planes + bright razor rims + subtle glowing fracture seams!
            const spec = Math.pow(ndh1, 28) * 0.95 * shad + Math.pow(ndh2, 18) * 0.36;
            const seamGlow = seam * (0.28 + 0.16 * Math.sin(st.ph * 2.0 + hy * 6.0));
            const pommelBoost = (hy - st.swordBobY) > 0.52 && (hy - st.swordBobY) < 0.70 ? 0.18 : 0.0;
            lum = (0.05 + 0.62 * diff1 + 0.18 * diff2 + 0.11 * diff3) * grain * (0.08 + 0.92 * aoDeep)
                + spec * (0.35 + 0.65 * ao)
                + fresnel * 0.72 * (0.25 + 0.75 * ao)
                + coreLight * 0.70
                + seamGlow
                + pommelBoost;
          } else if (mat === 2 || mat === 5) {
            // Articulated Aggeloi pale-porcelain twin serpents: crisp dark armor joints + bright chiseled dorsal scales!
            const phaseShift = mat === 2 ? 0.0 : 0.5;
            const spec = Math.pow(ndh1, 20) * 0.72 * shad + Math.pow(ndh2, 14) * 0.24;
            const pulseArg = ((arcU - loopT * 2.0 + phaseShift) % 1 + 1) % 1;
            const pulse = Math.exp(-Math.pow((pulseArg - 0.5) / 0.085, 2)) * 0.34;
            // Seam acts as sharp recessed armor joint: dark normally, glows bright white as the energy pulse passes!
            const armorCut = seam > 0.5 ? (0.24 + 0.85 * pulse) : 1.0;
            const seamIgnite = seam * pulse * 0.95;
            const strandGain = mat === 5 ? 1.05 : 0.86;
            lum = (((0.09 + 0.86 * diff1 + 0.22 * diff2 + 0.11 * diff3) * grain * (0.06 + 0.94 * aoDeep)
                + spec * (0.28 + 0.72 * ao)
                + fresnel * 0.82 * (0.24 + 0.76 * ao)) * armorCut
                + coreLight * 0.44
                + seamIgnite
                + pulse * 0.36 * ao) * strandGain;
          } else if (mat === 3) {
            // Faceted crystalline 3D Celtic Triquetra halo-wings
            const spec = Math.pow(ndh1, 22) * 0.56 * shad + Math.pow(ndh2, 14) * 0.22;
            const wingBreath = 0.92 + 0.10 * Math.sin(ph - 0.65);
            lum = ((0.06 + 0.66 * diff1 + 0.19 * diff2 + 0.10 * diff3) * grain * (0.07 + 0.93 * aoDeep)
                + spec * ao
                + fresnel * 0.70 * ao
                + coreLight * 0.35) * wingBreath;
          } else {
            // Floating tumbling Anchor debris shards (sharp contrasting dark/bright mineral splinters!)
            const spec = Math.pow(ndh1, 18) * 0.92 + Math.pow(ndh2, 12) * 0.38;
            lum = (0.04 + 0.56 * diff1 + 0.18 * diff2) * (0.22 + 0.78 * ao)
                + spec
                + fresnel * 0.86
                + coreLight * 0.80
                + seam * 0.24;
          }

          lum *= depthCue;

          // Precessing Volumetric 3D Tomography Scan Wave (ignites crisp plate facets, ZERO scanlines!)
          const localScanY = scanY0 + hx * scanSlopeX + hz * scanSlopeZ;
          const dyScan = hy - localScanY;
          const scanFront = Math.exp(-(dyScan * dyScan) / (2 * 0.040 * 0.040));
          const scanWake = dyScan > 0 ? Math.exp(-dyScan / 0.20) * 0.11 : 0;
          lum += scanFront * (0.42 + 0.50 * fresnel) * (0.4 + 0.6 * ao) + scanWake * ao;

          accLum += lum;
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

  // Helper: additive/max depth-tested subpixel plotter for razor-smooth luminous Endfield halo rings!
  const putDepthAdd = (fx, fy, depth, val, radius = 0) => {
    const ix = Math.round(fx), iy = Math.round(fy);
    for (let oy = -radius; oy <= radius; oy++) {
      const py = iy + oy;
      if (py < 2 || py >= gh - 2) continue;
      for (let ox = -radius; ox <= radius; ox++) {
        const px = ix + ox;
        if (px < 2 || px >= gw - 2) continue;
        const idx = py * gw + px;
        if (depth < zbuf[idx] - 0.012 || hitMask[idx] < 0.45) {
          const w = radius === 0 ? 1.0 : Math.max(0, 1.0 - Math.sqrt(ox * ox + oy * oy) / (radius + 0.6));
          const nv = grid[idx] + val * w;
          if (nv > grid[idx]) grid[idx] = Math.min(nv, 2.2);
        }
      }
    }
  };

  // === PASS 2: Ethereal Endfield Erosion Wisp Filaments (rising & falling Bayer smoke-light tendrils!) ===
  for (const w of WISPS) {
    const steps = 42;
    for (let s = 0; s < steps; s++) {
      const k = s / (steps - 1);
      const env = Math.sin(k * PI); // tapers cleanly at start & tip!
      const wy = lerp(w.yStart, w.yEnd, k);
      const drift = w.upper ? -ph : ph; // flows upward on upper spire, downward on lower blade!
      const ang = w.ang0 + 0.42 * Math.sin(k * w.waveFreq * PI + drift + w.phase);
      const r = lerp(w.rBase, w.rSpread, Math.pow(k, 0.85))
              + 0.032 * Math.sin(k * 5.0 * PI + drift * 2.0 + w.phase);
      const p = projectPt(r * Math.cos(ang), wy, r * Math.sin(ang));
      if (!p) continue;
      const ix = Math.round(p[0]), iy = Math.round(p[1]);
      if (ix < 3 || ix >= gw - 3 || iy < 3 || iy >= gh - 3) continue;
      // Ordered Bayer stipple creates authentic pixelated ethereal phosphor smoke!
      const b = BAYER_4X4[((iy & 3) * 4) + (ix & 3)];
      const alpha = w.bright * env * (0.65 + 0.35 * Math.sin(k * 6.0 + drift + w.phase));
      if (alpha + b * 0.24 > 0.14) {
        const idx = iy * gw + ix;
        if (p[2] < zbuf[idx] + 0.05 || hitMask[idx] < 0.35) {
          grid[idx] = Math.max(grid[idx], alpha * 0.85);
        }
      }
    }
  }

  // === PASS 3: Composite Raymarched 3D Anchor-Caduceus + Shards with 4x4 Ordered Bayer Dithering ===
  for (let py = pyMin; py <= pyMax; py++) {
    const by = (py & 3) * 4;
    for (let px = pxMin; px <= pxMax; px++) {
      const idx = py * gw + px;
      const cov = hitMask[idx];
      if (cov <= 0) continue;
      let v = raw3D[idx];
      const bayer = BAYER_4X4[by + (px & 3)];
      if (cov < 0.80) {
        v = v + bayer * 0.15;
        if (v < 0.09) continue;
      } else {
        const qLevels = 7.0;
        const ditherAmt = 0.86 * (1.0 - smoothstep(0.96, 1.35, v));
        const q = Math.floor(v * qLevels + 0.5 + bayer * ditherAmt) / qLevels;
        v = lerp(v, q, 0.65);
      }
      grid[idx] = clamp(v, 0.0, 2.35);
    }
  }

  // === PASS 4: SIGNATURE ENDFIELD TRIPLE CONCENTRIC WHITE-PHOSPHOR ANGELIC HALO RINGS ===
  // Directly inspired by the uploaded Anchor reference — PURE glowing white phosphor (zero red!),
  // true 3D perspective depth-tested so rings wrap IN FRONT OF & BEHIND the coiling snakes & obelisk!
  const haloY = st.coreY;
  const hTiltX = 0.045 * Math.sin(ph);
  const hTiltZ = 0.045 * Math.cos(ph);

  const drawHaloRing = ({ r, segs, rot, bright, rippleAmp = 0, rippleFreq = 0, arcGap = false, trinityNodes = false, yOff = 0, dotted = 1 }) => {
    for (let i = 0; i < segs; i += dotted) {
      const u = i / segs;
      const a = u * TAU + rot;
      // Optional brutalist broken geometric halo gaps (3-fold Aggeloi trinity rhythm!)
      if (arcGap) {
        const sector = fract(u * 3.0);
        if (sector > 0.72) continue;
      }
      const rr = r + (rippleAmp ? rippleAmp * Math.sin(a * rippleFreq + ph * 2.0) : 0);
      const wx = rr * Math.cos(a);
      const wz = rr * Math.sin(a);
      const wy = haloY + yOff + wx * hTiltX + wz * hTiltZ;
      const p = projectPt(wx, wy, wz);
      if (!p) continue;
      const dFade = clamp(1.36 - (p[2] - (camDist - 0.85)) * 0.36, 0.28, 1.28);
      // Slight subtle shimmer around circumference
      const shim = 0.82 + 0.18 * Math.sin(a * 4.0 - ph * 2.0);
      // Ring 1..3: tuned for razor crisp Endfield luminous white angelic halo elegance!
      const isFront = p[2] < camDist;
      const val = bright * shim * dFade * (isFront ? 0.96 : 0.62);
      putDepthAdd(p[0], p[1], p[2], val, 0);
      // Bright luminous trinity anchor nodes (echoing agtrinit!)
      if (trinityNodes && i % Math.round(segs / 3) === 0) {
        putDepthAdd(p[0], p[1], p[2], 1.15 * dFade, 1);
      }
    }
  };

  // Ring 1: Blazing inner energy halo hugging right around the ruptured Anchor Core
  drawHaloRing({ r: 0.34, segs: 220, rot: -ph, bright: 0.92, rippleAmp: 0.012, rippleFreq: 6 });
  // Ring 2a & 2b: Twin rippled interference concentric rails (exact Endfield Anchor double-halo look!)
  drawHaloRing({ r: 0.50, segs: 280, rot: ph,  bright: 0.78, rippleAmp: 0.016, rippleFreq: 9, trinityNodes: true });
  drawHaloRing({ r: 0.56, segs: 280, rot: -ph, bright: 0.44, rippleAmp: 0.014, rippleFreq: 5, yOff: 0.014 });
  // Ring 3: Sweeping outer broken angelic halo arcs + subtle dotted outer measurement track
  drawHaloRing({ r: 0.76, segs: 300, rot: ph * 1.0,  bright: 0.58, arcGap: true, trinityNodes: true });
  drawHaloRing({ r: 0.84, segs: 120, rot: -ph * 1.0, bright: 0.28, dotted: 2 });
  // Secondary delicate lower obelisk resonance halo near the plunging tip
  drawHaloRing({ r: 0.31, segs: 96, rot: -ph, bright: 0.30, yOff: -0.96, dotted: 2 });

  // === PASS 5: Precessing Volumetric 3D Tomography Scan Ring (sweeping smoothly down the spire!) ===
  if (scanY0 > -1.24 && scanY0 < 1.18) {
    const coreEnv = Math.exp(-Math.pow((scanY0 - st.coreY) / 0.24, 2)) * 0.32;
    const rScan = lerp(0.18, 0.34, smoothstep(-1.18, 0.72, scanY0)) + coreEnv;
    const edgeFade = smoothstep(-1.24, -0.95, scanY0) * smoothstep(1.18, 0.92, scanY0);
    const segs = 72;
    for (let i = 0; i < segs; i += 2) {
      const a = (i / segs) * TAU - ph * 2.0;
      const sx = rScan * Math.cos(a), sz = rScan * Math.sin(a);
      const sy = scanY0 + sx * scanSlopeX + sz * scanSlopeZ;
      const p = projectPt(sx, sy, sz);
      if (!p) continue;
      const front = clamp(1.38 - (p[2] - (camDist - 0.75)) * 0.45, 0.14, 1.0);
      putDepthAdd(p[0], p[1], p[2], (i % 18 === 0 ? 1.10 : 0.42) * front * edgeFade, 0);
    }
  }

  // === PASS 6: ICONIC ENDFIELD ANAMORPHIC WHITE-PHOSPHOR CORE FLARE (────── ✦ ──────) ===
  // Projects live from the suspended Anchor Singularity Core — pierces through the void like the photo!
  const coreScreen = projectPt(0, st.coreY, 0);
  if (coreScreen) {
    const [fx0, fy0, cDepth] = coreScreen;
    // Direction aligned closely with the concentric halo ring's major screen axis (perpendicular to diagonal spire!)
    const pRight = projectPt(0.5, st.coreY, 0.22);
    let ax = 1, ay = 0;
    if (pRight) {
      ax = pRight[0] - fx0; ay = pRight[1] - fy0;
      const al = 1 / (Math.sqrt(ax * ax + ay * ay) + 1e-9);
      ax *= al; ay *= al;
    }
    const pulseFlare = 0.88 + 0.24 * Math.sin(ph * 2.0);
    // Check partial occlusion if a serpent passes directly in front of the pinpoint core
    const cix = Math.round(fx0), ciy = Math.round(fy0);
    const occluded = (cix >= 0 && cix < gw && ciy >= 0 && ciy < gh && zbuf[ciy * gw + cix] < cDepth - 0.08);
    const vis = occluded ? 0.36 : 1.0;

    // Pinpoint blinding diamond-star bloom seed right at suspended core (tight so surrounding armor plates stay razor-crisp!)
    for (let oy = -2; oy <= 2; oy++) {
      const py = ciy + oy;
      if (py < 2 || py >= gh - 2) continue;
      for (let ox = -2; ox <= 2; ox++) {
        const px = cix + ox;
        if (px < 2 || px >= gw - 2) continue;
        const d = Math.sqrt(ox * ox + oy * oy);
        if (d > 2.6) continue;
        const star = Math.exp(-d * d * 0.75) * 1.15 * pulseFlare * vis;
        grid[py * gw + px] = Math.min(2.1, Math.max(grid[py * gw + px], grid[py * gw + px] + star * 0.58));
      }
    }

    // Long razor-thin 1px anamorphic white lens-flare needle sweeping across the Anchor halo plane!
    const halfLen = mode === 'hero' ? 122 : 62;
    for (let s = -halfLen; s <= halfLen; s++) {
      const dist = Math.abs(s);
      const px = Math.round(fx0 + ax * s);
      const py = Math.round(fy0 + ay * s);
      if (px < 4 || px >= gw - 4 || py < 4 || py >= gh - 4) continue;
      const fall = Math.pow(1.0 - dist / (halfLen + 1), 2.55) * 1.05 * pulseFlare * vis;
      const b = BAYER_4X4[((py & 3) * 4) + (px & 3)];
      if (fall > 0.12 || fall + b * 0.16 > 0.08) {
        grid[py * gw + px] = Math.min(2.0, Math.max(grid[py * gw + px], grid[py * gw + px] * 0.65 + fall));
      }
      if (dist < 13) {
        const vpx = Math.round(fx0 - ay * s);
        const vpy = Math.round(fy0 + ax * s);
        if (vpx >= 4 && vpx < gw - 4 && vpy >= 4 && vpy < gh - 4) {
          const vf = Math.pow(1.0 - dist / 13, 2.3) * 0.62 * pulseFlare * vis;
          grid[vpy * gw + vpx] = Math.min(2.0, Math.max(grid[vpy * gw + vpx], grid[vpy * gw + vpx] * 0.75 + vf));
        }
      }
    }
  }

  // === PASS 7: Sparse Orbiting Ambient Phosphor Dust ===
  for (const pt of DUST) {
    const a = pt.ang + ph * pt.speed;
    const y = pt.y + 0.04 * Math.sin(ph + pt.phase);
    const p = projectPt(pt.rad * Math.cos(a), y, pt.rad * Math.sin(a));
    if (!p) continue;
    const twinkle = 0.48 + 0.52 * Math.sin(ph * 2.0 + pt.phase);
    const scanBoost = Math.exp(-Math.pow((y - scanY0) / 0.18, 2)) * 0.55;
    const dFade = clamp(1.25 - (p[2] - (camDist - 0.8)) * 0.40, 0.08, 0.86);
    putDepthAdd(p[0], p[1], p[2], clamp((pt.bright * twinkle + scanBoost) * dFade * 0.55, 0, 1.0), 0);
  }

  // === PASS 8: ULTRA-RESTRAINED ENDFIELD INDUSTRIAL SCALE TELEMETRY (~8% visual weight!) ===
  // Tiny razor-clean annotations amplify the COLOSSAL megastructure scale of the 3D Double-Serpent Anchor!
  const cornerCol = 0.52;
  const drawCorner = (x, y, sx, sy, len = 6) => {
    for (let i = 0; i < len; i++) {
      grid[y * gw + (x + sx * i)] = Math.max(grid[y * gw + (x + sx * i)], cornerCol);
      grid[(y + sy * i) * gw + x] = Math.max(grid[(y + sy * i) * gw + x], cornerCol);
    }
  };
  drawCorner(6, 6, 1, 1, 6);
  drawCorner(gw - 7, 6, -1, 1, 6);
  drawCorner(6, gh - 7, 1, -1, 6);
  drawCorner(gw - 7, gh - 7, -1, -1, 6);

  const coilDeg = String((Math.round(loopT * 360) % 360 + 360) % 360).padStart(3, '0');
  const pitchDeg = String(Math.round((pitchCam * 180) / PI)).padStart(2, '0');
  const pulseDot = 0.55 + 0.55 * (0.5 + 0.5 * Math.sin(ph * 2.0));

  if (mode === 'hero') {
    // Top micro bar (whisper clean, zero collision with upper Anchor needle!)
    drawBitmapText(grid, gw, gh, 'ANCHOR // TA-01', 16, 7, 0.52, FONT_4X5, 1);

    const rightTag = `ELV +${pitchDeg}°  COIL ${coilDeg}°`;
    const rtw = measureBitmapText(rightTag, FONT_4X5, 1);
    drawBitmapText(grid, gw, gh, rightTag, gw - 24 - rtw, 7, 0.48, FONT_4X5, 1);
    const bx = gw - 17, by = 9;
    grid[by * gw + bx] = 1.35 * pulseDot;
    grid[by * gw + bx - 1] = Math.max(grid[by * gw + bx - 1], 0.50 * pulseDot);
    grid[by * gw + bx + 1] = Math.max(grid[by * gw + bx + 1], 0.50 * pulseDot);
    grid[(by - 1) * gw + bx] = Math.max(grid[(by - 1) * gw + bx], 0.50 * pulseDot);
    grid[(by + 1) * gw + bx] = Math.max(grid[(by + 1) * gw + bx], 0.50 * pulseDot);

    // Subtle left architectural altitude scale ruler (gives towering megastructure scale!)
    for (let y = 24; y <= 92; y += 4) {
      const major = (y - 24) % 16 === 0;
      const len = major ? 4 : 2;
      for (let k = 0; k < len; k++) {
        grid[y * gw + (9 + k)] = Math.max(grid[y * gw + (9 + k)], major ? 0.36 : 0.16);
      }
    }
    // Live tomography elevation reticle gliding along right edge
    const rx = gw - 9;
    for (let y = 24; y <= gh - 24; y += 4) {
      grid[y * gw + rx] = Math.max(grid[y * gw + rx], 0.15);
    }
    const tickY = Math.round(lerp(24, gh - 24, scanPhase));
    grid[tickY * gw + rx] = 1.15;
    grid[tickY * gw + rx - 1] = 0.72;
    grid[tickY * gw + rx - 2] = 0.38;

    // Quiet, confident, razor-sharp lower-left Endfield-style architectural nameplate
    // Leaves 92% of the frame open for the towering white-phosphor 3D Anchor-Caduceus!
    const lx = 16;
    drawBitmapText(grid, gw, gh, '◇ THE WHITE TOWER', lx, 101, 0.48, FONT_4X5, 1);
    // Crisp glowing compact geometric display wordmark "TURRIS ALBA" (single line, clean, iconic!)
    const endX = drawBitmapText(grid, gw, gh, 'TURRIS ALBA', lx, 110, 1.18, FONT_PLATE, 2);
    // Tiny pulsing phosphor dot cursor
    const curV = 0.25 + 0.90 * Math.pow(0.5 + 0.5 * Math.sin(ph * 4.0), 2);
    grid[118 * gw + endX + 1] = Math.max(grid[118 * gw + endX + 1], curV);
    grid[118 * gw + endX + 2] = Math.max(grid[118 * gw + endX + 2], curV);
    grid[117 * gw + endX + 1] = Math.max(grid[117 * gw + endX + 1], curV);
    grid[117 * gw + endX + 2] = Math.max(grid[117 * gw + endX + 2], curV);

    // Fine dotted underline
    for (let x = lx; x <= lx + 92; x += 2) {
      grid[123 * gw + x] = Math.max(grid[123 * gw + x], 0.24);
    }
    drawBitmapText(grid, gw, gh, 'CLINICAL AI · OPEN LAB', lx, 128, 0.50, FONT_4X5, 1);

    // Bottom-right tiny synced dual-helix pulse + minimal link
    const ox0 = gw - 68, ow = 50, ocy = 124;
    for (let i = 0; i <= ow; i += 2) {
      const k = i / ow;
      const env = Math.sin(k * PI);
      const wPh = k * 2.0 * TAU - ph;
      const ya = Math.round(ocy + Math.sin(wPh) * 2.8 * env);
      const yb = Math.round(ocy + Math.sin(wPh + PI) * 2.8 * env);
      grid[ya * gw + (ox0 + i)] = Math.max(grid[ya * gw + (ox0 + i)], 0.52 * env);
      grid[yb * gw + (ox0 + i)] = Math.max(grid[yb * gw + (ox0 + i)], 0.26 * env);
    }
    const botR = 'EST. 2026';
    const brw = measureBitmapText(botR, FONT_4X5, 1);
    drawBitmapText(grid, gw, gh, botR, gw - 16 - brw, gh - 11, 0.34, FONT_4X5, 1);
  } else {
    drawBitmapText(grid, gw, gh, 'TA-01', 15, 7, 0.44, FONT_4X5, 1);
    const rt = `${coilDeg}°`;
    const rtw = measureBitmapText(rt, FONT_4X5, 1);
    drawBitmapText(grid, gw, gh, rt, gw - 15 - rtw, 7, 0.44, FONT_4X5, 1);
    const bot = 'TURRIS ALBA';
    const bw = measureBitmapText(bot, FONT_4X5, 1);
    drawBitmapText(grid, gw, gh, bot, Math.round((gw - bw) / 2), gh - 11, 0.52, FONT_4X5, 1);
  }

  return grid;
}

// ---------------------------------------------------------------------------
// Isotropic Glowing Square Phosphor Cells + 3-Tier HDR White Halation (ZERO scanlines!)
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
      const vTrail = persistPrev ? persistPrev[idx] * 0.22 : 0;
      const v = Math.max(vLive, vTrail);

      if (v <= 0.004) {
        for (let sy = 0; sy < scale; sy++) {
          const orow = (gy * scale + sy) * ow + gx * scale;
          for (let sx = 0; sx < scale; sx++) hdr[orow + sx] = 0;
        }
        continue;
      }

      const swell = clamp(v * 0.88, 0, 1);
      const edgeGain = lerp(0.56, 0.96, swell);
      const cornerGain = lerp(0.32, 0.86, swell);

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
  const invOw = 1 / ow;
  const invOh = 1 / oh;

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

      const vig = clamp(1.0 - 0.28 * (nx * nx * 0.66 + ny * ny * 0.88), 0.52, 1.0);
      const bg = glassBg[i];

      // Lush radiant pure-white P4 phosphor bloom with razor-sharp chiseled mineral contrast!
      const lumCore = core * 1.04 + Math.max(0, bt - 0.10) * 0.24;
      const lumMid = bm * 0.60;
      const lumWide = bw * 0.92;

      // Whisper-subtle glacial optical prism on hottest edges (100% pure luminous white feel!)
      const btL = x > 0 ? bloomTight[i - 1] : bt;
      const btR = x < ow - 1 ? bloomTight[i + 1] : bt;

      let r = bg * 0.92 + (lumCore + (btL - bt) * 0.04 + lumMid * 0.95 + lumWide * 0.91) * vig;
      let g = bg * 0.97 + (lumCore + lumMid * 0.98 + lumWide * 0.95) * vig;
      let b = bg * 1.07 + (lumCore + (btR - bt) * 0.06 + lumMid * 1.03 + lumWide * 1.05) * vig;

      const tonemap = (c) => {
        if (c <= 0) return 0;
        const x2 = c * 1.10;
        const m = x2 / (1.0 + x2 * 0.44);
        return clamp(Math.pow(m, 0.90), 0, 1);
      };

      r = tonemap(r);
      g = tonemap(g);
      b = tonemap(b);

      if (rDist > -1.8) {
        const topGlint = clamp(0.60 - ny * 0.44, 0.18, 0.98);
        const rimAlpha = smoothstep(-1.8, -0.4, rDist) * 0.36 * topGlint;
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
  const ow = gw * scale;
  const oh = gh * scale;
  const glassBg = new Float32Array(ow * oh);
  for (let y = 0; y < oh; y++) {
    const v = y / oh;
    for (let x = 0; x < ow; x++) {
      const u = x / ow;
      // Subtle atmospheric halo right behind the suspended Anchor Core!
      const dx = (u - 0.56) * (ow / oh);
      const dy = v - 0.43;
      const pool = Math.exp(-(dx * dx + dy * dy) / 0.46) * 0.042;
      const sheen = Math.exp(-((u - 0.72) ** 2 + (v - 0.85) ** 2) / 0.42) * 0.014;
      glassBg[y * ow + x] = 0.006 + pool + sheen;
    }
  }
  return {
    hdr: new Float32Array(ow * oh),
    tmp: new Float32Array(ow * oh),
    bloomTight: new Float32Array(ow * oh),
    bloomMid: new Float32Array(ow * oh),
    kTight: makeGaussKernel(1.35),
    kMid: makeGaussKernel(6.8),
    kWide: makeGaussKernel(8.2),
    glassBg,
    cornerRadius,
  };
}

// ---------------------------------------------------------------------------
// FFmpeg Encoders
// ---------------------------------------------------------------------------
function writeRawToFfmpeg(args, framesGenerator) {
  return new Promise((resolve, reject) => {
    const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', ...args], {
      stdio: ['pipe', 'inherit', 'pipe'],
    });
    let errText = '';
    ff.stderr.on('data', (c) => (errText += c.toString()));
    ff.on('error', reject);
    ff.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg exited ${code}: ${errText}`));
    });
    (async () => {
      try {
        for await (const buf of framesGenerator()) {
          if (!ff.stdin.write(buf)) {
            await new Promise((r) => ff.stdin.once('drain', r));
          }
        }
        ff.stdin.end();
      } catch (e) {
        ff.kill();
        reject(e);
      }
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

async function renderSequenceToGIF({ name, gw, gh, scale, frames, fps, mode, outPath, supersample = 2, maxColors = 34 }) {
  const ow = gw * scale;
  const oh = gh * scale;
  const t0 = Date.now();
  console.log(`[${name}] Rendering ${frames} Anchor frames (${gw}x${gh} grid -> ${ow}x${oh} px @ ${fps}fps)...`);

  const grids = new Array(frames);
  for (let f = 0; f < frames; f++) {
    grids[f] = renderVirtualFrame({ gw, gh, loopT: f / frames, mode, supersample });
    if ((f + 1) % 12 === 0 || f === frames - 1) {
      const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
      process.stdout.write(`  raymarched ${f + 1}/${frames} (${elapsed}s)\r`);
    }
  }
  console.log('');

  // Circularly-seamless phosphor persistence (2 wrap passes)
  const trails = new Array(frames);
  let cur = new Float32Array(gw * gh);
  const decay = 0.56;
  for (let pass = 0; pass < 2; pass++) {
    for (let f = 0; f < frames; f++) {
      const g = grids[f];
      const next = new Float32Array(gw * gh);
      for (let i = 0; i < g.length; i++) {
        const carry = cur[i] * decay;
        const src = g[i] > 0.46 ? g[i] : 0;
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
    if (!ws.write(Buffer.from(rgba))) {
      await new Promise((r) => ws.once('drain', r));
    }
  }
  await new Promise((r) => ws.end(r));

  console.log(`[${name}] Encoding optimal P4 white-phosphor GIF (${maxColors} colors)...`);
  await new Promise((resolve, reject) => {
    const p = spawn('ffmpeg', [
      '-y', '-loglevel', 'error',
      '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${ow}x${oh}`, '-r', String(fps), '-i', tmpRaw,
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
      '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${ow}x${oh}`, '-r', String(fps), '-i', tmpRaw,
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
  const totalSec = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(`[${name}] Saved ${outPath} — ${(bytes / 1024 / 1024).toFixed(2)} MB (${totalSec}s)`);
}

// ---------------------------------------------------------------------------
// Main CLI
// ---------------------------------------------------------------------------
async function main() {
  const args = new Set(process.argv.slice(2));

  const HERO_CFG = { gw: 296, gh: 148, scale: 3, mode: 'hero' };
  const EMBLEM_CFG = { gw: 148, gh: 148, scale: 3, mode: 'emblem' };

  if (args.has('--preview')) {
    const previewDir = args.has('--out-scratch')
      ? path.resolve('C:/Users/Administrator/.gemini/antigravity/brain/d848bc2a-e9e1-4204-83cd-d7d8548389fc/scratch/preview_anchor')
      : path.join(ROOT, '.preview');
    fs.mkdirSync(previewDir, { recursive: true });

    const { gw, gh, scale, mode } = HERO_CFG;
    const scratch = createScratch(gw, gh, scale, 14);
    const rgba = Buffer.allocUnsafe(gw * scale * gh * scale * 4);
    for (let k = 0; k < 4; k++) {
      const loopT = k / 4;
      const g = renderVirtualFrame({ gw, gh, loopT, mode, supersample: 2 });
      composeCRTFrame(g, null, gw, gh, scale, rgba, scratch);
      const p = path.join(previewDir, `anchor_${k}_${String(Math.round(loopT * 360)).padStart(3, '0')}.png`);
      await saveSinglePNG(rgba, gw * scale, gh * scale, p);
      console.log('Preview saved:', p);
    }
    return;
  }

  const doHero = !args.has('--emblem-only');
  const doEmblem = !args.has('--hero-only');

  if (doHero) {
    await renderSequenceToGIF({
      name: 'hero-crt',
      ...HERO_CFG,
      frames: 48,
      fps: 15,
      supersample: 2,
      maxColors: 34,
      outPath: path.join(OUT_DIR, 'hero-crt.gif'),
    });
  }

  if (doEmblem) {
    await renderSequenceToGIF({
      name: 'emblem-3d',
      ...EMBLEM_CFG,
      frames: 48,
      fps: 15,
      supersample: 2,
      maxColors: 34,
      outPath: path.join(OUT_DIR, 'emblem-3d.gif'),
    });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
