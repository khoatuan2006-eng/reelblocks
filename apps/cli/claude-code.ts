import { execFile } from 'node:child_process';
import { NoLine, type Call, type Used } from './called-ide.ts';

const CUT = /connection error|ECONNRE|ENOTFOUND|ETIMEDOUT|EAI_AGAIN|fetch failed|socket hang up|overloaded|\b50[0234]\b|\b529\b/i;

/** It signs in as the user, with their plan. No key goes along, nor an address that would send that sign-in to somebody else. */
export const claudeEnv = (env: NodeJS.ProcessEnv): NodeJS.ProcessEnv => Object.fromEntries(Object.entries(env).filter(([name]) => !/^(ANTHROPIC|CLAUDE|GEMINI|DEEPSEEK|OPENAI)/i.test(name)));

function run(args: string[], folder: string, signal?: AbortSignal): Promise<{ out: string; error: string }> {
  return new Promise(tell => {
    const child = execFile('claude', args, { cwd: folder, env: claudeEnv(process.env), signal, maxBuffer: 2 ** 26 }, (error, out, err) => tell({ out: out.trim(), error: error ? err.trim() || error.message : '' }));
    child.stdin?.end();
  });
}

/** What was printed, line by line, but for a line it was cut off in. */
const lines = (out: string): any[] => out.split('\n').flatMap(line => {
  try {
    return [JSON.parse(line)];
  } catch {
    return [];
  }
});

/** What all answers together used. Each is counted as it comes, since whoever has handed in is ended before it can add up itself. */
export function claudeSpent(out: string): Used | null {
  const used: Used = { asked: 0, fresh: 0, written: 0, read: 0, out: 0 };
  for (const { type, event } of lines(out)) {
    if (type !== 'stream_event') continue;
    if (event.type === 'message_start') {
      const { input_tokens = 0, cache_creation_input_tokens = 0, cache_read_input_tokens = 0 } = event.message.usage ?? {};
      used.asked++, (used.fresh += input_tokens), (used.written += cache_creation_input_tokens), (used.read += cache_read_input_tokens);
    } else if (event.type === 'message_delta') used.out += event.usage?.output_tokens ?? 0;
  }
  return used.asked ? used : null;
}

/** The last words in what `claude -p --output-format stream-json` printed. Without them it broke before it began, and says why in plain words. */
export function claudeSaid(out: string, error: string): string {
  const last = lines(out).findLast(line => 'result' in line) as { result?: string; is_error?: boolean } | undefined;
  const said = last ? (last.result ?? '') : out.startsWith('{') ? error : out || error, failed = last ? last.is_error === true : !out || out.startsWith('{');
  if (failed && CUT.test(said)) throw new NoLine(said.slice(-400));
  return said.slice(-400);
}

/** Calls the command line of Claude Code in `folder`, where only the door to the work desk is open. Fails right away when it is not there or not signed in. */
export async function openClaude(model: string, folder: string): Promise<Call> {
  const { out, error } = await run(['auth', 'status'], folder, AbortSignal.timeout(60_000));
  if (!/"loggedIn":\s*true/.test(out)) throw Error(`Chưa gọi được Claude. Cần cài Claude Code bản dòng lệnh và đăng nhập bằng lệnh "claude auth login". ${error.slice(0, 300)}`);
  // Built-in tools are left out altogether, besides being forbidden by the settings of the folder. Pictures of a tool reach this model directly.
  const box = ['--tools', '', '--mcp-config', '.mcp.json', '--strict-mcp-config', '--setting-sources', 'project', '--permission-mode', 'dontAsk', '--no-session-persistence', '--verbose', '--include-partial-messages', '--output-format', 'stream-json'];
  return async (id, signal, _, spent) => {
    const ask = `Gọi work_next với id "${id}" để nhận đúng một việc, đừng ghi look. Ảnh nằm ngay trong câu trả lời: nhìn hết rồi mới làm tiếp. Những thao tác không phụ thuộc nhau thì gọi chung trong một lượt. Làm xong thì nộp bằng work_submit. Khi được báo "Đã nhận bài" thì dừng hẳn: không gọi work_next nữa.`;
    const { out, error } = await run(['-p', ask, '--model', model, '--effort', 'medium', ...box], folder, signal);
    const used = claudeSpent(out);
    if (used) spent(used);
    return signal.aborted ? '' : claudeSaid(out, error);
  };
}
