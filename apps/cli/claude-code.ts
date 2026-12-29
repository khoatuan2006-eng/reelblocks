import { execFile } from 'node:child_process';
import { NoLine, type Call } from './called-ide.ts';

const CUT = /connection error|ECONNRE|ENOTFOUND|ETIMEDOUT|EAI_AGAIN|fetch failed|socket hang up|overloaded|\b50[0234]\b|\b529\b/i;

/** It signs in as the user, with their plan. No key goes along, nor an address that would send that sign-in to somebody else. */
export const claudeEnv = (env: NodeJS.ProcessEnv): NodeJS.ProcessEnv => Object.fromEntries(Object.entries(env).filter(([name]) => !/^(ANTHROPIC|CLAUDE|GEMINI|DEEPSEEK|OPENAI)/i.test(name)));

function run(args: string[], folder: string, signal?: AbortSignal): Promise<{ out: string; error: string }> {
  return new Promise(tell => {
    const child = execFile('claude', args, { cwd: folder, env: claudeEnv(process.env), signal, maxBuffer: 2 ** 26 }, (error, out, err) => tell({ out: out.trim(), error: error ? err.trim() || error.message : '' }));
    child.stdin?.end();
  });
}

/** The last words in what `claude -p --output-format json` printed. */
export function claudeSaid(out: string, error: string): string {
  let said = out || error, failed = !out;
  try {
    const { result, is_error } = JSON.parse(out) as { result?: string; is_error?: boolean };
    (said = result ?? ''), (failed = is_error === true);
  } catch {
    // Not JSON: it broke before it began, and says why in plain words.
  }
  if (failed && CUT.test(said)) throw new NoLine(said.slice(-400));
  return said.slice(-400);
}

/** Calls the command line of Claude Code in `folder`, where only the door to the work desk is open. Fails right away when it is not there or not signed in. */
export async function openClaude(model: string, folder: string): Promise<Call> {
  const { out, error } = await run(['auth', 'status'], folder, AbortSignal.timeout(60_000));
  if (!/"loggedIn":\s*true/.test(out)) throw Error(`Chưa gọi được Claude. Cần cài Claude Code bản dòng lệnh và đăng nhập bằng lệnh "claude auth login". ${error.slice(0, 300)}`);
  // Built-in tools are left out altogether, besides being forbidden by the settings of the folder. Pictures of a tool reach this model directly.
  const box = ['--tools', '', '--mcp-config', '.mcp.json', '--strict-mcp-config', '--setting-sources', 'project', '--permission-mode', 'dontAsk', '--no-session-persistence', '--output-format', 'json'];
  return async (id, signal) => {
    const ask = `Gọi work_next với id "${id}" để nhận đúng một việc, đừng ghi look. Ảnh nằm ngay trong câu trả lời: nhìn hết rồi mới làm tiếp. Những thao tác không phụ thuộc nhau thì gọi chung trong một lượt. Làm xong thì nộp bằng work_submit. Khi được báo "Đã nhận bài" thì dừng hẳn: không gọi work_next nữa.`;
    const { out, error } = await run(['-p', ask, '--model', model, '--effort', 'medium', ...box], folder, signal);
    return signal.aborted ? '' : claudeSaid(out, error);
  };
}
