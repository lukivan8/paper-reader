import { CircleCheck, CircleHelp, LoaderCircle, NotebookPen, Plus, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api } from './api';
import { t } from './i18n';
import { IconButton, SheetBody, SheetHeader } from './Sheet';

/**
 * Free-form notes on the paper, saved as you type. The guiding questions are
 * starters, not fields: tapping one drops it into the note as a line to answer.
 * They show on an empty note and fold behind the help icon once you are writing.
 * Writing notes does not finish the paper: the check button does, when you decide.
 */
export function Notes(props: {
  paperId: string;
  initial: string;
  questions: string[];
  onSaved: (notes: string) => void;
  finished: boolean;
  onToggleFinished: () => void;
  onClose: () => void;
  onFocus: () => void;
}) {
  const [text, setText] = useState(props.initial);
  const [showPrompts, setShowPrompts] = useState(props.initial.trim() === '');
  const [saved, setSaved] = useState(true);
  const area = useRef<HTMLTextAreaElement>(null);
  const latest = useRef(props.initial);
  const stored = useRef(props.initial);
  const onSaved = useRef(props.onSaved);
  onSaved.current = props.onSaved;

  const flush = useRef(async () => {
    const value = latest.current;
    if (value === stored.current) return;
    stored.current = value;
    try {
      await api.saveNotes(props.paperId, value);
      onSaved.current(value);
      if (latest.current === value) setSaved(true);
    } catch {
      stored.current = '\u0000'; // force a retry on the next change
    }
  });

  const change = (value: string) => {
    latest.current = value;
    setText(value);
  };

  useEffect(() => {
    if (text === stored.current) return;
    setSaved(false);
    const timer = setTimeout(() => void flush.current(), 700);
    return () => clearTimeout(timer);
  }, [text]);

  // Closing the sheet or leaving the app must not lose the last few keystrokes.
  useEffect(() => {
    const save = () => void flush.current();
    document.addEventListener('visibilitychange', save);
    return () => {
      document.removeEventListener('visibilitychange', save);
      save();
    };
  }, []);

  // An empty note opens ready to type.
  useEffect(() => {
    if (props.initial.trim() === '') area.current?.focus({ preventScroll: true });
  }, [props.initial]);

  const insert = (question: string) => {
    const base = latest.current.replace(/\s+$/, '');
    const next = `${base}${base ? '\n\n' : ''}${question}\n`;
    change(next);
    requestAnimationFrame(() => {
      const el = area.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(next.length, next.length);
      el.scrollTop = el.scrollHeight;
    });
  };

  const unused = props.questions.filter((q) => !text.includes(q));

  return (
    <>
      <SheetHeader>
        <div className="flex items-center gap-1">
          <span className="grid size-11 place-items-center text-muted" aria-hidden>
            <NotebookPen size={21} />
          </span>
          <div className="flex-1" />
          {!saved && <LoaderCircle size={16} className="mr-1 animate-spin text-muted" aria-label={t('Saving')} />}
          {unused.length > 0 && (
            <IconButton
              label={showPrompts ? t('Hide questions') : t('Show questions')}
              tone={showPrompts ? 'ok' : 'plain'}
              aria-expanded={showPrompts}
              onClick={() => setShowPrompts(!showPrompts)}
            >
              <CircleHelp size={22} />
            </IconButton>
          )}
          <button
            type="button"
            role="switch"
            aria-checked={props.finished}
            aria-label={props.finished ? t('Finished — tap to reopen') : t('Mark paper as finished')}
            title={props.finished ? t('Finished — tap to reopen') : t('Mark paper as finished')}
            onClick={props.onToggleFinished}
            className={`grid size-11 place-items-center rounded-full transition-colors ${props.finished ? 'bg-drill text-white' : 'bg-line/50 text-muted'}`}
          >
            <CircleCheck size={22} />
          </button>
          <IconButton label={t('Close')} onClick={props.onClose}>
            <X size={22} />
          </IconButton>
        </div>
      </SheetHeader>
      <SheetBody>
        <div className="flex h-full min-h-56 flex-col gap-3">
          {showPrompts && unused.length > 0 && (
            <div className="flex flex-col items-start gap-1.5">
              {unused.map((q) => (
                <button
                  key={q}
                  type="button"
                  onPointerDown={(e) => e.preventDefault()} // keep the keyboard up
                  onClick={() => insert(q)}
                  className="flex max-w-full items-center gap-1.5 rounded-full bg-line/50 py-2 pr-4 pl-2.5 text-left text-[0.95rem] text-muted active:bg-line"
                >
                  <Plus size={16} className="shrink-0" />
                  <span>{q}</span>
                </button>
              ))}
            </div>
          )}
          <textarea
            ref={area}
            value={text}
            aria-label={t('Notes')}
            placeholder={t('Start writing…')}
            onChange={(e) => change(e.target.value)}
            onFocus={props.onFocus}
            className="min-h-40 w-full flex-1 rounded-2xl bg-line/30 px-4 py-3 font-serif text-[1.05rem] leading-relaxed placeholder:font-sans placeholder:text-muted/70"
          />
        </div>
      </SheetBody>
    </>
  );
}
