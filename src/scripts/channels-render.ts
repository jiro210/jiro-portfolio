/** Channels block on /hire: name, link and icon of each channel come from the editor (layout.channels); null = the static list in the page. */
import type { ChannelItem } from '../lib/layout';
import { normalizeUrl } from '../lib/url';

let last = '';
export function renderChannels(c: { items: ChannelItem[] | null; linktree?: string }) {
  const key = JSON.stringify(c);
  const list = document.querySelector<HTMLElement>('.hire-channels');
  const tree = document.querySelector<HTMLAnchorElement>('.hire-linktree');
  if (tree && c.linktree) { const u = normalizeUrl(c.linktree); if (/^https?:\/\//i.test(u)) tree.href = u; }
  if (!list || !c.items || key === last) return;
  last = key;
  list.replaceChildren(...c.items.map((ch, i) => {
    const url = normalizeUrl(ch.url);
    const li = document.createElement('li');
    const a = document.createElement('a'); a.className = 'hire-link'; a.dataset.channelIndex = String(i);
    a.target = '_blank'; a.rel = 'noreferrer noopener';
    if (/^https?:\/\//i.test(url)) a.href = url;
    const glyph = document.createElement('span'); glyph.className = 'hire-link__glyph'; glyph.setAttribute('aria-hidden', 'true');
    glyph.textContent = (ch.name.trim()[0] ?? '·').toUpperCase();
    const icon = normalizeUrl(ch.icon ?? '');
    if (/^https:\/\//i.test(icon)) {
      const img = document.createElement('img'); img.src = icon; img.alt = ''; img.loading = 'lazy'; img.decoding = 'async'; img.className = 'hire-link__img';
      img.addEventListener('error', () => img.remove(), { once: true });
      glyph.replaceChildren(img); glyph.classList.add('has-img');
    }
    const text = document.createElement('span'); text.className = 'hire-link__text';
    const b = document.createElement('b'); b.textContent = ch.name; text.append(b);
    if (ch.stat) { const sm = document.createElement('small'); sm.textContent = ch.stat; text.append(sm); }
    const go = document.createElement('span'); go.className = 'hire-link__go'; go.setAttribute('aria-hidden', 'true'); go.textContent = '↗';
    a.append(glyph, text, go); li.append(a);
    return li;
  }));
}
