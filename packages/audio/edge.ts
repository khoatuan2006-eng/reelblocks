import { fileURLToPath } from 'node:url';
import { Failed, run } from '#core';
import { Unspeakable, type Service } from './voice.ts';

const SCRIPT = fileURLToPath(new URL('./edge_speak.py', import.meta.url));

/** Microsoft Edge's reading voices, for example "vi-VN-HoaiMyNeural". Free, needs the network. */
export const edge = (python = 'python'): Service => async (text, speaker) => {
  try {
    return await run(python, ['-I', SCRIPT], async to => void to.write(JSON.stringify({ text, speaker })));
  } catch (error) {
    if (error instanceof Failed) throw error.code === 2 ? new Unspeakable(error.said) : Error(error.said);
    throw new Unspeakable(error instanceof Error ? error.message : String(error));
  }
};
