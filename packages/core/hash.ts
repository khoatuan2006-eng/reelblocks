import { createHash } from 'node:crypto';

/** JSON with sorted keys, so equal content always has equal text. */
export function canonical(value: unknown): string {
  return JSON.stringify(value, (_, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : v,
  );
}

export const hashOf = (value: unknown): string => createHash('sha256').update(canonical(value)).digest('hex');
