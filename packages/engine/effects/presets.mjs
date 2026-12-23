// Drawing carried over from the old repository (BLUEPRINT 12.2). Works on a 1920 x 1080 canvas.

export const LINE_PRESETS = Object.freeze({
  focus: { kind: 'focus', color: 'rgba(255,255,255,0.42)', strokeWidth: 3.5, rays: 28, innerRadius: 440, step: 4 },
  speed: { kind: 'speed', color: 'rgba(255,255,255,0.36)', strokeWidth: 4, rays: 22, innerRadius: 520, step: 3 },
  'speed-horiz': { kind: 'speed-horiz', color: 'rgba(255,255,255,0.48)', strokeWidth: 4.5, rays: 20, innerRadius: 0, step: 2 },
});

export const MOOD_PRESETS = Object.freeze({
  tension: { vignette: 'rgba(12,6,28,0.58)', tint: 'rgba(76,29,149,0.12)', pulse: false },
  danger: { vignette: 'rgba(69,10,10,0.62)', tint: 'rgba(220,38,38,0.14)', pulse: true },
  action: { vignette: 'rgba(10,14,24,0.48)', tint: 'rgba(245,158,11,0.08)', pulse: false },
  flashback: {
    vignette: 'rgba(42,22,8,0.64)',
    tint: 'rgba(245,175,75,0.13)',
    pulse: false,
    memoryStyle: 'warm',
    imgFilter: { sepia: 0.48, grayscale: 0, saturateDelta: -0.14, contrastDelta: 0.05, brightnessDelta: 0.04, hueRotate: -6 },
    haloColor: 'rgba(255,244,214,0.40)',
    edgeLeak: 'rgba(251,146,60,0.34)',
    frameTint: 'rgba(255,246,224,0.24)',
    grainLight: 'rgba(255,248,228,0.62)',
    grainDark: 'rgba(42,24,10,0.32)',
    scratchColor: 'rgba(255,248,230,0.42)',
  },
  'flashback-cold': {
    vignette: 'rgba(4,8,18,0.82)',
    tint: 'rgba(18,32,54,0.18)',
    pulse: false,
    memoryStyle: 'cold',
    imgFilter: { sepia: 0.14, grayscale: 0.58, saturateDelta: -0.34, contrastDelta: 0.14, brightnessDelta: -0.10, hueRotate: -16 },
    haloColor: 'rgba(148,163,184,0.18)',
    edgeLeak: 'rgba(100,116,139,0.22)',
    frameTint: 'rgba(10,16,30,0.38)',
    grainLight: 'rgba(226,232,240,0.56)',
    grainDark: 'rgba(10,15,28,0.44)',
    scratchColor: 'rgba(226,232,240,0.44)',
  },
  system: { vignette: 'rgba(4,20,36,0.54)', tint: 'rgba(14,165,233,0.12)', pulse: false },
});

export const PARTICLE_PRESETS = Object.freeze({
  dust: { count: 16, color: 'rgba(226,214,195,0.62)', dir: 'trail', size: [10, 26], step: 2 },
  sparks: { count: 22, color: '#fde047', accent: '#fb923c', dir: 'up', size: [5, 11], step: 2 },
  embers: { count: 24, color: '#f87171', accent: '#fbbf24', dir: 'up-drift', size: [6, 13], step: 2 },
  wind: { count: 18, color: 'rgba(255,255,255,0.48)', dir: 'left', size: [90, 220], step: 2 },
  debris: { count: 18, color: '#f8fafc', accent: '#38bdf8', dir: 'burst', size: [10, 22], step: 1 },
  smoke: { count: 14, color: 'rgba(210,215,222,0.34)', accent: 'rgba(148,163,184,0.26)', dir: 'smoke', size: [110, 230], step: 2 },
  rain: { count: 48, color: 'rgba(186,230,253,0.58)', dir: 'rain', size: [55, 115], step: 1 },
});

export const LIGHTING_PRESETS = Object.freeze({
  sunset: { topGlow: 'rgba(251,146,60,0.42)', wash: 'rgba(124,45,18,0.24)', vignette: 'rgba(30,10,5,0.42)' },
  night: { topGlow: 'rgba(147,197,253,0.18)', wash: 'rgba(8,18,46,0.50)', vignette: 'rgba(2,6,23,0.64)' },
  alarm: { topGlow: 'rgba(239,68,68,0.34)', wash: 'rgba(127,29,29,0.28)', vignette: 'rgba(69,10,10,0.58)' },
  spotlight: { topGlow: 'rgba(254,243,199,0.26)', wash: 'rgba(2,6,23,0.68)', vignette: 'rgba(2,6,23,0.72)' },
  point: { topGlow: 'rgba(253,224,71,0.48)', wash: 'rgba(10,14,28,0.52)', vignette: 'rgba(2,6,23,0.58)' },
});
