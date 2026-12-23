import { readFileSync } from 'node:fs';
import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { Unbilled, type Answer, type Ask, type Files, type Model, type Offer, type Part, type Turn } from '#core';

export interface Price {
  in: number;
  cacheWrite: number;
  cacheRead: number;
  out: number;
}
/** USD per million tokens. A talk longer than `longer.than` tokens is charged by the second list from its first token. */
export type PriceList = Price & { longer?: Price & { than: number } };

export interface ClaudeSettings {
  model: string;
  effort: 'low' | 'medium' | 'high' | 'xhigh' | 'max';
  /** Longest answer, thinking included. */
  maxTokens: number;
}

/** A picture never counts for more, whatever its size. */
const PICTURE_TOKENS = 4784;
/** An answer shorter than this, thinking included, is not worth paying for. */
const USEFUL_ANSWER = 1500;

export class Claude implements Model {
  readonly id: string;
  readonly #set: ClaudeSettings;
  readonly #price: PriceList;
  readonly #files: Files;
  readonly #client: () => Anthropic;

  constructor(options: { settings: ClaudeSettings; price: PriceList; files: Files; client: () => Anthropic }) {
    this.#set = options.settings;
    this.#price = options.price;
    this.#files = options.files;
    this.#client = options.client;
    this.id = `${options.settings.model}/${options.settings.effort}`;
  }

  afford(ask: Ask, usd: number): { usd: number; tokens: number } | null {
    const reading = weigh(ask), price = this.#priceFor(reading);
    // Worst case: nothing is found in the cache.
    const before = (reading * Math.max(price.in, price.cacheWrite)) / 1e6;
    const tokens = Math.min(this.#set.maxTokens, Math.floor(((usd - before) * 1e6) / price.out));
    return tokens < Math.min(USEFUL_ANSWER, this.#set.maxTokens) ? null : { usd: before + (tokens * price.out) / 1e6, tokens };
  }

  async answer(ask: Ask, tokens: number, signal: AbortSignal): Promise<Answer> {
    const message = await this.#send(ask, tokens, signal);
    const { usage, content, stop_reason: stop } = message;
    const written = usage.cache_creation_input_tokens ?? 0, read = usage.cache_read_input_tokens ?? 0;
    const reading = usage.input_tokens + written + read, price = this.#priceFor(reading);
    const usd = (usage.input_tokens * price.in + written * price.cacheWrite + read * price.cacheRead + usage.output_tokens * price.out) / 1e6;
    const nameOf = new Map(ask.offers.map(o => [sentName(o.name), o.name]));
    const calls = content.flatMap(b => (b.type === 'tool_use' ? [{ id: b.id, name: nameOf.get(b.name) ?? b.name, input: b.input }] : []));
    return {
      // Calls are complete only when the model stopped in order to make them.
      kind: stop === 'tool_use' ? 'calls' : stop === 'end_turn' ? 'said' : stop === 'schema_enforcement_failed' ? 'spoilt' : 'gave up',
      trouble: stop === 'tool_use' || stop === 'end_turn' ? undefined : troubleOf(message, tokens),
      raw: content,
      text: content.flatMap(b => (b.type === 'text' ? [b.text] : [])).join('\n'),
      calls,
      usd,
      size: reading + usage.output_tokens,
      usage: { fresh: usage.input_tokens, written, read, out: usage.output_tokens },
    };
  }

  async #send(ask: Ask, tokens: number, signal: AbortSignal): Promise<Anthropic.Message> {
    try {
      return await this.#client().messages
        .stream(
          {
            model: this.#set.model,
            max_tokens: tokens,
            output_config: { effort: this.#set.effort },
            tools: ask.offers.map(toolOf),
            // The tools and the role are the same for every job of a block.
            system: [{ type: 'text', text: ask.role, cache_control: { type: 'ephemeral' } }],
            ...(ask.long && { cache_control: { type: 'ephemeral' } }),
            messages: ask.turns.map(t => this.#messageOf(t)),
          },
          { signal },
        )
        .finalMessage();
    } catch (error) {
      // Answers with an HTTP error status are not charged. A broken connection may have been.
      if (error instanceof Anthropic.APIError && error.status !== undefined) throw new Unbilled(`${this.#set.model} trả lỗi ${error.status}: ${error.message}`, { cause: error });
      throw error;
    }
  }

  #messageOf(turn: Turn): Anthropic.MessageParam {
    if (turn.from === 'model') return { role: 'assistant', content: turn.raw as Anthropic.ContentBlockParam[] };
    if (turn.from === 'user') return { role: 'user', content: turn.parts.map(p => this.#blockOf(p)) };
    return {
      role: 'user',
      content: turn.replies.map(r => ({ type: 'tool_result', tool_use_id: r.call, is_error: r.failed, content: r.parts.map(p => this.#blockOf(p)) })),
    };
  }

  #blockOf(part: Part): Anthropic.TextBlockParam | Anthropic.ImageBlockParam {
    if ('text' in part) return { type: 'text', text: part.text };
    const kind = part.picture.endsWith('.png') ? 'image/png' : part.picture.endsWith('.webp') ? 'image/webp' : 'image/jpeg';
    return { type: 'image', source: { type: 'base64', media_type: kind, data: readFileSync(this.#files.pathOf(part.picture)).toString('base64') } };
  }

  #priceFor(reading: number): Price {
    return this.#price.longer && reading > this.#price.longer.than ? this.#price.longer : this.#price;
  }
}

/** Tool names may not hold a dot there. */
const sentName = (name: string): string => name.replaceAll('.', '_');

const toolOf = ({ name, about, input }: Offer): Anthropic.Tool => ({
  name: sentName(name),
  description: about,
  strict: true,
  input_schema: zodOutputFormat(input).schema as Anthropic.Tool['input_schema'],
});

function troubleOf({ stop_reason, stop_details }: Anthropic.Message, tokens: number): string {
  if (stop_reason === 'refusal') return `model từ chối làm việc này (${stop_details?.category ?? 'không nêu lý do'})`;
  if (stop_reason === 'max_tokens') return `bài dài quá ${tokens} token nên bị cắt`;
  if (stop_reason === 'schema_enforcement_failed') return 'bài không theo được khuôn đã cho';
  return `model dừng vì ${stop_reason}`;
}

/** Tokens the model will read, counted on the high side: two bytes of text to a token is more than any language takes. */
function weigh({ role, offers, turns, known }: Ask): number {
  const newest = turns.slice(turns.findLastIndex(t => t.from === 'model') + 1);
  const parts = newest.flatMap(t => (t.from === 'user' ? t.parts : t.from === 'tools' ? t.replies.flatMap(r => r.parts) : []));
  const added = parts.reduce((sum, p) => sum + 20 + ('text' in p ? textTokens(p.text) : PICTURE_TOKENS), 0);
  return added + (known || 1000 + textTokens(role) + textTokens(JSON.stringify(offers.map(toolOf))));
}

const textTokens = (text: string): number => Math.ceil(Buffer.byteLength(text) / 2);
