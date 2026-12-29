import { ArrowUpRight, Check, FileX, LoaderCircle, Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from './api';
import { t } from './i18n';

type Entry = { el: HTMLElement; title: string; arxiv?: string };

const ID_IN_REF = /(?:arxiv[:\s]\s*|abs\/)([a-z-]+(?:\.[A-Z]{2})?\/\d{7}|\d{4}\.\d{4,5})/i;

/**
 * Gives each bibliography entry a way out: open it (arXiv when the entry names
 * an ID, a scholar search otherwise) and add it to the library. The slots hold
 * icons only, so they add no text and stored highlight offsets stay valid.
 */
export function Bibliography({ root }: { root: HTMLElement | null }) {
  const [entries, setEntries] = useState<Entry[]>([]);

  useEffect(() => {
    if (!root) return;
    const found: Entry[] = [];
    for (const li of Array.from(root.querySelectorAll<HTMLElement>('li.ltx_bibitem'))) {
      const blocks = Array.from(li.querySelectorAll(':scope > .ltx_bibblock'));
      const text = (li.textContent ?? '').replace(/\s+/g, ' ');
      const title = (blocks[1] ?? blocks[0])?.textContent?.replace(/\s+/g, ' ').trim().replace(/\.$/, '') ?? '';
      if (!title) continue;
      const el = document.createElement('span');
      el.className = 'bib-actions';
      li.appendChild(el);
      found.push({ el, title, arxiv: text.match(ID_IN_REF)?.[1] });
    }
    setEntries(found);
    return () => {
      for (const e of found) e.el.remove();
    };
  }, [root]);

  return <>{entries.map((e, i) => createPortal(<Actions entry={e} />, e.el, String(i)))}</>;
}

function Actions({ entry }: { entry: Entry }) {
  const [state, setState] = useState<'idle' | 'adding' | 'added' | 'missing'>('idle');
  const href = entry.arxiv
    ? `https://arxiv.org/abs/${entry.arxiv}`
    : `https://scholar.google.com/scholar?q=${encodeURIComponent(entry.title)}`;

  const add = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (state === 'adding' || state === 'added') return;
    setState('adding');
    try {
      await (entry.arxiv ? api.addPaper(entry.arxiv) : api.addPaperByTitle(entry.title));
      setState('added');
    } catch {
      setState('missing');
    }
  };

  const label =
    state === 'added' ? t('In your library') : state === 'missing' ? t('No readable arXiv version found') : t('Add to library');
  return (
    <>
      <a href={href} target="_blank" rel="noopener noreferrer" aria-label={t('Open reference')} title={t('Open reference')}>
        <ArrowUpRight size={16} />
      </a>
      <button type="button" onClick={add} aria-label={label} title={label} data-state={state}>
        {state === 'adding' ? (
          <LoaderCircle size={16} className="animate-spin" />
        ) : state === 'added' ? (
          <Check size={16} />
        ) : state === 'missing' ? (
          <FileX size={16} />
        ) : (
          <Plus size={16} />
        )}
      </button>
    </>
  );
}
