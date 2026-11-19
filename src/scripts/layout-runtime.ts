/**
 * Loads the saved layout (site_settings.layout) and keeps every consumer in sync:
 * text/geometry overrides, the per-page 2D characters (pictures / videos + effects + script) and the Works / Pricing content.
 * The visual editor talks to this object through `window.__layoutRuntime`.
 */
import { rest } from '../lib/supabase-public';
import { emptyLayout, normalizeLayout, type Layout, type WorkItem } from '../lib/layout';
import { applyLayout } from './layout-apply';
import { createHeroFx } from './hero-fx';

export type LayoutRuntime = {
  layout: Layout;
  legacyWorks: WorkItem[] | null;
  hero: ReturnType<typeof createHeroFx>;
  set(next: Layout, opts?: { script?: boolean }): void;
  ready: Promise<void>;
};

export function startLayoutRuntime(): LayoutRuntime {
  const hero = createHeroFx();
  let scriptJs = '';
  const rt: LayoutRuntime = {
    layout: emptyLayout(), legacyWorks: null, hero,
    set(next, opts) {
      rt.layout = next;
      (window as any).__cosmosCfg = next.cosmos.comets;
      (window as any).__charMotion = next.motion;
      applyLayout(next, rt.legacyWorks);
      const js = next.hero2d.script.js;
      hero.set(next, opts?.script ?? js !== scriptJs);
      scriptJs = js;
    },
    ready: Promise.resolve(),
  };
  (window as any).__layoutRuntime = rt;
  rt.ready = (async () => {
    try {
      const rows = await rest<{ value: any }[]>('site_settings?key=eq.layout&select=value');
      rt.set(normalizeLayout(rows?.[0]?.value), { script: true });
    } catch { rt.set(emptyLayout()); }
  })();
  window.addEventListener('resize', () => applyLayout(rt.layout, rt.legacyWorks));
  return rt;
}
