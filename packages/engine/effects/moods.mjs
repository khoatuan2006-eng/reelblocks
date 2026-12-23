// Drawing carried over from the old repository (BLUEPRINT 12.2). Works on a 1920 x 1080 canvas.
import { clamp01, hash01, interpolateClamp, steppedJitter } from './helpers.mjs';
import { LIGHTING_PRESETS, MOOD_PRESETS } from './presets.mjs';

export function compileMoodOverlay(fx, frame) {
  const preset = MOOD_PRESETS[fx.preset] ?? MOOD_PRESETS.tension;
  if (!preset.memoryStyle) {
    const pulse = preset.pulse ? (0.85 + 0.15 * Math.sin((frame - fx.from) * 0.25)) : 1;
    return {
      kind: 'mood',
      memoryStyle: null,
      z: fx.z ?? 8200,
      opacity: Math.min(1, (fx.opacity ?? 1) * pulse),
      tint: preset.tint,
      vignette: preset.vignette,
    };
  }
  const z = fx.z ?? 8200;
  const baseOp = clamp01(fx.opacity ?? 1);
  const isWarm = preset.memoryStyle === 'warm';
  const local = Math.max(0, frame - fx.from);
  const flicker = 1 + steppedJitter(7701, frame, 3) * 0.035;
  const bucket = Math.floor(Math.max(0, frame) / 2);
  const scratchBucket = Math.floor(Math.max(0, frame) / 3);

  const scratches = [];
  for (let si = 0; si < 3; si++) {
    if (hash01(8100 + scratchBucket * 13 + si * 31) <= 0.22) continue;
    const sideRight = si % 2 === 1;
    const xBase = sideRight
      ? 1582 + hash01(8200 + scratchBucket * 7 + si) * 300
      : 38 + hash01(8250 + scratchBucket * 7 + si) * 300;
    const y1 = hash01(8300 + scratchBucket * 11 + si) * 320;
    const len = 340 + hash01(8350 + scratchBucket * 17 + si) * 680;
    scratches.push({
      x: Math.round(xBase),
      y1: Math.round(y1),
      y2: Math.round(Math.min(1080, y1 + len)),
      w: 1.3 + hash01(8400 + scratchBucket * 5 + si) * 0.9,
      op: 0.22 + hash01(8450 + scratchBucket * 19 + si) * 0.20,
    });
  }

  const dustSpecks = Array.from({ length: 32 }, (_, di) => {
    const isDark = di >= 22;
    const dx = Math.round(hash01(8600 + bucket * 41 + di * 17) * 1880 + 20);
    const dy = Math.round(hash01(8700 + bucket * 37 + di * 23) * 1040 + 20);
    const r = isDark
      ? 1.0 + hash01(8800 + bucket * 13 + di) * 1.4
      : 1.2 + hash01(8850 + bucket * 13 + di) * 2.0;
    const op = (0.28 + hash01(8900 + bucket * 29 + di) * 0.42) * (isDark ? 0.78 : 0.9);
    return { x: dx, y: dy, r, op, isDark };
  });

  const orbs = Array.from({ length: 6 }, (_, oi) => {
    const speedY = isWarm ? -(1.4 + oi * 0.25) : (1.1 + oi * 0.2);
    const driftX = isWarm ? Math.sin(local * 0.05 + oi) * 14 : -(0.9 + oi * 0.18) * local;
    const ox = ((hash01(9000 + oi * 19) * 1800 + 60 + driftX) % 1920 + 1920) % 1920;
    const oy = ((hash01(9100 + oi * 23) * 1000 + 40 + local * speedY) % 1080 + 1080) % 1080;
    const r = 7 + hash01(9200 + oi * 11) * 10;
    const op = 0.09 + hash01(9300 + oi * 13) * 0.07;
    return { x: Math.round(ox), y: Math.round(oy), r, op };
  });

  return {
    kind: 'mood',
    memoryStyle: preset.memoryStyle,
    isWarm,
    z,
    baseOp,
    gradeOp: Math.min(1, baseOp * flicker),
    tint: preset.tint,
    vignette: preset.vignette,
    haloColor: preset.haloColor,
    edgeLeak: preset.edgeLeak,
    frameTint: preset.frameTint,
    grainLight: preset.grainLight,
    grainDark: preset.grainDark,
    scratchColor: preset.scratchColor,
    scratches,
    dustSpecks,
    orbs,
  };
}

export function compileLightingOverlay(fx, frame) {
  const presetName = fx.preset ?? 'sunset';
  const p = LIGHTING_PRESETS[presetName] ?? LIGHTING_PRESETS.sunset;
  const local = Math.max(0, frame - fx.from);
  const dur = Math.max(1, fx.to - fx.from);
  const fade = Math.min(5, dur / 4);
  const env = interpolateClamp(frame, [fx.from, fx.from + fade, fx.to - fade, fx.to], [0, 1, 1, 0]) * (fx.intensity ?? 1);
  const z = fx.z ?? 8250;

  if (presetName === 'spotlight') {
    return {
      kind: 'lighting',
      preset: 'spotlight',
      z,
      opacity: clamp01(env),
      x: fx.x ?? 960,
      y: fx.y ?? 540,
      radius: fx.radius ?? 460,
      darkness: fx.darkness ?? 0.68,
      color: fx.color ?? 'rgba(254,243,199,0.28)',
    };
  }
  if (presetName === 'point') {
    const flicker = 1 + steppedJitter(3101, frame, 3) * 0.06;
    return {
      kind: 'lighting',
      preset: 'point',
      z,
      opacity: clamp01(env),
      x: fx.x ?? 960,
      y: fx.y ?? 440,
      radius: (fx.radius ?? 380) * flicker,
      darkness: fx.darkness ?? 0.54,
      color: fx.color ?? 'rgba(253,224,71,0.45)',
    };
  }
  const pulse = presetName === 'alarm' ? (0.45 + 0.55 * (0.5 + 0.5 * Math.sin(local * 0.28))) : 1;
  return {
    kind: 'lighting',
    preset: presetName,
    z,
    opacity: clamp01(env * pulse),
    wash: p.wash,
    topGlow: p.topGlow,
    vignette: p.vignette,
  };
}

export function buildMoodFilterCss(fx) {
  const preset = MOOD_PRESETS[fx.preset];
  if (!preset?.memoryStyle || !preset.imgFilter) return '';
  const baseOp = clamp01(fx.opacity ?? 1);
  const f = preset.imgFilter;
  const parts = [];
  if (f.grayscale) parts.push(`grayscale(${(f.grayscale * baseOp).toFixed(3)})`);
  if (f.sepia) parts.push(`sepia(${(f.sepia * baseOp).toFixed(3)})`);
  if (f.saturateDelta) parts.push(`saturate(${(1 + f.saturateDelta * baseOp).toFixed(3)})`);
  if (f.contrastDelta) parts.push(`contrast(${(1 + f.contrastDelta * baseOp).toFixed(3)})`);
  if (f.brightnessDelta) parts.push(`brightness(${(1 + f.brightnessDelta * baseOp).toFixed(3)})`);
  if (f.hueRotate) parts.push(`hue-rotate(${(f.hueRotate * baseOp).toFixed(1)}deg)`);
  return parts.join(' ');
}
