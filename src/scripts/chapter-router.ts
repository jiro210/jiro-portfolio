import { isCosmicMotionReduced } from './cosmic-motion';

type Chapter = { main: HTMLElement; orbit: string; title: string; canonical: string | null; languageHref: string | null; scroll: number };
const root = document.documentElement;
const locale = root.lang;
const prefix = locale === 'vi' ? '/vi' : '';
const normalizePath = (path: string) => path.replace(/\/$/, '') || '/';
const home = normalizePath(prefix || '/');
const supported = new Set([home, ...['skills', 'gallery', 'work', 'contact'].map((page) => `${prefix}/${page}`)]);
const enabled = supported.has(normalizePath(location.pathname)) && !location.search;
const cache = new Map<string, Promise<Chapter>>();
let active = normalizePath(location.pathname);
let request = 0;

function read(doc: Document): Chapter {
  const orbit = doc.documentElement.dataset.orbit ?? 'hero';
  const main = doc.querySelector<HTMLElement>('#main');
  if (!main || doc.documentElement.lang !== locale) throw new Error('Unsupported chapter');
  return {
    main, orbit, title: doc.title, scroll: 0,
    canonical: doc.querySelector('link[rel="canonical"]')?.getAttribute('href') ?? null,
    languageHref: doc.querySelector('.locale-switch')?.getAttribute('href') ?? null,
  };
}

function eligible(url: URL) {
  const path = normalizePath(url.pathname);
  return enabled && url.origin === location.origin && !url.search && path !== active && supported.has(path)
    && (path !== home || cache.has(home));
}

function load(url: URL) {
  const path = normalizePath(url.pathname);
  const existing = cache.get(path);
  if (existing) return existing;
  const pending = fetch(url.origin + url.pathname, { signal: AbortSignal.timeout(4500) })
    .then(async (response) => {
      if (!response.ok) throw new Error('Could not load chapter');
      const chapter = read(new DOMParser().parseFromString(await response.text(), 'text/html'));
      if (chapter.orbit !== path.split('/').at(-1)) throw new Error('Unexpected chapter');
      return chapter;
    });
  cache.set(path, pending);
  void pending.catch(() => cache.delete(path));
  return pending;
}

function syncHead(chapter: Chapter, url: URL) {
  document.title = chapter.title;
  if (chapter.canonical) document.querySelector('link[rel="canonical"]')?.setAttribute('href', chapter.canonical);
  if (chapter.languageHref) document.querySelector('.locale-switch')?.setAttribute('href', chapter.languageHref);
  document.querySelectorAll<HTMLAnchorElement>('.nav-pill a, .page-dots a').forEach((link) => {
    if (normalizePath(link.pathname) === normalizePath(url.pathname)) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
}

async function swap(url: URL, push: boolean) {
  const id = ++request;
  const from = active;
  const savedScroll = scrollY;
  try {
    const chapter = await load(url);
    if (id !== request) return;
    const previous = cache.get(from);
    if (previous) (await previous).scroll = savedScroll;
    if (id !== request) return;
    const main = document.querySelector('#main');
    if (!main) throw new Error('Missing current chapter');
    window.dispatchEvent(new Event('portfolio:chapter-leaving'));
    main.replaceWith(chapter.main);
    active = normalizePath(url.pathname);
    if (push) history.pushState(null, '', url);
    root.dataset.orbit = root.dataset.scene = chapter.orbit;
    syncHead(chapter, url);
    const anchor = url.hash ? document.getElementById(url.hash.slice(1)) : null;
    if (anchor) anchor.scrollIntoView({ behavior: 'instant' });
    else scrollTo({ top: push ? 0 : chapter.scroll, behavior: 'instant' });
    window.dispatchEvent(new Event('portfolio:chapter'));
    if (active !== home && !isCosmicMotionReduced()) {
      chapter.main.animate([{ opacity: .36, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }],
        { duration: 450, easing: 'cubic-bezier(.2,.7,.2,1)' });
    }
  } catch {
    if (id === request) push ? location.assign(url.href) : location.reload();
  }
}

export function goChapter(href: string) {
  const url = new URL(href, location.href);
  if (eligible(url)) void swap(url, true);
  else location.assign(url.href);
}

if (enabled) {
  cache.set(active, Promise.resolve(read(document)));
  history.scrollRestoration = 'manual';
  const linkFor = (event: Event) => (event.target as Element | null)?.closest?.<HTMLAnchorElement>('a[href]');
  document.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    const link = linkFor(event);
    if (!link || link.target || link.hasAttribute('download')) return;
    const url = new URL(link.href);
    if (!eligible(url)) return;
    event.preventDefault();
    void swap(url, true);
  });
  const warm = (event: Event) => {
    const link = linkFor(event);
    if (!link || link.target || !link.matches('.nav-pill a, [data-next-page], .brand')) return;
    const url = new URL(link.href);
    if (eligible(url)) void load(url).catch(() => {});
  };
  document.addEventListener('pointerover', warm, { passive: true });
  document.addEventListener('focusin', warm);
  const warmNext = () => {
    const prepare = () => {
      const next = document.querySelector<HTMLAnchorElement>('[data-next-page]');
      if (next) {
        const url = new URL(next.href);
        if (eligible(url)) void load(url).catch(() => {});
      }
    };
    // after the next page, quietly fetch the other chapters one by one so every tab switch is instant (HTML is small; skipped on Save-Data / slow links)
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    const slow = !!conn && (conn.saveData || /^(slow-2g|2g|3g)$/.test(conn.effectiveType ?? ''));
    const prepareAll = () => {
      if (slow) return;
      const urls = [...document.querySelectorAll<HTMLAnchorElement>('.nav-pill a')].map((a) => new URL(a.href)).filter(eligible);
      urls.forEach((url, i) => setTimeout(() => void load(url).catch(() => {}), 400 * (i + 1)));
    };
    const run = () => { prepare(); prepareAll(); };
    if ('requestIdleCallback' in window) window.requestIdleCallback(run, { timeout: 3500 });
    else setTimeout(run, 1100);
  };
  addEventListener('portfolio:chapter', warmNext);
  if (document.readyState === 'complete') warmNext();
  else addEventListener('load', warmNext, { once: true });
  addEventListener('popstate', () => {
    const url = new URL(location.href);
    if (normalizePath(url.pathname) === active) { request++; return; }
    if (eligible(url)) void swap(url, false);
    else location.reload();
  });
}
