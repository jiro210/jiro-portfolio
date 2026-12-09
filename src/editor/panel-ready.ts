/** "Ready to publish" card: what a visitor (a recruiter) will find missing right now. Items that are missing stay hidden from visitors. */
import type { Layout } from '../lib/layout';
import { hire } from '../data/hire';
import { el } from './dom';

export type ReadyAction = (() => void) | null;
export type ReadyItem = { ok: boolean; label: string; hint: string; go: ReadyAction };

export function readinessItems(layout: Layout, go: { works: () => void; process: () => void; hero: () => void; about: () => void }): ReadyItem[] {
  const works = (layout.works.items ?? []).filter((w) => w.image || w.video).length;
  const steps = layout.breakdown.items.filter((s) => s.url).length;
  const heroMedia = Object.values(layout.hero2d.media).some((list) => list.length > 0);
  return [
    { ok: heroMedia, label: 'Hero character', hint: 'Turntable video / picture of your best character', go: go.hero },
    { ok: works >= 3, label: `Works with a real picture (${works}/3)`, hint: 'Three favourite pieces, each with a render', go: go.works },
    { ok: steps >= 2, label: `Process slider (${steps}/2 pictures)`, hint: 'Hidden for visitors until two stages have a picture', go: go.process },
    { ok: !!layout.docs.cv, label: 'CV (PDF or image)', hint: 'Shows the CV button on the Hero and About', go: go.about },
    { ok: !!hire.showreel.src, label: 'Showreel (30 s)', hint: 'Set in src/data/hire.ts — the button is hidden until there is a video', go: null },
    { ok: hire.channels.some((c) => c.stat), label: 'Channel numbers (YouTube / Bilibili)', hint: 'Only real numbers, set in src/data/hire.ts', go: null },
  ];
}

export function readinessCard(items: ReadyItem[]): HTMLElement {
  const done = items.filter((i) => i.ok).length;
  const card = el('details', { class: 'ed-ready', open: done < items.length },
    el('summary', {}, el('b', { text: 'Ready to publish' }), el('span', { class: 'ed-ready__count', text: `${done} / ${items.length}` })),
    el('div', { class: 'ed-ready__bar', 'aria-hidden': 'true' }, el('i', { style: `width:${Math.round((done / items.length) * 100)}%` })),
    el('ul', { class: 'ed-ready__list' }, ...items.map((i) => el('li', { class: i.ok ? 'is-ok' : 'is-todo' },
      el('span', { class: 'ed-ready__mark', 'aria-hidden': 'true', text: i.ok ? '✓' : '○' }),
      el('span', { class: 'ed-ready__text' }, el('b', { text: i.label }), el('small', { text: i.ok ? 'Done' : i.hint })),
      !i.ok && i.go ? el('button', { type: 'button', class: 'ed-mini', text: 'Open', onClick: i.go }) : null))));
  return card;
}
