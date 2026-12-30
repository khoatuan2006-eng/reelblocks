import { fileURLToPath } from 'node:url';
import { answerOf } from './script.ts';
import type { Service } from './voice.ts';

const SCRIPT = fileURLToPath(new URL('./edge_speak.py', import.meta.url));

/** Microsoft Edge's reading voices, for example "vi-VN-HoaiMyNeural". Free, needs the network. */
export const edge = (python = 'python'): Service => (text, speaker) => answerOf(python, SCRIPT, { text, speaker });
