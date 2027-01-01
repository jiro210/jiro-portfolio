/**
 * Applies the visual-editor layout to the live page. Used by the public site and by the editor itself.
 * Geometry (move / scale / rotate) only applies on wide screens so phones keep their own responsive layout.
 */
import { isDesktop, type ElOverride, type Layout, type WorkItem } from '../lib/layout';
import { renderPricing } from './pricing-render';
import { renderWorks } from './works-render';
import { renderSkills } from './skills-render';
import { renderChannels } from './channels-render';
import { renderIllustrations } from './illustration-render';
import { applyLayerVars } from './character-layers';
import { setSiteAudio } from './site-audio';
import { tagAutoElements } from './auto-edit';
import { renderBreakdown } from './breakdown-slider';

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
  // A moved element keeps the translate its stylesheet gives it (the nav bar has `0 100%`, the black hole `-50% 0`): read it with the inline one cleared
  el.style.translate = '';
  const own = getComputedStyle(el).translate;
  const base = own && own !== 'none' ? own.split(' ') : undefined;
  const by = base?.[1] && base[1] !== '0' ? base[1] : '0px';   // a bare 0 is not valid inside calc()
  if (geo) el.style.translate = base ? `calc(${base[0]} + ${g!.x ?? 0}px) calc(${by} + ${g!.y ?? 0}px)` : `${g!.x ?? 0}px ${g!.y ?? 0}px`;
  el.style.scale = g?.scale && g.scale !== 1 ? String(g.scale) : '';
  el.style.rotate = g?.rot ? `${g.rot}deg` : '';
  const size = isDesktop() ? o?.size : (m?.size ?? o?.size);
  const hidden = isDesktop() ? o?.hidden : (m?.hidden ?? o?.hidden);
  el.style.fontFamily = o?.font ? (FONT_STACKS[o.font] ?? o.font) : '';
  el.style.fontSize = size ? `${size}px` : '';
  el.style.color = o?.color ?? '';
  el.style.fontWeight = o?.weight ? String(o.weight) : '';
  el.style.display = hidden ? 'none' : '';
  // translate / rotate / scale do not apply to inline text, so a moved link or span becomes an inline-block
  if (!hidden && (geo || g?.rot || (g?.scale && g.scale !== 1)) && getComputedStyle(el).display === 'inline') el.style.display = 'inline-block';
}

/** The black hole is two canvases (the shader and its particle trails): the trails follow whatever the editor does to the main one */
export function mirrorHole() {
  const hole = document.querySelector<HTMLElement>('[data-edit="site.hole"]');
  const trails = document.querySelector<HTMLElement>('.blackhole__particles');
  if (!hole || !trails) return;
  trails.style.translate = hole.style.translate; trails.style.rotate = hole.style.rotate; trails.style.scale = hole.style.scale; trails.style.display = hole.style.display;
}
addEventListener('portfolio:hole', mirrorHole);

export function applyLayout(layout: Layout, legacyWorks: WorkItem[] | null = null) {
  setSiteAudio(layout.audio.src, layout.audio.volume);
  try { localStorage.setItem('jiro-journey', JSON.stringify(layout.journey)); } catch { /* optional */ }
  window.dispatchEvent(new CustomEvent('portfolio:journey', { detail: layout.journey }));
  try { localStorage.setItem('jiro-shading', JSON.stringify(layout.shading)); } catch { /* optional */ }
  window.dispatchEvent(new CustomEvent('portfolio:shading', { detail: layout.shading }));
  try { localStorage.setItem('jiro-intro', JSON.stringify(layout.intro)); } catch { /* optional: the next visit starts the opening screen with these videos */ }
  document.querySelectorAll<HTMLElement>('.about-doc').forEach((b) => {
    const url = layout.docs[b.dataset.doc as 'cv' | 'portfolio'] ?? '';
    b.dataset.docUrl = url;
    const hide = !url && !document.documentElement.classList.contains('is-editing');
    if (b.hidden !== hide) b.hidden = hide;
  });
  tagAutoElements();
  document.querySelectorAll<HTMLElement>('[data-edit]').forEach((el) => applyEl(el, layout.elements[el.dataset.edit!], layout.mobile.elements[el.dataset.edit!]));
  renderWorks(layout.works.items ?? legacyWorks, layout.works.collections);
  renderIllustrations(layout.works.items ?? legacyWorks, layout.galleryLayout);
  renderSkills(layout.skills.items);
  renderChannels(layout.channels);
  renderPricing(layout.pricing.items);
  renderBreakdown(layout.breakdown.items);
  applyLayerVars(layout);
  mirrorHole();
  window.dispatchEvent(new Event('portfolio:layout'));
}
