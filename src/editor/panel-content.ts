/** Inspector panels for the Works cards, the Pricing cards and the space background. */
import { defaultBreakdown, defaultComets, defaultSkills, PIPELINE_GROUPS, PROFICIENCY, GALLERY_COLLECTION_ID, type BreakdownStep, type PriceItem, type SkillItem, type WorkItem } from '../lib/layout';
import { ICON_NAMES } from '../scripts/pricing-render';
import { normalizeUrl } from '../lib/url';
import { hire } from '../data/hire';
import type { ChannelItem } from '../lib/layout';
import type { Ctx } from './ctx';
import { el } from './dom';
import { button, dropZone, hint, numField, rangeField, section, selectField, textArea, textField, checkField } from './fields';

let workIdx = 0;
let priceIdx = 0;
export const pickWork = (i: number) => { workIdx = i; };
export const pickPrice = (i: number) => { priceIdx = i; };

const linksToText = (links: WorkItem['links']) => links.map((l) => `${l.label ?? ''} | ${l.url ?? ''}`).join('\n');
const textToLinks = (text: string): WorkItem['links'] => text.split('\n').map((x) => x.trim()).filter(Boolean).map((line) => {
  const [a, ...rest] = line.split('|');
  const url = (rest.length ? rest.join('|') : a).trim();
  return { label: rest.length ? a.trim() : '', url };
}).map((l) => ({ ...l, url: normalizeUrl(l.url) })).filter((l) => l.url);

const listRow = (title: string, active: boolean, o: { onPick: () => void; onUp?: () => void; onDown?: () => void; onDel: () => void }) =>
  el('div', { class: `ed-listrow${active ? ' is-on' : ''}` },
    el('button', { type: 'button', class: 'ed-listrow__name', text: title, onClick: o.onPick }),
    el('button', { type: 'button', class: 'ed-mini', text: '↑', title: 'Move up', disabled: !o.onUp, onClick: () => o.onUp?.() }),
    el('button', { type: 'button', class: 'ed-mini', text: '↓', title: 'Move down', disabled: !o.onDown, onClick: () => o.onDown?.() }),
    el('button', { type: 'button', class: 'ed-mini', text: '✕', title: 'Delete', onClick: o.onDel }));

/* ───────── Works ───────── */
export function worksPanel(ctx: Ctx): HTMLElement {
  const items = ctx.layout.works.items ?? ctx.seedWorks();
  const visible = items.flatMap((w, i) => w && !w.collections?.includes(GALLERY_COLLECTION_ID) ? [i] : []);
  if (!visible.includes(workIdx)) workIdx = visible[0] ?? -1;
  const mut = (fn: (list: WorkItem[]) => void, coalesce?: string) => ctx.commit((l) => { l.works.items ??= ctx.seedWorks(); fn(l.works.items); }, { coalesce });
  const root = el('div', { class: 'ed-panel' });
  const rows = visible.map((i, position) => {
    const swap = (to: number) => { mut((l) => { [l[to], l[i]] = [l[i], l[to]]; }); workIdx = to; ctx.rerender(); };
    return listRow(items[i].title || 'Untitled', i === workIdx, {
    onPick: () => { workIdx = i; ctx.rerender(); },
    onUp: position > 0 ? () => swap(visible[position - 1]) : undefined,
    onDown: position < visible.length - 1 ? () => swap(visible[position + 1]) : undefined,
    onDel: () => { mut((l) => { l.splice(i, 1); }); workIdx = visible[position - 1] ?? visible[position + 1] - 1; ctx.rerender(); },
    });
  });
  root.append(section('Works',
    hint(visible.length ? 'Click a card on the page, or pick one here. Changes show on the carousel immediately.' : 'Add your first work with +.'),
    ...rows,
    button('＋ Add work', () => {
      if (visible.length >= 24) { ctx.status('Up to 24 works.', true); return; }
      mut((l) => { l.push({ title: 'New work', category: '', description: '', image: '', video: '', links: [] }); });
      workIdx = (ctx.layout.works.items?.length ?? 1) - 1; ctx.rerender(); document.getElementById('selected-work')?.scrollIntoView({ behavior: 'smooth' });
    }, 'is-primary')));
  // collections: the tabs above the carousel (shared by all works)
  const cols = ctx.layout.works.collections;
  const setCols = (fn: (c: typeof cols) => void, coalesce?: string) => ctx.commit((l) => { fn(l.works.collections); }, { coalesce });
  let newName = '';
  root.append(section('Works collections',
    hint('Visitors pick a tab and the carousel shows only the works ticked into it. “All” is always there. Rename or delete here; tick works into them below.'),
    ...cols.map((c, i) => c.id === GALLERY_COLLECTION_ID ? null : el('div', { class: 'ed-listrow' },
      textField('', c.name, (v) => setCols((l) => { l[i].name = v; }, `col${i}`), { max: 24 }),
      el('button', { type: 'button', class: 'ed-mini', text: '✕', title: 'Delete collection', onClick: () => { ctx.commit((l) => { const id = l.works.collections[i].id; l.works.collections.splice(i, 1); l.works.items?.forEach((w) => { w.collections = (w.collections ?? []).filter((x) => x !== id); }); }); ctx.rerender(); } }))),
    textField('New collection', '', (v) => { newName = v; }, { placeholder: 'e.g. Animation', max: 24 }),
    button('＋ Create collection', () => {
      const name = newName.trim(); if (!name) { ctx.status('Type a name first.', true); return; }
      const id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `c${Date.now()}`;
      if (cols.some((c) => c.id === id)) { ctx.status('That collection already exists.', true); return; }
      setCols((l) => { l.push({ id, name }); }); ctx.rerender();
    })));
  const w = items[workIdx];
  if (!w) return root;
  const set = <K extends keyof WorkItem>(k: K) => (v: WorkItem[K]) => mut((l) => { l[workIdx][k] = v; }, `w${workIdx}-${k}`);
  root.append(
    section(`Work ${workIdx + 1}`,
      textField('Title', w.title, set('title'), { placeholder: 'Shown on the card' }),
      textField('Category', w.category, set('category'), { placeholder: 'e.g. Anime Character' }),
      el('div', { class: 'ed-row' }, el('span', { class: 'ed-row__label', text: 'Description' }), textArea(w.description, set('description'), { rows: 5, placeholder: 'Shown when the work is opened — several lines allowed.' }))),
    section('Collections for this work',
      cols.length ? hint('Tick the tabs this work should appear under.') : hint('No collections yet — create one above.'),
      ...cols.filter((c) => c.id !== GALLERY_COLLECTION_ID).map((c) => checkField(c.name, (w.collections ?? []).includes(c.id), (v) => mut((l) => { const cur = new Set(l[workIdx].collections ?? []); if (v) cur.add(c.id); else cur.delete(c.id); l[workIdx].collections = [...cur]; })))),
    section('Cover image',
      w.image ? el('img', { class: 'ed-thumb', src: w.image, alt: '' }) : null,
      dropZone({ accept: 'image/*', title: 'Drop the cover image', sub: 'PNG · JPG · WEBP · it is also the video poster',
        onFiles: async ([f]) => { try { ctx.status(`Uploading ${f.name}…`); const url = await ctx.upload(f, 'works'); set('image')(url); ctx.status('Image added ✓'); ctx.rerender(); } catch (e) { ctx.status((e as Error).message, true); } } }),
      textField('or link', w.image.startsWith('http') ? w.image : '', (v) => set('image')(v.trim()), { placeholder: 'https://…' })),
    section('Video (optional)',
      hint('Paste a YouTube, Vimeo or Facebook link (Reel, Watch, video post, fb.watch), a direct .mp4, or upload a short clip (≤ 50 MB). Facebook only plays if the video is public and embedding is allowed — a “Facebook ↗” link to the original is added automatically.'),
      textField('Link', w.video, (v) => set('video')(v.trim()), { placeholder: 'https://facebook.com/reel/… · youtube.com/…' }),
      dropZone({ accept: 'video/mp4,video/webm', title: 'Drop a video file', sub: 'MP4 / WEBM',
        onFiles: async ([f]) => { try { ctx.status(`Uploading ${f.name}…`); const url = await ctx.upload(f, 'works'); set('video')(url); ctx.status('Video added ✓'); ctx.rerender(); } catch (e) { ctx.status((e as Error).message, true); } } })),
    section('Links',
      hint('One per line:  Label | https://…   (https:// is added if you leave it out). Links open in a new tab on the website.'),
      textArea(linksToText(w.links), (v) => set('links')(textToLinks(v)), { rows: 4, mono: true, placeholder: 'Behance | https://behance.net/…' })));
  return root;
}

/* ───────── Pricing ───────── */
export function pricingPanel(ctx: Ctx): HTMLElement {
  const items = ctx.layout.pricing.items ?? ctx.seedPricing();
  if (priceIdx >= items.length) priceIdx = Math.max(0, items.length - 1);
  const mut = (fn: (list: PriceItem[]) => void, coalesce?: string) => ctx.commit((l) => { l.pricing.items ??= ctx.seedPricing(); fn(l.pricing.items); }, { coalesce });
  const root = el('div', { class: 'ed-panel' });
  root.append(section('Services & pricing',
    hint('Click a card on the page, or pick one here. Leave the price empty to show “Quote after brief”. Prices are only shown if you type them.'),
    ...items.map((p, i) => listRow(p.name || p.nameVi || 'Untitled', i === priceIdx, {
      onPick: () => { priceIdx = i; ctx.rerender(); },
      onUp: i > 0 ? () => { mut((l) => { [l[i - 1], l[i]] = [l[i], l[i - 1]]; }); priceIdx = i - 1; ctx.rerender(); } : undefined,
      onDown: i < items.length - 1 ? () => { mut((l) => { [l[i + 1], l[i]] = [l[i], l[i + 1]]; }); priceIdx = i + 1; ctx.rerender(); } : undefined,
      onDel: () => { mut((l) => { l.splice(i, 1); }); priceIdx = Math.max(0, i - 1); ctx.rerender(); },
    })),
    button('＋ Add service', () => {
      if (items.length >= 12) { ctx.status('Up to 12 services.', true); return; }
      mut((l) => { l.push({ id: `service-${Date.now().toString(36)}`, name: 'New service', nameVi: 'Dịch vụ mới', summary: '', summaryVi: '', price: '', priceVi: '', icon: l.length % 4 }); });
      priceIdx = (ctx.layout.pricing.items?.length ?? 1) - 1; ctx.rerender(); document.getElementById('services')?.scrollIntoView({ behavior: 'smooth' });
    }, 'is-primary')));
  const p = items[priceIdx];
  if (!p) return root;
  const set = <K extends keyof PriceItem>(k: K) => (v: PriceItem[K]) => mut((l) => { l[priceIdx][k] = v; }, `p${priceIdx}-${k}`);
  root.append(
    section('English', textField('Name', p.name, set('name')), el('div', { class: 'ed-row' }, el('span', { class: 'ed-row__label', text: 'Description' }), textArea(p.summary, set('summary'), { rows: 3 })), textField('Price', p.price, set('price'), { placeholder: 'e.g. From $120' })),
    section('Tiếng Việt', textField('Tên', p.nameVi, set('nameVi')), el('div', { class: 'ed-row' }, el('span', { class: 'ed-row__label', text: 'Mô tả' }), textArea(p.summaryVi, set('summaryVi'), { rows: 3 })), textField('Giá', p.priceVi, set('priceVi'), { placeholder: 'vd. Từ 3.000.000đ' })),
    section('Details panel (opens when a visitor clicks the card)', hint('Longer text shown in the panel that slides out beside the card: what is included, process, delivery… Empty = the short description is used.'),
      el('div', { class: 'ed-row' }, el('span', { class: 'ed-row__label', text: 'English' }), textArea(p.detail ?? '', (v) => set('detail')(v), { rows: 6 })),
      el('div', { class: 'ed-row' }, el('span', { class: 'ed-row__label', text: 'Tiếng Việt' }), textArea(p.detailVi ?? '', (v) => set('detailVi')(v), { rows: 6 }))),
    section('Look', selectField('Icon', String(p.icon % 4), ICON_NAMES.map((n, i) => ({ value: String(i), label: n })), (v) => set('icon')(Number(v)))));
  return root;
}

/* ───────── Space background ───────── */
export function spacePanel(ctx: Ctx): HTMLElement {
  const c = ctx.layout.cosmos.comets;
  const set = <K extends keyof typeof c>(k: K) => (v: (typeof c)[K]) => ctx.commit((l) => { l.cosmos.comets[k] = v; }, { coalesce: `comet-${String(k)}` });
  const s = (n: number) => `${Math.round(n * 10) / 10}s`;
  return el('div', { class: 'ed-panel' },
    section('Comets',
      checkField('Show comets', c.enabled, set('enabled')),
      hint('Each comet lives for a random time between the two values below, then a new one appears after a random gap.'),
      rangeField('Life min', c.lifeMin, (v) => { set('lifeMin')(v); }, { min: 2, max: 30, step: 0.5 }, s),
      rangeField('Life max', c.lifeMax, (v) => { set('lifeMax')(v); }, { min: 2, max: 40, step: 0.5 }, s),
      rangeField('Gap min', c.gapMin, set('gapMin'), { min: 0.2, max: 20, step: 0.1 }, s),
      rangeField('Gap max', c.gapMax, set('gapMax'), { min: 0.2, max: 30, step: 0.1 }, s),
      rangeField('Speed', c.speed, set('speed'), { min: 0.4, max: 3, step: 0.05 }, (n) => `×${Math.round(n * 100) / 100}`),
      rangeField('Tail life', c.tail, set('tail'), { min: 0.4, max: 4, step: 0.1 }, s),
      rangeField('Brightness', c.brightness, set('brightness'), { min: 0.2, max: 2, step: 0.05 }, (n) => `${Math.round(n * 100)}%`),
      numField('Max at once', c.max, (v) => set('max')(Math.max(1, Math.min(10, Math.round(v)))), { min: 1, max: 10 }),
      hint('Speed = how far the head travels during its life (higher = faster). Tail life = how long each dust particle glows (longer tail).'),
      el('div', { class: 'ed-actions' }, button('☄ Spawn one now', () => (window as any).__cosmosSpawn?.(), 'is-primary'), button('Reset', () => { ctx.commit((l) => { l.cosmos.comets = defaultComets(); }); ctx.rerender(); }))));
}

/* ───────── Skills ───────── */
let skillIdx = 0;
export const pickSkill = (index: number) => { skillIdx = index; };
export function skillsPanel(ctx: Ctx): HTMLElement {
  const items = ctx.layout.skills.items ?? defaultSkills();
  if (skillIdx >= items.length) skillIdx = Math.max(0, items.length - 1);
  const mut = (fn: (list: SkillItem[]) => void, coalesce?: string) => ctx.commit((l) => { l.skills.items ??= defaultSkills(); fn(l.skills.items); }, { coalesce });
  const root = el('div', { class: 'ed-panel' });
  root.append(section('Skills — tools & apps',
    hint('Each tool is a card in the Skills section. The bar only appears when you set a level; leave it off and nothing about your level is shown.'),
    ...items.map((s, i) => listRow(s.name || 'Untitled', i === skillIdx, {
      onPick: () => { skillIdx = i; ctx.rerender(); },
      onUp: i > 0 ? () => { mut((l) => { [l[i - 1], l[i]] = [l[i], l[i - 1]]; }); skillIdx = i - 1; ctx.rerender(); } : undefined,
      onDown: i < items.length - 1 ? () => { mut((l) => { [l[i + 1], l[i]] = [l[i], l[i + 1]]; }); skillIdx = i + 1; ctx.rerender(); } : undefined,
      onDel: () => { mut((l) => { l.splice(i, 1); }); skillIdx = Math.max(0, i - 1); ctx.rerender(); },
    })),
    button('＋ Add tool', () => {
      if (items.length >= 24) { ctx.status('Up to 24 tools.', true); return; }
      mut((l) => { l.push({ id: `skill-${Date.now().toString(36)}`, name: 'New tool', category: '', level: null }); });
      skillIdx = (ctx.layout.skills.items?.length ?? 1) - 1; ctx.rerender(); document.getElementById('skills')?.scrollIntoView({ behavior: 'smooth' });
    }, 'is-primary')));
  const s = items[skillIdx];
  if (!s) return root;
  // options = built-in stages + ones the owner added (plus any stray value already used on a tool)
  const pipeOptions: string[] = [...PIPELINE_GROUPS, ...new Set<string>([...(ctx.layout.skills.pipelineOptions ?? []), ...items.flatMap((it) => it.pipeline ?? [])].filter((x) => !(PIPELINE_GROUPS as readonly string[]).includes(x)))];
  const set = <K extends keyof SkillItem>(k: K) => (v: SkillItem[K]) => mut((l) => { l[skillIdx][k] = v; }, `s${skillIdx}-${k}`);
  const iconUrl = normalizeUrl(s.icon ?? '');
  root.append(
    section('Tool', textField('Name', s.name, set('name')), textField('Category (English)', s.category, set('category'), { placeholder: 'e.g. Texturing' }), textField('Danh mục (Tiếng Việt)', s.categoryVi ?? '', (v) => set('categoryVi')(v)),
      el('div', { class: 'ed-row' }, el('span', { class: 'ed-row__label', text: 'Note (EN)' }), textArea(s.note ?? '', (v) => set('note')(v), { rows: 3 })),
      el('div', { class: 'ed-row' }, el('span', { class: 'ed-row__label', text: 'Ghi chú (VI)' }), textArea(s.noteVi ?? '', (v) => set('noteVi')(v), { rows: 3 }))),
    section('Icon',
      /^https:\/\//i.test(iconUrl) ? el('img', { class: 'skill-card__icon', src: iconUrl, alt: '' }) : null,
      dropZone({ accept: 'image/png,image/jpeg,image/webp,image/avif', title: 'Tải biểu tượng', sub: 'PNG · JPG · WebP · AVIF', onFiles: async ([file]) => {
        if (!['image/png', 'image/jpeg', 'image/webp', 'image/avif'].includes(file.type) || !file.size || file.size > 50_000_000) {
          ctx.status('Chọn ảnh PNG, JPG, WebP hoặc AVIF tối đa 50 MB.', true); return;
        }
        try {
          ctx.status(`Đang tải ${file.name}…`);
          const url = await ctx.upload(file, 'skills');
          if (!(ctx.layout.skills.items ?? defaultSkills()).some((item) => item.id === s.id)) return;
          mut((list) => { const item = list.find((entry) => entry.id === s.id); if (item) item.icon = url; });
          ctx.status('Đã tải biểu tượng. Bấm Save để xuất bản.'); ctx.rerender();
        } catch (error) { ctx.status((error as Error).message, true); }
      } }),
      el('a', { class: 'ed-btn', href: `https://www.flaticon.com/search?word=${encodeURIComponent(s.name)}`, target: '_blank', rel: 'noopener noreferrer', text: 'Tìm trên Flaticon ↗' }),
      hint('Tải PNG từ Flaticon rồi đưa vào đây, hoặc dán URL HTTPS trực tiếp của ảnh.'),
      textField('URL ảnh', s.icon ?? '', set('icon'), { placeholder: 'https://…', max: 2048 }),
      s.icon ? button('Gỡ biểu tượng', () => { set('icon')(''); ctx.rerender(); }) : null),
    section('Proficiency',
      hint('Same wording as the CV: Advanced / Intermediate / Basic.'),
      selectField('Level', (s.proficiency ?? '') as string, [{ value: '', label: '—' }, ...PROFICIENCY.map((l) => ({ value: l, label: l }))], (v) => set('proficiency')((v || undefined) as SkillItem['proficiency']))),
    section('Pipeline',
      hint('Tick the stages this tool is used for. Need another one? Type its name below and press ✓ — it becomes a new option you can tick on any tool. 🗑 deletes an option you added.'),
      ...pipeOptions.map((g) => {
        const isCustom = !(PIPELINE_GROUPS as readonly string[]).includes(g);
        const box = checkField(g, !!s.pipeline?.includes(g), (v) => {
          const on = new Set(s.pipeline ?? []); if (v) on.add(g); else on.delete(g);
          set('pipeline')(pipeOptions.filter((x) => on.has(x)));
        });
        if (!isCustom) return box;
        box.classList.add('ed-check--opt');
        box.append(el('button', { type: 'button', class: 'ed-mini ed-trash', title: 'Delete this option', 'aria-label': `Delete ${g}`, text: '🗑', onClick: (e: Event) => {
          e.preventDefault();
          ctx.commit((l) => { l.skills.pipelineOptions = (l.skills.pipelineOptions ?? []).filter((x) => x !== g); for (const it of l.skills.items ?? []) if (it.pipeline) it.pipeline = it.pipeline.filter((x) => x !== g); });
          ctx.rerender();
        } }));
        return box;
      }),
      (() => {
        const input = el('input', { type: 'text', class: 'ed-input', placeholder: 'New pipeline option…', maxlength: 40 }) as HTMLInputElement;
        const add = () => {
          const name = input.value.trim().slice(0, 40);
          if (!name) return;
          if (pipeOptions.some((x) => x.toLowerCase() === name.toLowerCase())) { ctx.status('That option already exists.', true); return; }
          if (pipeOptions.length >= 20) { ctx.status('Up to 20 options.', true); return; }
          ctx.commit((l) => { l.skills.pipelineOptions = [...(l.skills.pipelineOptions ?? []), name]; });
          ctx.rerender();
        };
        input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
        return el('div', { class: 'ed-addopt' }, input, el('button', { type: 'button', class: 'ed-btn is-primary', title: 'Add option', 'aria-label': 'Add option', text: '✓', onClick: add }));
      })()));
  return root;
}

/* ───────── Process slider (Concept → Final) ───────── */
let stepIdx = 0;
export function breakdownPanel(ctx: Ctx): HTMLElement {
  const items = ctx.layout.breakdown.items;
  if (stepIdx >= items.length) stepIdx = Math.max(0, items.length - 1);
  const mut = (fn: (list: BreakdownStep[]) => void, coalesce?: string) => ctx.commit((l) => { fn(l.breakdown.items); }, { coalesce });
  const root = el('div', { class: 'ed-panel' });
  const filled = items.filter((s) => s.url.trim()).length;
  root.append(section('Process slider',
    hint(`Stages of one piece, in order. Add a picture to each stage (render, sculpt, wireframe, clay, texture, final). A stage without a picture is skipped, and the section only appears once at least two stages have pictures. Now: ${filled} of ${items.length}.`),
    ...items.map((s, i) => listRow(`${i + 1}. ${s.label || 'Stage'}${s.url.trim() ? '  ✓' : ''}`, i === stepIdx, {
      onPick: () => { stepIdx = i; ctx.rerender(); },
      onUp: i > 0 ? () => { mut((l) => { [l[i - 1], l[i]] = [l[i], l[i - 1]]; }); stepIdx = i - 1; ctx.rerender(); } : undefined,
      onDown: i < items.length - 1 ? () => { mut((l) => { [l[i + 1], l[i]] = [l[i], l[i + 1]]; }); stepIdx = i + 1; ctx.rerender(); } : undefined,
      onDel: () => { mut((l) => { l.splice(i, 1); }); stepIdx = Math.max(0, i - 1); ctx.rerender(); },
    })),
    button('＋ Add stage', () => {
      if (items.length >= 10) { ctx.status('Up to 10 stages.', true); return; }
      mut((l) => { l.push({ id: `step-${Date.now().toString(36)}`, label: 'New stage', url: '' }); });
      stepIdx = ctx.layout.breakdown.items.length - 1; ctx.rerender();
    }, 'is-primary'),
    button('Restore the six standard stages', () => { mut((l) => { l.splice(0, l.length, ...defaultBreakdown()); }); stepIdx = 0; ctx.rerender(); })));
  const s = items[stepIdx];
  if (!s) return root;
  const set = <K extends 'label' | 'labelVi' | 'url'>(k: K) => (v: BreakdownStep[K]) => mut((l) => { l[stepIdx][k] = v; }, `bd${stepIdx}-${k}`);
  const preview = /^(https:\/\/|\/(?!\/))/i.test(s.url.trim()) ? s.url.trim() : '';
  root.append(
    section('Stage',
      textField('Name (English)', s.label, set('label'), { max: 40 }),
      textField('Tên (Tiếng Việt)', s.labelVi ?? '', (v) => set('labelVi')(v), { max: 40 })),
    section('Picture',
      preview ? el('img', { class: 'skill-card__icon', src: preview, alt: '', style: 'width:100%;height:auto;max-height:160px;object-fit:contain' }) : null,
      dropZone({ accept: 'image/png,image/jpeg,image/webp,image/avif', title: 'Tải ảnh giai đoạn này', sub: 'PNG · JPG · WebP · AVIF — cùng khung hình cho mọi giai đoạn', onFiles: async ([file]) => {
        if (!['image/png', 'image/jpeg', 'image/webp', 'image/avif'].includes(file.type) || !file.size || file.size > 50_000_000) {
          ctx.status('Chọn ảnh PNG, JPG, WebP hoặc AVIF tối đa 50 MB.', true); return;
        }
        const id = s.id;
        try {
          ctx.status(`Đang tải ${file.name}…`);
          const url = await ctx.upload(file, 'process');
          mut((list) => { const item = list.find((entry) => entry.id === id); if (item) item.url = url; });
          ctx.status('Đã tải ảnh. Bấm Save để xuất bản.'); ctx.rerender();
        } catch (error) { ctx.status((error as Error).message, true); }
      } }),
      hint('Dùng cùng một góc máy và cùng tỉ lệ khung cho các giai đoạn thì chuyển cảnh mới mượt. Hoặc dán URL HTTPS, hay đường dẫn trong public/ (ví dụ /process/sculpt.webp).'),
      textField('URL ảnh', s.url, set('url'), { placeholder: 'https://… hoặc /process/…', max: 2048 }),
      s.url ? button('Gỡ ảnh', () => { set('url')(''); ctx.rerender(); }) : null));
  return root;
}

/* ───────── Channels (YouTube, Bilibili… on /hire) ───────── */
let chIdx = 0;
export const pickChannel = (index: number) => { chIdx = index; };
const seedChannels = (): ChannelItem[] => hire.channels.map((c, i) => ({ id: `ch-${i}`, name: c.name, url: c.url, stat: c.stat || undefined }));
export function channelsPanel(ctx: Ctx): HTMLElement {
  const items = ctx.layout.channels.items ?? seedChannels();
  if (chIdx >= items.length) chIdx = Math.max(0, items.length - 1);
  const mut = (fn: (list: ChannelItem[]) => void, coalesce?: string) => ctx.commit((l) => { l.channels.items ??= seedChannels(); fn(l.channels.items); }, { coalesce });
  const root = el('div', { class: 'ed-panel' });
  root.append(section('Channels',
    hint('Each row is a button in the Channels block on the About page. Pick one to change its name, link and icon.'),
    ...items.map((c, i) => listRow(c.name || 'Untitled', i === chIdx, {
      onPick: () => { chIdx = i; ctx.rerender(); },
      onUp: i > 0 ? () => { mut((l) => { [l[i - 1], l[i]] = [l[i], l[i - 1]]; }); chIdx = i - 1; ctx.rerender(); } : undefined,
      onDown: i < items.length - 1 ? () => { mut((l) => { [l[i + 1], l[i]] = [l[i], l[i + 1]]; }); chIdx = i + 1; ctx.rerender(); } : undefined,
      onDel: () => { mut((l) => { l.splice(i, 1); }); chIdx = Math.max(0, i - 1); ctx.rerender(); },
    })),
    button('＋ Add channel', () => {
      if (items.length >= 16) { ctx.status('Up to 16 channels.', true); return; }
      mut((l) => { l.push({ id: `ch-${Date.now().toString(36)}`, name: 'New channel', url: '' }); });
      chIdx = (ctx.layout.channels.items?.length ?? 1) - 1; ctx.rerender();
    }, 'is-primary')),
    section('Linktree button',
      textField('Link', ctx.layout.channels.linktree ?? hire.linktree, (v) => ctx.commit((l) => { l.channels.linktree = v.trim(); }, { coalesce: 'ch-linktree' }), { placeholder: 'https://linktr.ee/…', max: 2048 })));
  const c = items[chIdx];
  if (!c) return root;
  const set = <K extends keyof ChannelItem>(k: K) => (v: ChannelItem[K]) => mut((l) => { l[chIdx][k] = v; }, `ch${chIdx}-${k}`);
  const iconUrl = normalizeUrl(c.icon ?? '');
  root.append(
    section('Channel', textField('Name', c.name, set('name'), { max: 40 }), textField('Link', c.url, set('url'), { placeholder: 'https://…', max: 2048 }), textField('Stat (optional)', c.stat ?? '', (v) => set('stat')(v || undefined), { placeholder: 'only a real number, or leave empty', max: 40 })),
    section('Icon',
      /^https:\/\//i.test(iconUrl) ? el('img', { class: 'skill-card__icon', src: iconUrl, alt: '' }) : el('span', { class: 'ed-note', text: `Without an icon the first letter “${(c.name.trim()[0] ?? '·').toUpperCase()}” is shown.` }),
      dropZone({ accept: 'image/png,image/jpeg,image/webp,image/avif', title: 'Upload icon', sub: 'PNG · JPG · WebP · AVIF', onFiles: async ([file]) => {
        if (!['image/png', 'image/jpeg', 'image/webp', 'image/avif'].includes(file.type) || !file.size || file.size > 10_000_000) { ctx.status('Choose a PNG, JPG, WebP or AVIF up to 10 MB.', true); return; }
        try {
          ctx.status(`Uploading ${file.name}…`);
          const url = await ctx.upload(file, 'channels');
          mut((list) => { const it = list.find((x) => x.id === c.id); if (it) it.icon = url; });
          ctx.status('Icon uploaded. Press Save to publish.'); ctx.rerender();
        } catch (error) { ctx.status((error as Error).message, true); }
      } }),
      el('a', { class: 'ed-btn', href: `https://www.flaticon.com/search?word=${encodeURIComponent(c.name)}`, target: '_blank', rel: 'noopener noreferrer', text: 'Find on Flaticon ↗' }),
      textField('Icon URL', c.icon ?? '', set('icon'), { placeholder: 'https://…', max: 2048 }),
      c.icon ? button('Remove icon', () => { set('icon')(undefined); ctx.rerender(); }) : null));
  return root;
}
