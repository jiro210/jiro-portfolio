/**
 * Projects page: a full-page grid of covers (like the Gallery) and one page per project (like Behance / ArtStation).
 * Everything comes from `layout.projects` (saved in the editor). Text is always set with textContent, never as HTML.
 * Only published projects are shown to visitors; while the owner is editing, hidden ones are shown too (marked).
 */
import { TITLE_FX, type ProjectItem } from '../lib/layout';
import { pickVideo } from './video-lite';

const vi = () => document.documentElement.lang === 'vi';
const prefix = () => (vi() ? '/vi' : '');
const editing = () => document.documentElement.classList.contains('is-editing');
const t = (en: string, v: string) => (vi() ? v : en);
const pick = (en: string | undefined, v: string | undefined) => (vi() && v ? v : en ?? '');

let all: ProjectItem[] = [];
let tag = 'all';
let pageNo = 0;
let lastList = '';
let lastView = '';
let observer: ResizeObserver | null = null;

const visible = () => all.filter((p) => p.published || editing());

export function renderProjects(items: ProjectItem[]) {
  all = items;
  drawList();
  drawView();
}

/* ── list ── */
function drawList() {
  const grid = document.querySelector<HTMLElement>('[data-projects-grid]');
  const stage = grid?.parentElement;
  if (!grid || !stage) return;
  const filters = document.querySelector<HTMLElement>('[data-projects-filters]');
  const pages = document.querySelector<HTMLElement>('[data-projects-pages]');
  const empty = document.querySelector<HTMLElement>('[data-projects-empty]');
  const list = visible();
  const tags = [...new Set(list.flatMap((p) => p.tags))];
  if (tag !== 'all' && !tags.includes(tag)) tag = 'all';
  const shown = list.filter((p) => tag === 'all' || p.tags.includes(tag));
  if (empty) empty.hidden = list.length > 0;
  grid.hidden = !shown.length;

  if (filters) {
    filters.hidden = tags.length < 2;
    const key = JSON.stringify([tags, tag, vi()]);
    if (filters.dataset.key !== key) {
      filters.dataset.key = key;
      filters.replaceChildren(...['all', ...tags].map((name) => {
        const b = document.createElement('button');
        b.type = 'button'; b.textContent = name === 'all' ? t('All', 'Tất cả') : name;
        b.setAttribute('aria-pressed', String(name === tag));
        b.addEventListener('click', () => { tag = name; pageNo = 0; lastList = ''; drawList(); });
        return b;
      }));
    }
  }
  if (!shown.length) { if (pages) pages.hidden = true; return; }

  // how many covers fit on the page without scrolling
  const gap = Math.max(8, Math.min(14, innerWidth * .01));
  const w = Math.min(stage.clientWidth, 1320), h = stage.clientHeight;
  const cols = w < 520 ? 2 : w < 900 ? 3 : 4;
  const cellW = (w - gap * (cols - 1)) / cols;
  const cellH = Math.max(120, Math.min(cellW * .74, 360));
  const rows = Math.max(1, Math.floor((h + gap) / (cellH + gap)));
  const size = cols * rows;
  const count = Math.max(1, Math.ceil(shown.length / size));
  pageNo = Math.min(pageNo, count - 1);
  const slice = shown.slice(pageNo * size, pageNo * size + size);

  const key = JSON.stringify([slice, cols, rows, cellH, count, pageNo, vi(), editing()]);
  if (key !== lastList) {
    lastList = key;
    grid.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
    grid.style.gridAutoRows = `${Math.round(cellH)}px`;
    grid.replaceChildren(...slice.map((p) => card(p, all.indexOf(p))));
    if (pages) {
      pages.hidden = count < 2;
      pages.replaceChildren(...Array.from({ length: count }, (_, i) => {
        const b = document.createElement('button');
        b.type = 'button'; b.textContent = String(i + 1);
        if (i === pageNo) b.setAttribute('aria-current', 'page');
        b.addEventListener('click', () => { pageNo = i; drawList(); });
        return b;
      }));
    }
  }
  if (!observer && 'ResizeObserver' in window) {
    observer = new ResizeObserver(() => drawList());
    observer.observe(stage);
  }
}

function card(p: ProjectItem, index: number) {
  const a = document.createElement('a');
  a.className = 'pcard' + (p.published ? '' : ' is-draft');
  a.href = `${prefix()}/work/${p.slug}`;
  a.dataset.projectIndex = String(index);
  const media = document.createElement('span');
  media.className = 'pcard__media';
  if (p.cover) {
    const img = document.createElement('img');
    img.src = p.cover; img.alt = ''; img.loading = 'lazy'; img.decoding = 'async'; img.draggable = false;
    media.append(img);
  } else if (p.coverVideo) {
    const v = document.createElement('video');
    v.src = pickVideo(p.coverVideo, p.coverVideoLite); v.muted = true; v.loop = true; v.autoplay = true; v.playsInline = true; v.preload = 'metadata';
    media.append(v);
  }
  const cap = document.createElement('span');
  cap.className = 'pcard__cap';
  const b = document.createElement('b'); b.textContent = pick(p.title, p.titleVi);
  const s = document.createElement('small'); s.textContent = p.tags.slice(0, 3).join(' · ');
  cap.append(b, s);
  a.append(media, cap);
  return a;
}

/* ── one project ── */
function slugFromUrl() {
  const q = new URLSearchParams(location.search).get('s');
  if (q) return q;
  const parts = location.pathname.split('/').filter(Boolean);
  return parts.at(-1) === 'view' ? '' : decodeURIComponent(parts.at(-1) ?? '');
}

export function applyTitleFx(h: HTMLElement, text: string, fx: string) {
  h.textContent = '';
  h.dataset.fx = (TITLE_FX as readonly string[]).includes(fx) ? fx : 'none';
  if (fx === 'letters') {
    [...text].forEach((ch, i) => { const s = document.createElement('span'); s.textContent = ch; s.style.setProperty('--i', String(i)); h.append(s); });
    h.setAttribute('aria-label', text);
  } else h.textContent = text;
}

function drawView() {
  const root = document.querySelector<HTMLElement>('[data-project-view]');
  if (!root) return;
  const list = visible();
  const slug = slugFromUrl();
  const index = list.findIndex((p) => p.slug === slug);
  const p = list[index];
  const key = JSON.stringify([p ?? slug, vi(), index, list.length]);
  if (key === lastView) return;
  lastView = key;
  if (!p) {
    const msg = document.createElement('p'); msg.className = 'pv-state';
    msg.append(t('This project could not be found.', 'Không tìm thấy dự án này.'), document.createElement('br'));
    const back = document.createElement('a'); back.className = 'button'; back.href = `${prefix()}/work/`; back.textContent = t('All projects', 'Tất cả dự án');
    msg.append(back);
    root.replaceChildren(msg);
    return;
  }
  const title = pick(p.title, p.titleVi);
  document.title = `${title} · Jiro`;

  const back = document.createElement('a'); back.className = 'eyebrow pv-back'; back.href = `${prefix()}/work/`; back.textContent = `← ${t('All projects', 'Tất cả dự án')}`;
  const h = document.createElement('h1'); h.className = 'pv-title'; applyTitleFx(h, title, p.titleFx);
  const head = document.createElement('header'); head.className = 'pv-head';
  head.append(back, h);
  const summary = pick(p.summary, p.summaryVi);
  if (summary) { const s = document.createElement('p'); s.className = 'pv-summary'; s.textContent = summary; head.append(s); }
  if (p.tags.length) {
    const ul = document.createElement('ul'); ul.className = 'pv-tags'; ul.setAttribute('aria-label', 'Tags');
    for (const name of p.tags) { const li = document.createElement('li'); li.textContent = name; ul.append(li); }
    head.append(ul);
  }
  const facts: [string, string][] = [
    [t('Category', 'Lĩnh vực'), p.category ?? ''], [t('Role', 'Vai trò'), p.role ?? ''],
    [t('Software', 'Phần mềm'), (p.software ?? []).join(' · ')], [t('Year', 'Năm'), p.year ? String(p.year) : ''],
  ];
  if (facts.some(([, v]) => v)) {
    const dl = document.createElement('dl'); dl.className = 'pv-facts';
    for (const [k, v] of facts) if (v) { const d = document.createElement('div'); const dt = document.createElement('dt'); dt.textContent = k; const dd = document.createElement('dd'); dd.textContent = v; d.append(dt, dd); dl.append(d); }
    head.append(dl);
  }

  const blocks = document.createElement('div'); blocks.className = 'pv-blocks';
  if (p.cover && !p.blocks.some((b) => b.type !== 'text' && b.url === p.cover)) {
    const f = document.createElement('figure'); const img = document.createElement('img'); img.src = p.cover; img.alt = title; img.fetchPriority = 'high'; f.append(img); blocks.append(f);
  }
  for (const b of p.blocks) {
    if (b.type === 'text') {
      const wrap = document.createElement('div'); wrap.className = 'pv-text';
      for (const para of pick(b.text, b.textVi).split(/\n{2,}/).filter(Boolean)) { const el = document.createElement('p'); el.textContent = para; wrap.append(el); }
      blocks.append(wrap); continue;
    }
    const f = document.createElement('figure');
    if (b.type === 'image') { const img = document.createElement('img'); img.src = b.url; img.alt = b.caption ?? ''; img.loading = 'lazy'; img.decoding = 'async'; f.append(img); }
    else { const v = document.createElement('video'); v.src = pickVideo(b.url, b.lite); if (b.poster) v.poster = b.poster; v.controls = true; v.playsInline = true; v.preload = 'metadata'; f.append(v); }
    if (b.caption) { const c = document.createElement('figcaption'); c.textContent = b.caption; f.append(c); }
    blocks.append(f);
  }

  const cta = document.createElement('section'); cta.className = 'pv-cta';
  const left = document.createElement('div');
  const eye = document.createElement('span'); eye.className = 'eyebrow'; eye.textContent = t('Quote after brief', 'Báo giá theo brief');
  const h2 = document.createElement('h2'); h2.textContent = t('Need something like this?', 'Cần một dự án như thế này?');
  left.append(eye, h2);
  const send = document.createElement('a'); send.className = 'button button--bright'; send.href = `${prefix()}/contact/`; send.textContent = `${t('Send a brief', 'Gửi brief')} ↗`;
  cta.append(left, send);

  const pager = document.createElement('nav'); pager.className = 'pv-pager'; pager.setAttribute('aria-label', t('More projects', 'Dự án khác'));
  const link = (q: ProjectItem | undefined, arrow: 'prev' | 'next') => {
    if (!q) return document.createElement('span');
    const a = document.createElement('a'); a.href = `${prefix()}/work/${q.slug}`;
    a.textContent = arrow === 'prev' ? `← ${pick(q.title, q.titleVi)}` : `${pick(q.title, q.titleVi)} →`;
    return a;
  };
  pager.append(link(list[index - 1], 'prev'), link(list[index + 1], 'next'));

  root.replaceChildren(head, blocks, cta, pager);
}
