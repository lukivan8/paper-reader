import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const DATA_DIR = process.env.DATA_DIR || `${ROOT}data`;
export const PORT = Number(process.env.PORT || 8377);
export const PUBLIC_URL = (process.env.PUBLIC_URL || `http://localhost:${PORT}`).replace(/\/$/, '');
/** Where to listen. The default is this computer only; 0.0.0.0 adds the home network. There is no login. */
export const HOST = process.env.HOST || '127.0.0.1';
/** Model used when Claude answers; other agents take theirs from setup. */
export const MODEL = process.env.READER_MODEL || 'sonnet';
export const NOTION_MCP_URL = process.env.NOTION_MCP_URL || 'https://mcp.notion.com/mcp';

// Prompts shown (collapsed) above a paper's notes. One per line; override by
// writing your own list to data/note-questions.md.
export const NOTE_QUESTIONS = {
  en: ['What do they claim?', 'How much do I believe it, and why?', 'What does it change for my work?'],
  ru: ['Что они утверждают?', 'Насколько я этому верю и почему?', 'Что это меняет в моей работе?'],
};
