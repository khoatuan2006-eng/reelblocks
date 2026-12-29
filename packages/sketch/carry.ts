// The stage of a whole scene cut into pieces. A piece starts from how things stand by then, and keeps every step that is
// not over, so that wherever it is cut, the same frame shows the same.
import type { Step, Thing } from '#contracts';
import { along, grown, handsOver, inTime, settled } from './things.ts';

/** Frames for which a step still shows after its end: a new pose lands softly, and nobody blinks around a change of face. */
const LANDING = 6, BLINKLESS = 20;
const overBy = (s: Step): number => Math.max(s.until, s.picture === undefined ? 0 : s.at + LANDING, s.face === undefined ? 0 : s.at + BLINKLESS);

const neat = (n: number): number => Math.round(n * 1000) / 1000 + 0;
type Placing = Pick<Thing, 'x' | 'y' | 'size' | 'tilt' | 'mirror'>;

/** Things as they stand at a frame by which every step begun is over, with the steps that are left. Steps count in frames. */
function standingAt(things: Thing[], frame: number): Thing[] {
  const then = new Map(things.map(t => [t.name, settled(t, things, frame)]));
  /** What sticks to somebody, taken along with them and with whom they stick to. */
  const taken = <T extends Placing>(one: T, on: string | null): T => {
    let now = one;
    for (let holder = things.find(t => t.name === on); holder; holder = things.find(t => t.name === then.get(holder!.name)!.on)) now = { ...now, ...along(now as T & Thing, holder, then.get(holder.name)!) };
    return now;
  };
  return things.map(thing => {
    const now = then.get(thing.name)!, sized = grown(now.on, things, frame);
    const put = now.spot !== null ? { ...now, x: now.x * sized, y: now.y * sized, size: now.size * sized } : taken(now, now.on);
    const life = inTime(thing.steps).findLast(s => s.life !== undefined && s.at <= frame)?.life ?? thing.life;
    let on = now.on, spot = now.spot, last: Placing = now;
    const steps = inTime(thing.steps).filter(s => s.at > frame).map((step): Step => {
      if (handsOver(step)) (on = step.on === undefined ? on : step.on), (spot = step.spot ?? null), (last = { x: 0, y: 0, tilt: 0, size: last.size, mirror: false });
      last = { ...last, ...Object.fromEntries(Object.entries(step).filter(([key, v]) => key in last && v !== undefined)) };
      if (on === null) return step;
      if (spot !== null) {
        const by = grown(on, things, frame), scaled = (key: 'x' | 'y' | 'size') => (step[key] === undefined ? {} : { [key]: neat(step[key] * by) });
        return { ...step, ...scaled('x'), ...scaled('y'), ...scaled('size') };
      }
      const there = taken(last, on), moves = step.x !== undefined || step.y !== undefined;
      return { ...step, ...(moves && { x: neat(there.x), y: neat(there.y) }), ...(step.size !== undefined && { size: neat(there.size) }), ...(step.tilt !== undefined && { tilt: neat(there.tilt) }), ...(step.mirror !== undefined && { mirror: there.mirror }) };
    });
    return { ...thing, ...now, x: neat(put.x), y: neat(put.y), size: neat(put.size), tilt: neat(put.tilt), mirror: put.mirror, opacity: neat(now.opacity), life, steps };
  });
}

/** The things of a scene as one cut of it has them: from frame `from` on, for so many frames. Steps go in as frames of the scene and come out as moments of the cut. */
export function within(things: Thing[], from: number, frames: number): Thing[] {
  let since = from - 1;
  // Whatever is still going on has to be there from its start, and so does all that went on by then.
  for (let begun = true; begun; ) {
    begun = false;
    for (const s of things.flatMap(t => t.steps)) if (s.at <= since && overBy(s) > since) (since = Math.ceil(s.at) - 1), (begun = true);
  }
  const moment = (frame: number) => (frame - from) / (frames - 1);
  return standingAt(things, since).map(t => ({ ...t, steps: t.steps.filter(s => s.at < from + frames + (s.face === undefined ? 0 : BLINKLESS)).map(s => ({ ...s, at: moment(s.at), until: moment(s.until) })) }));
}

/** How things stand at one frame, those in the middle of something included. */
export function stoodAt(things: Thing[], frame: number): Thing[] {
  // What is on its way into other hands is taken for there.
  const halted = things.map(t => ({ ...t, steps: t.steps.filter(s => s.at <= frame).map(s => (handsOver(s) ? { ...s, until: Math.min(frame, s.until) } : s)) }));
  return standingAt(halted, frame);
}
