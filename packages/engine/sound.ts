// Mixes the sound of one scene. Everything is measured and set by how loud it is heard, so no file needs numbers of its own.

export const RATE = 48000;
/** Two channels side by side: left, right, left, right. */
export type Sound = Float32Array;

/** How loud each kind is heard, in LUFS, by itself and under a voice. For a hit it is the loudest moment that counts. */
const LEVELS = { voice: [-15, -15], music: [-25, -31], place: [-29, -34], hit: [-17, -21] } as const;
/** Seconds. The rest steps back just before somebody speaks, and returns only when the pause is a real one. */
const STEP_BACK = 0.2, RETURN = 0.5, REAL_PAUSE = 0.7;
const FADE_IN = 0.4, FADE_OUT = 1;

export interface Mix {
  /** Seconds of the whole. */
  seconds: number;
  voices: { sound: Sound; at: number }[];
  hits: { sound: Sound; at: number; volume: number }[];
  /** Run on under the scene, from the beginning again when they are too short. */
  beds: { sound: Sound; kind: 'music' | 'place'; from: number; until: number; volume: number }[];
}

export function mixed({ seconds, voices, hits, beds }: Mix): Sound {
  const out = new Float32Array(Math.round(seconds * RATE) * 2), frames = out.length / 2;
  const spans: [number, number][] = [];
  for (const { sound, at } of [...voices].sort((a, b) => a.at - b.at)) {
    const end = at + sound.length / 2 / RATE, last = spans.at(-1);
    if (last && at - last[1] < REAL_PAUSE) last[1] = Math.max(last[1], end);
    else spans.push([at, end]);
  }
  /** 0 when nobody speaks, 1 under a voice. */
  const spoken = (t: number): number => Math.max(0, ...spans.map(([a, b]) => Math.min(1, (t - a) / STEP_BACK + 1, (b - t) / RETURN + 1)));

  /** `gain` is asked for every 10 ms and drawn straight between. */
  const lay = (sample: (i: number, side: 0 | 1) => number, from: number, until: number, gain: (t: number) => number) => {
    const first = Math.max(0, Math.round(from * RATE)), end = Math.min(frames, Math.round(until * RATE)), step = RATE / 100;
    for (let i = first; i < end; i += step) {
      const a = gain(i / RATE), b = gain((i + step) / RATE);
      for (let k = i; k < Math.min(end, i + step); k++) {
        const g = a + ((b - a) * (k - i)) / step;
        out[2 * k]! += sample(k - first, 0) * g;
        out[2 * k + 1]! += sample(k - first, 1) * g;
      }
    }
  };
  const once = (sound: Sound) => (i: number, side: 0 | 1) => sound[2 * i + side] ?? 0;

  // One gain for all voices: a whispered line stays quieter than the one before it.
  const all = new Float32Array(voices.reduce((sum, v) => sum + v.sound.length, 0));
  voices.reduce((at, v) => (all.set(v.sound, at), at + v.sound.length), 0);
  const voice = voices.length ? toLevel(loudness(all).overall, LEVELS.voice[0]) : 0;
  for (const { sound, at } of voices) lay(once(sound), at, at + sound.length / 2 / RATE, () => voice);

  for (const { sound, at, volume } of hits) {
    const loud = loudness(sound).loudest, [alone, under] = LEVELS.hit;
    lay(once(sound), at, at + sound.length / 2 / RATE, t => volume * toLevel(loud, alone + (under - alone) * spoken(t)));
  }
  for (const { sound, kind, from, until, volume } of beds) {
    const loud = loudness(sound).overall, [alone, under] = LEVELS[kind], edge = (t: number) => Math.min(1, (t - from) / FADE_IN, (until - t) / FADE_OUT);
    lay(round(sound), from, until, t => volume * Math.max(0, edge(t)) * toLevel(loud, alone + (under - alone) * spoken(t)));
  }
  for (let i = 0; i < out.length; i++) out[i] = tame(out[i]!);
  return out;
}

/** What to multiply by to be heard at `want`. Silence stays silent. */
const toLevel = (now: number, want: number): number => (now <= -70 ? 0 : 10 ** ((want - now) / 20));

/** Bends only the rare peak that would not fit. Stops short of full, because packing sound for the web raises peaks a little. */
const tame = (v: number): number => (Math.abs(v) <= 0.7 ? v : Math.sign(v) * (0.7 + 0.15 * Math.tanh((Math.abs(v) - 0.7) / 0.15)));

/** The same sound over and over, its end melting into its beginning. */
function round(sound: Sound): (i: number, side: 0 | 1) => number {
  const length = sound.length / 2, melt = Math.min(RATE, Math.floor(length / 4)), turn = length - melt;
  return (i, side) => {
    const k = i % turn, now = sound[2 * k + side] ?? 0;
    if (k >= melt || i < turn) return now;
    const p = k / melt;
    return now * p + (sound[2 * (turn + k) + side] ?? 0) * (1 - p);
  };
}

/** Loudness as people hear it (ITU-R BS.1770), in LUFS: of the whole without its pauses, and of its loudest 0.4 seconds. Silence is -70. */
export function loudness(sound: Sound): { overall: number; loudest: number } {
  const hop = RATE / 10, count = Math.max(1, Math.ceil(sound.length / 2 / hop)), energy = new Float64Array(count);
  for (const side of [0, 1]) {
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0, z1 = 0, z2 = 0;
    for (let i = side, n = 0; i < sound.length; i += 2, n++) {
      const x = sound[i]!, y = 1.53512485958697 * x - 2.69169618940638 * x1 + 1.19839281085285 * x2 + 1.69065929318241 * y1 - 0.73248077421585 * y2;
      const z = y - 2 * y1 + y2 + 1.99004745483398 * z1 - 0.99007225036621 * z2;
      (x2 = x1), (x1 = x), (y2 = y1), (y1 = y), (z2 = z1), (z1 = z);
      energy[Math.floor(n / hop)]! += z * z;
    }
  }
  // Each block is 0.4 seconds long and starts 0.1 after the one before. A shorter sound is heard with silence around it.
  const blocks = Array.from({ length: Math.max(1, count - 3) }, (_, i) => (energy[i]! + (energy[i + 1] ?? 0) + (energy[i + 2] ?? 0) + (energy[i + 3] ?? 0)) / (4 * hop));
  const level = (power: number) => (power > 0 ? Math.max(-70, -0.691 + 10 * Math.log10(power)) : -70);
  const mean = (list: number[]) => list.reduce((sum, v) => sum + v, 0) / list.length;
  const heard = blocks.filter(b => level(b) > -70);
  if (!heard.length) return { overall: -70, loudest: -70 };
  const floor = level(mean(heard)) - 10;
  return { overall: level(mean(heard.filter(b => level(b) > floor))), loudest: level(Math.max(...heard)) };
}
