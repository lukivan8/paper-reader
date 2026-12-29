import type { Anchor } from './anchor';
import { isRussian } from './i18n';

export type Status = 'to read' | 'reading' | 'done';
export type PaperSummary = {
  id: string;
  title: string;
  added_at: number;
  opened_at: number;
  status: Status;
  list_pos: number | null;
  has_notes: number;
  highlights: number;
  drills: number;
};
export type Mark = Anchor & {
  id: number;
  paper_id: string;
  kind: 'highlight' | 'drill';
  passage: string;
  section: string;
  notion_url: string | null;
};
export type Paper = {
  id: string;
  title: string;
  html: string;
  marks: Mark[];
  status: Status;
  notes: string;
  questions: string[];
  /** Whether answers can be saved to Notion. */
  notion: boolean;
};
export type Setup = {
  onboarded: boolean;
  profile: string;
  agent: string;
  agents: { id: string; name: string }[];
  notion: boolean;
  /** Signed in to Notion, whether or not the databases exist yet. */
  notionConnected: boolean;
  language: string | null;
};
export type AgentCheck = { ok: boolean; error?: string; models: { id: string; name: string }[]; model: string | null };
export type ToolUse = { name: string; detail: string };
export type Message = { id: number; role: 'user' | 'assistant'; text: string; tools: ToolUse[]; visuals?: string[] };
export type Thread = { messages: Message[]; running: 'ask' | 'save' | null; notion_url: string | null };

export class ApiError extends Error {
  code: string;
  constructor(code: string) {
    super(code);
    this.code = code;
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    ...init,
    headers: init?.body ? { 'content-type': 'application/json' } : undefined,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(body?.error ?? String(res.status));
  return body as T;
}

const post = (body: unknown): RequestInit => ({ method: 'POST', body: JSON.stringify(body) });

export const api = {
  setup: () => call<Setup>('/setup'),
  updateSetup: (patch: { profile?: string; onboarded?: boolean; agent?: string; model?: string; language?: string; notion?: null }) =>
    call('/setup', { method: 'PUT', body: JSON.stringify(patch) }),
  checkAgent: () => call<AgentCheck>('/setup/agent', { method: 'POST' }),
  connectNotion: () => call<{ ok?: true; url?: string }>('/setup/notion', { method: 'POST' }),
  papers: () => call<PaperSummary[]>('/papers'),
  addPaper: (input: string) => call<{ id: string }>('/papers', post({ input })),
  addPaperByTitle: (title: string) => call<{ id: string }>('/papers', post({ title })),
  paper: (id: string) => call<Paper>(`/papers/${encodeURIComponent(id)}`),
  updatePaper: (id: string, patch: { status?: Status; inList?: boolean }) =>
    call(`/papers/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  saveNotes: (id: string, notes: string) =>
    call(`/papers/${encodeURIComponent(id)}/notes`, { method: 'PUT', body: JSON.stringify({ notes }) }),
  reorder: (order: string[]) => call('/reading-list', { method: 'PUT', body: JSON.stringify({ order }) }),
  deletePaper: (id: string) => call(`/papers/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  addMark: (paperId: string, mark: Anchor & { kind: Mark['kind']; passage: string; section: string }) =>
    call<Mark>(`/papers/${encodeURIComponent(paperId)}/marks`, post(mark)),
  deleteMark: (id: number) => call(`/marks/${id}`, { method: 'DELETE' }),
  thread: (id: number) => call<Thread>(`/marks/${id}/messages`),
  ask: (id: number, text = '', action?: 'next') => call(`/marks/${id}/ask`, post({ text, action })),
  save: (id: number) => call(`/marks/${id}/save`, { method: 'POST' }),
};

export const ARXIV_RE = /(\d{4}\.\d{4,5})|([a-z-]+(?:\.[A-Z]{2})?\/\d{7})/;

const MONTHS_RU = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** When the paper first went up, read off its arXiv ID (YYMM). */
export function paperDate(id: string): { year: number; label: string } | null {
  const m = id.match(/^(\d{2})(\d{2})\./) ?? id.match(/\/(\d{2})(\d{2})\d{3}$/);
  if (!m) return null;
  const yy = Number(m[1]);
  const month = Number(m[2]);
  if (month < 1 || month > 12) return null;
  const year = yy >= 91 ? 1900 + yy : 2000 + yy;
  return { year, label: `${(isRussian() ? MONTHS_RU : MONTHS)[month - 1]} ${year}` };
}

const UNITS_RU: Record<string, string> = { m: ' мин', h: ' ч', d: ' дн', w: ' нед', mo: ' мес', y: ' г' };

export function ago(ts: number): string {
  const s = Math.max(0, (Date.now() - ts) / 1000);
  const say = (n: number, unit: string) => `${Math.round(n)}${isRussian() ? UNITS_RU[unit] : unit}`;
  if (s < 3600) return say(Math.max(1, s / 60), 'm');
  if (s < 86400) return say(s / 3600, 'h');
  if (s < 86400 * 14) return say(s / 86400, 'd');
  if (s < 86400 * 60) return say(s / (86400 * 7), 'w');
  if (s < 86400 * 365) return say(s / (86400 * 30), 'mo');
  return say(s / (86400 * 365), 'y');
}
