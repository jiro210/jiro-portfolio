import { normalizeUrl } from '../lib/url';
import { geoOf, isDesktop, defaultFade, defaultFx, placementKey, SECTION_IDS, SECTIONS, type Binding, type Fade, type Fx, type ItemFx, type MediaItem } from '../lib/layout';
import { kindOf } from '../lib/media';
import type { Ctx } from './ctx';
import { codeBox } from './code-box';
import { el } from './dom';
import { button, checkField, dropZone, hint, numField, rangeField, section, selectField } from './fields';

type Tab = '2d' | '3d';
let tab: Tab = '2d';
let mediaSection = '';
const pickedItem: Record<string, number> = {};   // which slot of each page is open in the inspector

const EFFECTS: { value: Fx['enter']; label: string }[] = [
  { value: 'none', label: 'None' }, { value: 'fade', label: 'Fade' }, { value: 'slide-up', label: 'Slide up' }, { value: 'slide-left', label: 'Slide from left' },
  { value: 'slide-right', label: 'Slide from right' }, { value: 'zoom', label: 'Zoom' }, { value: 'blur', label: 'Blur' },
];
export const TRIGGERS: { value: string; label: string }[] = [
  { value: 'idle', label: 'Default (plays when nothing else does)' },
  ...SECTIONS.map((s) => ({ value: `section:${s.id}`, label: `Enter page: ${s.label}` })),
  { value: 'idle-after-10s', label: 'No input for 10 s (e.g. cross arms)' },
  { value: 'active', label: 'Visitor moves again' },
  { value: 'click', label: 'Visitor clicks' },
  { value: 'enter-3d', label: 'Switch to 3D mode' },
  { value: 'animation-end', label: 'An animation finishes' },
];

export function characterPanel(ctx: Ctx): HTMLElement {
  const root = el('div', { class: 'ed-panel' });
  const scene = ctx.scene();
  if (!mediaSection) mediaSection = scene;
  root.append(
    el('div', { class: 'ed-tabs' },
      el('button', { type: 'button', class: tab === '2d' ? 'is-on' : '', text: 'Hero 2D', onClick: () => { tab = '2d'; ctx.rerender(); } }),
      el('button', { type: 'button', class: tab === '3d' ? 'is-on' : '', text: 'Hero 3D', onClick: () => { tab = '3d'; ctx.rerender(); } })),
    el('div', { class: 'ed-actions' }, el('span', { class: 'ed-hint', text: 'Preview on the page:' }), button('2D', () => document.querySelector<HTMLElement>('[data-character-mode-option="2d"]')?.click()), button('3D', () => document.querySelector<HTMLElement>('[data-character-mode-option="3d"]')?.click())),
    placement(ctx),
    section('Character motion',
      checkField('Follows the mouse (sways toward the cursor)', ctx.layout.motion.mouse, (v) => ctx.commit((l) => { l.motion.mouse = v; })),
      checkField('Gentle wave while scrolling (desktop)', ctx.layout.motion.scroll, (v) => ctx.commit((l) => { l.motion.scroll = v; })),
      hint('Off = the character stands still. Dragging the turntable still works.')),
  );
  root.append(tab === '2d' ? hero2d(ctx) : hero3d(ctx));
  return root;
}

function placement(ctx: Ctx) {
  const scene = ctx.scene();
  const key = placementKey();                      // 2D picture and 3D frame are placed independently
  const mode = key === 'character3d' ? '3D' : '2D';
  const c = geoOf(ctx.layout)[key][scene] ?? {};
  const label = SECTIONS.find((s) => s.id === scene)?.label ?? scene;
  const set = (k: 'x' | 'y' | 'scale' | 'rot') => (v: number) => ctx.commit((l) => { (geoOf(l)[key][scene] ??= {})[k] = v; }, { geo: true, coalesce: `char-${k}` });
  const setCrop = (k: 't' | 'r' | 'b' | 'l') => (v: number) => ctx.commit((l) => { const p = (geoOf(l)[key][scene] ??= {}); (p.crop ??= {})[k] = v; }, { geo: true, coalesce: `crop-${k}` });
  const setCam = (k: 'zoom' | 'focus') => (v: number) => ctx.commit((l) => { (geoOf(l).character3d[scene] ??= {})[k] = v; }, { geo: true, coalesce: `cam-${k}` });
  const fade: Fade = { ...defaultFade(), ...(geoOf(ctx.layout).fade[scene] ?? {}) };
  const setFade = (patch: Partial<Fade>) => { ctx.commit((l) => { const f = geoOf(l).fade; f[scene] = { ...defaultFade(), ...(f[scene] ?? {}), ...patch }; }, { coalesce: `fade-${Object.keys(patch)[0]}` }); if ('on' in patch) ctx.rerender(); };
  const crop = (k: 't' | 'r' | 'b' | 'l', name: string) => rangeField(name, c.crop?.[k] ?? 0, setCrop(k), { min: 0, max: 90, step: 1 }, (n) => `${n}%`);
  return el('div', {},
    section(`${mode} position · page “${label}”${isDesktop() ? '' : ' · phone'}`,
      hint(`${isDesktop() ? 'Desktop layout. ' : 'Phone layout — the desktop layout is not affected. '}Drag the box on the ${mode === '3D' ? '3D frame' : 'picture'}, or type values. ${mode === '3D' ? 'The 3D frame is placed independently of the 2D picture. ' : ''}Every page keeps its own placement. Switch 2D/3D with the buttons above to place the other one.`),
      numField('X', c.x ?? 0, set('x'), { unit: 'px' }), numField('Y', c.y ?? 0, set('y'), { unit: 'px' }),
      numField('Scale', c.scale ?? 1, set('scale'), { step: 0.05, min: 0.1, max: 4 }), numField('Rotate', c.rot ?? 0, set('rot'), { unit: '°' }),
      button('Reset position', () => { ctx.commit((l) => { const p = geoOf(l)[key][scene]; if (p) { delete p.x; delete p.y; delete p.scale; delete p.rot; } }, { geo: true }); ctx.rerender(); })),
    section(`${mode} frame crop · page “${label}”`,
      hint('Cuts the frame from each edge (percent of the frame). Everything outside is hidden, so you can trim the model or picture to fit the layout.'),
      crop('t', 'Top'), crop('r', 'Right'), crop('b', 'Bottom'), crop('l', 'Left'),
      button('Reset crop', () => { ctx.commit((l) => { const p = geoOf(l)[key][scene]; if (p) delete p.crop; }, { geo: true }); ctx.rerender(); })),
    mode === '3D' ? section(`3D camera · page “${label}”`,
      hint('How close the camera is to the model on this page (the frame itself stays where you put it). Pages ease smoothly from one zoom to the next while scrolling.'),
      rangeField('Zoom', c.zoom ?? 1, setCam('zoom'), { min: 0.4, max: 3, step: 0.05 }, (n) => `${n.toFixed(2)}×`),
      rangeField('Look at height', c.focus ?? 50, setCam('focus'), { min: 0, max: 100, step: 1 }, (n) => `${n}% of the model (0 = feet, 100 = head top)`),
      button('Reset camera', () => { ctx.commit((l) => { const p = geoOf(l).character3d[scene]; if (p) { delete p.zoom; delete p.focus; } }, { geo: true }); ctx.rerender(); })) : null,
    section(`Fade on scroll · page “${label}”`,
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
  const setEdge = (edge: number) => ctx.commit((l) => { l.hero2d.fx[sec] = { ...defaultFx(), ...(l.hero2d.fx[sec] ?? l.hero2d.fx.all ?? {}), edge }; }, { coalesce: 'edge' });
  // transition of ONE slot: show that slot, then replay its appear/disappear right away
  const setItemFx = (patch: Partial<ItemFx>) => {
    ctx.commit((l) => { const m = l.hero2d.media[sec][idx]; if (m) m.fx = { ...(m.fx ?? {}), ...patch }; }, { coalesce: `ifx-${sec}-${idx}` });
    clearTimeout(previewTimer);
    previewTimer = window.setTimeout(() => ctx.rt.hero.preview({ ...ITEM_FX(ctx.layout.hero2d.media[sec]?.[idx]), ...patch }), 140);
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
  wrap.append(...[
    section('Picture or video slots for this page',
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
    cur ? section(`Transition of slot ${idx + 1}`,
      hint('How THIS picture arrives and leaves — each slot has its own. It plays when the slot appears (scrolling to the page, slideshow or script) and when it is replaced.'),
      selectField('Appear', ifx.enter, EFFECTS, (v) => setItemFx({ enter: v })),
      selectField('Disappear', ifx.exit, EFFECTS, (v) => setItemFx({ exit: v })),
      rangeField('Duration', ifx.duration, (v) => setItemFx({ duration: v }), { min: 200, max: 2400, step: 20 }, (n) => `${n} ms`),
      rangeField('Slide distance', ifx.distance, (v) => setItemFx({ distance: v }), { min: 0, max: 240, step: 4 }, (n) => `${n}px`),
      el('div', { class: 'ed-actions' }, button('▶ Show & preview', () => { showSlot(idx); setTimeout(() => ctx.rt.hero.preview(ITEM_FX(ctx.layout.hero2d.media[sec]?.[idx])), 450); }, 'is-primary'),
        button('Same for all slots of this page', () => { ctx.commit((l) => { const f = ITEM_FX(l.hero2d.media[sec][idx]); l.hero2d.media[sec].forEach((m) => { m.fx = { ...f }; }); }); ctx.status('Applied to every slot of this page'); }))) : null,
    section('Page options',
      rangeField('Soft edge', fx.edge, setEdge, { min: 0, max: 100, step: 1 }, (n) => `${n}%`),
      list.length > 1 ? rangeField('Slideshow', ctx.layout.hero2d.auto[sec] ?? 0, (v) => ctx.commit((l) => { l.hero2d.auto[sec] = v; }, { coalesce: 'auto' }), { min: 0, max: 30, step: 1 }, (n) => (n ? `every ${n} s` : 'off')) : null,
      hint('Soft edge fades the picture border into the dark background. Slideshow changes to the next slot by itself while this page is on screen (0 = off).')),
    codeBox({
      title: 'Code (TypeScript) — switch pictures',
      intro: 'Runs on the public page. Use it to change to the next picture on the same page, on a timer, on scroll or when the visitor is idle.',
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
    }),
  ].filter((n): n is HTMLElement => !!n));
  return wrap;
}
const sectionAnchor = (s: string) => SECTION_IDS[s] ?? 'hero';
function move(ctx: Ctx, sec: string, i: number, d: number) {
  ctx.commit((l) => { const a = l.hero2d.media[sec]; [a[i], a[i + d]] = [a[i + d], a[i]]; });
  ctx.rerender();
}

/* ───────────── 3D ───────────── */
function hero3d(ctx: Ctx) {
  const h = ctx.layout.hero3d;
  const c3 = ctx.rt.char3d;
  const clips = new Set<string>([...(c3?.clips.keys() ?? []), ...h.animations.map((a) => a.name)]);
  const clipOpts = [{ value: '', label: '— none —' }, ...[...clips].map((n) => ({ value: n, label: n }))];
  const stageState = document.querySelector<HTMLElement>('[data-character-stage]')?.dataset.model3d ?? '';

  const bindings = el('div', { class: 'ed-bind' });
  h.bindings.forEach((b, i) => {
    const sel = (opts: { value: string; label: string }[], v: string, set: (v: string) => void) => {
      const s = el('select', { class: 'ed-input' }, ...opts.map((o) => el('option', { value: o.value, text: o.label, selected: o.value === v })));
      s.addEventListener('change', () => set(s.value)); return s;
    };
    bindings.append(el('div', { class: 'ed-bind__row' },
      sel(TRIGGERS, b.trigger, (v) => ctx.commit((l) => { l.hero3d.bindings[i].trigger = v; })),
      sel(clipOpts, b.animation, (v) => ctx.commit((l) => { l.hero3d.bindings[i].animation = v; })),
      sel([{ value: 'repeat', label: 'Loop' }, { value: 'once', label: 'Play once' }, { value: 'pingpong', label: 'Ping-pong' }], b.loop ?? 'repeat', (v) => ctx.commit((l) => { l.hero3d.bindings[i].loop = v as Binding['loop']; })),
      el('button', { type: 'button', class: 'ed-mini', title: 'Remove', text: '✕', onClick: () => { ctx.commit((l) => { l.hero3d.bindings.splice(i, 1); }); ctx.rerender(); } })));
  });

  const anims = el('div', { class: 'ed-media' });
  h.animations.forEach((a, i) => anims.append(el('div', { class: 'ed-media__item is-anim' },
    el('span', { class: 'ed-media__name', text: a.name }),
    el('span', { class: 'ed-media__act' },
      el('button', { type: 'button', title: 'Preview', text: '▶', onClick: () => ctx.rt.char3d?.play(a.name, a.loop) }),
      el('button', { type: 'button', title: 'Remove', text: '✕', onClick: () => { ctx.commit((l) => { l.hero3d.animations.splice(i, 1); }); ctx.rerender(); } })))));

  const importFiles = async (files: File[]) => {
    try {
      const { importModelSet } = await import('./model-upload');
      const set = await importModelSet(files, ctx.upload, ctx.status);
      ctx.commit((l) => { l.hero3d.modelUrl = set.modelUrl; l.hero3d.files = set.files; l.hero3d.parts = set.parts; l.hero3d.materials = {}; });
      ctx.status('Model imported ✓'); ctx.rerender();
    } catch (e) { ctx.status((e as Error).message, true); }
  };
  const folderInput = el('input', { type: 'file', hidden: true, multiple: true });
  folderInput.setAttribute('webkitdirectory', '');
  folderInput.addEventListener('change', () => { const f = [...(folderInput.files ?? [])]; folderInput.value = ''; if (f.length) void importFiles(f); });
  const urlInput = el('input', { type: 'text', class: 'ed-input', placeholder: 'https://…/character.glb  (.gltf / .fbx)', value: /^https?:/i.test(h.modelUrl) && !h.modelUrl.includes('/storage/v1/object/public/media/') ? h.modelUrl : '' });
  const applyUrl = (raw: string) => {
    const u = normalizeUrl(raw);
    if (!u || !/\.(glb|gltf|fbx)(\?|#|$)/i.test(u)) { ctx.status('Paste a direct link ending in .glb, .gltf or .fbx', true); return; }
    ctx.commit((l) => { l.hero3d.modelUrl = u; l.hero3d.files = {}; l.hero3d.parts = {}; l.hero3d.materials = {}; });
    ctx.status('Model link set — loading…'); ctx.rerender();
  };

  return el('div', {},
    section('Character model (GLB · glTF · FBX)',
      h.modelUrl ? el('p', { class: 'ed-hint is-ok', text: `Model: ${h.modelUrl.split('/').pop()} · ${stageState === 'ready' ? 'loaded' : stageState === 'loading' ? 'loading…' : stageState === 'error' ? 'could not load' : 'not loaded'}` }) : hint('No model yet. The 2D picture stays until you import one.'),
      hint('Drop a .glb, or a .gltf together with its .bin and textures, or an .fbx with its textures. You can drop a whole folder or a .zip. Textures are matched by file name. Draco / Meshopt compressed glTF works too. Files over 40 MB are split into parts automatically (the free storage plan allows 50 MB per file) and joined when the page loads — a ~300 MB model works.'),
      dropZone({
        accept: '.glb,.gltf,.fbx,.bin,.zip,image/*,.tga,.tif,.tiff,.dds', multiple: true, deep: true, title: 'Drop the model, its folder or a .zip', sub: 'GLB · glTF + bin + textures · FBX + textures · ZIP',
        onFiles: importFiles,
      }),
      el('div', { class: 'ed-actions' }, button('Choose a folder…', () => folderInput.click())),
      el('div', { class: 'ed-row' }, urlInput, button('Use link', () => applyUrl(urlInput.value))),
      hint('Link: the model can live anywhere that allows cross-site loading (CORS), e.g. Cloudflare R2 or your own server. For .gltf/.fbx the textures must sit beside it. Needed for models larger than your storage limit.'),
      h.modelUrl ? el('div', { class: 'ed-actions' }, button('Open shading & lighting window', () => ctx.openShading(), 'is-primary'), button('Remove model', () => { ctx.commit((l) => { l.hero3d.modelUrl = ''; l.hero3d.files = {}; l.hero3d.parts = {}; }); ctx.rerender(); })) : null),
    section('Look at cursor',
      checkField('Head follows the mouse cursor', h.lookAt.enabled, (v) => ctx.commit((l) => { l.hero3d.lookAt.enabled = v; })),
      rangeField('Strength', h.lookAt.strength, (v) => ctx.commit((l) => { l.hero3d.lookAt.strength = v; }, { coalesce: 'look' }), { min: 0, max: 1.5, step: 0.05 }),
      hint('Turns the head bone toward the visitor’s cursor on top of whatever animation plays. Needs a bone named “Head”. Eyes need their own bones/shape keys.')),
    section('Animations for this page',
      h.animations.length ? anims : hint(clips.size ? `Clips found inside the model: ${[...clips].join(', ')}` : 'Import clips (e.g. Idle, Wave, Cross arms) from separate .glb files, or keep them inside the character .glb.'),
      dropZone({
        accept: '.glb,.gltf,.fbx', multiple: true, title: 'Drop animation .glb / .fbx files', sub: 'Same skeleton/bone names as the character · one clip per file is named after the file',
        onFiles: async (files) => {
          for (const f of files) {
            try { ctx.status(`Uploading ${f.name}…`); const url = await ctx.upload(f, 'animations'); const name = f.name.replace(/\.(glb|gltf|fbx)$/i, '').replace(/[^\w\- ]+/g, '_'); ctx.commit((l) => { l.hero3d.animations.push({ name, url, loop: 'repeat' }); }); }
            catch (e) { ctx.status((e as Error).message, true); return; }
          }
          ctx.status('Animations imported ✓'); ctx.rerender();
        },
      })),
    section('When to play which motion',
      hint('Each row: trigger → animation → loop mode. Examples: “Enter page: About → Wave → Play once”, “No input for 10 s → Cross arms → Loop”.'),
      bindings,
      el('div', { class: 'ed-actions' },
        button('+ Add row', () => { ctx.commit((l) => { l.hero3d.bindings.push({ trigger: 'click', animation: '', loop: 'once' }); }); ctx.rerender(); }),
        button('+ Cross arms after 10 s', () => { ctx.commit((l) => { l.hero3d.bindings.push({ trigger: 'idle-after-10s', animation: '', loop: 'repeat' }); }); ctx.rerender(); }))),
    codeBox({
      title: 'Code (TypeScript) — motion logic',
      intro: 'For rules the table cannot express: chains, conditions, one-shot then back to idle, per-page loops.',
      api: [
        'char.animations()            // names of every available clip',
        "char.play(name, 'repeat' | 'once' | 'pingpong')",
        'char.stop()   char.current   // current clip name',
        "char.on(trigger, fn)         // same triggers as the table + 'animation-end'",
        "char.setLoop(trigger, loop)  // override a table row’s loop",
        'char.lookAt(true | false, strength?)',
      ],
      examples: [
        { label: 'One-shot, then back to Idle', code: "char.on('click', () => char.play('Wave', 'once'));\nchar.on('animation-end', () => char.play('Idle', 'repeat'));" },
        { label: 'Different motion per page', code: "char.on('section:works', () => char.play('Walk', 'repeat'));\nchar.on('section:character', () => char.play('Turn', 'once'));" },
        { label: 'Stop head tracking on Contact', code: "char.on('section:contact', () => char.lookAt(false));\nchar.on('section:hero', () => char.lookAt(true, 0.6));" },
      ],
      ts: h.script.ts, onStatus: ctx.status,
      onApply: (ts, js) => { ctx.commit((l) => { l.hero3d.script = { ts, js }; }); ctx.rt.set(ctx.layout, { script: true }); (ctx.rt as any).runScript3d?.(); },
    }),
  );
}
