import Anthropic from '@anthropic-ai/sdk';
import type { Files, Model } from '#core';
import { Claude, type ClaudeSettings } from './claude.ts';
import type { EmbedderConfig } from './embedder.ts';
import { Gemini, type GeminiSettings } from './gemini.ts';
import { GeminiLine } from './gemini-line.ts';
import type { PriceList } from './shared.ts';

export { Claude, type ClaudeSettings } from './claude.ts';
export { fetchEmbedder, LocalEmbedder, type EmbedderConfig } from './embedder.ts';
export { Gemini, type GeminiSettings } from './gemini.ts';
export { GeminiLine } from './gemini-line.ts';
export { Siglip, siglip } from './siglip.ts';
export type { Price, PriceList } from './shared.ts';

/** config/models.json */
export interface ModelsConfig {
  /** The name of a model tells whose it is. */
  blocks: Record<string, ClaudeSettings | GeminiSettings>;
  /** Blocks the IDE does when a command has both an IDE and money for the API. */
  ide: string[];
  usdPerMillionTokens: Record<string, PriceList>;
  /** Finds things of the library by meaning. */
  embedder: EmbedderConfig;
}

/** The model that config/models.json gives to a block. Nothing is sent, and no key is looked for, before the first question. */
export function openModels(config: ModelsConfig, files: Files): (block: string) => Model {
  let client: Anthropic | undefined;
  const line = new GeminiLine();
  return block => {
    const settings = config.blocks[block];
    if (!settings) throw Error(`config/models.json chưa gán model cho ${block}`);
    const price = config.usdPerMillionTokens[settings.model];
    if (!price) throw Error(`config/models.json chưa có giá của ${settings.model}`);
    if (settings.model.startsWith('gemini-')) return new Gemini({ settings: settings as GeminiSettings, price, files, line });
    if (settings.model.startsWith('claude-')) return new Claude({ settings: settings as ClaudeSettings, price, files, client: () => (client ??= new Anthropic()) });
    throw Error(`config/models.json: chưa có bộ nối cho ${settings.model}`);
  };
}
