import { spawn } from 'node:child_process';

/** Opens a page in the user's own browser. The way in goes straight there: printing it would show it to whoever reads this window. */
export function showUser(url: string): void {
  const [program, ...args] = process.platform === 'win32' ? ['rundll32', 'url.dll,FileProtocolHandler', url] : process.platform === 'darwin' ? ['open', url] : ['xdg-open', url];
  spawn(program!, args, { stdio: 'ignore', detached: true }).on('error', () => console.log('Không mở được trình duyệt trên máy này.')).unref();
}
