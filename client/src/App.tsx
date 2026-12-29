import { useCallback, useEffect, useState } from 'react';
import { Library } from './Library';
import { Reader } from './Reader';
import { api } from './api';
import { setLanguage } from './i18n';
import { Setup } from './Setup';

function shared(): string | undefined {
  if (location.pathname !== '/share') return undefined;
  const p = new URLSearchParams(location.search);
  return [p.get('url'), p.get('text'), p.get('title')].filter(Boolean).join(' ') || undefined;
}

export function App() {
  const [path, setPath] = useState(location.pathname);
  const [incoming] = useState(shared);

  const [ready, setReady] = useState<boolean | null>(null);

  useEffect(() => {
    api.setup().then(
      (s) => {
        if (s.language) setLanguage(s.language);
        setReady(s.onboarded);
      },
      () => setReady(true),
    );
  }, []);

  useEffect(() => {
    if (location.pathname === '/share') history.replaceState(null, '', '/');
    const onPop = () => setPath(location.pathname);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const go = useCallback((to: string, replace = false) => {
    history[replace ? 'replaceState' : 'pushState'](null, '', to);
    setPath(to);
    window.scrollTo(0, 0);
  }, []);

  const paper = path.match(/^\/p\/(.+)$/)?.[1];
  if (paper) {
    const id = decodeURIComponent(paper);
    return <Reader key={id} id={id} onBack={() => go('/')} />;
  }
  if (ready === null) return null;
  if (!ready || path === '/setup') {
    return (
      <Setup
        first={!ready}
        onDone={() => {
          setReady(true);
          go('/', true);
        }}
      />
    );
  }
  return <Library incoming={incoming} onSetup={() => go('/setup')} onOpen={(id) => go(`/p/${encodeURIComponent(id)}`)} />;
}
