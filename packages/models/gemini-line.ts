import { setTimeout as pause } from 'node:timers/promises';
import { Lost, Unbilled } from '#core';

/** One piece of a streamed answer, as far as it is used here. */
export interface Chunk {
  candidates?: { content?: { parts?: GeminiPart[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
  usageMetadata?: { promptTokenCount?: number; cachedContentTokenCount?: number; toolUsePromptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
  error?: { message?: string };
}
export interface GeminiPart {
  text?: string;
  functionCall?: { id?: string; name: string; args?: unknown };
}

interface Trouble {
  message: string;
  /** This key is no good any more, whatever is asked with it. */
  deadKey: boolean;
  /** How long to wait before the same question may pass. Null: asking again is no use. */
  wait: number | null;
}

/** Asking again without being told when. Waits that Google itself asks for do not count: the time limit of the job ends them. */
const TRIES = 8;
/** A job has a time limit of its own, so a longer wait helps nobody. */
const LONGEST_WAIT = 60_000;

/**
 * Carries questions to Google, for all blocks together.
 *
 * GEMINI_API_KEY may hold several keys. One that Google no longer takes is put aside, and the next one goes on.
 * A used-up quota is waited out with the same key: quotas belong to the project, not to the key, and Google's terms
 * forbid getting round them.
 */
export class GeminiLine {
  readonly #read: () => string | undefined;
  readonly #host: string;
  readonly #step: number;
  readonly #say: (line: string) => void;
  #keys?: { key: string; nth: number }[];
  /** What was said of the last key that was put aside. */
  #refusal = '';

  constructor({ keys = () => process.env.GEMINI_API_KEY, host = 'https://generativelanguage.googleapis.com', step = 1000, say = (line: string) => console.warn(line) } = {}) {
    this.#read = keys;
    this.#host = host;
    this.#step = step;
    this.#say = say;
  }

  async send(model: string, question: object, signal: AbortSignal): Promise<Chunk[]> {
    const body = JSON.stringify(question);
    this.#keys ??= [...new Set((this.#read() ?? '').split(/[\s,;]+/).filter(Boolean))].map((key, i) => ({ key, nth: i + 1 }));
    for (let tries = 1; ; ) {
      // Looked up anew each time: another job may have put a key aside while this one waited.
      const first: { key: string; nth: number } | undefined = this.#keys[0];
      if (!first) {
        if (this.#refusal) throw new Unbilled(`Google không nhận khóa nào trong GEMINI_API_KEY. Lời cuối: ${this.#refusal}`);
        throw new Unbilled('Chưa có khóa Gemini. Đặt khóa vào biến môi trường GEMINI_API_KEY, nhiều khóa thì cách nhau bằng dấu phẩy');
      }
      const { key, nth } = first;
      const got = await this.#once(model, body, key, signal);
      if (Array.isArray(got)) return got;
      // The provider may name the key in what it says, and this text ends up in logs.
      const message = got.message.replaceAll(key, '[khóa]');
      if (got.deadKey) {
        if (this.#keys.includes(first)) this.#say(`Khóa Gemini thứ ${nth} không dùng được nữa: ${message}`);
        this.#keys = this.#keys.filter(k => k !== first);
        this.#refusal = message;
        continue;
      }
      const wait = got.wait === null ? null : got.wait || this.#step * Math.min(30, 2 ** (tries - 1));
      if (wait === null || wait > LONGEST_WAIT || (!got.wait && tries++ === TRIES)) throw new Unbilled(`${model}: ${message}`);
      await pause(wait, undefined, { signal }).catch(() => {
        throw new Unbilled(`hết giờ khi đang chờ ${model}: ${message}`);
      });
    }
  }

  async #once(model: string, body: string, key: string, signal: AbortSignal): Promise<Chunk[] | Trouble> {
    let response: Response;
    try {
      // Streamed, because a long answer that comes in one piece is taken for a dead connection.
      response = await fetch(`${this.#host}/v1beta/models/${model}:streamGenerateContent?alt=sse`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        body,
        signal,
      });
    } catch (error) {
      if (signal.aborted) throw error;
      // Nothing is charged for a question that was dropped before the first word of its answer.
      return { message: `mất kết nối (${lossOf(error)})`, deadKey: false, wait: 0 };
    }
    const text = await response.text().catch(error => {
      if (signal.aborted) throw error;
      throw new Lost(`${model}: mất kết nối giữa câu trả lời (${lossOf(error)})`, { cause: error });
    });
    if (!response.ok) return troubleOf(response.status, text);
    const chunks: Chunk[] = text.split(/\r?\n/).flatMap(line => (line.startsWith('data:') ? [JSON.parse(line.slice(5))] : []));
    const broken = chunks.find(c => c.error);
    if (broken) throw new Lost(`${model} đứt giữa chừng: ${broken.error!.message}`);
    return chunks;
  }
}

function lossOf(error: unknown): string {
  const cause = (error as Error).cause as (NodeJS.ErrnoException & { errors?: NodeJS.ErrnoException[] }) | undefined;
  // Several addresses were tried, and each failed in its own way.
  const { code, message } = cause?.errors?.[0] ?? cause ?? (error as NodeJS.ErrnoException);
  return code || message;
}

/** An answer with an HTTP error status is never charged. */
function troubleOf(status: number, text: string): Trouble {
  let error: { message?: string; details?: { reason?: string; retryDelay?: string; violations?: { quotaId?: string }[] }[] } = {};
  try {
    const got = JSON.parse(text);
    error = (Array.isArray(got) ? got[0] : got).error ?? {};
  } catch {
    // Something between here and Google answered in its own words.
  }
  const details = error.details ?? [], said = error.message ?? text.slice(0, 200);
  const daily = details.some(d => d.violations?.some(v => /PerDay/i.test(v.quotaId ?? '')));
  return {
    message: `lỗi ${status}: ${daily ? 'hết hạn mức trong ngày. ' : ''}${said}`,
    deadKey: status === 401 || details.some(d => d.reason?.startsWith('API_KEY_')) || (status === 403 && /reported as leaked/i.test(said)),
    wait: daily || ![429, 500, 502, 503, 504].includes(status) ? null : 1000 * parseFloat(details.find(d => d.retryDelay)?.retryDelay ?? '0'),
  };
}
