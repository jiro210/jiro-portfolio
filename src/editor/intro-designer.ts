import { applyIntroLook } from '../lib/intro-frame';
import type { Ctx } from './ctx';
import { el } from './dom';
import { button, checkField, dropZone, rangeField, selectField, textField } from './fields';

/** Pop-up for the opening screen: the same screen as the visitor sees, on a PC and a phone, side by side. */
export function openIntroDesigner(ctx: Ctx, vi: boolean) {
  document.querySelector('.ed-introwin')?.remove();
  const T = (v: string, e: string) => (vi ? v : e);
  const DEVICES = { pc: { w: 1440, h: 810, shown: 470, label: 'PC 1440×810' }, mobile: { w: 390, h: 844, shown: 180, label: T('Điện thoại 390×844', 'Phone 390×844') } } as const;
  let dev: 'pc' | 'mobile' = 'pc';

  const stages: Record<'pc' | 'mobile', HTMLElement> = { pc: makeStage('pc'), mobile: makeStage('mobile') };
  const wraps = (['pc', 'mobile'] as const).map((k) => {
    const d = DEVICES[k]; const s = d.shown / d.w;
    const holder = el('div', { class: 'ed-intro__holder', style: `width:${d.shown}px;height:${Math.round(d.h * s)}px` }, stages[k]);
    stages[k].style.transform = `scale(${s})`;
    const box = el('button', { type: 'button', class: 'ed-intro__dev', 'data-dev': k, onClick: () => { dev = k; controls(); mark(); } }, el('small', { text: d.label }), holder);
    return box;
  });
  const mark = () => wraps.forEach((w) => w.classList.toggle('is-on', w.dataset.dev === dev));

  function makeStage(k: 'pc' | 'mobile') {
    const d = DEVICES[k];
    const video = el('video', { class: 'intro__video', muted: true, playsinline: true, loop: true, preload: 'auto' });
    video.muted = true;
    const count = el('span', { class: 'intro__count', text: '0' });
    const bar = el('b');
    const st = el('div', { class: 'intro-stage', style: `width:${d.w}px;height:${d.h}px;transform-origin:0 0;flex:none` },
      video,
      el('div', { class: 'intro__mark' }, el('span', { class: 'intro__logo', text: 'JIRO' }), el('span', { class: 'intro__tag', text: 'He hears colors' })),
      el('div', { class: 'intro__meter' }, count, el('i', { class: 'intro__bar' }, bar)));
    // drag the picture to move it
    let from: { x: number; y: number; ox: number; oy: number } | null = null;
    st.addEventListener('pointerdown', (e) => { dev = k; mark(); controls(); const f = ctx.layout.intro[k]; from = { x: e.clientX, y: e.clientY, ox: f.x, oy: f.y }; st.setPointerCapture(e.pointerId); e.preventDefault(); });
    st.addEventListener('pointermove', (e) => {
      if (!from) return; const sc = DEVICES[k].shown / DEVICES[k].w;
      const nx = clampN(from.ox - ((e.clientX - from.x) / sc / d.w) * 100, 0, 100), ny = clampN(from.oy - ((e.clientY - from.y) / sc / d.h) * 100, 0, 100);
      ctx.commit((l) => { l.intro[k].x = Math.round(nx); l.intro[k].y = Math.round(ny); }, { coalesce: `intro-${k}` }); paint(); controls();
    });
    st.addEventListener('pointerup', () => { from = null; });
    return st;
  }
  const clampN = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));

  function paint() {
    const c = ctx.layout.intro;
    for (const k of ['pc', 'mobile'] as const) {
      applyIntroLook(stages[k], c, k === 'mobile');
      const v = stages[k].querySelector('video')!;
      v.classList.toggle('is-on', !!c.loop);
      if (c.loop && v.getAttribute('src') !== c.loop) { v.src = c.loop; void v.play().catch(() => {}); }
      if (!c.loop && v.getAttribute('src')) { v.removeAttribute('src'); v.load(); }
    }
  }

  // demo counter so the loading bar can be judged
  let p = 0;
  const timer = window.setInterval(() => {
    p = (p + 1.4) % 112; const v = Math.min(100, p);
    for (const k of ['pc', 'mobile'] as const) {
      const s = stages[k]; const n = s.querySelector<HTMLElement>('.intro__count')!; const b = s.querySelector<HTMLElement>('.intro__bar b')!;
      n.textContent = String(Math.round(v)); n.style.setProperty('--fill', `${v}%`); b.style.transform = `scaleX(${v / 100})`;
    }
  }, 50);

  const side = el('div', { class: 'ed-intro__side' });
  function controls() {
    const c = ctx.layout.intro; const f = c[dev];
    const up = (fn: () => void, key?: string) => () => { ctx.commit(fn, key ? { coalesce: key } : undefined); paint(); };
    const msg = el('p', { class: 'ed-hint', text: '' });
    side.replaceChildren(
      el('h4', { text: T('Video chờ', 'Loading video') }),
      el('p', { class: 'ed-hint', text: c.loop ? `${T('Đang dùng', 'Current')}: ${decodeURIComponent(c.loop.split('/').pop() ?? c.loop)}` : T('Chưa có video.', 'No video yet.') }),
      dropZone({ accept: 'video/mp4,video/webm', title: T('Tải video chờ (lặp)', 'Upload the loading video'), sub: 'MP4 · WebM · 50 MB',
        onFiles: async ([file]) => { try { msg.textContent = `${T('Đang tải', 'Uploading')} ${file.name}…`; const u = await ctx.upload(file, 'intro', (q) => { msg.textContent = `${T('Đang tải', 'Uploading')} · ${Math.round(q * 100)}%`; }); ctx.commit((l) => { l.intro.loop = u; }); msg.textContent = T('Đã tải. Căn khung rồi bấm Save ở thanh trên.', 'Uploaded. Frame it, then choose Save in the top bar.'); paint(); controls(); } catch (e) { msg.textContent = (e as Error).message; msg.classList.add('is-error'); } } }),
      msg,
      el('h4', { text: `${T('Khung hình', 'Framing')} · ${DEVICES[dev].label}` }),
      el('p', { class: 'ed-hint', text: T('Kéo thẳng trên hình để dời. Mỗi thiết bị có cách căn riêng.', 'Drag the picture to move it. PC and phone are framed separately.') }),
      rangeField(T('Ngang', 'Horizontal'), f.x, (v) => up(() => { c[dev].x = v; }, `ix-${dev}`)(), { min: 0, max: 100, step: 1 }, (n) => `${Math.round(n)}%`),
      rangeField(T('Dọc', 'Vertical'), f.y, (v) => up(() => { c[dev].y = v; }, `iy-${dev}`)(), { min: 0, max: 100, step: 1 }, (n) => `${Math.round(n)}%`),
      rangeField(T('Phóng', 'Zoom'), f.z, (v) => up(() => { c[dev].z = v; }, `iz-${dev}`)(), { min: 1, max: 3, step: 0.05 }, (n) => `×${n.toFixed(2)}`),
      button(T('Đặt lại khung này', 'Reset this frame'), () => { ctx.commit((l) => { l.intro[dev] = { x: 50, y: 50, z: 1 }; }); paint(); controls(); }),
      el('h4', { text: T('Logo', 'Logo') }),
      checkField(T('Hiện logo chữ', 'Show the logo text'), c.logo, (v) => up(() => { c.logo = v; })()),
      textField(T('Chữ logo', 'Logo text'), c.logoText, (v) => up(() => { c.logoText = v.slice(0, 24); }, 'ilt')()),
      selectField(T('Phông', 'Font'), c.font, [{ value: 'serif', label: T('Serif (Instrument Serif)', 'Serif (Instrument Serif)') }, { value: 'sans', label: 'Sans (Inter)' }, { value: 'mono', label: 'Mono' }], (v) => up(() => { c.font = v; })()),
      rangeField(T('Cỡ chữ', 'Size'), c.logoScale, (v) => up(() => { c.logoScale = v; }, 'ils')(), { min: 0.5, max: 1.8, step: 0.05 }, (n) => `×${n.toFixed(2)}`),
      el('h4', { text: T('Thanh loading', 'Loading bar') }),
      selectField(T('Kiểu', 'Style'), c.meter, [{ value: 'both', label: T('Số chạy đầy + thanh', 'Filling number + line') }, { value: 'number', label: T('Chỉ số chạy đầy', 'Filling number only') }, { value: 'line', label: T('Chỉ thanh mảnh', 'Thin line only') }, { value: 'none', label: T('Ẩn', 'Hidden') }], (v) => up(() => { c.meter = v; })()),
      ...(c.loop ? [button(T('Xoá video', 'Remove video'), () => { ctx.commit((l) => { l.intro.loop = ''; }); paint(); controls(); })] : []),
    );
  }

  const close = () => { clearInterval(timer); win.remove(); removeEventListener('keydown', esc); };
  const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
  addEventListener('keydown', esc);
  const win = el('div', { class: 'ed-ui ed-introwin', role: 'dialog', 'aria-label': T('Màn hình mở đầu', 'Opening screen') },
    el('div', { class: 'ed-introwin__box' },
      el('div', { class: 'ed-win__head' }, el('b', { text: T('Màn hình mở đầu', 'Opening screen') }), el('span', { text: T('Xem như khách trên PC và điện thoại', 'Seen as a visitor on PC and phone') }), el('button', { type: 'button', class: 'ed-mini', text: '✕', 'aria-label': 'Close', onClick: close })),
      el('div', { class: 'ed-introwin__main' }, el('div', { class: 'ed-intro__stages' }, ...wraps), side)));
  win.addEventListener('pointerdown', (e) => { if (e.target === win) close(); });
  document.body.append(win);
  paint(); controls(); mark();
}
