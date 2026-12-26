import type { Feedback } from './agent.ts';

/** What the user said at a gate. */
export type Decision =
  /** Artifact ids of what goes on: the item itself, or the user's own edited version. */
  | { verdict: 'approved'; outputs: Record<string, string> }
  | { verdict: 'sent back'; to: string; notes: Feedback[] };

/** Something the user has to decide before the film can go on. */
export interface Pending {
  key: string;
  block: string;
  given: Record<string, unknown>;
  /** Artifact ids of the same. */
  inputs: Record<string, string>;
}

/** Not a failure: the work stops here until the user decides. */
export class Waiting extends Error {
  readonly pending: Pending;
  constructor(pending: Pending) {
    super(`${pending.block} đang chờ người dùng duyệt`);
    this.pending = pending;
  }
}

/** The user wants something before this gate done again. `to` names a direction; the flow knows which node that is. */
export class SentBack extends Error {
  readonly to: string;
  readonly notes: Feedback[];
  /** The gate that said so, if it was one. */
  readonly pending?: Pending;
  constructor(to: string, notes: Feedback[], pending?: Pending) {
    super(`Bị trả lại (${to}): ${notes.map(n => n.text).join('; ')}`);
    this.to = to;
    this.notes = notes;
    this.pending = pending;
  }
}
