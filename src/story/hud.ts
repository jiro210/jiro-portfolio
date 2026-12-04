import { rest } from '../lib/supabase-public';
import { MILESTONES, clamp, sm } from './config';

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);
const $$ = <T extends HTMLElement = HTMLElement>(s: string) => [...document.querySelectorAll<T>(s)];
const vi = () => document.documentElement.lang === 'vi';
const prefix = () => (vi() ? '/vi' : '');

export type ProjectLite = { slug: string; title: string; summary: string; cover: string; tags: string[] };

/** Published projects from the saved layout (same data as /work). Empty list → anchors show an honest "slot" card. */
export type SiteData = { projects: ProjectLite[]; story: { full: string; bust: string } };
const safe = (u: unknown) => (typeof u === 'string' && /^(https:\/\/|\/)/.test(u) ? u : '');
export async function loadSite(): Promise<SiteData> {
  try {
    const rows = await rest<{ value: any }[]>('site_settings?select=value&key=eq.layout', { signal: AbortSignal.timeout(3500) });
    const v = rows?.[0]?.value ?? {};
    const items: any[] = v.projects?.items ?? [];
    const projects = items.filter((p) => p?.published && p.slug).map((p) => ({
      slug: String(p.slug), title: String((vi() && p.titleVi) || p.title || ''), summary: String((vi() && p.summaryVi) || p.summary || ''),
      cover: String(p.cover || ''), tags: Array.isArray(p.tags) ? p.tags.slice(0, 4).map(String) : [],
    }));
    return { projects, story: { full: safe(v.story?.full), bust: safe(v.story?.bust) } };
  } catch { return { projects: [], story: { full: '', bust: '' } }; }
}

export function createHud(projects: ProjectLite[]) {
  const root = document.documentElement;
  const chapters = $$('[data-chapter]');
  const bar = $('[data-bar]');
  const hint = $('[data-hint]'); const h1 = $('[data-h1]'); const h2 = $('[data-h2]');
  const marks = $$('[data-mark]');
  const anchors = $$('[data-anchor]');
  const panel = $('[data-panel]');
  const finale = $('[data-finale]');
  const interact = $('[data-interact]');

  const panelFill = (i: number) => {
    if (!panel) return;
    const p = projects[i];
    const set = (k: string, v: string) => { const el = panel.querySelector<HTMLElement>(`[data-p="${k}"]`); if (el) el.textContent = v; };
    const img = panel.querySelector<HTMLImageElement>('[data-p="cover"]'); const link = panel.querySelector<HTMLAnchorElement>('[data-p="link"]');
    set('kicker', `PROJECT 0${i + 1}`);
    if (p) {
      set('title', p.title); set('text', p.summary); set('tags', p.tags.join(' · '));
      if (img) { img.hidden = !p.cover; if (p.cover) img.src = p.cover; }
      if (link) { link.href = `${prefix()}/work/${p.slug}`; link.textContent = vi() ? 'Xem dự án ↗' : 'Open project ↗'; }
    } else {
      set('title', vi() ? 'Chỗ dành cho dự án' : 'Project slot');
      set('text', vi() ? 'Dự án thật sẽ hiện ở đây sau khi được đăng. Báo giá theo brief.' : 'A real project will appear here once it is published. Quote after brief.');
      set('tags', ''); if (img) img.hidden = true;
      if (link) { link.href = `${prefix()}/work/`; link.textContent = vi() ? 'Tất cả dự án ↗' : 'All projects ↗'; }
    }
    panel.hidden = false; panel.classList.add('is-open');
    panel.querySelector<HTMLElement>('[data-panel-close]')?.focus();
  };
  anchors.forEach((a, i) => a.addEventListener('click', () => panelFill(i)));
  $('[data-panel-close]')?.addEventListener('click', () => { if (panel) { panel.hidden = true; panel.classList.remove('is-open'); } });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && panel && !panel.hidden) { panel.hidden = true; panel.classList.remove('is-open'); } });

  return {
    chapters, interact, anchors,
    update(p: number, o: { anchors: { x: number; y: number; z: number; on: number }[]; project: (x: number, y: number, z: number) => [number, number] | null; locked: boolean }) {
      root.style.setProperty('--p', p.toFixed(4));
      const idx = p < .245 ? 0 : p < .26 ? 1 : p < .65 ? 2 : p < .85 ? 3 : 4;
      chapters.forEach((c, i) => c.setAttribute('aria-current', i === idx ? 'step' : 'false'));
      if (bar) bar.style.transform = `scaleX(${clamp(p)})`;
      if (h1) h1.style.opacity = String(1 - sm(p, 0, .02));
      if (h2) h2.style.opacity = (sm(p, .035, .06) * (1 - sm(p, .1, .13))).toFixed(3);
      root.classList.toggle('story-frame-on', p > .855);
      marks.forEach((m, i) => { const at = MILESTONES[i].at; const a = sm(p, at - .02, at) * (1 - sm(p, at + .018, at + .04)); m.style.opacity = a.toFixed(3); m.style.transform = `translateY(${((1 - a) * 12).toFixed(1)}px)`; });
      anchors.forEach((el, i) => {
        const a = o.anchors[i]; const s = a && o.project(a.x, a.y, a.z);
        const on = s && a.on > .12 ? a.on : 0;
        el.style.opacity = on.toFixed(3); el.style.pointerEvents = on > .4 ? 'auto' : 'none'; el.tabIndex = on > .4 ? 0 : -1;
        if (s) el.style.transform = `translate(${s[0].toFixed(1)}px, ${s[1].toFixed(1)}px) translate(-50%,-50%)`;
      });
      const f = sm(p, .974, .988);
      if (finale) { finale.style.opacity = f.toFixed(3); finale.style.pointerEvents = f > .5 ? 'auto' : 'none'; finale.toggleAttribute('inert', f < .5); }
      root.classList.toggle('story-final', f > .5);
    },
  };
}
