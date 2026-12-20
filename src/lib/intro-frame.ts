import type { IntroConfig } from './layout';

/** The one place that turns the opening-screen settings into CSS variables: the real screen and the editor previews share the same CSS. */
export function applyIntroLook(node: HTMLElement, cfg: IntroConfig, mobile: boolean) {
  const f = mobile ? cfg.mobile : cfg.pc;
  node.style.setProperty('--ix', `${f.x}%`);
  node.style.setProperty('--iy', `${f.y}%`);
  node.style.setProperty('--iz', String(f.z));
  node.style.setProperty('--il', String(cfg.logoScale));
  node.dataset.font = cfg.font;
  node.dataset.logo = cfg.logo ? 'on' : 'off';
  node.dataset.meter = cfg.meter;
  const t = node.querySelector('.intro__logo');
  if (t) t.textContent = cfg.logoText;
}
