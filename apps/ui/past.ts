import type { Drawn, Event, Feedback, Store } from '#core';

/** One go at the work of a node, with what was said when it was sent back. */
export interface Tried {
  key: string;
  notes: Feedback[];
}

export interface Past {
  films(): { id: string; title: string; at: string }[];
  /** Where a film stood when it was last run. Null: the newest one. */
  film(id: string | null): object;
}

const runsOf = (store: Store, film: string) => store.films().filter(f => f.data.id === film);

/** Every job that was done for each node of a film, over all its runs. A run goes through old work again, so each is told once. */
export function historyOf(store: Store, film: string): Map<string, Tried[]> {
  const nodes = new Map<string, Tried[]>();
  for (const { run } of runsOf(store, film)) {
    for (const { kind, block: at, data } of store.events(run, ['step', 'back'])) {
      if (!data.key) continue;
      const tries = nodes.get(at) ?? [];
      nodes.set(at, tries);
      let one = tries.find(t => t.key === data.key);
      if (!one) tries.push((one = { key: data.key, notes: [] }));
      if (kind === 'back') one.notes = data.notes;
    }
  }
  return nodes;
}

const known = new WeakMap<Store, Map<string, number>>();
/** How long the work took when it was really done, in ms. */
export function takenBy(store: Store, state: string, key?: string): number | undefined {
  if (state !== 'done' || !key) return undefined;
  const times = known.get(store) ?? new Map<string, number>();
  known.set(store, times);
  if (!times.has(key)) times.set(key, store.eventsOf(key).findLast(e => e.kind === 'done')?.data.ms ?? 0);
  return times.get(key) || undefined;
}

/** What went into a job and what came out. A job that is not done, or a gate, has only the first. */
export function jobOf(store: Store, key: string): object | undefined {
  const job = store.findJob(key), told = job ? undefined : store.eventsOf(key).findLast(e => e.data.inputs);
  if (!job && !told) return undefined;
  const open = (ids: Record<string, string> = {}) => Object.fromEntries(Object.entries(ids).map(([port, id]) => [port, store.getArtifact(id) ?? { type: 'null', data: null }]));
  const said = store.decision(key);
  return { inputs: open(job?.inputs ?? told!.data.inputs), outputs: open(job?.outputs ?? (said?.verdict === 'approved' ? said.outputs : {})), sentBack: job?.sentBack ?? (said?.verdict === 'sent back' ? said : undefined) };
}

const TOLD = new Set<Event['kind']>(['started', 'taken', 'used', 'asked', 'done', 'sent back']);
/** What whoever did the job did, step by step. */
export const logOf = (store: Store, key: string, after: number): object[] => store.eventsOf(key, after).filter(e => TOLD.has(e.kind)).map(({ seq, at, kind, data: { key: _, inputs: __, ...data } }) => ({ seq, at, kind, ...data }));

export function pastOf(store: Store, drawnOf: (flow: string) => Drawn[]): Past {
  return {
    films: () => [...new Map(store.films().map(f => [f.data.id, { id: f.data.id, title: f.data.title, at: f.at }])).values()].reverse(),
    film(id) {
      const film = store.films().findLast(f => id === null || f.data.id === id);
      if (!film) throw Error('Sổ không có phim này');
      const tries = historyOf(store, film.data.id), steps = new Map<string, object>();
      for (const { block: at, data, at: when } of store.events(film.run, ['step'])) {
        // Whoever was at it is gone with the command.
        steps.set(at, { at, ...data, inputs: undefined, state: data.state === 'running' ? 'stopped' : data.state, since: Date.parse(when), ms: takenBy(store, data.state, data.key), tries: tries.get(at) ?? [] });
      }
      return { film: film.data.id, title: film.data.title, drawn: drawnOf(film.block), steps: [...steps.values()] };
    },
  };
}
