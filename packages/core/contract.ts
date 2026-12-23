import type { z } from 'zod';

/** A versioned data type that blocks exchange. Two ports connect only when their `type` is the same. */
export interface Contract<T = unknown> {
  readonly type: string;
  readonly schema: z.ZodType<T>;
}

export function contract<T>(name: string, version: number, schema: z.ZodType<T>): Contract<T> {
  return { type: `${name}@${version}`, schema };
}

/** The data a contract describes: `type AssetIndex = Of<typeof AssetIndex>`. */
export type Of<C> = C extends Contract<infer T> ? T : never;

export type Ports = Readonly<Record<string, Contract<any>>>;
export type Values<P extends Ports> = { [K in keyof P]: Of<P[K]> };

/** The first few things wrong with a value, each with its place. */
export const problemsOf = (error: z.ZodError): string =>
  error.issues.slice(0, 5).map(i => `${i.path.join('.') || '(gốc)'}: ${i.message}`).join('; ');
