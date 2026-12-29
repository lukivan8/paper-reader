// Re-download stored papers and refresh their HTML (marks and notes are kept).
import { fetchPaper } from '../server/arxiv.ts';
import { db } from '../server/db.ts';
const only = process.argv.slice(2);
for (const { id, html } of db.prepare('SELECT id, html FROM papers').all()) {
  if (only.length && !only.includes(id)) continue;
  try {
    const p = await fetchPaper(id);
    const n = (s) => (s.match(/<img/g) ?? []).length;
    db.prepare('UPDATE papers SET html = ?, text = ? WHERE id = ?').run(p.html, p.text, id);
    console.log(id, 'images', n(html), '->', n(p.html));
  } catch (e) { console.log(id, 'failed', e.message); }
}
