/** Floating "Shading & lighting" window: a Three.js viewer plus per-material, lighting and render-mode controls. */
import { defaultLighting, type Lighting, type MatOverride } from '../lib/layout';
import { Character3D, RENDER_MODES, TEXTURE_SLOTS, type MatInfo, type RenderMode } from '../scripts/character-3d';
import type { Ctx } from './ctx';
import { el } from './dom';
import { button, checkField, colorField, hint, rangeField, selectField } from './fields';

let win: HTMLElement | null = null;
let viewer: Character3D | null = null;

export function closeShading() { viewer?.dispose(); viewer = null; win?.remove(); win = null; document.documentElement.classList.remove('ed-modal'); }

export async function openShading(ctx: Ctx) {
  if (win) return;
  const url = ctx.layout.hero3d.modelUrl;
  if (!url) return;
  let tab: 'materials' | 'parts' | 'lighting' | 'render' | 'motion' = 'materials';
  let partFilter = '';
  let selected = '';
  let infos: MatInfo[] = [];
  const canvas = el('canvas', { class: 'ed-win__canvas' });
  const body = el('div', { class: 'ed-win__side' });
  const note = el('div', { class: 'ed-win__note', text: 'Loading model…' });
  const header = el('div', { class: 'ed-win__head' }, el('b', { text: 'Shading & lighting' }), el('span', { text: 'drag to orbit · wheel to zoom' }), el('button', { type: 'button', class: 'ed-mini', text: '✕', 'aria-label': 'Close', onClick: closeShading }));
  win = el('div', { class: 'ed-ui ed-win', role: 'dialog', 'aria-label': 'Shading and lighting' }, header, el('div', { class: 'ed-win__main' }, el('div', { class: 'ed-win__view' }, canvas, note), body));
  document.body.append(win);

  // Everything done inside this window (orbit, zoom, typing) stays inside it: nothing reaches the page behind
  const isolate = (w: HTMLElement) => {
    for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'mousedown', 'mousemove', 'mouseup', 'touchstart', 'touchmove', 'touchend', 'contextmenu', 'dblclick'] as const)
      w.addEventListener(t, (e) => e.stopPropagation());
    // typing / arrow keys stay here too, except shortcuts with Ctrl/Cmd (undo / redo)
    for (const t of ['keydown', 'keyup'] as const) w.addEventListener(t, (e) => { if (!e.ctrlKey && !e.metaKey) e.stopPropagation(); });
    w.addEventListener('wheel', (e) => { e.stopPropagation(); if (!(e.target as HTMLElement).closest('.ed-win__side')) e.preventDefault(); }, { passive: false });
  };
  isolate(win);
  document.documentElement.classList.add('ed-modal');

  // drag the window by its header
  header.addEventListener('pointerdown', (e) => {
    if ((e.target as HTMLElement).closest('button')) return;
    const r = win!.getBoundingClientRect(); const ox = e.clientX - r.left, oy = e.clientY - r.top;
    header.setPointerCapture(e.pointerId);
    const move = (m: PointerEvent) => { win!.style.left = `${Math.max(0, m.clientX - ox)}px`; win!.style.top = `${Math.max(0, m.clientY - oy)}px`; win!.style.right = 'auto'; win!.style.bottom = 'auto'; };
    const up = () => { header.removeEventListener('pointermove', move); header.removeEventListener('pointerup', up); };
    header.addEventListener('pointermove', move); header.addEventListener('pointerup', up);
  });

  const h3 = () => ctx.layout.hero3d;
  const edit = (fn: (l: ReturnType<typeof h3>) => void, key?: string) => { ctx.commit((l) => fn(l.hero3d), { coalesce: key }); sync(); };
  let v!: Character3D;
  function sync() { v.setLighting(h3().lighting); v.look.enabled = false; void v.applyMaterials(h3().materials, h3().doubleSided); v.setHidden(h3().hidden); v.setRender(h3().render as RenderMode); }

  try { viewer = new Character3D(canvas, { orbit: true }); } catch { note.textContent = 'WebGL is not available in this browser.'; render(); return; }
  v = viewer;
  try {
    const mb = (n: number) => `${Math.round(n / 1048576)} MB`;
    const info = await v.load(url, { files: ctx.layout.hero3d.files, parts: ctx.layout.hero3d.parts, onProgress: (l, t) => { note.textContent = t ? `Loading model… ${Math.round((l / t) * 100)}%` : `Loading model… ${mb(l)}`; } });
    await Promise.all(ctx.layout.hero3d.animations.map((a) => v.loadAnimation(a)));
    infos = v.listMaterials(); selected = infos[0]?.name ?? '';
    note.textContent = info.hasHead ? '' : 'No “Head” bone found — cursor follow will not work on this model.';
    v.start(); sync();
  } catch (e) { note.textContent = `Could not load the model: ${(e as Error).message}`; }
  render();

  function render() {
    body.replaceChildren(
      el('div', { class: 'ed-tabs' }, ...(['materials', 'parts', 'lighting', 'render', 'motion'] as const).map((t) => el('button', { type: 'button', class: tab === t ? 'is-on' : '', text: { materials: 'Materials', parts: 'Parts', lighting: 'Lighting', render: 'Render', motion: 'Motion' }[t], onClick: () => { tab = t; render(); } }))),
      tab === 'materials' ? materials() : tab === 'parts' ? partsTab() : tab === 'lighting' ? lighting() : tab === 'render' ? renderTab() : motion());
  }

  function materials() {
    const wrap = el('div');
    if (!infos.length) return el('div', {}, hint('No standard PBR materials found in this model.'));
    const list = el('div', { class: 'ed-matlist' }, ...infos.map((m) => el('button', { type: 'button', class: m.name === selected ? 'is-on' : '', onClick: () => { selected = m.name; render(); } }, el('i', { style: `background:${(h3().materials[m.name]?.color ?? m.color)}` }), el('span', { text: m.name }))));
    const m = infos.find((x) => x.name === selected)!;
    const o: MatOverride = h3().materials[m.name] ?? {};
    const set = (patch: Partial<MatOverride>) => edit((h) => { h.materials[m.name] = { ...(h.materials[m.name] ?? {}), ...patch }; }, `m-${m.name}`);
    const slots = TEXTURE_SLOTS.map(({ slot, label }) => {
      const custom = o.textures?.[slot];
      const original = m.textures[slot];
      return el('div', { class: 'ed-slot' },
        el('span', { class: 'ed-slot__name', text: label }),
        el('span', { class: 'ed-slot__file', text: custom === '' ? 'removed' : custom ? custom.split('/').pop()! : original ? `in model (${original})` : 'empty' }),
        el('label', { class: 'ed-mini' }, 'Import', el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', hidden: true, onChange: async (e: Event) => {
          const f = (e.target as HTMLInputElement).files?.[0]; if (!f) return;
          try { ctx.status(`Uploading ${f.name}…`); const u = await ctx.upload(f, 'textures'); edit((h) => { const cur = h.materials[m.name] ?? {}; h.materials[m.name] = { ...cur, textures: { ...(cur.textures ?? {}), [slot]: u } }; }); ctx.status('Texture applied ✓'); render(); } catch (err) { ctx.status((err as Error).message, true); }
        } })),
        el('button', { type: 'button', class: 'ed-mini', title: 'Remove this texture', text: '✕', onClick: () => { edit((h) => { const cur = h.materials[m.name] ?? {}; h.materials[m.name] = { ...cur, textures: { ...(cur.textures ?? {}), [slot]: '' } }; }); render(); } }));
    });
    wrap.append(list, el('p', { class: 'ed-hint', text: `Used by mesh: ${m.mesh.join(', ') || '—'}` }),
      colorField('Base colour', o.color ?? m.color, (v) => set({ color: v })),
      rangeField('Roughness', o.roughness ?? m.roughness, (v) => set({ roughness: v }), { min: 0, max: 1, step: 0.01 }),
      rangeField('Metalness', o.metalness ?? m.metalness, (v) => set({ metalness: v }), { min: 0, max: 1, step: 0.01 }),
      colorField('Emissive', o.emissive ?? m.emissive, (v) => set({ emissive: v })),
      rangeField('Emissive power', o.emissiveIntensity ?? m.emissiveIntensity, (v) => set({ emissiveIntensity: v }), { min: 0, max: 5, step: 0.05 }),
      rangeField('Opacity', o.opacity ?? m.opacity, (v) => set({ opacity: v }), { min: 0, max: 1, step: 0.01 }),
      checkField('Show both sides (fixes parts that vanish from behind)', (o.side ?? 'front') === 'double' || h3().doubleSided, (v) => set({ side: v ? 'double' : 'front' })),
      selectField('Transparency', o.alpha ?? 'auto', [{ value: 'auto', label: 'As in the model' }, { value: 'opaque', label: 'Solid (ignore transparency)' }, { value: 'cutout', label: 'Cut-out (hard edge — hair, leaves, lashes)' }, { value: 'blend', label: 'Soft blend (glass, veils)' }], (v) => set({ alpha: v as MatOverride['alpha'] })),
      el('h4', { class: 'ed-sub', text: 'Textures' }), ...slots,
      el('div', { class: 'ed-actions' }, button('Reset this material', () => { ctx.commit((l) => { delete l.hero3d.materials[m.name]; }); void reload(); }, '')));
    return wrap;
  }
  async function reload() { await v.load(url, { files: h3().files, parts: h3().parts }); await Promise.all(h3().animations.map((a) => v.loadAnimation(a))); infos = v.listMaterials(); sync(); ctx.rt.forceReload(); render(); }

  function partsTab() {
    const hidden = new Set(h3().hidden);
    const all = v.parts;
    if (!all.length) return hint('No separate parts found in this model.');
    const q = partFilter.trim().toLowerCase();
    const shown = all.filter((p) => !q || p.label.toLowerCase().includes(q) || p.key.toLowerCase().includes(q));
    const setHidden = (keys: string[]) => { edit((h) => { h.hidden = keys; }, 'parts'); };
    const rows = el('div', { class: 'ed-parts' }, ...shown.map((p) => {
      const off = hidden.has(p.key);
      return el('label', { class: `ed-part${off ? ' is-off' : ''}`, title: p.key },
        el('input', { type: 'checkbox', checked: !off, onChange: (e: Event) => { const next = new Set(h3().hidden); (e.target as HTMLInputElement).checked ? next.delete(p.key) : next.add(p.key); setHidden([...next]); render(); } }),
        el('span', { text: p.label }));
    }));
    const search = el('input', { type: 'search', class: 'ed-input', placeholder: `Filter ${all.length} parts…`, value: partFilter });
    search.addEventListener('input', () => { partFilter = search.value; const pos = search.selectionStart; render(); const again = body.querySelector<HTMLInputElement>('input[type=search]'); again?.focus(); again?.setSelectionRange(pos, pos); });
    return el('div', {},
      hint('Untick a part to hide it — on the website too. The model re-fits to what stays visible, so you can remove a floor, backdrop or prop. Parts are listed as folder / name · material.'),
      search,
      el('div', { class: 'ed-actions' },
        button('Show all', () => { setHidden([]); render(); }),
        button(q ? 'Hide listed' : 'Hide all', () => { const next = new Set(h3().hidden); shown.forEach((p) => next.add(p.key)); setHidden([...next]); render(); }),
        button(q ? 'Show listed' : 'Show all again', () => { const next = new Set(h3().hidden); shown.forEach((p) => next.delete(p.key)); setHidden([...next]); render(); })),
      el('p', { class: 'ed-hint', text: `${all.length - hidden.size} of ${all.length} parts visible` }),
      rows);
  }

  function lighting() {
    const L = h3().lighting;
    const set = (k: keyof Lighting) => (val: any) => edit((h) => { (h.lighting as any)[k] = val; }, `l-${k}`);
    const color = (k: 'keyColor' | 'rimColor', label: string) => colorField(label, L[k], set(k) as any);
    return el('div', {},
      hint('The same lights are used on the public page. “Key” is the main light, “Rim” outlines the silhouette (use the purple accent), “Fill” softens shadows.'),
      rangeField('Exposure', L.exposure, set('exposure'), { min: 0.2, max: 2.5, step: 0.01 }),
      selectField('Tone mapping', L.toneMapping, [{ value: 'aces', label: 'ACES (cinematic)' }, { value: 'neutral', label: 'Neutral (true colour)' }, { value: 'none', label: 'None' }], set('toneMapping')),
      rangeField('Key light', L.keyIntensity, set('keyIntensity'), { min: 0, max: 6, step: 0.05 }), color('keyColor', 'Key colour'),
      rangeField('Key angle', L.keyAngle, set('keyAngle'), { min: -180, max: 180, step: 1 }, (n) => `${n}°`),
      rangeField('Rim light', L.rimIntensity, set('rimIntensity'), { min: 0, max: 6, step: 0.05 }), color('rimColor', 'Rim colour'),
      rangeField('Fill light', L.fillIntensity, set('fillIntensity'), { min: 0, max: 3, step: 0.05 }),
      rangeField('Ambient', L.ambient, set('ambient'), { min: 0, max: 2, step: 0.01 }),
      rangeField('Reflections', L.envIntensity, set('envIntensity'), { min: 0, max: 2, step: 0.01 }),
      selectField('Reflection look', L.envStyle, [{ value: 'studio', label: 'Studio softboxes (cinematic)' }, { value: 'room', label: 'Neutral room' }], set('envStyle')),
      rangeField('Bloom (glow)', L.bloom ?? 0.35, set('bloom'), { min: 0, max: 1.5, step: 0.01 }),
      rangeField('Glossy floor', L.floor ?? 0.7, set('floor'), { min: 0, max: 1, step: 0.01 }),
      rangeField('Shadows', L.shadow, set('shadow'), { min: 0, max: 1, step: 0.01 }),
      button('Reset lighting', () => { edit((h) => { h.lighting = defaultLighting(); }); render(); }));
  }

  function renderTab() {
    const cur = h3().render;
    return el('div', {}, checkField('Show both sides of every surface', h3().doubleSided, (val) => { edit((h) => { h.doubleSided = val; }); render(); }), hint('Turn on if some parts vanish when the model turns around (one-sided surfaces are invisible from behind).'), hint('Preview only changes how the model is drawn while you inspect it. The public page always uses “Final render” unless you choose otherwise here.'),
      ...RENDER_MODES.map((m) => el('button', { type: 'button', class: `ed-mode${cur === m.id ? ' is-on' : ''}`, onClick: () => { edit((h) => { h.render = m.id; }); render(); } }, el('b', { text: m.label }), el('small', { text: m.hint }))));
  }

  function motion() {
    const names = [...v.clips.keys()];
    if (!names.length) return hint('No animation clips found in the model or imported yet.');
    let pick = names[0]; let loop: 'repeat' | 'once' | 'pingpong' = 'repeat';
    return el('div', {}, hint('Preview a clip inside this window (does not change what is published).'),
      selectField('Clip', pick, names.map((n) => ({ value: n, label: n })), (x) => { pick = x; }),
      selectField('Loop', loop, [{ value: 'repeat', label: 'Loop' }, { value: 'once', label: 'Play once' }, { value: 'pingpong', label: 'Ping-pong' }], (x) => { loop = x as any; }),
      el('div', { class: 'ed-actions' }, button('▶ Play', () => v.play(pick, loop), 'is-primary'), button('■ Stop', () => v.stop())));
  }
}
