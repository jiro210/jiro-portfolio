import { normalizeUrl } from '../lib/url';
import { geoOf, isDesktop, defaultFade, defaultFx, SECTION_IDS, SECTIONS, type Fade, type Fx, type ItemFx, type MediaItem, type PortraitRig } from '../lib/layout';
import { kindOf } from '../lib/media';
import type { Ctx } from './ctx';
import { codeBox } from './code-box';
import { SHAPES, shapeIcon } from '../lib/shape-mask';
import { applyKey, createKeyedVideo, hexToRgb, loadBitmap, rgbToHex, type Key } from '../lib/chroma';
import { el } from './dom';
import { liteVideoBox } from './lite-video';
import { button, checkField, colorField, dropZone, group, hint, numField, rangeField, selectField } from './fields';

let mediaSection = '';
const pickedItem: Record<string, number> = {};   // which slot of each page is open in the inspector

const EFFECTS: { value: Fx['enter']; label: string }[] = [
  { value: 'none', label: 'None' }, { value: 'fade', label: 'Fade' }, { value: 'slide-up', label: 'Slide up' }, { value: 'slide-left', label: 'Slide from left' },
  { value: 'slide-right', label: 'Slide from right' }, { value: 'zoom', label: 'Zoom' }, { value: 'blur', label: 'Blur' },
];
export function characterPanel(ctx: Ctx): HTMLElement {
  const root = el('div', { class: 'ed-panel' });
  const scene = ctx.scene();
  if (!mediaSection) mediaSection = scene;
  root.append(
    placement(ctx),
    group('Page scroll', { open: false },
      rangeField('Page change speed', ctx.layout.motion.pageSpeed ?? 1, (v) => ctx.commit((l) => { l.motion.pageSpeed = v; }, { coalesce: 'pspeed' }), { min: 0.5, max: 2.5, step: 0.1 }, (n) => `${n.toFixed(1)}×`),
      hint('How fast the page glides to the next page when visitors scroll (1× = default, higher = faster). On phones a long page now stops at its end; one more swipe moves on.')),
    group('Vtuber motion', { open: false },
      checkField('Breathing + gentle sway (always on)', ctx.layout.motion.breathe, (v) => ctx.commit((l) => { l.motion.breathe = v; }, { geo: true })),
      rangeField('Motion strength', ctx.layout.motion.strength, (v) => ctx.commit((l) => { l.motion.strength = v; }, { geo: true, coalesce: 'vt' }), { min: 0.2, max: 2.5, step: 0.1 }, (n) => `${n.toFixed(1)}×`),
      checkField('Leans slightly toward the mouse (desktop)', ctx.layout.motion.mouse, (v) => ctx.commit((l) => { l.motion.mouse = v; })),
      hint('How to use: 1) pick the page below and import a PNG (transparent background works best) into its slot; 2) drag the box on the picture to place it; 3) turn on breathing / sway, raise “Motion strength” for more movement, and turn on “Leans toward the mouse” so the character follows the cursor.'),
      hint('For a real Vtuber-style rig (head turns, eyes follow the mouse, blinking) open “Hero · layered 2D rig” on the Home page and upload Body / Head / Pupils / Eyelids as transparent PNGs of the same canvas size.')),
    hero2d(ctx),
  );
  if (scene === 'hero') root.append(portraitRigPanel(ctx));
  return root;
}

function placement(ctx: Ctx) {
  const scene = ctx.scene();
  const key = 'character' as const;
  const c = geoOf(ctx.layout)[key][scene] ?? {};
  const label = SECTIONS.find((s) => s.id === scene)?.label ?? scene;
  const set = (k: 'x' | 'y' | 'scale' | 'rot') => (v: number) => ctx.commit((l) => { (geoOf(l)[key][scene] ??= {})[k] = v; }, { geo: true, coalesce: `char-${k}` });
  const setCrop = (k: 't' | 'r' | 'b' | 'l') => (v: number) => ctx.commit((l) => { const p = (geoOf(l)[key][scene] ??= {}); (p.crop ??= {})[k] = v; }, { geo: true, coalesce: `crop-${k}` });
  const fade: Fade = { ...defaultFade(), ...(geoOf(ctx.layout).fade[scene] ?? {}) };
  const setFade = (patch: Partial<Fade>) => { ctx.commit((l) => { const f = geoOf(l).fade; f[scene] = { ...defaultFade(), ...(f[scene] ?? {}), ...patch }; }, { coalesce: `fade-${Object.keys(patch)[0]}` }); if ('on' in patch) ctx.rerender(); };
  const crop = (k: 't' | 'r' | 'b' | 'l', name: string) => rangeField(name, c.crop?.[k] ?? 0, setCrop(k), { min: 0, max: 90, step: 1 }, (n) => `${n}%`);
  return el('div', {},
    group(`Position · page “${label}”${isDesktop() ? '' : ' · phone'}`, { open: true },
      hint(`${isDesktop() ? 'Desktop layout. ' : 'Phone layout — the desktop layout is not affected. '}Drag the box on the picture, or type values. Every page keeps its own placement.`),
      numField('X', c.x ?? 0, set('x'), { unit: 'px' }), numField('Y', c.y ?? 0, set('y'), { unit: 'px' }),
      numField('Scale', c.scale ?? 1, set('scale'), { step: 0.05, min: 0.1, max: 4 }), numField('Rotate', c.rot ?? 0, set('rot'), { unit: '°' }),
      button('Reset position', () => { ctx.commit((l) => { const p = geoOf(l)[key][scene]; if (p) { delete p.x; delete p.y; delete p.scale; delete p.rot; } }, { geo: true }); ctx.rerender(); })),
    group(`Frame crop · page “${label}”`, {},
      hint('Cuts the frame from each edge (percent of the frame). Everything outside is hidden, so you can trim the model or picture to fit the layout.'),
      crop('t', 'Top'), crop('r', 'Right'), crop('b', 'Bottom'), crop('l', 'Left'),
      button('Reset crop', () => { ctx.commit((l) => { const p = geoOf(l)[key][scene]; if (p) delete p.crop; }, { geo: true }); ctx.rerender(); })),
    group(`Fade on scroll · page “${label}”`, {},
      hint('The character slowly disappears while this page scrolls away. Percentages are how far the page has been scrolled. Scroll the page to preview.'),
      checkField('Fade the character out while scrolling', fade.on, (v) => setFade({ on: v })),
      fade.on ? el('div', {},
        rangeField('Starts fading at', fade.from, (v) => setFade({ from: Math.min(v, fade.to - 1) }), { min: 0, max: 99, step: 1 }, (n) => `${n}%`),
        rangeField('Fully faded at', fade.to, (v) => setFade({ to: Math.max(v, fade.from + 1) }), { min: 1, max: 100, step: 1 }, (n) => `${n}%`),
        rangeField('Stays at least', fade.min, (v) => setFade({ min: v }), { min: 0, max: 100, step: 1 }, (n) => `${n}% visible`),
        selectField('Speed curve', fade.ease, [{ value: 'smooth', label: 'Smooth (slow – fast – slow)' }, { value: 'linear', label: 'Even' }, { value: 'late', label: 'Late (starts slow, then drops)' }], (v) => setFade({ ease: v as Fade['ease'] })),
        hint('Fast fade = a short gap between “starts” and “fully faded”; slow fade = a long gap.')) : null));
}

/* ───────────── 2D ───────────── */
const ITEM_FX = (m?: MediaItem): ItemFx => ({ enter: 'none', exit: 'none', duration: 820, distance: 72, ...(m?.fx ?? {}) });
function hero2d(ctx: Ctx) {
  const wrap = el('div');
  const sec = mediaSection;
  const list = ctx.layout.hero2d.media[sec] ?? [];
  const idx = Math.min(pickedItem[sec] ?? 0, Math.max(0, list.length - 1));
  const fx: Fx = { ...defaultFx(), ...(ctx.layout.hero2d.fx[sec] ?? ctx.layout.hero2d.fx.all ?? {}) };
  let previewTimer = 0;
  const showSlot = (i: number) => { document.getElementById(sectionAnchor(sec))?.scrollIntoView({ behavior: 'smooth' }); ctx.rt.hero.api.setMedia(i); };
  const setShape = (shape: string) => ctx.commit((l) => { l.hero2d.fx[sec] = { ...defaultFx(), ...(l.hero2d.fx[sec] ?? l.hero2d.fx.all ?? {}), shape }; }, { coalesce: 'shape' });
  const setEdge = (edge: number) => ctx.commit((l) => { l.hero2d.fx[sec] = { ...defaultFx(), ...(l.hero2d.fx[sec] ?? l.hero2d.fx.all ?? {}), edge }; }, { coalesce: 'edge' });
  // transition of ONE slot: after every change, show that slot and replay the effect straight away
  const setItemFx = (patch: Partial<ItemFx>, mode: 'enter' | 'exit') => {
    ctx.commit((l) => { const m = l.hero2d.media[sec][idx]; if (m) m.fx = { ...(m.fx ?? {}), ...patch }; }, { coalesce: `ifx-${sec}-${idx}` });
    const away = ctx.scene() !== sec;
    if (away) document.getElementById(sectionAnchor(sec))?.scrollIntoView({ behavior: 'smooth' });
    ctx.rt.hero.show(sec, idx);
    clearTimeout(previewTimer);
    previewTimer = window.setTimeout(() => ctx.rt.hero.preview(ITEM_FX(ctx.layout.hero2d.media[sec]?.[idx]), mode, sec), away ? 750 : 200);
  };

  const items = el('div', { class: 'ed-media' });
  list.forEach((m, i) => {
    const thumb = m.type === 'video' ? el('video', { src: m.url, muted: true, preload: 'metadata' }) : el('img', { src: m.url, alt: '' });
    const fxName = m.fx?.enter && m.fx.enter !== 'none' ? `in: ${m.fx.enter}` : '';
    items.append(el('div', { class: `ed-media__item${i === idx ? ' is-picked' : ''}`, style: i === idx ? 'outline:1px solid rgb(185 165 255 / 80%);' : '' }, thumb,
      el('span', { class: 'ed-media__name', text: `${i + 1}. ${m.label || m.url.split('/').pop() || ''}${fxName ? ` · ${fxName}` : ''}`, onClick: () => { pickedItem[sec] = i; ctx.rerender(); }, style: 'cursor:pointer' }),
      el('span', { class: 'ed-media__act' },
        el('button', { type: 'button', title: 'Select slot (edit its transition)', text: '✎', onClick: () => { pickedItem[sec] = i; ctx.rerender(); } }),
        el('button', { type: 'button', title: 'Show on page', text: '👁', onClick: () => showSlot(i) }),
        el('button', { type: 'button', title: 'Move up', text: '↑', disabled: i === 0, onClick: () => move(ctx, sec, i, -1) }),
        el('button', { type: 'button', title: 'Move down', text: '↓', disabled: i === list.length - 1, onClick: () => move(ctx, sec, i, 1) }),
        el('button', { type: 'button', title: 'Remove', text: '✕', onClick: () => { ctx.commit((l) => { l.hero2d.media[sec].splice(i, 1); }); ctx.rerender(); } }))));
  });

  const cur = list[idx];
  const ifx = ITEM_FX(cur);
  wrap.append(...([
    group('Picture / video slots', { open: true },
      selectField('Page', sec, SECTIONS.map((s) => ({ value: s.id, label: s.label })), (v) => { mediaSection = v; ctx.rerender(); }),
      list.length ? items : hint('No slot yet — this page shows no 2D picture. Import one below.'),
      dropZone({
        accept: 'image/*,video/mp4,video/webm', multiple: true, title: 'Drop images or videos into a new slot', sub: 'PNG · JPG · WEBP (transparent PNG works best) · MP4/WEBM ≤ 50 MB',
        onFiles: async (files) => {
          for (const f of files) {
            try {
              ctx.status(`Uploading ${f.name}…`);
              const url = await ctx.upload(f, 'hero');
              const item: MediaItem = { url, type: f.type.startsWith('video') || kindOf(url) === 'video' ? 'video' : 'image', label: f.name };
              ctx.commit((l) => { (l.hero2d.media[sec] ??= []).push(item); });
              pickedItem[sec] = (ctx.layout.hero2d.media[sec]?.length ?? 1) - 1;
            } catch (e) { ctx.status((e as Error).message, true); return; }
          }
          ctx.status('Imported ✓'); ctx.rerender();
        },
      }),
      hint('The first slot is shown first. With several slots, pick one with 👁, set a slideshow below, or switch them with the code box.')),
    cur ? removeBackground(ctx, sec, idx) : null,
    cur && cur.type === 'video' && !cur.key ? group('Video quality (HD / Full HD copies)', {}, liteVideoBox(ctx, { url: cur.url, folder: 'hero', get: () => cur.lite, set: (lite) => ctx.commit((l) => { const m = l.hero2d.media[sec][idx]; if (lite) m.lite = lite; else delete m.lite; }) })) : null,
    group('Transition', { open: true },
      cur ? el('div', {},
        hint(`Slot ${idx + 1}: how this picture arrives and leaves. Choose an effect and it plays right away on the page.`),
        selectField('Appear', ifx.enter, EFFECTS, (v) => setItemFx({ enter: v }, 'enter')),
        selectField('Disappear', ifx.exit, EFFECTS, (v) => setItemFx({ exit: v }, 'exit')),
        rangeField('Duration', ifx.duration, (v) => setItemFx({ duration: v }, 'exit'), { min: 200, max: 2400, step: 20 }, (n) => `${n} ms`),
        rangeField('Slide distance', ifx.distance, (v) => setItemFx({ distance: v }, 'exit'), { min: 0, max: 240, step: 4 }, (n) => `${n}px`),
        el('div', { class: 'ed-actions' }, button('Same for all slots of this page', () => { ctx.commit((l) => { const f = ITEM_FX(l.hero2d.media[sec][idx]); l.hero2d.media[sec].forEach((m) => { m.fx = { ...f }; }); }); ctx.status('Applied to every slot of this page'); }))) : hint('Import a picture or video first, then its transition can be set here.'),
      codeBox({
        bare: true,
        title: 'Custom transition (TypeScript code)',
        intro: 'Runs on the public page. Use it to switch to the next picture on a timer, on scroll or when the visitor is idle — each switch uses the transition above.',
        api: [
          'hero.section            // current page: hero | works | services | character | contact',
          'hero.scroll             // 0 → 1 page progress',
          'hero.idle               // true after 10 s without input',
          'hero.media(section?)    // list of { url, type, label }',
          'hero.setMedia(i | url)  // show an item of the current page',
          'hero.next()  hero.prev()',
          "hero.on('section' | 'idle' | 'active' | 'scroll' | 'mouse' | 'click' | 'tick', fn)",
          'hero.after(ms, fn)  hero.every(ms, fn)',
        ],
        examples: [
          { label: 'Next picture every 6 seconds', code: '// cycle the pictures of the current page\nhero.every(6000, () => hero.next());' },
          { label: 'Next picture when entering Works', code: "hero.on('section', (s: string) => {\n  if (s === 'works') hero.next();\n});" },
          { label: 'Swap picture while idle', code: "hero.on('idle', () => hero.setMedia(1));\nhero.on('active', () => hero.setMedia(0));" },
          { label: 'Swap picture past half the page', code: "hero.on('scroll', (p: number) => hero.setMedia(p > 0.5 ? 1 : 0));" },
        ],
        ts: ctx.layout.hero2d.script.ts, onStatus: ctx.status,
        onApply: (ts, js) => { ctx.commit((l) => { l.hero2d.script = { ts, js }; }); ctx.rt.set(ctx.layout, { script: true }); },
      })),
    group('Page options', {},
      el('div', { class: 'ed-shapes', role: 'radiogroup', 'aria-label': 'Edge shape' }, ...SHAPES.map((sh) => {
        const b = el('button', { type: 'button', class: 'ed-shape' + ((fx.shape ?? 'classic') === sh.id ? ' is-on' : ''), title: sh.label, role: 'radio', 'aria-checked': (fx.shape ?? 'classic') === sh.id ? 'true' : 'false', onClick: () => { setShape(sh.id); ctx.rerender(); } });
        b.innerHTML = shapeIcon(sh.id); b.append(el('span', { text: sh.label })); return b;
      })),
      rangeField('Soft edge', fx.edge, setEdge, { min: 0, max: 100, step: 1 }, (n) => `${n}%`),
      list.length > 1 ? rangeField('Slideshow', ctx.layout.hero2d.auto[sec] ?? 0, (v) => ctx.commit((l) => { l.hero2d.auto[sec] = v; }, { coalesce: 'auto' }), { min: 0, max: 30, step: 1 }, (n) => (n ? `every ${n} s` : 'off')) : null,
      hint('The shape and the soft edge follow the picture’s own proportions, so a wide video and a tall portrait both get a correct edge. Soft edge fades the picture border into the dark background (0 = hard edge). Slideshow changes to the next slot by itself while this page is on screen (0 = off).')),
  ] as (HTMLElement | null)[]).filter((n): n is HTMLElement => !!n));
  return wrap;
}
const sectionAnchor = (s: string) => SECTION_IDS[s] ?? 'hero';
function move(ctx: Ctx, sec: string, i: number, d: number) {
  ctx.commit((l) => { const a = l.hero2d.media[sec]; [a[i], a[i + d]] = [a[i + d], a[i]]; });
  ctx.rerender();
}

/** Full-canvas transparent layers keep the same registration and pivot. */
function portraitRigPanel(ctx: Ctx) {
  const layers: [Exclude<keyof PortraitRig, 'neck'>, string][] = [
    ['body', 'Body'], ['head', 'Head'], ['eyes', 'Pupils (optional)'], ['blink', 'Closed eyelids (optional)'],
  ];
  const rig = ctx.layout.hero2d.rig;
  return group('Hero · layered 2D rig', {},
    hint('Use transparent PNG or WebP layers with identical canvas size and alignment. Body and head are required. If these files are unavailable, the regular 2D illustration is shown.'),
    ...layers.map(([key, title]) => el('div', { class: 'ed-rig-layer' },
      dropZone({
        accept: 'image/png,image/webp', title: rig[key] ? title + ' · Replace' : title + ' · Upload', sub: 'Transparent PNG or WebP',
        onFiles: async ([file]) => {
          if (!file || !/.(png|webp)$/i.test(file.name)) return ctx.status('Choose a PNG or WebP file.', true);
          try {
            ctx.status('Uploading ' + file.name + '…');
            const url = await ctx.upload(file, 'hero-rig');
            ctx.commit((layout) => { layout.hero2d.rig[key] = url; });
            ctx.status('Layer added. Save to publish.');
            ctx.rerender();
          } catch (error) { ctx.status((error as Error).message, true); }
        },
      }),
      rig[key] ? button('Remove ' + title.toLowerCase(), () => {
        ctx.commit((layout) => { layout.hero2d.rig[key] = ''; }); ctx.rerender();
      }) : null,
    )),
    rangeField('Neck pivot', rig.neck, (neck) => ctx.commit((layout) => { layout.hero2d.rig.neck = neck; }, { coalesce: 'hero-neck' }),
      { min: 10, max: 90, step: 1 }, (n) => n + '%'));
}


/* ───────────── eyedropper + background removal ───────────── */
const keyMemory: Record<string, Key> = {};
function removeBackground(ctx: Ctx, sec: string, idx: number) {
  const item = ctx.layout.hero2d.media[sec][idx];
  const id = `${sec}:${idx}:${item.url}`;
  const key: Key = keyMemory[id] ??= { ...(item.key ?? { color: '#ffffff', tol: 30, soft: 20 }) };
  const isVideo = item.type === 'video';
  const stage = el('div', { class: 'ed-key__stage' });
  const msg = el('p', { class: 'ed-hint' });
  let redraw = () => {}; let sample: (u: number, v: number) => [number, number, number] | null = () => null;
  const colorRow = colorField('Background colour', key.color, (v) => { key.color = v; redraw(); });
  const setColor = (hex: string) => { key.color = hex; (colorRow.querySelector('input') as HTMLInputElement).value = hex; redraw(); };

  if (isVideo) {
    const v = createKeyedVideo(item.url, key, true);
    v.className = 'ed-key__media'; stage.append(v);
    redraw = () => v.setKey(key); sample = (u, w) => v.sample(u, w);
  } else {
    const canvas = el('canvas', { class: 'ed-key__media' }); stage.append(canvas);
    let bmp: ImageBitmap | null = null;
    const tmp = document.createElement('canvas');
    redraw = () => {
      if (!bmp) return;
      const sc = Math.min(1, 640 / Math.max(bmp.width, bmp.height));
      canvas.width = Math.round(bmp.width * sc); canvas.height = Math.round(bmp.height * sc);
      const c = canvas.getContext('2d', { willReadFrequently: true })!;
      c.drawImage(bmp, 0, 0, canvas.width, canvas.height);
      const d = c.getImageData(0, 0, canvas.width, canvas.height); applyKey(d.data, key); c.putImageData(d, 0, 0);
    };
    sample = (u, w) => {
      if (!bmp) return null;
      tmp.width = tmp.height = 1; const c = tmp.getContext('2d', { willReadFrequently: true })!;
      c.drawImage(bmp, Math.min(bmp.width - 1, Math.floor(u * bmp.width)), Math.min(bmp.height - 1, Math.floor(w * bmp.height)), 1, 1, 0, 0, 1, 1);
      const d = c.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2]];
    };
    loadBitmap(item.url).then((b) => {
      bmp = b;
      if (!item.key) { const p = sample(0.01, 0.01); if (p) { key.color = rgbToHex(...p); (colorRow.querySelector('input') as HTMLInputElement).value = key.color; } }   // start from the top-left corner colour
      redraw();
    }, (e) => { msg.textContent = `✗ ${(e as Error).message}. The storage must allow cross-origin reads.`; msg.className = 'ed-hint is-error'; });
  }
  // click on the preview = eyedropper
  stage.addEventListener('click', (e) => {
    const m = stage.firstElementChild as HTMLElement; const r = m.getBoundingClientRect();
    const rgb = sample((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
    if (rgb) setColor(rgbToHex(...rgb));
  });

  const exportPng = async () => {
    try {
      msg.className = 'ed-hint'; msg.textContent = 'Working…';
      const b = await loadBitmap(item.url);
      const sc = Math.min(1, 4096 / Math.max(b.width, b.height));
      const c = document.createElement('canvas'); c.width = Math.round(b.width * sc); c.height = Math.round(b.height * sc);
      const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(b, 0, 0, c.width, c.height);
      const d = g.getImageData(0, 0, c.width, c.height); applyKey(d.data, key); g.putImageData(d, 0, 0);
      const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/png'));
      if (!blob) throw new Error('Could not create the PNG');
      const base = (item.label || item.url.split('/').pop() || 'picture').replace(/\.[a-z0-9]+$/i, '');
      ctx.status('Uploading the transparent PNG…');
      const url = await ctx.upload(new File([blob], `${base}-transparent.png`, { type: 'image/png' }), 'hero');
      ctx.commit((l) => { l.hero2d.media[sec].splice(idx + 1, 0, { url, type: 'image', label: `${base} (transparent)` }); });
      pickedItem[sec] = idx + 1; ctx.status('Transparent PNG added as a new slot ✓'); ctx.rerender();
    } catch (e) { msg.textContent = `✗ ${(e as Error).message}`; msg.className = 'ed-hint is-error'; ctx.status((e as Error).message, true); }
  };

  const eyeDropper = (window as any).EyeDropper;
  return group('Remove background (eyedropper)', {},
    hint(isVideo ? 'Click the colour of the background on the preview (or use the eyedropper), then adjust. The video is cut out live on the page; your original file is not changed.' : 'Click the colour of the background on the preview (or use the eyedropper), then adjust. “Create transparent PNG” saves a new picture in the next slot; the original stays.'),
    stage,
    el('div', { class: 'ed-actions' }, eyeDropper ? button('💧 Eyedropper (anywhere on screen)', async () => { try { const r = await new eyeDropper().open(); setColor(r.sRGBHex); } catch { /* cancelled */ } }) : null),
    colorRow,
    rangeField('Tolerance', key.tol, (v) => { key.tol = v; redraw(); }, { min: 0, max: 100, step: 1 }, (n) => `${n}%`),
    rangeField('Edge softness', key.soft, (v) => { key.soft = v; redraw(); }, { min: 0, max: 100, step: 1 }, (n) => `${n}%`),
    isVideo
      ? el('div', { class: 'ed-actions' },
        button('Apply to this video', () => { ctx.commit((l) => { l.hero2d.media[sec][idx].key = { ...key }; }); ctx.status('Background removed on the page. Save to publish.'); }, 'is-primary'),
        item.key ? button('Remove the effect', () => { ctx.commit((l) => { delete l.hero2d.media[sec][idx].key; }); delete keyMemory[id]; ctx.rerender(); }) : null)
      : el('div', { class: 'ed-actions' }, button('Create transparent PNG', exportPng, 'is-primary')),
    msg);
}
