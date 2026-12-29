import { AArrowDown, AArrowUp, ALargeSmall, ArrowLeft, Glasses, Highlighter, List, LoaderCircle, NotebookPen, Sparkles, Trash2, Undo2, X } from 'lucide-react';
import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { anchorToRange, passageText, rangeHit, rangeToAnchor, sectionOf, snapRange } from './anchor';
import { api, paperDate, type Mark, type Paper } from './api';
import { Bibliography } from './Bib';
import { t } from './i18n';
import { IconButton, Sheet, SheetBody, SheetHeader, SNAPS, sheetHeight, type Snap } from './Sheet';
import { Notes } from './Notes';
import { Thread } from './Thread';

type Mode = 'research' | 'focus';
type SheetState = null | { view: 'list' } | { view: 'notes' } | { view: 'thread'; markId: number };
type Pill = null | 'selection' | { markId: number };

const PaperBody = memo(function PaperBody(props: { html: string; rootRef: React.RefObject<HTMLDivElement | null> }) {
  return (
    <div className="ltx_page_main">
      <div className="ltx_page_content" ref={props.rootRef} dangerouslySetInnerHTML={{ __html: props.html }} />
    </div>
  );
});

/** Smallest and largest paper text size, in rem. */
const SIZES = [0.875, 1.625] as const; // 14px to 26px, one pixel per step

const HIGHLIGHTS = ['mark-highlight', 'mark-drill', 'mark-active'] as const;

export function Reader(props: { id: string; onBack: () => void }) {
  const { id } = props;
  const [paper, setPaper] = useState<Paper | null>(null);
  const [missing, setMissing] = useState(false);
  const [marks, setMarks] = useState<Mark[]>([]);
  const [mode, setMode] = useState<Mode>('research');
  const [sheet, setSheet] = useState<SheetState>(null);
  const [snap, setSnap] = useState<Snap>(SNAPS[0]);
  const [pill, setPill] = useState<Pill>(null);
  const [bar, setBar] = useState(true);
  const [working, setWorking] = useState(false);
  const [jumpBack, setJumpBack] = useState<number | null>(null);
  const [notes, setNotes] = useState('');
  const [finished, setFinished] = useState(false);
  const [sizing, setSizing] = useState(false);
  const [sliding, setSliding] = useState(false);
  const [size, setSize] = useState(() => {
    const saved = Number(localStorage.getItem('text-size'));
    return saved >= SIZES[0] && saved <= SIZES[1] ? saved : 1.0625;
  });
  const keep = useRef<{ el: Element; top: number } | null>(null);
  const [pillPos, setPillPos] = useState({ top: 0, left: 0 });
  const coveredRef = useRef(0);

  const root = useRef<HTMLDivElement>(null);
  const [bibRoot, setBibRoot] = useState<HTMLElement | null>(null);
  const ranges = useRef(new Map<number, Range>());
  const selRange = useRef<Range | null>(null);
  const activeId = sheet?.view === 'thread' ? sheet.markId : null;

  // ---- load ----
  useEffect(() => {
    let alive = true;
    api
      .paper(id)
      .then((p) => {
        if (!alive) return;
        setPaper(p);
        setMarks(p.marks);
        setNotes(p.notes);
        setFinished(p.status === 'done');
      })
      .catch(() => alive && setMissing(true));
    return () => {
      alive = false;
    };
  }, [id]);

  // ---- anchors -> ranges -> painted highlights ----
  useLayoutEffect(() => {
    const el = root.current;
    if (!el || !paper) return;
    const text = el.textContent ?? '';
    const next = new Map<number, Range>();
    for (const m of marks) {
      const r = ranges.current.get(m.id) ?? anchorToRange(el, m, text);
      if (r) next.set(m.id, r);
    }
    ranges.current = next;
  }, [paper, marks]);

  useLayoutEffect(() => {
    if (typeof Highlight === 'undefined' || !CSS.highlights) return;
    const sets = { 'mark-highlight': new Highlight(), 'mark-drill': new Highlight(), 'mark-active': new Highlight() };
    if (mode === 'research') {
      for (const m of marks) {
        const r = ranges.current.get(m.id);
        if (!r) continue;
        sets[m.id === activeId ? 'mark-active' : m.kind === 'drill' ? 'mark-drill' : 'mark-highlight'].add(r);
      }
    }
    for (const name of HIGHLIGHTS) CSS.highlights.set(name, sets[name]);
  }, [paper, marks, mode, activeId]);

  useEffect(
    () => () => {
      for (const name of HIGHLIGHTS) CSS.highlights?.delete(name);
    },
    [],
  );

  useEffect(() => setBibRoot(paper ? root.current : null), [paper]);

  // ---- text size (per device) ----
  // Resizing reflows the whole paper, so hold on to the line being read: note
  // what sits near the top before the change and scroll it back there after.
  const resize = (next: number) => {
    const el = document.elementFromPoint(window.innerWidth / 2, 140);
    keep.current = el && root.current?.contains(el) ? { el, top: el.getBoundingClientRect().top } : null;
    setSize(next);
    localStorage.setItem('text-size', String(next));
  };
  useLayoutEffect(() => {
    const k = keep.current;
    keep.current = null;
    if (k) window.scrollBy(0, k.el.getBoundingClientRect().top - k.top);
  }, [size]);

  // ---- scroll: restore position, auto-hide the bar ----
  useLayoutEffect(() => {
    if (!paper) return;
    const saved = Number(localStorage.getItem(`scroll:${id}`) ?? 0);
    if (saved && !new URLSearchParams(location.search).has('m')) window.scrollTo(0, saved);
  }, [paper, id]);

  useEffect(() => {
    let last = window.scrollY;
    let timer = 0;
    const onScroll = () => {
      const y = window.scrollY;
      if (Math.abs(y - last) > 12) {
        setBar(y < last || y < 40);
        if (y > last && y >= 40) setSizing(false);
        last = y;
      }
      clearTimeout(timer);
      timer = window.setTimeout(() => localStorage.setItem(`scroll:${id}`, String(Math.round(window.scrollY))), 400);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      clearTimeout(timer);
    };
  }, [id]);

  // ---- sheet open/close, wired to the system back gesture ----
  const openSheet = useCallback((next: NonNullable<SheetState>, at: Snap = SNAPS[0]) => {
    if (!history.state?.sheet) history.pushState({ sheet: true }, '');
    setSheet(next);
    setSnap(at);
    setPill(null);
  }, []);

  const closeSheet = useCallback(() => {
    setSheet(null);
    if (history.state?.sheet) history.back();
  }, []);

  useEffect(() => {
    const onPop = () => setSheet(null);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  /** Keep the passage in view above the sheet. */
  const reveal = useCallback((markId: number, at: Snap) => {
    requestAnimationFrame(() => {
      const range = ranges.current.get(markId);
      if (!range) return;
      const rect = range.getBoundingClientRect();
      const visible = window.innerHeight - sheetHeight(at);
      if (rect.top >= 72 && rect.bottom <= visible - 16) return;
      const top = Math.max(72, (visible - rect.height) / 2);
      window.scrollBy({ top: rect.top - top, behavior: 'smooth' });
    });
  }, []);

  const openThread = useCallback(
    (markId: number) => {
      openSheet({ view: 'thread', markId });
      reveal(markId, SNAPS[0]);
    },
    [openSheet, reveal],
  );

  // ---- deep link: /p/<id>?m=<mark> ----
  const linked = useRef(false);
  useEffect(() => {
    if (!paper || linked.current) return;
    linked.current = true;
    const m = Number(new URLSearchParams(location.search).get('m'));
    if (m && paper.marks.some((x) => x.id === m)) {
      history.replaceState(null, '', location.pathname);
      openThread(m);
    }
  }, [paper, openThread]);

  /**
   * Put the action pill right by the text, like the system toolbar: under the
   * end of the selection (clear of the drag handles), or above it when there
   * is no room below. Stored in page coordinates so it scrolls with the text.
   */
  const placePill = useCallback((range: Range, hasHandles: boolean) => {
    const rects = Array.from(range.getClientRects()).filter((r) => r.width > 0 && r.height > 0);
    if (!rects.length) return;
    const first = rects[0];
    const last = rects[rects.length - 1];
    const PILL_H = 64;
    const PILL_W = 150;
    const floor = window.innerHeight - coveredRef.current - 8;
    // With little room above, Android drops its own toolbar below the selection.
    const systemBarBelow = hasHandles && first.top < 130;
    const gap = hasHandles ? (systemBarBelow ? 110 : 40) : 10;
    let top = last.bottom + gap;
    let anchor = last;
    if (top + PILL_H > floor) {
      const above = first.top - PILL_H - (hasHandles ? 70 : 10);
      if (above > 8) {
        top = above;
        anchor = first;
      } else {
        top = Math.max(8, floor - PILL_H);
      }
    }
    const center = anchor.left + anchor.width / 2;
    const left = Math.min(window.innerWidth - PILL_W / 2 - 8, Math.max(PILL_W / 2 + 8, center));
    setPillPos({ top: top + window.scrollY, left: left + window.scrollX });
  }, []);

  // ---- selection -> pill ----
  useEffect(() => {
    if (mode !== 'research') return;
    let timer = 0;
    const onSelection = () => {
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        const sel = document.getSelection();
        const el = root.current;
        const range = sel && sel.rangeCount && !sel.isCollapsed ? sel.getRangeAt(0) : null;
        if (!el || !range || !el.contains(range.commonAncestorContainer) || range.toString().trim().length < 2) {
          selRange.current = null;
          setPill((p) => (p === 'selection' ? null : p));
          return;
        }
        selRange.current = snapRange(range);
        placePill(range, true);
        setPill('selection');
      }, 260);
    };
    document.addEventListener('selectionchange', onSelection);
    return () => {
      document.removeEventListener('selectionchange', onSelection);
      clearTimeout(timer);
    };
  }, [mode, placePill]);

  const createMark = async (kind: Mark['kind']) => {
    const el = root.current;
    const range = selRange.current;
    if (!el || !range) return null;
    const anchor = rangeToAnchor(el, range);
    if (!anchor.exact.trim()) return null;
    const mark = await api.addMark(id, { ...anchor, kind, passage: passageText(range), section: sectionOf(range) });
    ranges.current.set(mark.id, range);
    document.getSelection()?.removeAllRanges();
    selRange.current = null;
    setPill(null);
    setMarks((ms) => [...ms, mark].sort((a, b) => a.start - b.start));
    return mark;
  };

  const act = async (fn: () => Promise<void>) => {
    if (working) return;
    setWorking(true);
    try {
      await fn();
    } catch (err) {
      console.error(err);
    } finally {
      setWorking(false);
    }
  };

  const highlightSelection = () => act(async () => void (await createMark('highlight')));

  // Drilling opens the thread without asking anything yet: the reader either
  // types a question or sends it empty for the standard explanation. Until
  // then the passage is an ordinary highlight.
  const drillSelection = () =>
    act(async () => {
      const mark = await createMark('highlight');
      if (mark) openThread(mark.id);
    });

  const patchMark = (markId: number, patch: Partial<Mark>) =>
    setMarks((ms) => ms.map((m) => (m.id === markId ? { ...m, ...patch } : m)));

  const drillMark = (markId: number) => openThread(markId);

  const deleteMark = (markId: number) =>
    act(async () => {
      await api.deleteMark(markId);
      ranges.current.delete(markId);
      setMarks((ms) => ms.filter((m) => m.id !== markId));
      setPill(null);
      if (activeId === markId) closeSheet();
    });

  const switchMode = (next: Mode) => {
    setMode(next);
    if (next === 'focus') {
      document.getSelection()?.removeAllRanges();
      setPill(null);
      if (sheet && sheet.view !== 'notes') closeSheet();
    }
  };

  const onPaperClick = (e: React.MouseEvent) => {
    const sel = document.getSelection();
    if (sel && !sel.isCollapsed) return;
    if (sizing) return setSizing(false);
    const target = e.target as Element;
    const local = target.closest?.('a[href^="#"]');
    if (local) {
      e.preventDefault();
      const dest = document.getElementById(decodeURIComponent(local.getAttribute('href')!.slice(1)));
      if (dest) {
        setJumpBack(window.scrollY);
        dest.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      return;
    }
    if (target.closest?.('a')) return;
    if (mode === 'research') {
      for (let i = marks.length - 1; i >= 0; i--) {
        const m = marks[i];
        const r = ranges.current.get(m.id);
        if (r && rangeHit(r, e.clientX, e.clientY)) {
          if (m.kind === 'drill') openThread(m.id);
          else {
            placePill(r, false);
            setPill({ markId: m.id });
          }
          return;
        }
      }
    }
    if (pill && pill !== 'selection') setPill(null);
    else setBar((b) => !b);
  };

  if (missing) {
    return (
      <div className="grid min-h-dvh place-items-center">
        <IconButton label={t('Back to library')} onClick={props.onBack}>
          <ArrowLeft size={22} />
        </IconButton>
      </div>
    );
  }
  if (!paper) {
    return (
      <div className="grid min-h-dvh place-items-center text-muted">
        <LoaderCircle className="animate-spin" size={26} />
      </div>
    );
  }

  const covered = sheet ? sheetHeight(snap) : 0;
  coveredRef.current = covered;
  const activeMark = activeId !== null ? marks.find((m) => m.id === activeId) : undefined;
  const hold = (e: React.PointerEvent) => e.preventDefault(); // keep the text selection alive while tapping the pill

  return (
    <>
      <div
        className="paper"
        lang="en"
        data-mode={mode}
        style={{ paddingBottom: covered, '--paper-size': `${size}rem` } as React.CSSProperties}
        onClick={onPaperClick}
      >
        <PaperBody html={paper.html} rootRef={root} />
      </div>
      <Bibliography root={bibRoot} />

      <header
        className={`pointer-events-none fixed inset-x-0 top-0 z-30 flex justify-center px-3 pt-[calc(0.5rem+env(safe-area-inset-top,0px))] transition-transform duration-300 ${bar ? '' : '-translate-y-[140%]'}`}
      >
        <div className="pointer-events-auto relative flex w-full max-w-3xl items-center gap-1 rounded-full border border-line bg-raised/85 p-1 shadow-sm backdrop-blur-md">
          <IconButton label={t('Library')} onClick={props.onBack}>
            <ArrowLeft size={22} />
          </IconButton>
          <div className="flex-1 pl-1 text-sm font-semibold text-muted">{paperDate(id)?.label}</div>
          <IconButton
            label={t('Text size')}
            aria-expanded={sizing}
            className={sizing ? 'bg-line/60 text-ink' : ''}
            onClick={() => setSizing((v) => !v)}
          >
            <ALargeSmall size={22} />
          </IconButton>
          <IconButton
            label={t('Focus mode')}
            aria-pressed={mode === 'focus'}
            className={mode === 'focus' ? 'bg-ink text-surface' : ''}
            onClick={() => switchMode(mode === 'focus' ? 'research' : 'focus')}
          >
            <Glasses size={21} />
          </IconButton>
          <IconButton
            label={t('Notes')}
            tone={finished ? 'ok' : 'plain'}
            onClick={() => (sheet?.view === 'notes' ? closeSheet() : openSheet({ view: 'notes' }, SNAPS[1]))}
          >
            <NotebookPen size={21} />
          </IconButton>
          <IconButton
            label={t('Highlights and lookups')}
            disabled={mode === 'focus'}
            onClick={() => (sheet?.view === 'list' ? closeSheet() : openSheet({ view: 'list' }, SNAPS[1]))}
            className="relative"
          >
            <List size={22} />
            {marks.length > 0 && (
              <span className="absolute top-1 right-0.5 min-w-4 rounded-full bg-ink px-1 text-center text-[10px] leading-4 text-surface">
                {marks.length}
              </span>
            )}
          </IconButton>
        {sizing && (
          <div className="absolute top-full right-0 mt-2 flex w-72 max-w-[calc(100vw-1.5rem)] items-center gap-3 rounded-full border border-line bg-raised px-4 py-2 shadow-lg">
            <AArrowDown size={20} className="shrink-0 text-muted" aria-hidden />
            <input
              type="range"
              aria-label={t('Text size')}
              min={SIZES[0]}
              max={SIZES[1]}
              step={0.0625}
              value={size}
              onChange={(e) => resize(Number(e.target.value))}
              onPointerDown={() => setSliding(true)}
              onPointerUp={() => setSliding(false)}
              onPointerCancel={() => setSliding(false)}
              onBlur={() => setSliding(false)}
              className="h-8 min-w-0 flex-1 accent-[var(--color-ink)]"
            />
            <AArrowUp size={20} className="shrink-0 text-muted" aria-hidden />
            {sliding && (
              <output
                className="absolute top-full mt-1.5 -translate-x-1/2 rounded-full bg-ink px-2.5 py-0.5 text-sm font-semibold text-surface tabular-nums"
                style={{ left: `calc(3.25rem + (100% - 6.5rem) * ${(size - SIZES[0]) / (SIZES[1] - SIZES[0])})` }}
              >
                {Math.round(size * 16)}
              </output>
            )}
          </div>
        )}
        </div>
      </header>

      {jumpBack !== null && (
        <button
          type="button"
          aria-label={t('Back to where you were')}
          title={t('Back to where you were')}
          onClick={() => {
            window.scrollTo({ top: jumpBack, behavior: 'smooth' });
            setJumpBack(null);
          }}
          style={{ bottom: covered + 20 }}
          className="fixed left-4 z-30 grid size-12 place-items-center rounded-full border border-line bg-raised text-ink shadow-lg"
        >
          <Undo2 size={20} />
        </button>
      )}

      {pill && mode === 'research' && (
        <div
          style={{ top: pillPos.top, left: pillPos.left }}
          className="absolute z-30 flex -translate-x-1/2 items-center gap-1 rounded-full border border-line bg-raised p-1.5 shadow-xl"
          onPointerDown={hold}
        >
          {pill === 'selection' ? (
            <>
              <button
                type="button"
                aria-label={t('Highlight')}
                title={t('Highlight')}
                disabled={working}
                onClick={highlightSelection}
                className="grid h-12 w-14 place-items-center rounded-full bg-mark/20 text-yellow-700 active:bg-mark/40 dark:text-mark"
              >
                <Highlighter size={22} />
              </button>
              <button
                type="button"
                aria-label={t('Drill down')}
                title={t('Drill down')}
                disabled={working}
                onClick={drillSelection}
                className="grid h-12 w-14 place-items-center rounded-full bg-drill/20 text-green-700 active:bg-drill/40 dark:text-drill"
              >
                {working ? <LoaderCircle size={22} className="animate-spin" /> : <Sparkles size={22} />}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                aria-label={t('Drill down')}
                title={t('Drill down')}
                disabled={working}
                onClick={() => drillMark(pill.markId)}
                className="grid h-12 w-14 place-items-center rounded-full bg-drill/20 text-green-700 active:bg-drill/40 dark:text-drill"
              >
                {working ? <LoaderCircle size={22} className="animate-spin" /> : <Sparkles size={22} />}
              </button>
              <IconButton label={t('Remove highlight')} onClick={() => deleteMark(pill.markId)} className="size-12">
                <Trash2 size={20} />
              </IconButton>
            </>
          )}
        </div>
      )}

      <Sheet
        open={sheet !== null}
        snap={snap}
        onSnap={(s) => {
          setSnap(s);
          if (activeId !== null) reveal(activeId, s);
        }}
        onClose={closeSheet}
        label={sheet?.view === 'list' ? t('Highlights and lookups') : sheet?.view === 'notes' ? t('Notes') : t('Lookup')}
      >
        {sheet?.view === 'thread' && activeMark && (
          <Thread
            key={activeMark.id}
            mark={activeMark}
            canSave={paper.notion}
            onChange={(patch) => patchMark(activeMark.id, patch)}
            onDelete={() => deleteMark(activeMark.id)}
            onClose={closeSheet}
            onInputFocus={() => setSnap(SNAPS[SNAPS.length - 1])}
          />
        )}
        {sheet?.view === 'notes' && (
          <Notes
            paperId={id}
            initial={notes}
            questions={paper.questions}
            onSaved={setNotes}
            finished={finished}
            onToggleFinished={() => {
              const next = !finished;
              setFinished(next);
              void api.updatePaper(id, { status: next ? 'done' : 'reading' }).catch(() => setFinished(!next));
            }}
            onClose={closeSheet}
            onFocus={() => setSnap(SNAPS[SNAPS.length - 1])}
          />
        )}
        {sheet?.view === 'list' && (
          <>
            <SheetHeader>
              <div className="flex items-center gap-3 pl-2">
                <span className="flex items-center gap-1.5 text-sm text-muted">
                  <i className="size-2.5 rounded-full bg-mark" />
                  {marks.filter((m) => m.kind === 'highlight').length}
                </span>
                <span className="flex items-center gap-1.5 text-sm text-muted">
                  <i className="size-2.5 rounded-full bg-drill" />
                  {marks.filter((m) => m.kind === 'drill').length}
                </span>
                <div className="flex-1" />
                <IconButton label={t('Close')} onClick={closeSheet}>
                  <X size={22} />
                </IconButton>
              </div>
            </SheetHeader>
            <SheetBody>
              {marks.length === 0 && (
                <div className="grid place-items-center py-10 text-line">
                  <Highlighter size={32} />
                </div>
              )}
              <ul className="m-0 list-none p-0">
                {marks.map((m) => (
                  <li key={m.id}>
                    <button
                      type="button"
                      onClick={() => openThread(m.id)}
                      className="flex w-full gap-3 rounded-xl px-2 py-2.5 text-left active:bg-line/50"
                    >
                      <i className={`mt-1 w-[3px] shrink-0 self-stretch rounded-full ${m.kind === 'drill' ? 'bg-drill' : 'bg-mark'}`} />
                      <span className="min-w-0 flex-1">
                        <span className="line-clamp-2 font-serif text-[0.95rem] leading-snug">{m.passage}</span>
                        {m.section && <span className="mt-0.5 block truncate text-xs text-muted">{m.section}</span>}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </SheetBody>
          </>
        )}
      </Sheet>
    </>
  );
}
