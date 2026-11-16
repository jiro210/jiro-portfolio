/**
 * Applies the visual-editor layout to the live page. Used by the public site and by the editor itself.
 * Geometry (move / scale / rotate) only applies on wide screens so phones keep their own responsive layout.
 */
import { geoOf, isDesktop, type ElOverride, type Layout } from '../lib/layout';
import { renderPricing } from './pricing-render';
import { renderWorks } from './works-render';

export const FONT_STACKS: Record<string, string> = {
  'Instrument Serif': '"Instrument Serif", "Cormorant Garamond", Georgia, serif',
  'Cormorant Garamond': '"Cormorant Garamond", Georgia, serif',
  Inter: '"Inter Variable", Inter, Arial, sans-serif',
  Georgia: 'Georgia, "Times New Roman", serif',
  System: 'system-ui, -apple-system, "Segoe UI", sans-serif',
};
export { isDesktop };
export const locale = () => (document.documentElement.lang === 'vi' ? 'vi' : 'en');

/** Element → editable plain text. <br> becomes a new line, <em> becomes *italic*. */
export function toRich(el: Element): string {
  let out = '';
  const walk = (node: Node, italic: boolean) => {
    if (node.nodeType === Node.TEXT_NODE) { out += (node.textContent ?? '').replace(/\s+/g, ' '); return; }
    if (!(node instanceof HTMLElement)) return;
    if (node.tagName === 'BR') { out = out.replace(/ +$/, '') + '\n'; return; }
    if (node.tagName === 'EM' || node.tagName === 'I') {
      out += '*';
      node.childNodes.forEach((c) => walk(c, true));
      out += '*';
      return;
    }
    if (node.classList.contains('arrow')) return;
    node.childNodes.forEach((c) => walk(c, italic));
  };
  el.childNodes.forEach((c) => walk(c, false));
  return out.replace(/ *\n */g, '\n').trim();
}

/** Plain text → DOM (inverse of toRich). Never inserts HTML, so saved text cannot inject markup. */
export function setRich(el: HTMLElement, text: string) {
  const arrow = el.querySelector(':scope > .arrow');
  const nodes: Node[] = [];
  text.split('\n').forEach((line, li) => {
    if (li > 0) nodes.push(document.createElement('br'));
    line.split('*').forEach((part, i) => {
      if (!part) return;
      if (i % 2 === 1) { const em = document.createElement('em'); em.textContent = part; nodes.push(em); }
      else nodes.push(document.createTextNode(part));
    });
  });
  el.replaceChildren(...nodes);
  if (arrow) { el.append(' '); el.append(arrow); }
}

export function applyEl(el: HTMLElement, o: ElOverride | undefined, m?: ElOverride) {
  const t = (el.querySelector(':scope > .fragment') as HTMLElement | null) ?? el;
  if (el.dataset.editOrig === undefined) el.dataset.editOrig = toRich(t);
  const loc = locale();
  const text = o?.text?.[loc];
  const wanted = text !== undefined && text !== '' ? text : el.dataset.editOrig;
  if (el.dataset.editText !== wanted) {
    if (el.dataset.editType === 'text' || el.dataset.editType === 'button') setRich(t, wanted ?? '');
    el.dataset.editText = wanted ?? '';
  }
  // position / scale / rotation / size / visibility come from the layout of the current screen (desktop or phone); text, font and colour are shared
  const g = isDesktop() ? o : m;
  const geo = g && (g.x || g.y);
  el.style.translate = geo ? `${g!.x ?? 0}px ${g!.y ?? 0}px` : '';
  el.style.scale = g?.scale && g.scale !== 1 ? String(g.scale) : '';
  el.style.rotate = g?.rot ? `${g.rot}deg` : '';
  const size = isDesktop() ? o?.size : (m?.size ?? o?.size);
  const hidden = isDesktop() ? o?.hidden : (m?.hidden ?? o?.hidden);
  el.style.fontFamily = o?.font ? (FONT_STACKS[o.font] ?? o.font) : '';
  el.style.fontSize = size ? `${size}px` : '';
  el.style.color = o?.color ?? '';
  el.style.fontWeight = o?.weight ? String(o.weight) : '';
  el.style.display = hidden ? 'none' : '';
}

export function applyLayout(layout: Layout) {
  document.querySelectorAll<HTMLElement>('[data-edit]').forEach((el) => applyEl(el, layout.elements[el.dataset.edit!], layout.mobile.elements[el.dataset.edit!]));
  document.querySelectorAll<HTMLElement>('.about-doc').forEach((b) => {
    const url = layout.docs[b.dataset.doc as 'cv' | 'portfolio'] ?? '';
    b.dataset.docUrl = url;
    const hide = !url && !document.documentElement.classList.contains('is-editing');
    if (b.hidden !== hide) b.hidden = hide;
  });
  renderWorks(layout.works.items);
  renderPricing(layout.pricing.items);
  applyCharacterVars(layout, document.documentElement.dataset.scene ?? 'hero');
  window.dispatchEvent(new Event('portfolio:layout'));
}

/** Per-section placement of the character (2D picture, video or 3D model share these variables). */
export function applyCharacterVars(layout: Layout, section: string) {
  const stage = document.querySelector<HTMLElement>('[data-character-stage]');
  if (!stage) return;
  const g = geoOf(layout);
  const place = stage.dataset.characterMode === '3d' ? g.character3d : g.character;
  const c = place[section] ?? {};
  const d = true;   // every screen has its own placement now (phones read layout.mobile)
  stage.style.setProperty('--ed-x', d ? `${c.x ?? 0}px` : '0px');
  stage.style.setProperty('--ed-y', d ? `${c.y ?? 0}px` : '0px');
  stage.style.setProperty('--ed-s', String(d ? c.scale ?? 1 : 1));
  stage.style.setProperty('--ed-r', `${d ? c.rot ?? 0 : 0}deg`);
  // About's rings / readout / drag hint follow wherever the owner placed the character on that page
  const a = place.character ?? {};
  document.documentElement.style.setProperty('--tt-x', d ? `${a.x ?? 0}px` : '0px');
  document.documentElement.style.setProperty('--tt-y', d ? `${a.y ?? 0}px` : '0px');
  // frame crop (percent cut from each edge) — desktop only, like the rest of the placement
  for (const k of ['t', 'r', 'b', 'l'] as const) stage.style.setProperty(`--crop-${k}`, `${d ? Math.min(90, Math.max(0, c.crop?.[k] ?? 0)) : 0}%`);
}
