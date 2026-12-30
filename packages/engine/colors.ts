import type { Color } from '#contracts';

export const INK = '#17181d';
export const HEX: Record<Color, string> = { white: '#ffffff', yellow: '#fde047', orange: '#fb923c', red: '#ef4444', purple: '#a855f7', blue: '#38bdf8', green: '#4ade80', black: '#0b0d12' };

const rgb = (hex: string): number[] => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));

/** `amount` of the way from one colour to another. */
export const mix = (from: string, to: string, amount: number): string => {
  const other = rgb(to);
  return `#${rgb(from).map((v, i) => Math.round(v + (other[i]! - v) * amount).toString(16).padStart(2, '0')).join('')}`;
};
export const seeThrough = (hex: string, alpha: number): string => `rgba(${rgb(hex).join(',')},${alpha})`;
/** So many times as bright, as far as a colour goes. */
export const brighter = (hex: string, times: number): string => `#${rgb(hex).map(v => Math.min(255, Math.round(v * times)).toString(16).padStart(2, '0')).join('')}`;
