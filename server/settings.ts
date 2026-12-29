import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { DATA_DIR } from './config.ts';

/** Choices made during setup. They live in the data folder, never in the code. */
export type NotionTargets = { papers: string; lookups: string };
export type Settings = {
  onboarded: boolean;
  /** Which agent answers: 'claude' or an ACP agent id. Null picks the first one installed. */
  agent: string | null;
  /** Model for ACP agents; null keeps the agent's own default. */
  model: string | null;
  notion: NotionTargets | null;
  /** Language of the app and of the explanations, as a code such as 'ru'. Null until chosen. */
  language: string | null;
};

const FILE = `${DATA_DIR}/settings.json`;
const PROFILE = `${DATA_DIR}/profile.md`;
mkdirSync(DATA_DIR, { recursive: true });

export function settings(): Settings {
  const saved: Partial<Settings> = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : {};
  const { NOTION_PAPERS_DS: papers, NOTION_LOOKUPS_DS: lookups } = process.env;
  return {
    onboarded: saved.onboarded ?? false,
    agent: process.env.AGENT || saved.agent || null,
    model: process.env.AGENT_MODEL || saved.model || null,
    notion: papers && lookups ? { papers, lookups } : (saved.notion ?? null),
    language: process.env.READER_LANGUAGE || saved.language || null,
  };
}

export function updateSettings(change: Partial<Settings>) {
  const saved = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : {};
  writeFileSync(`${FILE}.tmp`, JSON.stringify({ ...saved, ...change }, null, 2));
  renameSync(`${FILE}.tmp`, FILE);
}

/** 'ru' -> 'Russian', as the prompts need it. */
export function languageName() {
  const code = settings().language;
  return code ? new Intl.DisplayNames(['en'], { type: 'language' }).of(code) : undefined;
}
export const russian = () => /^ru\b/.test(settings().language ?? '');

/** Free-text note about the reader, used to pick comparisons they will recognise. */
export const profile = () => (existsSync(PROFILE) ? readFileSync(PROFILE, 'utf8').trim().slice(0, 2000) : '');
export const saveProfile = (text: string) => writeFileSync(PROFILE, `${text.trim().slice(0, 2000)}\n`);
