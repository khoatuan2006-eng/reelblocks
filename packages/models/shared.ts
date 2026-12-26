// What the adapters of all providers have in common: names, pictures, and money worked out before anything is sent.
import { readFileSync } from 'node:fs';
import type { Ask, Files } from '#core';

/** USD per million tokens. */
export interface Price {
  in: number;
  /** Left out when the provider asks nothing extra for keeping the talk in its cache. */
  cacheWrite?: number;
  cacheRead: number;
  out: number;
}
/** A talk longer than `longer.than` tokens is charged by the second list from its first token. */
export type PriceList = Price & { longer?: Price & { than: number } };

/** An answer shorter than this, thinking included, is not worth paying for. */
const USEFUL_ANSWER = 1500;

export const priceFor = (list: PriceList, reading: number): Price => (list.longer && reading > list.longer.than ? list.longer : list);

/** How long the answer may get for `usd`. Worst case: nothing is found in the cache. */
export function afford(list: PriceList, reading: number, usd: number, maxTokens: number): { usd: number; tokens: number } | null {
  const price = priceFor(list, reading);
  const before = (reading * Math.max(price.in, price.cacheWrite ?? 0)) / 1e6;
  const tokens = Math.min(maxTokens, Math.floor(((usd - before) * 1e6) / price.out));
  return tokens < Math.min(USEFUL_ANSWER, maxTokens) ? null : { usd: before + (tokens * price.out) / 1e6, tokens };
}

/** Tokens the model will read, counted on the high side: two bytes of text to a token is more than any language takes. */
export function weigh({ role, turns, known }: Ask, forms: () => object[], pictureTokens: (picture: string) => number): number {
  const newest = turns.slice(turns.findLastIndex(t => t.from === 'model') + 1);
  const parts = newest.flatMap(t => (t.from === 'user' ? t.parts : t.from === 'tools' ? t.replies.flatMap(r => r.parts) : []));
  const added = parts.reduce((sum, p) => sum + 20 + ('text' in p ? textTokens(p.text) : pictureTokens(p.picture)), 0);
  return added + (known || 1000 + textTokens(role) + textTokens(JSON.stringify(forms())));
}

const textTokens = (text: string): number => Math.ceil(Buffer.byteLength(text) / 2);

/** Neither provider takes a dot in the name of a tool. */
export const sentName = (name: string): string => name.replaceAll('.', '_');

export const bytesOf = (files: Files, picture: string): Buffer => readFileSync(files.pathOf(picture));

export const kindOf = (picture: string) => (picture.endsWith('.png') ? 'image/png' : picture.endsWith('.webp') ? 'image/webp' : 'image/jpeg');
