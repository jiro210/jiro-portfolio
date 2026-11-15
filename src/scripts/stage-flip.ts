/**
 * Smooth page-to-page movement of the character stage.
 * Each section positions the picture / 3D canvas / rings with its own CSS (and the editor's per-page offsets), which used to make
 * everything jump. Here we remember where every piece visually was, and when something moves we glide it from there to its new place
 * (FLIP: measure → animate the `translate` / `scale` properties with additive composite, so the offsets still apply on top).
 * The change can arrive in several steps (section CSS, then offsets): every step continues from the last frame's visual position.
 */
const SEL = '.character-stage__portrait, .character-stage__model, .character-stage__video, .character-stage__model-pending, .character-stage__set, .character-stage__orbit, .character-stage__floor, .character-stage__moon, .character-stage__halo';
type S = { cx: number; cy: number; size: number; anim?: Animation };

export function initStageFlip() {
  const stage = document.querySelector<HTMLElement>('[data-character-stage]');
  if (!stage || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const states = new Map<Element, S>();
  const els = () => [...stage.querySelectorAll<HTMLElement>(SEL)];
  const basisH = (el: Element) => el.matches('.character-stage__portrait, .character-stage__model, .character-stage__video');
  const measure = (el: HTMLElement) => { const r = el.getBoundingClientRect(); return { cx: r.left + r.width / 2, cy: r.top + r.height / 2, size: basisH(el) ? r.height : r.width }; };

  let pending = 0, tracking = 0, trackUntil = 0;
  /** Remember the visual position of everything (idle snapshot, and every frame while a glide runs). */
  const snapshot = () => { for (const el of els()) { const s = states.get(el); const m = measure(el); if (s) Object.assign(s, m); else states.set(el, m); } };
  const track = () => {
    tracking = 0;
    if (!pending) snapshot();                       // a change is about to be handled: keep the previous frame's positions
    if (performance.now() < trackUntil) tracking = requestAnimationFrame(track);
  };
  const startTracking = () => { trackUntil = performance.now() + 1600; if (!tracking) tracking = requestAnimationFrame(track); };

  const run = () => {
    pending = 0;
    for (const el of els()) {
      const st = states.get(el);
      const from = st ? { cx: st.cx, cy: st.cy, size: st.size } : null;
      st?.anim?.cancel();
      const now = measure(el);                      // pure layout: our own animation is cancelled
      const next: S = { ...now };
      states.set(el, next);
      if (!from || now.size < 2 || from.size < 2) continue;
      const k = from.size / now.size, dx = from.cx - now.cx, dy = from.cy - now.cy;
      if (Math.abs(dx) < 2 && Math.abs(dy) < 2 && Math.abs(k - 1) < 0.01) continue;
      if (Math.hypot(dx, dy) > innerWidth * 1.6) continue;
      const anim = el.animate([{ translate: `${dx}px ${dy}px`, scale: String(k) }, { translate: '0px 0px', scale: '1' }], { duration: 1100, easing: 'cubic-bezier(.45,.05,.2,1)', composite: 'add' });
      next.anim = anim;
      const done = () => { if (next.anim === anim) next.anim = undefined; };
      anim.onfinish = done; anim.oncancel = done;
    }
    startTracking();
  };
  const schedule = () => { if (!pending) pending = requestAnimationFrame(run); startTracking(); };

  new MutationObserver(schedule).observe(document.documentElement, { attributes: true, attributeFilter: ['data-scene'] });
  new MutationObserver(schedule).observe(stage, { attributes: true, attributeFilter: ['data-character-section', 'data-character-mode'] });
  let t = 0;
  const resnap = () => { clearTimeout(t); t = window.setTimeout(() => { for (const s of states.values()) s.anim?.cancel(); states.clear(); snapshot(); }, 250); };
  addEventListener('resize', resnap);
  addEventListener('portfolio:layout', () => { if (!pending) resnap(); });   // editor drags: just re-learn positions, don't animate
  setTimeout(snapshot, 800); setTimeout(snapshot, 2500);
}
