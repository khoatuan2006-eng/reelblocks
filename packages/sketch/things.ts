// Where the things of a cut are once their steps are done.
import { VIEW, type CutDraft, type SceneState, type Step, type Thing } from '#contracts';
import { curve, NUMBERS } from './measure.ts';

export type Place = SceneState['places'][number]['things'];


export const inTime = (steps: readonly Step[]): Step[] => [...steps].sort((a, b) => a.at - b.at);
/** Whether a step lets a thing go, or puts it at another spot. */
export const handsOver = ({ on, spot }: Partial<Thing['steps'][number]>): boolean => on !== undefined || spot !== undefined;

export type Settled = Place[number] & { opacity: number };

/** A thing at `by`, a step it is in the middle of included; one that hands it over counts once it is done. The same sums as in the engine, which tests hold it to. */
export function settled({ steps, name, what, picture, face, x, y, size, mirror, tilt, opacity, on, spot, grip, behind }: Thing, all: Thing[], by = 1): Settled {
  const now: Settled = { name, what, picture, face, x, y, size, mirror, tilt, opacity, on, spot, grip, behind };
  for (const { at, until, how, life: _, ...change } of inTime(steps).filter(s => s.until <= by || (s.at <= by && !handsOver(s)))) {
    if (until > by) {
      const passed = curve[how]((by - at) / (until - at));
      for (const key of NUMBERS) if (change[key] !== undefined) change[key] = now[key] + (change[key] - now[key]) * passed;
    }
    if (handsOver(change)) {
      const just = Math.max(0, at - 1e-6), real = now.size * grown(now.on, all, just), holder = change.on === undefined ? now.on : change.on;
      if (holder === null) Object.assign(now, { size: real, mirror: now.mirror !== flipped(now, all, just), spot: null });
      else Object.assign(now, { on: holder, x: 0, y: 0, tilt: 0, mirror: false, size: real / grown(holder, all, at) });
    }
    Object.assign(now, Object.fromEntries(Object.entries(change).filter(([, v]) => v !== undefined)));
  }
  return now;
}

/** How many times its written size a holder has become. */
export function grown(name: string | null, all: Thing[], by: number): number {
  const holder = all.find(t => t.name === name);
  if (!holder) return 1;
  const then = settled(holder, all, by);
  return (then.size * grown(then.on, all, by)) / holder.size;
}

/** Whether what is held is seen the other way round because of its holder. A spot turns with the picture it is on, a body only when it turns round. */
function flipped({ on, spot }: Settled, all: Thing[], by: number): boolean {
  const holder = all.find(t => t.name === on);
  if (!holder) return false;
  const then = settled(holder, all, by);
  return (then.mirror !== flipped(then, all, by)) !== (spot === null && holder.mirror);
}

/** Takes something along with what it sticks to, the way the stage does: turned, grown and flipped about the same point. */
export function along<T extends Place[number]>(one: T, before: Thing, after: Place[number]): T {
  const grown = after.size / before.size, flipped = after.mirror !== before.mirror, turn = (by: number, [x, y]: readonly [number, number]) => {
    const a = (by * Math.PI) / 180;
    return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)] as const;
  };
  const [x, y] = turn(-before.tilt, [one.x - before.x, one.y - before.y]), [dx, dy] = turn(after.tilt, [x * grown * (flipped ? -1 : 1), y * grown]);
  const tilt = flipped ? after.tilt + before.tilt - one.tilt : after.tilt - before.tilt + one.tilt;
  return { ...one, x: after.x + dx, y: after.y + dy, size: Math.max(4, one.size * grown), mirror: one.mirror !== flipped, tilt: tilt % 360 };
}

/** How things stand when a cut is over. What is held went along with its holder, and who left is not there any more. */
export function standing({ things }: Pick<CutDraft, 'things'>): Place {
  const end = (thing: Thing): Place[number] | null => {
    let now = settled(thing, things);
    const whole = (left: Place[number]) => ({ ...left, x: Math.round(left.x), y: Math.round(left.y), size: Math.round(left.size), tilt: Math.round(left.tilt) });
    if (now.spot !== null) {
      const holder = things.find(t => t.name === now.on), { opacity, ...left } = now;
      return opacity < 0.05 || !holder || !end(holder) ? null : whole({ ...left, size: left.size * grown(left.on, things, 1) });
    }
    for (let holder = now.on === null ? undefined : things.find(t => t.name === now.on); holder; holder = things.find(t => t.name === holder!.on)) {
      const then = settled(holder, things);
      now = { ...along(now, holder, then), opacity: now.opacity * then.opacity };
    }
    const { opacity, ...left } = now, { x, y, size } = left;
    return opacity < 0.05 || x < -size / 2 || x > VIEW.width + size / 2 || y < -size / 2 || y > VIEW.height + size ? null : whole(left);
  };
  return things.flatMap(thing => end(thing) ?? []);
}
