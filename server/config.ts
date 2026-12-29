import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const DATA_DIR = process.env.DATA_DIR || `${ROOT}data`;
export const PORT = Number(process.env.PORT || 8377);
export const PUBLIC_URL = (process.env.PUBLIC_URL || `http://localhost:${PORT}`).replace(/\/$/, '');
// Prompts shown (collapsed) above a paper's notes. One per line; override by
// writing your own list to data/note-questions.md.
export const NOTE_QUESTIONS = ['What do they claim?', 'How much do I believe it, and why?', 'What does it change for my work?'];

/** Model used when Claude answers; other agents take theirs from setup. */
export const MODEL = process.env.READER_MODEL || 'sonnet';

// The Notion connector of the signed-in Claude account. Which databases to write
// to is chosen during setup and kept in data/settings.json (see settings.ts).
export const NOTION = {
  server: 'claude.ai Notion',
  prefix: 'mcp__claude_ai_Notion__',
};
