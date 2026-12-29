import { execFile } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { extname, join } from 'node:path';
import { NoLine, type Call } from './called-ide.ts';

const CUT = /Eligibility check failed|\bEOF\b|connection (refused|reset)|no such host|i\/o timeout|TLS handshake|\b50[234]\b|UNAVAILABLE/i;

const program = (): string => {
  const own = join(homedir(), '.gemini/bin', process.platform === 'win32' ? 'agy.exe' : 'agy');
  return existsSync(own) ? own : 'agy';
};

/** The lock of the box once more: Antigravity takes a hook that is too slow for a yes, but never overrules these. */
const settings = JSON.stringify({ permissions: { deny: ['command(*)', 'write_file(*)', 'read_url(*)', 'execute_url(*)', 'download_url(*)'] } });

function run(args: string[], folder: string, signal?: AbortSignal): Promise<{ out: string; error: string }> {
  // It signs in as the user. The keys of the API are not for it.
  const { GEMINI_API_KEY: _, ANTHROPIC_API_KEY: __, ...env } = process.env;
  return new Promise(tell => {
    const child = execFile(program(), args, { cwd: folder, env, signal, maxBuffer: 2 ** 26 }, (error, out, err) => tell({ out: out.trim(), error: error ? err.trim() || error.message : '' }));
    child.stdin?.end();
  });
}

/** Calls Antigravity's command line in `folder`. Fails right away when it is not there, not signed in, or lacks the model. */
export async function openAntigravity(model: string, folder: string): Promise<Call> {
  const { out, error } = await run(['models'], folder, AbortSignal.timeout(60_000)), known = out.split('\n').map(l => l.split('\t')[0]!.trim()).filter(l => /^[a-z][\w.-]*$/.test(l));
  if (error || !known.length) throw Error(`Chưa gọi được Antigravity. Cần cài bản dòng lệnh agy và đăng nhập bằng lệnh "agy login". ${(error || out).slice(0, 300)}`);
  if (!known.includes(model)) throw Error(`Antigravity không có model ${model}. Có: ${known.join(', ')}`);
  return async (id, signal, pictures) => {
    // It never shows the pictures of a tool to its model but lays them in files, and to open those took a turn of its own
    // every time. Tools run before files are opened, so with names agreed on before, one turn does both.
    const shown = join(folder, 'anh', id), at = (file: string) => join(shown, file).replaceAll('\\', '/');
    const brief = ['de.txt', ...pictures.map((p, i) => `de-${i + 1}${extname(p)}`)].map(at);
    const ask = `Gọi work_next với id "${id}" và look "de" để nhận đúng một việc. Ngay trong cùng lượt đó, sau work_next, gọi luôn read_file cho từng file: ${brief.join(', ')}.
Từ đó về sau, mỗi lần gọi work_tool mà sẽ có ảnh thì đặt look là một tên mới (a1, a2, a3…), và ngay trong cùng lượt đó, sau mọi work_tool, gọi luôn read_file cho ${at('<look>-1.jpg')} của từng tên. Thường mỗi lần gọi có một ảnh. Chỉ mở thêm -2, -3… khi lần gọi cùng kiểu trước đó đã trả về chừng ấy ảnh, hoặc khi xem một danh sách dài. File được mở sau khi công cụ đã chạy xong, nên đừng đợi tới lượt sau mới mở. Báo không có ảnh thì bỏ qua. Câu trả lời có ghi tên mọi ảnh: ảnh nào chưa mở thì mở nốt.
Nhìn hết các ảnh rồi mới làm tiếp. Làm xong thì nộp bằng work_submit. Khi được báo "Đã nhận bài" thì dừng hẳn: không gọi work_next nữa, không gọi subagent.`;
    const clear = () => rmSync(shown, { recursive: true, force: true, maxRetries: 3 });
    clear();
    try {
      const { out, error } = await run(['-p', ask, '--model', model, '--no-server', '--settings', settings], folder, signal);
      if (!out && !signal.aborted && CUT.test(error)) throw new NoLine(error.slice(-400));
      return (out || error).slice(-400);
    } finally {
      clear();
    }
  };
}
