import type { Embedder } from '#core';
import { Meanings } from '#knowledge';

const LETTERS = 64;

/** Stands in for a multilingual model: texts holding words of one group mean the same, others are as near as their letters. */
export function meanings(groups: string[][] = [], onAsk: (texts: readonly string[], as: string) => void = () => {}, cachePath = ':memory:'): Meanings {
  const vector = (text: string): Float32Array => {
    const v = new Float32Array(groups.length + LETTERS);
    groups.forEach((words, i) => (v[i] = words.some(w => text.toLowerCase().includes(w.toLowerCase())) ? 1 : 0));
    for (const letter of text.toLowerCase()) v[groups.length + (letter.codePointAt(0)! % LETTERS)]! += 0.05;
    const long = Math.hypot(...v) || 1;
    return v.map(x => x / long);
  };
  const embedder: Embedder = { id: 'giả', vectors: async (texts, as) => (onAsk(texts, as), texts.map(vector)) };
  return new Meanings(embedder, cachePath);
}
