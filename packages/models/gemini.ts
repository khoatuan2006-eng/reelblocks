import { z } from 'zod';
import { Lost, type Answer, type Ask, type Files, type Model, type Offer, type Part, type Turn } from '#core';
import type { GeminiLine, GeminiPart } from './gemini-line.ts';
import { afford, bytesOf, kindOf, priceFor, sentName, weigh, type PriceList } from './shared.ts';

export interface GeminiSettings {
  model: string;
  effort: 'minimal' | 'low' | 'medium' | 'high';
  /** Longest answer, thinking included. */
  maxTokens: number;
}

/** What a picture of any size costs at the resolution that Gemini 3 takes by itself. */
const PICTURE_TOKENS = 1120;
/** Reasons to stop that would come again. */
const REFUSED = new Set(['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII']);

export class Gemini implements Model {
  readonly id: string;
  readonly #set: GeminiSettings;
  readonly #price: PriceList;
  readonly #files: Files;
  readonly #line: GeminiLine;

  constructor(options: { settings: GeminiSettings; price: PriceList; files: Files; line: GeminiLine }) {
    this.#set = options.settings;
    this.#price = options.price;
    this.#files = options.files;
    this.#line = options.line;
    this.id = `${options.settings.model}/${options.settings.effort}`;
  }

  afford(ask: Ask, usd: number): { usd: number; tokens: number } | null {
    const reading = weigh(ask, () => ask.offers.map(toolOf), () => PICTURE_TOKENS);
    return afford(this.#price, reading, usd, this.#set.maxTokens);
  }

  async answer(ask: Ask, tokens: number, signal: AbortSignal): Promise<Answer> {
    const { model, effort } = this.#set;
    const chunks = await this.#line.send(
      model,
      {
        systemInstruction: { parts: [{ text: ask.role }] },
        contents: ask.turns.map((turn, i) => this.#contentOf(turn, i, ask.turns)),
        tools: [{ functionDeclarations: ask.offers.map(toolOf) }],
        // ANY holds the model to the forms and to using a tool: work is handed in with one, so an answer in words is a turn lost.
        // A big form may be too much for that, and the job checks what comes in anyway.
        toolConfig: { functionCallingConfig: { mode: ask.offers.some(o => o.loose) ? 'AUTO' : 'ANY' } },
        generationConfig: { maxOutputTokens: tokens, thinkingConfig: { thinkingLevel: effort.toUpperCase() } },
      },
      signal,
    );
    const parts = chunks.flatMap(c => c.candidates?.[0]?.content?.parts ?? []);
    const stop = chunks.findLast(c => c.candidates?.[0]?.finishReason)?.candidates![0]!.finishReason;
    const blocked = chunks.find(c => c.promptFeedback?.blockReason)?.promptFeedback!.blockReason;
    const count = chunks.findLast(c => c.usageMetadata)?.usageMetadata;
    if (!blocked && !count) throw new Lost(`${model}: câu trả lời đứt giữa chừng`);

    const read = count?.cachedContentTokenCount ?? 0, fresh = (count?.promptTokenCount ?? 0) + (count?.toolUsePromptTokenCount ?? 0) - read;
    const out = (count?.candidatesTokenCount ?? 0) + (count?.thoughtsTokenCount ?? 0), price = priceFor(this.#price, fresh + read);
    const nameOf = new Map(ask.offers.map(o => [sentName(o.name), o.name]));
    const calls = callsIn(parts).map(({ id, call }) => ({ id, name: nameOf.get(call.name) ?? call.name, input: call.args ?? {} }));
    return {
      ...endOf(blocked ?? stop, parts, calls.length > 0, tokens),
      raw: parts,
      text: parts.map(p => p.text ?? '').join(''),
      calls,
      // A blocked question is free. Some other bad endings are too, but the answer does not say which.
      usd: blocked ? 0 : (fresh * price.in + read * price.cacheRead + out * price.out) / 1e6,
      size: fresh + read + out,
      usage: { fresh, written: 0, read, out },
    };
  }

  #contentOf(turn: Turn, i: number, turns: Turn[]): object {
    // The model signs its thoughts, and refuses a talk in which a signed part was changed, joined or left out.
    if (turn.from === 'model') return { role: 'model', parts: turn.raw };
    if (turn.from === 'user') return { role: 'user', parts: turn.parts.map(p => ('text' in p ? { text: p.text } : { inlineData: this.#blobOf(p.picture) })) };
    const asked = new Map(callsIn((turns[i - 1] as { raw: GeminiPart[] }).raw).map(c => [c.id, c.call]));
    return { role: 'user', parts: turn.replies.map((r, j) => this.#replyOf(r, asked.get(r.call)!, `anh-${i}-${j}`)) };
  }

  /** Pictures lie beside the reply. A `$ref` marks the place in the text where each belongs. */
  #replyOf({ parts, failed }: { parts: Part[]; failed: boolean }, { id, name }: { id?: string; name: string }, label: string): object {
    const pictures: object[] = [];
    const told = parts.map((part, n) => {
      if ('text' in part) return part.text;
      const displayName = `${label}-${n}`;
      pictures.push({ inlineData: { displayName, ...this.#blobOf(part.picture) } });
      return { $ref: displayName };
    });
    return { functionResponse: { id, name, response: { [failed ? 'error' : 'output']: told }, ...(pictures.length && { parts: pictures }) } };
  }

  #blobOf(picture: string): { mimeType: string; data: string } {
    return { mimeType: kindOf(picture), data: bytesOf(this.#files, picture).toString('base64') };
  }
}

/** Calls come with an id since Gemini 3. Without one, the place in the answer has to do. */
const callsIn = (parts: GeminiPart[]) => parts.flatMap(({ functionCall: call }, i) => (call ? [{ id: call.id ?? `#${i}`, call }] : []));

function endOf(stop: string | undefined, parts: GeminiPart[], calls: boolean, tokens: number): Pick<Answer, 'kind' | 'trouble'> {
  if (!stop) return { kind: 'spoilt', trouble: 'câu trả lời đứt giữa chừng' };
  if (stop === 'STOP' && parts.length) return { kind: calls ? 'calls' : 'said' };
  if (stop === 'STOP') return { kind: 'spoilt', trouble: 'model trả lời rỗng' };
  // Now and then it goes on for ever without a word to show for it. That passes when asked again; a long piece of work does not.
  if (stop === 'MAX_TOKENS' && !calls && !parts.some(p => p.text)) return { kind: 'spoilt', trouble: `model viết ${tokens} token mà không ra gì` };
  if (stop === 'MAX_TOKENS') return { kind: 'gave up', trouble: `bài dài quá ${tokens} token nên bị cắt` };
  if (REFUSED.has(stop)) return { kind: 'gave up', trouble: `model từ chối làm việc này (${stop})` };
  return { kind: 'spoilt', trouble: `model dừng vì ${stop}` };
}

const toolOf = ({ name, about, input }: Offer) => {
  const form = plain(z.toJSONSchema(input, { io: 'input' }));
  return { name: sentName(name), description: about, ...(Object.keys(form.properties ?? {}).length && { parametersJsonSchema: form }) };
};

type Form = Record<string, any>;
/** The words of JSON Schema that Gemini knows, besides those handled below. */
const KNOWN = new Set(['$id', '$ref', '$anchor', 'type', 'format', 'title', 'description', 'enum', 'minItems', 'maxItems', 'minimum', 'maximum', 'required']);

/** The same form in the words Gemini knows. Any other limit is told in the description, so that the model still reads it. */
function plain(form: Form): Form {
  const [first, second] = form.anyOf ?? [];
  // Offered as a choice of two forms, an empty field comes back as the word "null".
  if (form.anyOf?.length === 2 && second.type === 'null' && typeof first.type === 'string' && !first.enum && !first.properties) {
    const { anyOf, ...rest } = form;
    return plain({ ...first, ...rest, type: [first.type, 'null'] });
  }
  const made: Form = {}, told: string[] = [];
  for (const [word, value] of Object.entries(form)) {
    if (word === 'properties' || word === '$defs') made[word] = Object.fromEntries(Object.entries(value).map(([name, f]) => [name, plain(f as Form)]));
    else if (word === 'anyOf' || word === 'oneOf' || word === 'prefixItems') made[word] = value.map(plain);
    else if (word === 'items' || word === 'additionalProperties') made[word] = typeof value === 'object' ? plain(value) : value;
    else if (word === 'const') made.enum = [value];
    else if (KNOWN.has(word)) made[word] = value;
    else if (word !== '$schema') told.push(`${word}: ${JSON.stringify(value)}`);
  }
  if (told.length) made.description = [form.description, told.join(', ')].filter(Boolean).join('. ');
  return made;
}
