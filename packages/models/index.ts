import Anthropic from '@anthropic-ai/sdk';
import type { Files, Model } from '#core';
import { Claude, type ClaudeSettings, type PriceList } from './claude.ts';

export { Claude, type ClaudeSettings, type Price, type PriceList } from './claude.ts';

/** config/models.json */
export interface ModelsConfig {
  blocks: Record<string, ClaudeSettings>;
  usdPerMillionTokens: Record<string, PriceList>;
}

/** The model that config/models.json gives to a block. Nothing is sent, and no key is looked for, before the first question. */
export function openModels(config: ModelsConfig, files: Files): (block: string) => Model {
  let client: Anthropic | undefined;
  return block => {
    const settings = config.blocks[block];
    if (!settings) throw Error(`config/models.json chưa gán model cho ${block}`);
    const price = config.usdPerMillionTokens[settings.model];
    if (!price) throw Error(`config/models.json chưa có giá của ${settings.model}`);
    return new Claude({ settings, price, files, client: () => (client ??= new Anthropic()) });
  };
}
