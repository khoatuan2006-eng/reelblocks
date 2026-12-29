import type { z } from 'zod';

/** A versioned data type that blocks exchange. Two ports connect only when their `type` is the same. */
export interface Contract<T = unknown> {
  readonly type: string;
  readonly schema: z.ZodType<T>;
}

export function contract<T>(name: string, version: number, schema: z.ZodType<T>): Contract<T> {
  return { type: `${name}@${version}`, schema };
}

/** Several of the same, in order: what a node that runs once per item gives to the next one. */
export const listOf = <T>(one: Contract<T>): Contract<T[]> => ({ type: `${one.type}[]`, schema: one.schema.array() });

/** May be absent, such as the state left by the scene before the first. */
export const maybe = <T>(one: Contract<T>): Contract<T | null> => ({ type: `${one.type}?`, schema: one.schema.nullable() });

/** The data a contract describes: `type AssetIndex = Of<typeof AssetIndex>`. */
export type Of<C> = C extends Contract<infer T> ? T : never;

export type Ports = Readonly<Record<string, Contract<any>>>;
export type Values<P extends Ports> = { [K in keyof P]: Of<P[K]> };

/** The first few things wrong with a value, each with its place. */
export const problemsOf = (error: z.ZodError): string =>
  error.issues.flatMap(i => meant(i, [])).slice(0, 5).join('; ');

/** Of all that something could have been, the one it comes nearest to tells what is wrong with it. */
function meant(issue: z.core.$ZodIssue, under: PropertyKey[]): string[] {
  const path = [...under, ...issue.path];
  const nearest = issue.code === 'invalid_union' ? [...issue.errors].filter(e => e.length).sort((a, b) => a.length - b.length)[0] : undefined;
  return nearest ? nearest.flatMap(i => meant(i, path)) : [`${path.join('.') || '(gốc)'}: ${issue.message}`];
}
