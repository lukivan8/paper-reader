import { parseHTML } from 'linkedom';

const UA = 'paper-reader/0.1 (personal reading tool)';

export function parseArxivId(input: string): string | null {
  const s = decodeURIComponent(input.trim());
  const modern = s.match(/(\d{4}\.\d{4,5})(v\d+)?/);
  if (modern) return modern[1];
  const legacy = s.match(/([a-z-]+(?:\.[A-Z]{2})?\/\d{7})(v\d+)?/);
  return legacy ? legacy[1] : null;
}

export type FetchedPaper = {
  id: string;
  title: string;
  abstract: string;
  html: string;
  text: string;
  sourceUrl: string;
};

async function get(url: string) {
  const res = await fetch(url, { headers: { 'user-agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(20_000) });
  if (!res.ok) return null;
  const body = await res.text();
  return { body, url: res.url };
}

export async function fetchPaper(id: string): Promise<FetchedPaper> {
  const candidates = [`https://arxiv.org/html/${id}`, `https://ar5iv.labs.arxiv.org/html/${id}`];
  let unreachable: unknown;
  for (const url of candidates) {
    const got = await get(url).catch((err) => {
      unreachable = err; // the other site may still answer
      return null;
    });
    if (!got) continue;
    const parsed = sanitize(got.body, got.url, id);
    if (parsed) return parsed;
  }
  throw unreachable ?? new Error('no-html');
}

const DROP = [
  'script',
  'style',
  'link',
  'meta',
  'button',
  'nav',
  'iframe',
  'form',
  'input',
  'object',
  'embed',
  '.ltx_page_navbar',
  '.ltx_page_footer',
  '.ltx_page_header',
  '.ltx_pagination',
  '.ltx_role_report',
  '.package-alerts',
  '.ar5iv-footer',
  '[class*="ds-"]',
  '[class^="arxiv-"]',
].join(',');

function sanitize(raw: string, finalUrl: string, id: string): FetchedPaper | null {
  const { document } = parseHTML(raw);
  const article = document.querySelector('article.ltx_document') ?? document.querySelector('.ltx_document');
  if (!article) return null;

  const baseHref = document.querySelector('base')?.getAttribute('href');
  // arXiv serves /html/<id> with asset paths relative to /html/
  const base = new URL(baseHref ?? finalUrl, finalUrl);
  const docPath = new URL(finalUrl).pathname.replace(/v\d+\/?$/, '');

  // Vector figures arrive as <object type="image/svg+xml">; keep them as plain
  // images (an <img> cannot run the scripts an <object> could).
  for (const obj of article.querySelectorAll('object[data]')) {
    const type = obj.getAttribute('type') ?? '';
    const data = obj.getAttribute('data')!;
    if (!type.startsWith('image/') && !/\.(svg|png|jpe?g|gif|webp)$/i.test(data)) continue;
    const img = document.createElement('img');
    img.setAttribute('src', data);
    for (const name of ['id', 'class', 'style', 'width', 'height']) {
      const v = obj.getAttribute(name);
      if (v) img.setAttribute(name, v);
    }
    img.setAttribute('alt', obj.textContent?.trim() ?? '');
    obj.replaceWith(img);
  }

  for (const el of article.querySelectorAll(DROP)) el.remove();

  for (const el of article.querySelectorAll('*')) {
    for (const attr of [...el.attributes]) {
      const name = attr.name.toLowerCase();
      if (name.startsWith('on')) el.removeAttribute(attr.name);
      else if ((name === 'href' || name === 'src' || name === 'xlink:href') && /^\s*javascript:/i.test(attr.value))
        el.removeAttribute(attr.name);
    }
  }

  for (const img of article.querySelectorAll('img')) {
    const src = img.getAttribute('src');
    if (src && !src.startsWith('data:')) {
      try {
        img.setAttribute('src', new URL(src, base).href);
      } catch {}
    }
    img.setAttribute('loading', 'lazy');
    img.removeAttribute('srcset');
  }

  for (const a of article.querySelectorAll('a[href]')) {
    const href = a.getAttribute('href')!;
    if (href.startsWith('#')) continue;
    try {
      const u = new URL(href, base);
      const samePaper = u.hostname === new URL(finalUrl).hostname && u.pathname.replace(/v\d+\/?$/, '') === docPath;
      if (samePaper && u.hash) {
        a.setAttribute('href', u.hash);
      } else {
        a.setAttribute('href', u.href);
        a.setAttribute('target', '_blank');
        a.setAttribute('rel', 'noopener noreferrer');
      }
    } catch {}
  }

  const title =
    article.querySelector('.ltx_title_document')?.textContent?.replace(/\s+/g, ' ').trim() || `arXiv:${id}`;
  const html = article.outerHTML;

  // Plain text for the model: math as LaTeX, no MathML noise.
  const { document: tdoc } = parseHTML(`<html><body>${html}</body></html>`);
  for (const m of tdoc.querySelectorAll('math')) {
    const tex = m.getAttribute('alttext') ?? '';
    m.replaceWith(tdoc.createTextNode(tex ? ` $${tex}$ ` : ' '));
  }
  for (const el of tdoc.querySelectorAll('h1,h2,h3,h4,h5,h6,p,div.ltx_para,figcaption,li,tr,section'))
    el.appendChild(tdoc.createTextNode('\n'));
  const abstractEl = tdoc.querySelector('.ltx_abstract');
  const clean = (s: string) =>
    s
      .replace(/[ \t ]+/g, ' ')
      .replace(/\s*\n\s*/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  const abstract = clean(abstractEl?.textContent ?? '').replace(/^Abstract\s*/i, '');
  const text = clean(tdoc.body.textContent ?? '');

  return { id, title, abstract, html, text, sourceUrl: finalUrl };
}

const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Find a paper's arXiv ID from its title (for bibliography entries without one). */
export async function resolveByTitle(title: string): Promise<string | null> {
  const want = norm(title);
  if (want.length < 8) return null;
  const url = `https://export.arxiv.org/api/query?search_query=${encodeURIComponent(`ti:"${want}"`)}&max_results=5`;
  const res = await fetch(url, { headers: { 'user-agent': UA } });
  if (!res.ok) return null;
  const xml = await res.text();
  for (const entry of xml.split('<entry>').slice(1)) {
    const id = entry.match(/<id>https?:\/\/arxiv\.org\/abs\/([^<]+)<\/id>/)?.[1];
    const got = norm(entry.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? '');
    if (id && got === want) return parseArxivId(id);
  }
  return null;
}
