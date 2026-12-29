import { signsOf, type FrameSet, type ReviewReport, type SceneBrief } from '#contracts';

/** A cut can only provide evidence for a sight during its own spoken beat. */
export function evidenceOf({ scene }: SceneBrief, { cuts }: FrameSet) {
  const owner = new Map(scene.beats.flatMap(b => b.mustSee.map(m => [m.id, b.id] as const)));
  const beat = new Map(cuts.map(c => [c.cut, c.beat]));
  return { owner, beat, matches: (id: string, cut: string) => owner.has(id) && owner.get(id) === beat.get(cut) };
}

export interface Left {
  /** Cuts to judge. */
  open: ReadonlySet<string>;
  /** Also show unchanged cuts from the same beat as evidence, without reopening their faults. */
  visible: ReadonlySet<string>;
  /** Sights to answer for. */
  asked: string[];
  /** What was said of all the others. It still holds. */
  answers: ReviewReport['answers'];
  faults: ReviewReport['faults'];
}

/** What is left to judge when a scene comes back: the cuts that changed, and those next to them, for how they join. */
export function leftToJudge(brief: SceneBrief, frames: FrameSet, before: ReviewReport | undefined): Left {
  const sights = brief.scene.beats.flatMap(b => b.mustSee.map(m => m.id)), ids = frames.cuts.map(c => c.cut);
  const all: Left = { open: new Set(ids), visible: new Set(ids), asked: sights, answers: [], faults: [] };
  if (!before || before.scene !== brief.scene.id) return all;
  const { owner, beat, matches } = evidenceOf(brief, frames);
  const known = new Map(before.looked.map(l => [l.cut, l.sign])), then = before.looked.map(l => l.cut);
  const changed = new Set(signsOf(brief, frames).filter(l => known.get(l.cut) !== l.sign).map(l => l.cut)), gone = then.filter(id => !ids.includes(id));
  if (!changed.size && !gone.length) return all;
  const open = new Set(ids.filter((id, i) => {
    const was = then.indexOf(id), other = (now: string | undefined, old: string | undefined) => now !== old || (now !== undefined && changed.has(now));
    return changed.has(id) || other(ids[i - 1], then[was - 1]) || other(ids[i + 1], then[was + 1]);
  }));
  // A fault that names a cut which is another now may be mended there.
  const named = (what: string) => [...changed, ...gone].some(id => new RegExp(`\\b${id.replace('.', '\\.')}(?!\\d)`).test(what));
  for (const f of before.faults) if (f.cut && ids.includes(f.cut) && named(f.what)) open.add(f.cut);
  const beats = new Set([...open].map(id => beat.get(id)));
  // A removed or misattributed citation only invalidates its own answer. Its whole beat
  // stays available for new evidence without inviting unrelated faults on unchanged cuts.
  const answers = before.answers.filter(a => owner.has(a.mustSee) && !beats.has(owner.get(a.mustSee))
    && (a.cut === null ? a.verdict !== 'seen' : matches(a.mustSee, a.cut)));
  const asked = sights.filter(id => !answers.some(a => a.mustSee === id));
  if (!asked.length) return all;
  const requested = new Set(asked.map(id => owner.get(id)));
  const visible = new Set(ids.filter(id => open.has(id) || requested.has(beat.get(id))));
  return { open, visible, asked, answers, faults: before.faults.filter(f => f.cut !== null && ids.includes(f.cut) && !open.has(f.cut)) };
}
