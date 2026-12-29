// The lock Antigravity asks before each tool (BLUEPRINT 6): what is outside the box, or not understood, is refused.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const folder = fileURLToPath(new URL('../ide-workspace/.agents/', import.meta.url));
const verdict = (input: string) => JSON.parse(spawnSync(process.execPath, ['box.mjs'], { cwd: folder, input, encoding: 'utf8' }).stdout).decision;
const asked = (name: string, args: object = {}) => verdict(JSON.stringify({ conversationId: 'abc-1', toolCall: { name, args } }));
const brain = join(homedir(), '.gemini/antigravity-cli/brain');

test('the tools of the box and what they hand over are let through', () => {
  assert.equal(asked('mcp_reelblocks_work_next'), 'auto_approve');
  assert.equal(asked('call_mcp_tool', { ServerName: 'reelblocks', ToolName: 'work_submit' }), 'auto_approve');
  assert.equal(asked('read_file', { Path: join(brain, 'abc-1/.system_generated/steps/2/media_24.jpg') }), 'auto_approve');
  assert.equal(asked('read_file', { Path: join(homedir(), '.gemini/antigravity-cli/mcp/reelblocks/instructions.md') }), 'auto_approve');
});

test('what a job was shown under a name may be opened, and nothing beside it', () => {
  const shown = join(folder, '../anh/viec-987654'), said = (path: string) => JSON.parse(spawnSync(process.execPath, ['box.mjs'], { cwd: folder, input: JSON.stringify({ conversationId: 'abc-1', toolCall: { name: 'read_file', args: { Path: path } } }), encoding: 'utf8' }).stdout);
  mkdirSync(shown, { recursive: true });
  try {
    for (const name of ['a1-1.jpg', 'de.txt', 'lạ.json']) writeFileSync(join(shown, name), 'x');
    assert.deepEqual(['a1-1.jpg', 'de.txt', 'lạ.json', '../../AGENTS.md'].map(name => said(join(shown, name)).decision), ['auto_approve', 'auto_approve', 'deny', 'deny']);
    const missing = said(join(shown, 'a1-2.jpg'));
    assert.ok(missing.decision === 'deny' && /không có ảnh này/.test(missing.reason));
  } finally {
    rmSync(shown, { recursive: true, force: true });
  }
});

test('everything else is refused, also when the question makes no sense', () => {
  assert.equal(asked('run_command', { CommandLine: 'node mcp_reelblocks_work_next' }), 'deny');
  assert.equal(asked('write_file', { Path: join(brain, 'abc-1/.system_generated/steps/2/media_24.jpg') }), 'deny');
  assert.equal(asked('call_mcp_tool', { ServerName: 'khác', ToolName: 'work_next' }), 'deny');
  for (const path of ['../package.json', join(homedir(), '.gemini/antigravity-cli/mcp/khác/instructions.md'), join(brain, 'xyz-2/.system_generated/steps/2/media_1.jpg'), `${brain}/abc-1/.system_generated/steps/2/../../../../media_1.jpg`]) assert.equal(asked('read_file', { Path: path }), 'deny');
  assert.equal(verdict('hỏng'), 'deny');
  assert.equal(verdict('{}'), 'deny');
});

test('a lock that cannot run refuses too, since Antigravity takes silence for a yes', () => {
  const { command } = JSON.parse(readFileSync(join(folder, 'hooks.json'), 'utf8')).box.PreToolUse[0].hooks[0];
  assert.match(command, /^node box\.mjs \|\| echo /);
  assert.deepEqual(JSON.parse(command.split('|| echo ')[1]), { decision: 'deny' });
});
