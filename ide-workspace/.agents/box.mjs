// Antigravity asks here before it uses any tool: only the tools of the work desk and subagents are let through
// (BLUEPRINT 6). It takes a hook that fails for a yes, so whatever goes wrong is answered with a no, here and in
// hooks.json. It runs this from the folder of hooks.json.
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { relative, resolve } from 'node:path';

const INSIDE = /^(mcp_reelblocks_work_\w+|invoke_subagent|manage_subagents|send_message)$/;

/**
 * Pictures and long texts of a tool do not reach the model but land in files of the conversation, for it to open.
 * What the box says about itself lies in files too.
 */
const handedOver = (path, conversation) =>
  /^[\w-]+$/.test(conversation) && ['antigravity', 'antigravity-cli', 'antigravity-ide'].some(app => {
    const within = (...folder) => relative(resolve(homedir(), '.gemini', app, ...folder), resolve(path));
    return /^\d+[\\/](output\.txt|media_\d+\.\w+)$/.test(within('brain', conversation, '.system_generated/steps')) || /^\w+\.(md|json)$/.test(within('mcp/reelblocks'));
  });

/** What a job was shown under a name it chose lies in the folder of that job (`look`, apps/mcp/server.ts). */
const shown = path => /^viec-\d+[\\/][a-z0-9]+(-\d+\.(jpg|png)|\.txt)$/.test(relative(resolve('../anh'), resolve(path)));

let reason = 'Ngoài hộp. Chỉ dùng work_next, work_tool, work_submit, work_status, và mở file ảnh mà các công cụ đó trả về.';
let decision = 'deny';
try {
  const parts = [];
  for await (const part of process.stdin) parts.push(part);
  const { conversationId, toolCall: { name, args } } = JSON.parse(Buffer.concat(parts).toString('utf8'));
  if (INSIDE.test(name) || (name === 'call_mcp_tool' && args.ServerName === 'reelblocks')
    || (name === 'read_file' && handedOver(args.Path, conversationId))) decision = 'auto_approve';
  else if (name === 'read_file' && shown(args.Path)) {
    if (existsSync(args.Path)) decision = 'auto_approve';
    else reason = 'Lần gọi đó không có ảnh này. Không cần mở lại.';
  }
} catch {}
console.log(JSON.stringify({ decision, ...(decision === 'deny' && { reason }) }));
