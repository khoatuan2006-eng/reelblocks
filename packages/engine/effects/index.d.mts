import type { Path2D, SKRSContext2D as Context } from '@napi-rs/canvas';

/** What a drawing function wants to know. The carried-over code has no types of its own. */
type Facts = Record<string, unknown>;
type Helpers = { Path2DCtor: typeof Path2D };

export function drawLines(ctx: Context, facts: Facts): void;
export function drawForeground(ctx: Context, facts: Facts, helpers: Helpers): void;
export function drawLighting(ctx: Context, facts: Facts): void;
export function drawMood(ctx: Context, facts: Facts): void;
export function drawEmote(ctx: Context, facts: Facts, helpers: Helpers, scale: number): void;
export function buildMoodFilterCss(facts: Facts): string;
export function compileLightingOverlay(facts: Facts, frame: number): Facts;
export function compileMoodOverlay(facts: Facts, frame: number): Facts;
export function drawImpact(ctx: Context, facts: Facts): void;
export function drawLightning(ctx: Context, facts: Facts): void;
export function drawParticles(ctx: Context, facts: Facts): void;
export function drawSlashWave(ctx: Context, facts: Facts, helpers: Helpers, scale: number): void;
export const LINE_PRESETS: Record<string, object>;
export const PARTICLE_PRESETS: Record<string, { count: number }>;
