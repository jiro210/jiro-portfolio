/** Enter / exit effects for the hero picture, video or 3D canvas (Web Animations API). */
export type FxCfg = { enter: string; exit: string; duration: number; distance: number };
const running = new WeakMap<Element, Animation[]>();
const EASE = 'cubic-bezier(.22,.8,.2,1)';

export function fxFor(section: string): FxCfg | undefined {
  const all = (window as unknown as { __heroFx?: Record<string, FxCfg> }).__heroFx;
  return all?.[section] ?? all?.all;
}

function frames(yBase: string) {
  const off = (x: number, y: number) => `calc(var(--ed-x, 0px) + ${x}px) calc(${yBase} + var(--ed-y, 0px) + ${y}px)`;
  const rest: Keyframe = { opacity: 1, translate: off(0, 0), scale: 'var(--ed-s, 1)', filter: 'blur(0px)' };
  const away = (kind: string, sign: 1 | -1, d: number): Keyframe => {
    const k: Keyframe = { ...rest };
    if (kind === 'fade') k.opacity = 0;
    else if (kind === 'slide-up') { k.opacity = 0; k.translate = off(0, sign * d); }
    else if (kind === 'slide-left') { k.opacity = 0; k.translate = off(sign * -d, 0); }
    else if (kind === 'slide-right') { k.opacity = 0; k.translate = off(sign * d, 0); }
    else if (kind === 'zoom') { k.opacity = 0; k.scale = `calc(var(--ed-s, 1) * ${sign > 0 ? 0.88 : 1.12})`; }
    else if (kind === 'blur') { k.opacity = 0; k.filter = 'blur(16px)'; }
    return k;
  };
  return { rest, away };
}

/** Plays "exit, then enter" on the element that is currently showing the character. */
export function playTransition(el: HTMLElement, fx: FxCfg, opts: { yBase?: string; sign?: 1 | -1 } = {}) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  for (const a of running.get(el) ?? []) a.cancel();
  const { rest, away } = frames(opts.yBase ?? '0px');
  const sign = opts.sign ?? 1;
  const total = Math.max(160, fx.duration);
  const list: Animation[] = [];
  running.set(el, list);
  const enter = () => {
    if (fx.enter === 'none') { out?.cancel(); return; }
    const a = el.animate([away(fx.enter, sign, fx.distance), rest], { duration: total * 0.58, easing: EASE, fill: 'backwards' });
    list.push(a);
    out?.cancel();
  };
  const out = fx.exit === 'none' ? null : el.animate([rest, away(fx.exit, (sign * -1) as 1 | -1, fx.distance)], { duration: total * 0.42, easing: EASE, fill: 'forwards' });
  if (out) { list.push(out); out.onfinish = enter; } else enter();
}
