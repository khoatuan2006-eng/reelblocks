import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod';
import { Unbilled, type Answer, type Ask, type Files, type Model, type Offer, type Part, type Turn } from '#core';
import { afford, bytesOf, kindOf, priceFor, sentName, weigh, type PriceList } from './shared.ts';

export interface ClaudeSettings {
  model: string;
  effort: 'low' | 'medium' | 'high' | 'xhigh' | 'max';
  /** Longest answer, thinking included. */
  maxTokens: number;
}

/** A picture costs one token per square of 28 pixels, and never more than this. */
const PICTURE_TOKENS = 4784;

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
    const reading = weigh(ask, () => ask.offers.map(toolOf), picture => pictureTokens(bytesOf(this.#files, picture)));
    return afford(this.#price, reading, usd, this.#set.maxTokens);
  }

  async answer(ask: Ask, tokens: number, signal: AbortSignal): Promise<Answer> {
    const message = await this.#send(ask, tokens, signal);
    const { usage, content, stop_reason: stop } = message;
    const written = usage.cache_creation_input_tokens ?? 0, read = usage.cache_read_input_tokens ?? 0;
    const reading = usage.input_tokens + written + read, price = priceFor(this.#price, reading);
    const usd = (usage.input_tokens * price.in + written * (price.cacheWrite ?? price.in) + read * price.cacheRead + usage.output_tokens * price.out) / 1e6;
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
    return { type: 'image', source: { type: 'base64', media_type: kindOf(part.picture), data: bytesOf(this.#files, part.picture).toString('base64') } };
  }
}

const toolOf = ({ name, about, input, loose }: Offer): Anthropic.Tool => ({
  name: sentName(name),
  description: about,
  // The provider refuses forms that take too much work to enforce. Whatever comes in is checked by the job anyway.
  ...(loose
    ? { input_schema: z.toJSONSchema(input, { io: 'input' }) as Anthropic.Tool['input_schema'] }
    : { strict: true, input_schema: zodOutputFormat(input).schema as Anthropic.Tool['input_schema'] }),
});

function troubleOf({ stop_reason, stop_details }: Anthropic.Message, tokens: number): string {
  if (stop_reason === 'refusal') return `model từ chối làm việc này (${stop_details?.category ?? 'không nêu lý do'})`;
  if (stop_reason === 'max_tokens') return `bài dài quá ${tokens} token nên bị cắt`;
  if (stop_reason === 'schema_enforcement_failed') return 'bài không theo được khuôn đã cho';
  return `model dừng vì ${stop_reason}`;
}

function pictureTokens(bytes: Buffer): number {
  const size = sizeOf(bytes);
  return size ? Math.min(PICTURE_TOKENS, Math.ceil(size[0] / 28) * Math.ceil(size[1] / 28)) : PICTURE_TOKENS;
}

/** Width and height as written in a PNG or JPEG file. */
function sizeOf(bytes: Buffer): [number, number] | null {
  if (bytes.length > 24 && bytes.readUInt32BE(0) === 0x89504e47) return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
  if (bytes.length < 4 || bytes.readUInt16BE(0) !== 0xffd8) return null;
  for (let at = 2; at + 9 < bytes.length && bytes[at] === 0xff; at += 2 + bytes.readUInt16BE(at + 2)) {
    // The frame header holds the size. C4, C8 and CC lie in its range but are other things.
    const mark = bytes[at + 1]!;
    if (mark >= 0xc0 && mark <= 0xcf && mark !== 0xc4 && mark !== 0xc8 && mark !== 0xcc) return [bytes.readUInt16BE(at + 7), bytes.readUInt16BE(at + 5)];
  }
  return null;
}
