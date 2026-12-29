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
  };
}

export function updateSettings(change: Partial<Settings>) {
  const saved = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : {};
  writeFileSync(`${FILE}.tmp`, JSON.stringify({ ...saved, ...change }, null, 2));
  renameSync(`${FILE}.tmp`, FILE);
}

/** Free-text note about the reader, used to pick comparisons they will recognise. */
export const profile = () => (existsSync(PROFILE) ? readFileSync(PROFILE, 'utf8').trim().slice(0, 2000) : '');
export const saveProfile = (text: string) => writeFileSync(PROFILE, `${text.trim().slice(0, 2000)}\n`);
