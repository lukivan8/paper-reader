import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { DATA_DIR } from './config.ts';

mkdirSync(DATA_DIR, { recursive: true });
export const db = new DatabaseSync(`${DATA_DIR}/reader.db`);

db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS papers (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  abstract TEXT NOT NULL DEFAULT '',
  html TEXT NOT NULL,
  text TEXT NOT NULL,
  source_url TEXT NOT NULL,
  notion_url TEXT,
  added_at INTEGER NOT NULL,
  opened_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS marks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  paper_id TEXT NOT NULL REFERENCES papers(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('highlight','drill')),
  start INTEGER NOT NULL,
  end INTEGER NOT NULL,
  exact TEXT NOT NULL,
  prefix TEXT NOT NULL DEFAULT '',
  suffix TEXT NOT NULL DEFAULT '',
  passage TEXT NOT NULL,
  section TEXT NOT NULL DEFAULT '',
  session_id TEXT,
  notion_url TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS marks_paper ON marks(paper_id);
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  mark_id INTEGER NOT NULL REFERENCES marks(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user','assistant')),
  text TEXT NOT NULL,
  tools TEXT NOT NULL DEFAULT '[]',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS messages_mark ON messages(mark_id);
`);

try {
  db.exec("ALTER TABLE messages ADD COLUMN visuals TEXT NOT NULL DEFAULT '[]'");
} catch {
  // column already there
}

// Reading list: list_pos orders the queue (NULL = not on the list).
try {
  db.exec("ALTER TABLE papers ADD COLUMN status TEXT NOT NULL DEFAULT 'to read'");
  db.exec('ALTER TABLE papers ADD COLUMN list_pos REAL');
  // First run with a reading list: queue what is already here, oldest first,
  // and treat papers that have been opened as being read.
  db.exec(`UPDATE papers SET list_pos = (SELECT COUNT(*) FROM papers p2 WHERE p2.added_at <= papers.added_at),
           status = CASE WHEN opened_at > added_at THEN 'reading' ELSE 'to read' END`);
} catch {
  // columns already there
}

try {
  db.exec("ALTER TABLE papers ADD COLUMN notes TEXT NOT NULL DEFAULT ''");
} catch {
  // column already there
}

export type PaperRow = {
  id: string;
  title: string;
  abstract: string;
  html: string;
  text: string;
  source_url: string;
  notion_url: string | null;
  notes: string;
  status: 'to read' | 'reading' | 'done';
  added_at: number;
  opened_at: number;
};

export type MarkRow = {
  id: number;
  paper_id: string;
  kind: 'highlight' | 'drill';
  start: number;
  end: number;
  exact: string;
  prefix: string;
  suffix: string;
  passage: string;
  section: string;
  session_id: string | null;
  notion_url: string | null;
  created_at: number;
};

export type MessageRow = {
  id: number;
  mark_id: number;
  role: 'user' | 'assistant';
  text: string;
  tools: string;
  visuals: string;
  created_at: number;
};

export const q = {
  papers: () =>
    db
      .prepare(
        `SELECT p.id, p.title, p.added_at, p.opened_at, p.status, p.list_pos, (p.notes != '') AS has_notes,
          (SELECT COUNT(*) FROM marks m WHERE m.paper_id = p.id AND m.kind = 'highlight') AS highlights,
          (SELECT COUNT(*) FROM marks m WHERE m.paper_id = p.id AND m.kind = 'drill') AS drills
         FROM papers p ORDER BY p.opened_at DESC`,
      )
      .all(),
  paper: (id: string) => db.prepare('SELECT * FROM papers WHERE id = ?').get(id) as PaperRow | undefined,
  mark: (id: number) => db.prepare('SELECT * FROM marks WHERE id = ?').get(id) as MarkRow | undefined,
  marks: (paperId: string) =>
    db
      .prepare(
        `SELECT id, paper_id, kind, start, end, exact, prefix, suffix, passage, section, notion_url, created_at
         FROM marks WHERE paper_id = ? ORDER BY start`,
      )
      .all(paperId),
  messages: (markId: number) =>
    db.prepare('SELECT * FROM messages WHERE mark_id = ? ORDER BY id').all(markId) as MessageRow[],
  addMessage: (markId: number, role: 'user' | 'assistant', text: string, tools: unknown[] = [], visuals: string[] = []) =>
    db
      .prepare('INSERT INTO messages (mark_id, role, text, tools, visuals, created_at) VALUES (?,?,?,?,?,?)')
      .run(markId, role, text, JSON.stringify(tools), JSON.stringify(visuals), Date.now()),
};
