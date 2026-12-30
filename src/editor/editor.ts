/**
 * Visual editor: the public page itself, with click-to-select, move / scale / rotate and a per-type inspector.
 * Opened with /?edit=1 by a signed-in admin. Everything is saved as one `layout` row in site_settings (RLS: admin-only write).
 */
import '../styles/editor.css';
import { GALLERY_COLLECTION_ID, geoOf, isDesktop, normalizeLayout, type ElOverride, type Layout, type Placement } from '../lib/layout';
import { uploadMedia } from '../lib/media';
import { accessToken, readSession, writeSession } from '../lib/session';
import { rest } from '../lib/supabase-public';
import { applyLayout, FONT_STACKS, locale } from '../scripts/layout-apply';
import type { LayoutRuntime } from '../scripts/layout-runtime';
import { characterPanel } from './panel-character';
import { modelsPanel } from './panel-models';
import { createModelStudio, type Studio } from './model-studio';
import { createStoryStage } from './story-stage';
import { saveStory, storyDirty, storyPanel } from './panel-story';
import { galleryPanel, moveGalleryTile } from './panel-gallery';
import { startGalleryResize } from './gallery-resize';
import { edgeAt, markEdge, resetCrop, startEdgeCrop } from './gallery-crop';
import { breakdownPanel, pickPrice, pickChannel, channelsPanel, pickSkill, pickWork, pricingPanel, skillsPanel, worksPanel } from './panel-content';
import { mountInbox } from './inbox';
import { alignTargets, union, type AlignOp, type Box } from './align';
import { readinessCard, readinessItems } from './panel-ready';
import { readPricingFromDom } from '../scripts/pricing-render';
import { readWorksFromDom } from '../scripts/works-render';
import type { Ctx } from './ctx';
import { clamp, clone, el } from './dom';
import { openIntroDesigner } from './intro-designer';
import { button, checkField, colorField, dropZone, group as fold, hint, numField, rangeField, section, selectField, textArea, textField } from './fields';
import { localizedPath } from '../lib/localized-path';
import { currentBody } from '../scripts/character-layers';
import { musicSource } from '../scripts/site-audio';

type Target = { kind: 'el'; id: string; el: HTMLElement } | { kind: 'char' } | { kind: 'work'; index: number } | { kind: 'gallery'; index: number } | { kind: 'price'; index: number } | { kind: 'skills' } | { kind: 'channels' } | { kind: 'breakdown' } | { kind: 'audio' } | { kind: 'models' };

type Tab = 'home' | 'works' | 'models' | 'gallery' | 'about' | 'contact' | 'music' | 'story';
/** Thanh trên: mỗi tab là một phần của web. `route` = trang cần mở để chỉnh (null = chỉnh tại chỗ). */
const TABS: { id: Tab; en: string; vi: string; route: string | null; anchor?: string }[] = [
  { id: 'home', en: 'Home', vi: 'Trang chủ', route: '/', anchor: 'hero' },
  { id: 'works', en: 'Works', vi: 'Tác phẩm', route: '/', anchor: 'selected-work' },
  { id: 'models', en: 'Models', vi: 'Models', route: '/models' },
  { id: 'gallery', en: 'Gallery', vi: 'Gallery', route: '/gallery' },
  { id: 'about', en: 'About me', vi: 'Về tôi', route: '/hire' },
  { id: 'contact', en: 'Contact', vi: 'Liên hệ', route: '/contact', anchor: 'contact' },
  { id: 'music', en: 'Music', vi: 'Nhạc nền', route: null },
  { id: 'story', en: 'Story 3D', vi: 'Story 3D', route: null },
];
/** Đang chọn một trong những thứ này thì bảng phải hiện ô chỉnh riêng của nó, có nút quay lại. */
const DETAIL = new Set<Target['kind']>(['el', 'char', 'skills', 'channels', 'breakdown', 'price']);

export async function startEditor(rt: LayoutRuntime) {
  const route = location.pathname.replace(/^\/vi(?=\/|$)/, '').replace(/\/$/, '') || '/';
  const session = readSession();
  const ui = el('div', { class: 'ed-ui ed-banner' });
  document.body.append(ui);
  const fail = (text: string) => {
    const want = new URLSearchParams(location.search).get('tab');
    const href = '/admin?lang=' + locale() + (route === '/gallery' ? '&tab=gallery' : want === 'music' || want === 'story' ? '&tab=' + want : '');
    ui.replaceChildren(el('b', { text }), el('a', { href, text: locale() === 'vi' ? 'Đăng nhập →' : 'Sign in →' }));
  };
  if (!session) return fail('Editor: please sign in first.');
  try {
    const admins = await rest<{ user_id: string }[]>('admins?select=user_id', { token: await accessToken() });
    if (!admins.length) return fail('This account is not an admin.');
  } catch { return fail('Session expired.'); }
  ui.remove();
  document.documentElement.classList.add('is-editing');

  let layout: Layout = clone(rt.layout);
  let saved = JSON.stringify(layout);
  const undo: string[] = []; const redo: string[] = [];
  let lastKey = ''; let lastAt = 0;
  let sel: Target | null = null;
  type GeoTarget = Extract<Target, { kind: 'el' } | { kind: 'char' }>;
  let group: GeoTarget[] = [];      // two or more elements picked with Shift+click: they move and align together
  let alignScreen = false;          // align to the screen instead of to the selection
  const routeTab: Tab = route === '/' ? 'home' : TABS.find((x) => x.route === route)?.id ?? 'home';
  const asked = TABS.find((x) => x.id === new URLSearchParams(location.search).get('tab'));
  let tab: Tab = asked && (asked.route === null || asked.route === route) ? asked.id : routeTab;

  /* ── chrome ── */
  const statusEl = el('span', { class: 'ed-status', role: 'status' });
  const status = (m: string, err = false) => { statusEl.textContent = m; statusEl.classList.toggle('is-error', err); if (m && !err) setTimeout(() => { if (statusEl.textContent === m) statusEl.textContent = ''; }, 3200); };
  const layoutDirty = () => JSON.stringify(layout) !== saved;
  const dirty = () => layoutDirty() || storyDirty();
  const saveBtn = el('button', { type: 'button', class: 'ed-btn is-primary', text: 'Save', onClick: () => void save() });
  const undoBtn = el('button', { type: 'button', class: 'ed-btn', text: '↶', title: 'Undo (Ctrl+Z)', onClick: () => step(undo, redo) });
  const redoBtn = el('button', { type: 'button', class: 'ed-btn', text: '↷', title: 'Redo (Ctrl+Y)', onClick: () => step(redo, undo) });
  const refreshBar = () => { if (dirty()) addEventListener('beforeunload', protectDraft); else removeEventListener('beforeunload', protectDraft); saveBtn.textContent = dirty() ? 'Save ●' : 'Saved'; undoBtn.disabled = !undo.length; redoBtn.disabled = !redo.length; };
  const pathFor = (path: string) => localizedPath(path, locale());
  const editPage = (path: string) => pathFor((path === '/' ? path : path + '/') + '?edit=1');
  const galleryIndex = () => (layout.works.items ?? rt.legacyWorks ?? []).findIndex((work) => work?.collections?.includes(GALLERY_COLLECTION_ID));
  const scrollToId = (id?: string) => {
    const target = id ? document.getElementById(id) : null;
    if (target) scrollTo({ top: Math.max(0, target.getBoundingClientRect().top + scrollY - 52), behavior: 'smooth' });
  };
  /** Mở một tab. Tab ở trang khác thì chuyển sang trang đó; `then` chỉ chạy khi không phải chuyển trang. */
  const openTab = (id: Tab, anchor?: string, then?: () => void) => {
    const def = TABS.find((x) => x.id === id)!;
    const to = anchor ?? def.anchor;
    if (def.route && def.route !== route) { location.assign(editPage(def.route) + '&tab=' + id + (to ? '#' + to : '')); return; }
    setTab(id);
    if (def.route) scrollToId(to);
    then?.();
  };
  const protectDraft = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true; };
  const vi = locale() === 'vi';
  const tabButtons = TABS.map((x) => el('button', { type: 'button', role: 'tab', class: 'ed-tab', 'data-tab': x.id, text: vi ? x.vi : x.en, onClick: () => openTab(x.id) }));
  const langLink = el('a', { class: 'ed-chip', text: vi ? 'VI → EN' : 'EN → VI', title: 'Text is stored per language' });
  const bar = el('div', { class: 'ed-ui ed-bar' },
    el('b', { class: 'ed-bar__logo', text: '✎ Editor' }),
    el('div', { class: 'ed-nav', role: 'tablist', 'aria-label': vi ? 'Phần cần chỉnh' : 'Sections' }, ...tabButtons),
    el('span', { class: 'ed-bar__spacer' }),
    statusEl,
    el('span', { class: 'ed-bar__group' },
      isDesktop()
        ? el('a', { class: 'ed-chip', href: '/edit-mobile?lang=' + locale() + '&page=' + encodeURIComponent(route), target: '_blank', rel: 'noopener', text: '📱 Mobile', title: 'Edit the phone layout in a phone-sized preview (does not change the desktop layout)' })
        : el('b', { class: 'ed-chip is-on', text: '📱 Phone layout', title: 'You are editing the phone layout' }),
      langLink),
    el('span', { class: 'ed-bar__group' }, undoBtn, redoBtn, saveBtn,
      el('a', { class: 'ed-chip', href: pathFor(route), text: 'Exit' })));
  const side = el('aside', { class: 'ed-ui ed-side', 'aria-label': 'Inspector' });
  const box = el('div', { class: 'ed-ui ed-box', hidden: true },
    ...['nw', 'ne', 'sw', 'se'].map((c) => el('i', { class: `ed-h ed-h--${c}`, 'data-h': c })),
    el('i', { class: 'ed-h ed-h--rot', 'data-h': 'rot', title: 'Rotate (Shift = 15° steps)' }), el('em', { class: 'ed-box__tag' }));
  const toggle = el('button', { type: 'button', class: 'ed-ui ed-toggle', 'aria-label': 'Hide editor panel', title: 'Show / hide the editor panel', text: '›' });
  const setCollapsed = (on: boolean) => { document.documentElement.classList.toggle('ed-collapsed', on); toggle.textContent = on ? '‹' : '›'; toggle.setAttribute('aria-label', on ? 'Show editor panel' : 'Hide editor panel'); try { localStorage.setItem('jiro-editor-collapsed', on ? '1' : '0'); } catch { /* storage blocked */ } };
  toggle.addEventListener('click', () => setCollapsed(!document.documentElement.classList.contains('ed-collapsed')));
  let startCollapsed = false; try { startCollapsed = localStorage.getItem('jiro-editor-collapsed') === '1'; } catch { /* storage blocked */ }
  const alignBar = el('div', { class: 'ed-ui ed-align', role: 'toolbar', hidden: true, 'aria-label': locale() === 'vi' ? 'Căn hàng' : 'Align' });
  /* khung lớn bên trái của tab Models (3D) và tab Story (chơi thử) */
  const stage = el('div', { class: 'ed-ui ed-stage', hidden: true, 'data-lenis-prevent': true });
  side.setAttribute('data-lenis-prevent', '');
  let studio: Studio | null = null;
  let preview: ReturnType<typeof createStoryStage> | null = null;
  document.body.append(bar, stage, side, box, toggle, alignBar);
  setCollapsed(route === '/gallery' || route === '/work' || route.startsWith('/work/') || asked ? false : startCollapsed);

  /* ── state helpers ── */
  const scene = () => document.documentElement.dataset.scene ?? 'hero';
  const ctx: Ctx = {
    rt, get layout() { return layout; }, status, scene,
    seedWorks: () => rt.legacyWorks ? clone(rt.legacyWorks) : readWorksFromDom(), seedPricing: () => readPricingFromDom(),
    select: (t) => select(t.kind === 'work' || t.kind === 'price' || t.kind === 'gallery'
      ? { kind: t.kind, index: t.index ?? 0 } : { kind: t.kind }),
    upload: (f, folder, p) => uploadMedia(f, folder, p),
    rerender: () => renderSide(),
    commit(fn, o = {}) {
      const now = Date.now();
      if (!(o.coalesce && o.coalesce === lastKey && now - lastAt < 900)) { undo.push(JSON.stringify(layout)); if (undo.length > 100) undo.shift(); redo.length = 0; }
      lastKey = o.coalesce ?? ''; lastAt = now;
      fn(layout);
      if (o.geo) { rt.layout = layout; applyLayout(layout, rt.legacyWorks); } else rt.set(layout);
      refreshBar(); positionBox();
    },
  };
  function step(from: string[], to: string[]) {
    const prev = from.pop(); if (!prev) return;
    to.push(JSON.stringify(layout)); layout = JSON.parse(prev); rt.set(layout); lastKey = ''; refreshBar(); renderSide(); positionBox();
  }
  async function saveLayout() {
    // The phone editor and the desktop editor can be open at the same time: only the sections THIS window changed are written,
    // everything else is taken from what is stored now, so one window never wipes the other's work.
    const token = await accessToken();
    const latest = normalizeLayout((await rest<{ value: unknown }[]>('site_settings?select=value&key=eq.layout', { token }))[0]?.value);
    const base = JSON.parse(saved) as Record<string, unknown>;
    const merged: Record<string, unknown> = { ...latest };
    for (const k of Object.keys(layout) as (keyof Layout)[]) if (JSON.stringify(layout[k]) !== JSON.stringify(base[k])) merged[k] = layout[k];
    await rest('site_settings?on_conflict=key', { method: 'POST', token, body: { key: 'layout', value: merged, updated_at: new Date().toISOString() }, prefer: 'resolution=merge-duplicates,return=minimal' });
    if (JSON.stringify(merged) !== JSON.stringify(layout)) { layout = normalizeLayout(merged); rt.set(layout); renderSide(); }   // pick up the other window's changes
    saved = JSON.stringify(layout);
  }
  /** Một nút Save cho cả bố cục web và nội dung Story. */
  async function save() {
    saveBtn.disabled = true; status('Saving…');
    try {
      if (layoutDirty() || !storyDirty()) await saveLayout();
      if (storyDirty()) await saveStory();
      status('Saved ✓ — live for visitors');
    } catch (e) { status(`Could not save: ${(e as Error).message}`, true); } finally { saveBtn.disabled = false; refreshBar(); }
  }

  /* ── selection ── */
  const charEl = (): HTMLElement | null => currentBody();
  const rectOf = (t: Target) => (t.kind === 'el' ? t.el : t.kind === 'char' ? charEl() : null)?.getBoundingClientRect() ?? null;
  const isGeo = (t: Target | null): t is GeoTarget => t?.kind === 'el' || t?.kind === 'char';
  const keyOf = (t: GeoTarget) => (t.kind === 'el' ? t.id : '#char');
  const refOf = (t: GeoTarget): ElOverride | Placement => (t.kind === 'el' ? (geoOf(layout).elements[t.id] ??= {}) : (geoOf(layout).character[scene()] ??= {}));
  const members = (): GeoTarget[] => (group.length > 1 ? group : isGeo(sel) ? [sel] : []);
  const cur = (): ElOverride | Placement | null => (isGeo(sel) ? refOf(sel) : null);
  const markSelected = () => { document.querySelectorAll('.ed-selected').forEach((n) => n.classList.remove('ed-selected')); members().forEach((m) => { if (m.kind === 'el') m.el.classList.add('ed-selected'); }); };
  /** Shift+click: add or remove one element from the group */
  function toggleGroup(t: GeoTarget) {
    const list = group.length > 1 ? [...group] : isGeo(sel) ? [sel] : [];
    const at = list.findIndex((m) => keyOf(m) === keyOf(t));
    if (at >= 0) list.splice(at, 1); else list.push(t);
    if (list.length < 2) { select(list[0] ?? null); return; }
    sel = t; group = list; markSelected(); renderSide(); positionBox(); renderAlign();
  }
  /** Chọn thứ gì thuộc tab nào thì tab đó sáng lên. */
  function tabFor(t: Target): Tab {
    switch (t.kind) {
      case 'work': return 'works';
      case 'gallery': return 'gallery';
      case 'models': return 'models';
      case 'audio': return 'music';
      case 'char': case 'breakdown': case 'price': return 'home';
      case 'skills': return tab === 'contact' ? 'contact' : 'about';
      case 'channels': return tab === 'contact' ? 'contact' : 'about';
      default: return tab;
    }
  }
  function syncStage() {
    if (tab !== 'models' && studio) { studio.destroy(); studio = null; }
    if (tab !== 'story' && preview) { preview.destroy(); preview = null; }
    if (tab === 'models' && !studio) { studio = createModelStudio(vi); stage.append(studio.el); }
    if (tab === 'story' && !preview) { preview = createStoryStage(vi); stage.append(preview.el); }
    const on = tab === 'models' || tab === 'story';
    stage.hidden = !on;
    document.documentElement.classList.toggle('ed-stage-open', on);
    document.documentElement.dataset.edTab = tab;
    tabButtons.forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
    langLink.href = localizedPath((route === '/' ? '/' : route + '/') + '?edit=1&tab=' + tab, vi ? 'en' : 'vi');
    if (on) setCollapsed(false);
  }
  function setTab(id: Tab) {
    const changed = id !== tab;
    tab = id;
    sel = null; group = []; box.hidden = true;
    document.querySelectorAll('.ed-selected').forEach((n) => n.classList.remove('ed-selected'));
    const url = new URL(location.href); url.searchParams.set('tab', id); history.replaceState(history.state, '', url);
    setCollapsed(false);
    syncStage(); renderSide(); renderAlign();
    if (changed) side.scrollTop = 0;
  }
  function select(t: Target | null) {
    const before = tab;
    if (t) { tab = tabFor(t); if (tab !== before) syncStage(); }
    sel = t; group = []; box.hidden = t?.kind !== 'el' && t?.kind !== 'char'; document.querySelectorAll('.ed-selected').forEach((n) => n.classList.remove('ed-selected'));
    if (t?.kind === 'el') t.el.classList.add('ed-selected');
    if (t?.kind === 'work') pickWork(t.index);
    if (t?.kind === 'price') pickPrice(t.index);
    renderSide(); positionBox(); renderAlign();
    if (tab !== before) side.scrollTop = 0;
  }
  const cardOf = (t: Target): HTMLElement | null => (t.kind === 'work' ? document.querySelector<HTMLElement>(`[data-wc-card][data-index="${t.index}"]`)
    : t.kind === 'price' ? document.querySelectorAll<HTMLElement>('.pricing-card')[t.index]
    : t.kind === 'gallery' ? document.querySelector<HTMLElement>(`[data-gallery-edit-index="${t.index}"]`) : null) ?? null;
  function positionBox() {
    if (!sel) return;
    if (sel.kind === 'work' || sel.kind === 'price' || sel.kind === 'gallery') { document.querySelectorAll('.ed-selected').forEach((n) => n.classList.remove('ed-selected')); cardOf(sel)?.classList.add('ed-selected'); box.hidden = true; return; }
    if (sel.kind === 'skills' || sel.kind === 'channels' || sel.kind === 'breakdown' || sel.kind === 'audio') { box.hidden = true; return; }
    const ms = members();
    const rs = ms.map((m) => rectOf(m)).filter((r): r is DOMRect => !!r && (!!r.width || !!r.height));
    if (!rs.length) { box.hidden = true; return; }
    const r = ms.length > 1 ? union(rs as Box[]) : rs[0];
    box.hidden = false; box.classList.toggle('is-multi', ms.length > 1);
    Object.assign(box.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    (box.querySelector('.ed-box__tag') as HTMLElement).textContent = ms.length > 1 ? `${ms.length} ${locale() === 'vi' ? 'phần tử' : 'selected'}` : sel.kind === 'el' ? (sel.el.dataset.editLabel ?? sel.id) : 'Character';
  }
  let positionFrame = 0;
  const scheduleBox = () => {
    if (!positionFrame && sel) positionFrame = requestAnimationFrame(() => { positionFrame = 0; positionBox(); });
  };
  addEventListener('scroll', scheduleBox, { passive: true, capture: true });
  addEventListener('resize', scheduleBox, { passive: true });
  addEventListener('portfolio:layout', scheduleBox);

  const hit = (x: number, y: number, target: EventTarget | null): Target | null => {
    const tile = (target as HTMLElement | null)?.closest?.<HTMLElement>('[data-gallery-edit-index]');
    if (tile) return { kind: 'gallery', index: Number(tile.dataset.galleryEditIndex) };
    const e = (target as HTMLElement | null)?.closest?.('[data-edit]') as HTMLElement | null;
    const wc = (target as HTMLElement | null)?.closest?.('[data-wc-card]') as HTMLElement | null;
    if (wc) return { kind: 'work', index: wc.dataset.sample === 'true' ? 0 : Number(wc.dataset.index ?? 0) };
    const pc = (target as HTMLElement | null)?.closest?.('.pricing-card') as HTMLElement | null;
    if (pc) return { kind: 'price', index: [...document.querySelectorAll('.pricing-card')].indexOf(pc) };
    const skill = (target as HTMLElement | null)?.closest?.<HTMLElement>('[data-skill-index]');
    if (skill) { pickSkill(Number(skill.dataset.skillIndex)); return { kind: 'skills' }; }
    const chan = (target as HTMLElement | null)?.closest?.<HTMLElement>('[data-channel-index]');
    if (chan) { pickChannel(Number(chan.dataset.channelIndex)); return { kind: 'channels' }; }
    const c = charEl()?.getBoundingClientRect();
    const onChar = !!c && x >= c.left + c.width * 0.18 && x <= c.right - c.width * 0.18 && y >= c.top && y <= c.bottom;
    // auto-tagged sections cover the whole page: the character wins where they overlap, hand-tagged text still wins over the character
    if (e && !(e.dataset.editAuto && onChar)) return { kind: 'el', id: e.dataset.edit!, el: e };
    if (onChar) return { kind: 'char' };
    return null;
  };
  const inUi = (t: EventTarget | null) => !!(t as HTMLElement | null)?.closest?.('.ed-ui, .uvv, [data-gallery-pages], [data-gallery-filters]');

  // while editing, links/buttons on the page must not fire — selecting is what a click means
  const galleryTile = (target: EventTarget | null) => (target as Element | null)?.closest?.<HTMLElement>('[data-gallery-edit-index]');
  document.addEventListener('click', (e) => {
    if (inUi(e.target) || (e.target as HTMLElement).closest?.('.wc-lightbox a, .dv')) return;
    const lock = (e.target as HTMLElement).closest?.('[data-gallery-lock]');
    const tile = lock && galleryTile(lock);
    if (tile) {
      const index = Number(tile.dataset.galleryEditIndex);
      const works = layout.works.items ?? ctx.seedWorks();
      const grid = tile.closest<HTMLElement>('[data-gallery]');
      const cell = tile.dataset.galleryCell;
      const device = grid?.dataset.galleryDevice === 'mobile' ? 'mobile' : 'desktop';
      if (works[index]) {
        ctx.commit((l) => {
          const gallery = ((l.works.items ??= works)[index].gallery ??= {});
          gallery.locked = !gallery.locked;
          if (!gallery.locked) { gallery.manualOrder = true; delete gallery.pin; }
          else if (cell && grid?.dataset.galleryFiltered !== 'true') {
            const [page, x, y] = cell.split(',').map(Number);
            gallery.pin = { ...gallery.pin, [device]: { page, x, y } };
          }
        });
        select({ kind: 'gallery', index });
        document.querySelector<HTMLElement>(`[data-gallery-edit-index="${index}"] [data-gallery-lock]`)?.focus({ preventScroll: true });
      }
    } else if (e.detail === 0 && galleryTile(e.target)) {
      select({ kind: 'gallery', index: Number(galleryTile(e.target)?.dataset.galleryEditIndex) });
    }
    e.preventDefault(); e.stopPropagation();
  }, true);
  const startTileDrag = (tile: HTMLElement, start: PointerEvent) => {
    let dragged = false;
    let hover: HTMLElement | null | undefined;
    const index = Number(tile.dataset.galleryEditIndex);
    const move = (event: PointerEvent) => {
      if (event.pointerId !== start.pointerId || (!dragged && Math.hypot(event.clientX - start.clientX, event.clientY - start.clientY) < 8)) return;
      dragged = true;
      tile.classList.add('is-drag-source');
      const next = galleryTile(document.elementFromPoint(event.clientX, event.clientY));
      if (next !== hover) { hover?.classList.remove('is-drop-target'); next?.classList.add('is-drop-target'); hover = next; }
    };
    const finish = (event: PointerEvent) => {
      if (event.pointerId !== start.pointerId) return;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
      tile.classList.remove('is-drag-source');
      hover?.classList.remove('is-drop-target');
      if (!dragged || event.type === 'pointercancel') return;
      const destination = galleryTile(document.elementFromPoint(event.clientX, event.clientY));
      const box = destination?.getBoundingClientRect();
      if (!destination || !box || box.width < 112 || box.height < 76) {
        status(locale() === 'vi' ? 'Không đủ chỗ trống cho ảnh ở vị trí này.' : 'Not enough space for an image in this position.', true);
        return;
      }
      moveGalleryTile(ctx, index, Number(destination.dataset.galleryEditIndex));
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
  };
  document.addEventListener('pointerdown', (e) => {
    if (inUi(e.target) || e.button !== 0) return;
    const tile = galleryTile(e.target);
    if (tile && !(e.target as Element).closest('[data-gallery-lock]')) {
      // border / corner of a picture: resize its frame (Alt = crop from the centre instead)
      const edge = edgeAt(tile, e.clientX, e.clientY, e.pointerType === 'touch');
      if (edge) {
        if (e.altKey || !startGalleryResize(ctx, tile, edge, e)) startEdgeCrop(ctx, tile, edge, e);
        select({ kind: 'gallery', index: Number(tile.dataset.galleryEditIndex) }); e.stopPropagation(); return;
      }
    }
    if (tile && !(e.target as Element).closest('[data-gallery-lock]')) startTileDrag(tile, e);
    e.stopPropagation();
    const picked = hit(e.clientX, e.clientY, e.target);
    if (e.shiftKey && isGeo(picked)) { toggleGroup(picked); return; }
    select(picked);
  }, true);
  document.addEventListener('dblclick', (e) => { const tile = galleryTile(e.target); if (tile && !inUi(e.target) && !edgeAt(tile, e.clientX, e.clientY)) resetCrop(ctx, tile); });
  let hovered: HTMLElement | null = null;
  addEventListener('pointermove', (e) => {
    const t = !inUi(e.target) && !(e.target as HTMLElement).closest?.('[data-gallery-lock]') ? galleryTile(e.target) : null;
    markEdge(t ?? null, t ? edgeAt(t, e.clientX, e.clientY) : '');
    const h = inUi(e.target) ? null : ((e.target as HTMLElement).closest?.('[data-edit]') as HTMLElement | null);
    if (h !== hovered) { hovered?.classList.remove('ed-hover'); hovered = h; hovered?.classList.add('ed-hover'); }
  }, { passive: true });

  /* ── move / scale / rotate ── */
  box.addEventListener('pointerdown', (e) => {
    if (!sel) return;
    e.preventDefault(); e.stopPropagation();
    const mode = (e.target as HTMLElement).dataset.h ?? 'move';
    const ms = members();
    if (ms.length > 1 && mode !== 'move') return;
    const r = rectOf(sel)!; const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const c0 = { x: 0, y: 0, scale: 1, rot: 0, ...(cur() as any) };
    const starts = ms.map((m) => ({ m, c0: { x: 0, y: 0, ...(refOf(m) as any) } }));
    const d0 = Math.hypot(e.clientX - cx, e.clientY - cy) || 1; const a0 = Math.atan2(e.clientY - cy, e.clientX - cx);
    const startX = e.clientX, startY = e.clientY;
    ctx.commit(() => {}, { geo: true });   // one undo step for the whole gesture
    box.setPointerCapture(e.pointerId);
    const move = (m: PointerEvent) => {
      if (!cur()) return;
      if (mode === 'move') {
        let dx = m.clientX - startX, dy = m.clientY - startY;
        if (m.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
        for (const s of starts) { const o: any = refOf(s.m); o.x = Math.round(s.c0.x + dx); o.y = Math.round(s.c0.y + dy); }
      } else if (mode === 'rot') {
        const o: any = cur();
        let deg = c0.rot + ((Math.atan2(m.clientY - cy, m.clientX - cx) - a0) * 180) / Math.PI;
        if (m.shiftKey) deg = Math.round(deg / 15) * 15;
        o.rot = Math.round(deg * 10) / 10;
      } else {
        const o: any = cur();
        o.scale = Math.round(clamp(c0.scale * (Math.hypot(m.clientX - cx, m.clientY - cy) / d0), 0.1, 5) * 100) / 100;
      }
      rt.layout = layout; applyLayout(layout, rt.legacyWorks); refreshBar(); syncGeoFields();
    };
    const up = (u: PointerEvent) => {
      box.removeEventListener('pointermove', move); box.removeEventListener('pointerup', up); renderSide();
      // a click (no drag) on the box picks whatever is underneath it: that is how a block inside a big selected block is chosen
      if (mode === 'move' && Math.hypot(u.clientX - startX, u.clientY - startY) < 4) {
        box.style.pointerEvents = 'none';
        const under = document.elementFromPoint(u.clientX, u.clientY);
        box.style.pointerEvents = '';
        const t = under && !inUi(under) ? hit(u.clientX, u.clientY, under) : null;
        if (!t) return;
        if (isGeo(t) && u.shiftKey) toggleGroup(t);
        else if (!isGeo(t) || ms.length > 1 || keyOf(t) !== keyOf(ms[0])) select(t);
      }
    };
    box.addEventListener('pointermove', move); box.addEventListener('pointerup', up);
  });
  addEventListener('keydown', (e) => {
    const typing = (e.target as HTMLElement)?.matches?.('input, textarea, select');
    // ô chữ của Story tự hoàn tác theo trình duyệt
    if ((e.ctrlKey || e.metaKey) && /^[zy]$/i.test(e.key) && tab === 'story') return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); step(e.shiftKey ? redo : undo, e.shiftKey ? undo : redo); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); step(redo, undo); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); void save(); return; }
    if (typing || !sel) return;
    if (e.key === 'Escape') select(null);
    const d = e.shiftKey ? 10 : 1; const dir = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] }[e.key];
    if (dir && members().length) {
      e.preventDefault();
      ctx.commit(() => { for (const m of members()) { const o = refOf(m); o.x = (o.x ?? 0) + dir[0]; o.y = (o.y ?? 0) + dir[1]; } }, { geo: true, coalesce: 'nudge' });
      syncGeoFields();
    }
  });

  /* ── inspector ── */
  let geoInputs: Record<string, HTMLInputElement> = {};
  function syncGeoFields() {
    const o: any = cur(); if (!o) return;
    const v: any = { x: o.x ?? 0, y: o.y ?? 0, scale: o.scale ?? 1, rot: o.rot ?? 0 };
    for (const [k, input] of Object.entries(geoInputs)) if (document.activeElement !== input) input.value = String(Math.round(v[k] * 100) / 100);
  }
  function transform(): HTMLElement {
    const o: any = cur() ?? {};
    const set = (k: string) => (v: number) => ctx.commit(() => { (cur() as any)[k] = v; }, { geo: true, coalesce: `geo-${k}` });
    const rows = [numField('X', o.x ?? 0, set('x'), { unit: 'px' }), numField('Y', o.y ?? 0, set('y'), { unit: 'px' }), numField('Scale', o.scale ?? 1, set('scale'), { step: 0.05, min: 0.1, max: 5 }), numField('Rotate', o.rot ?? 0, set('rot'), { unit: '°' })];
    geoInputs = Object.fromEntries(['x', 'y', 'scale', 'rot'].map((k, i) => [k, rows[i].querySelector('input')!]));
    return section('Move · scale · rotate', hint('Drag the box on the page: body = move, corners = scale, top dot = rotate. Arrow keys nudge. Shift+click adds more elements, then use the Align bar. ' + (isDesktop() ? 'This is the desktop layout — phones have their own (open “📱 Mobile” in the top bar).' : 'This is the phone layout — the desktop layout is not affected.')), ...rows,
      button('Reset', () => { ctx.commit(() => { if (sel?.kind === 'el') delete geoOf(layout).elements[sel.id]; }, { geo: true }); renderSide(); }));
  }
  function textInspector(t: Extract<Target, { kind: 'el' }>) {
    if (t.el.dataset.editType === 'panel') { const d = docImport(t); return d ? el('div', { class: 'ed-panel' }, d, transform()) : transform(); }
    const o = (layout.elements[t.id] ??= {});
    const dev = geoOf(layout).elements[t.id] ?? {};   // size + visibility belong to the current screen (desktop or phone)
    const loc = locale();
    const original = t.el.dataset.editOrig ?? '';
    const area = textArea(o.text?.[loc] ?? original, (v) => ctx.commit(() => { ((layout.elements[t.id] ??= {}).text ??= {})[loc] = v; }, { coalesce: `txt-${t.id}` }), { rows: 4 });
    const fonts = [{ value: '', label: 'Default' }, ...Object.keys(FONT_STACKS).map((f) => ({ value: f, label: f }))];
    const set = (patch: Partial<ElOverride>) => ctx.commit(() => { Object.assign((layout.elements[t.id] ??= {}), patch); }, { coalesce: `st-${t.id}-${Object.keys(patch)[0]}` });
    const setDev = (patch: Partial<ElOverride>) => ctx.commit(() => { Object.assign((geoOf(layout).elements[t.id] ??= {}), patch); }, { coalesce: `dv-${t.id}-${Object.keys(patch)[0]}` });
    const cs = getComputedStyle(t.el);
    return el('div', { class: 'ed-panel' },
      section(`Text (${loc.toUpperCase()})`, hint('Text, font, weight and colour are shared by desktop and phone. Enter = new line. Put *asterisks* around words to make them italic. This text is saved for the current language only.'), area,
        button('Back to original text', () => { ctx.commit(() => { delete (layout.elements[t.id] ??= {}).text; }); renderSide(); })),
      section('Style',
        selectField('Font', (o.font ?? '') as string, fonts, (v) => set({ font: v || undefined })),
        numField(isDesktop() ? 'Size' : 'Size (phone)', dev.size ?? (isDesktop() ? undefined : o.size) ?? Math.round(parseFloat(cs.fontSize)), (v) => setDev({ size: v }), { unit: 'px', min: 8, max: 240 }),
        selectField('Weight', String(o.weight ?? ''), [{ value: '', label: 'Default' }, ...['300', '400', '500', '600', '700'].map((w) => ({ value: w, label: w }))], (v) => set({ weight: v ? Number(v) : undefined })),
        colorField('Colour', o.color ?? '#ffffff', (v) => set({ color: v }), () => set({ color: undefined })),
        checkField(isDesktop() ? 'Hide this element' : 'Hide on phone', !!(dev.hidden ?? (isDesktop() ? undefined : o.hidden)), (v) => setDev({ hidden: isDesktop() ? (v || undefined) : v }))),
      docImport(t), transform());
  }
  function docImport(t: Extract<Target, { kind: 'el' }>) {
    const key = t.el.dataset.doc as 'cv' | 'portfolio' | undefined;
    return key ? docSection(key) : null;
  }
  function docSection(key: 'cv' | 'portfolio') {
    const url = layout.docs[key];
    const set = (v: string) => ctx.commit((l) => { l.docs[key] = v; });
    return section(key === 'cv' ? 'CV file' : 'Portfolio file',
      hint('Import a PDF (or image). Visitors click the button to read it in a zoomable window. The button stays hidden on the public site until a file is set.'),
      url ? el('p', { class: 'ed-hint', text: `Current: ${decodeURIComponent(url.split('/').pop() ?? url)}` }) : null,
      dropZone({ accept: 'application/pdf,image/*', title: key === 'cv' ? 'Import CV (PDF)' : 'Import portfolio (PDF)', sub: 'PDF, PNG, JPG or WebP · up to 50 MB',
        onFiles: async ([f]) => { try { status(`Uploading ${f.name}…`); const u = await uploadMedia(f, 'docs'); set(u); status('File added ✓'); renderSide(); } catch (e) { status((e as Error).message, true); } } }),
      textField('…or paste a link', url, (v) => set(v.trim()), { placeholder: 'https://…/cv.pdf' }),
      url ? button('Remove file', () => { set(''); renderSide(); }) : null);
  }
  let uploadingMusic = false;
  function musicPanel() {
    const vi = locale() === 'vi';
    const src = layout.audio.src;
    const preview = el('audio', { controls: true, preload: 'none', src: musicSource(src), style: 'width:100%' });
    preview.volume = layout.audio.volume;
    return section(vi ? 'Nhạc nền toàn website' : 'Site background music',
      hint(vi ? 'Tải nhạc và bấm Save để áp dụng. Khách có thể bật nhạc trên website.' : 'Upload a track and choose Save to publish. Visitors can turn on music on the site.'),
      preview,
      rangeField(vi ? 'Âm lượng chung' : 'Master volume', Math.round(layout.audio.volume * 100), (value) => {
        preview.volume = value / 100;
        ctx.commit((l) => { l.audio.volume = value / 100; }, { coalesce: 'music-volume' });
      }, { min: 0, max: 100, step: 1 }, (value) => value + '%'),
      dropZone({ accept: '.mp3,.wav,audio/mpeg,audio/wav,audio/x-wav', title: vi ? 'Tải nhạc nền' : 'Upload a soundtrack', sub: 'MP3 · WAV · 50 MB',
        onFiles: async ([file]) => {
          if (uploadingMusic) return;
          const mime = /\.wav$/i.test(file.name) ? 'audio/wav' : /\.mp3$/i.test(file.name) ? 'audio/mpeg' : '';
          if (!mime || !file.size || file.size > 50_000_000) {
            status(vi ? 'Chọn tệp MP3 hoặc WAV tối đa 50 MB.' : 'Choose an MP3 or WAV file up to 50 MB.', true);
            return;
          }
          uploadingMusic = true;
          try {
            const track = file.type === mime ? file : new File([file], file.name, { type: mime });
            const src = await ctx.upload(track, 'audio', (p) => status(`${vi ? 'Đang tải' : 'Uploading'} · ${Math.round(p * 100)}%`));
            ctx.commit((l) => { l.audio.src = src; });
            status(vi ? 'Đã tải nhạc. Bấm Save để xuất bản.' : 'Track uploaded. Choose Save to publish.');
            if (tab === 'music') renderSide();
          } catch (error) { status((error as Error).message, true); }
          finally { uploadingMusic = false; }
        } }),
      src ? button(vi ? 'Dùng lại nhạc mặc định' : 'Use the default track', () => {
        ctx.commit((l) => { l.audio.src = ''; });
        renderSide();
      }) : null);
  }
  function introSection(vi: boolean) {
    const revealUrl = layout.intro.reveal;
    return section(vi ? 'Màn hình mở đầu' : 'Opening screen',
      hint(vi ? 'Video chờ lặp ngay khi mở web, số chạy tới 100% rồi màn hình hoà tan. Hiện mỗi lần vào, tối thiểu 3 giây. Giữ video dưới khoảng 8 MB cho nhanh.' : 'The loading video loops the moment the site opens, the number counts to 100 % and the screen dissolves. Shown on every visit, at least 3 s. Keep the video under about 8 MB.'),
      checkField(vi ? 'Bật màn hình mở đầu' : 'Show the opening screen', layout.intro.enabled, (v) => ctx.commit((l) => { l.intro.enabled = v; })),
      button(vi ? 'Mở cửa sổ chỉnh video, khung PC và điện thoại, phông, thanh loading' : 'Open the designer: video, PC and phone framing, font, loading bar', () => openIntroDesigner(ctx, vi)),
      el('p', { class: 'ed-hint', text: revealUrl ? `${vi ? 'Video mở màn' : 'Reveal video'}: ${decodeURIComponent(revealUrl.split('/').pop() ?? revealUrl)}` : (vi ? 'Video mở màn (tuỳ chọn): chưa có.' : 'Reveal video (optional): none.') }),
      dropZone({ accept: 'video/mp4,video/webm', title: vi ? 'Video mở màn (tuỳ chọn)' : 'Reveal video (optional)', sub: 'MP4 · WebM · 50 MB',
        onFiles: async ([f]) => { try { status(`${vi ? 'Đang tải' : 'Uploading'} ${f.name}…`); const u = await ctx.upload(f, 'intro', (p) => status(`${vi ? 'Đang tải' : 'Uploading'} · ${Math.round(p * 100)}%`)); ctx.commit((l) => { l.intro.reveal = u; }); status(vi ? 'Đã tải. Bấm Save để xuất bản.' : 'Uploaded. Choose Save to publish.'); renderSide(); } catch (e) { status((e as Error).message, true); } } }),
      revealUrl ? button(vi ? 'Xoá video mở màn' : 'Remove reveal video', () => { ctx.commit((l) => { l.intro.reveal = ''; }); renderSide(); }) : null,
      button(vi ? 'Xem thử trên web (lưu cài đặt, mở tab mới)' : 'Preview on the site (opens a tab)', () => { try { localStorage.setItem('jiro-intro', JSON.stringify(layout.intro)); } catch { /* optional */ } window.open('/', '_blank'); }));
  }
  /* ── several elements at once ── */
  function groupPanel() {
    const nameOf = (m: GeoTarget) => (m.kind === 'el' ? (m.el.dataset.editLabel ?? m.id) : 'Character');
    return el('div', { class: 'ed-panel' },
      el('div', { class: 'ed-side__head' }, el('b', { text: `${group.length} ${vi ? 'phần tử đã chọn' : 'selected'}` }), button('✕', () => select(null), 'ed-mini')),
      section(vi ? 'Nhóm' : 'Group',
        hint(vi ? 'Shift+click để thêm hoặc bớt. Kéo khung để di chuyển cả nhóm, phím mũi tên để nhích. Thanh Align ở phía trên để căn hàng.' : 'Shift+click adds or removes one. Drag the box to move them all, arrow keys nudge. Use the Align bar at the top to line them up.'),
        el('div', { class: 'ed-list' }, ...group.map((m) => el('button', { type: 'button', class: 'ed-btn', text: '✕  ' + nameOf(m), title: vi ? 'Bỏ khỏi nhóm' : 'Remove from group', onClick: () => toggleGroup(m) }))),
        button(vi ? 'Đặt lại vị trí cả nhóm' : 'Reset all positions', () => {
          ctx.commit(() => { for (const m of group) { if (m.kind === 'el') delete geoOf(layout).elements[m.id]; else { const o: any = refOf(m); delete o.x; delete o.y; delete o.scale; delete o.rot; } } }, { geo: true });
          renderSide();
        })));
  }
  const ALIGN: { op: AlignOp; vi: string; en: string; art: number[][] }[] = [
    { op: 'l', en: 'Align left', vi: 'Căn trái', art: [[2, 1, 1.4, 14], [5, 3, 9, 3.4], [5, 9, 6, 3.4]] },
    { op: 'cx', en: 'Centre horizontally', vi: 'Căn giữa ngang', art: [[7.3, 1, 1.4, 14], [3, 3, 10, 3.4], [5, 9, 6, 3.4]] },
    { op: 'r', en: 'Align right', vi: 'Căn phải', art: [[12.6, 1, 1.4, 14], [2, 3, 9, 3.4], [5, 9, 6, 3.4]] },
    { op: 't', en: 'Align top', vi: 'Căn trên', art: [[1, 2, 14, 1.4], [3, 5, 3.4, 9], [9, 5, 3.4, 6]] },
    { op: 'cy', en: 'Centre vertically', vi: 'Căn giữa dọc', art: [[1, 7.3, 14, 1.4], [3, 3, 3.4, 10], [9, 5, 3.4, 6]] },
    { op: 'b', en: 'Align bottom', vi: 'Căn dưới', art: [[1, 12.6, 14, 1.4], [3, 2, 3.4, 9], [9, 5, 3.4, 6]] },
    { op: 'dh', en: 'Distribute horizontally (3+)', vi: 'Chia đều ngang (từ 3)', art: [[1.5, 1, 1.4, 14], [12.6, 1, 1.4, 14], [6, 4, 4, 8]] },
    { op: 'dv', en: 'Distribute vertically (3+)', vi: 'Chia đều dọc (từ 3)', art: [[1, 1.5, 14, 1.4], [1, 12.6, 14, 1.4], [4, 6, 8, 4]] },
  ];
  function alignIcon(art: number[][]) {
    const ns = 'http://www.w3.org/2000/svg'; const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16'); svg.setAttribute('width', '16'); svg.setAttribute('height', '16'); svg.setAttribute('aria-hidden', 'true');
    for (const [x, y, w, h] of art) { const r = document.createElementNS(ns, 'rect'); Object.entries({ x, y, width: w, height: h, rx: 0.6, fill: 'currentColor' }).forEach(([k, v]) => r.setAttribute(k, String(v))); svg.append(r); }
    return svg;
  }
  const alignButtons = ALIGN.map((a) => {
    const b = el('button', { type: 'button', class: 'ed-align__btn', title: vi ? a.vi : a.en, 'aria-label': vi ? a.vi : a.en, 'data-op': a.op, onClick: () => doAlign(a.op) });
    b.append(alignIcon(a.art)); return b;
  });
  const alignMode = el('button', { type: 'button', class: 'ed-align__mode', onClick: () => { alignScreen = !alignScreen; renderAlign(); } });
  alignBar.append(el('b', { class: 'ed-align__label', text: vi ? 'Căn hàng' : 'Align' }), ...alignButtons.slice(0, 6), el('i', { class: 'ed-align__sep' }), ...alignButtons.slice(6), el('i', { class: 'ed-align__sep' }), alignMode);
  function renderAlign() {
    const n = members().length;
    alignBar.hidden = n < 1;
    const toScreen = alignScreen || n === 1;
    alignButtons.forEach((b) => { b.disabled = b.dataset.op === 'dh' || b.dataset.op === 'dv' ? n < 3 : n < 1; });
    alignMode.textContent = toScreen ? (vi ? 'Theo: màn hình' : 'To: screen') : (vi ? 'Theo: nhóm chọn' : 'To: selection');
    alignMode.disabled = n < 2; alignMode.setAttribute('aria-pressed', String(toScreen));
  }
  /** Moves every selected element so its on-screen box meets the target; two correction passes absorb parents that scale or rotate. */
  function doAlign(op: AlignOp) {
    const ms = members(); if (!ms.length) return;
    const rects = ms.map((m) => rectOf(m));
    if (rects.some((r) => !r || (!r.width && !r.height))) { status(vi ? 'Có phần tử đang bị ẩn nên không căn được.' : 'One of the elements is hidden, so it cannot be aligned.', true); return; }
    const boxes = rects as Box[];
    const toScreen = alignScreen || ms.length === 1;
    const ref: Box = toScreen ? { left: 0, top: 0, width: innerWidth, height: innerHeight } : union(boxes);
    const goal = alignTargets(op, boxes, ref);
    const key = 'align-' + Date.now();
    let want = goal.map((g, i) => ({ dx: g.left - boxes[i].left, dy: g.top - boxes[i].top }));
    for (let pass = 0; pass < 3; pass++) {
      if (want.every((w) => Math.abs(w.dx) < 0.6 && Math.abs(w.dy) < 0.6)) break;
      const delta = want;
      ctx.commit(() => { ms.forEach((m, i) => { const o = refOf(m); o.x = Math.round((o.x ?? 0) + delta[i].dx); o.y = Math.round((o.y ?? 0) + delta[i].dy); }); }, { geo: true, coalesce: key });
      want = ms.map((m, i) => { const r = rectOf(m)!; return { dx: goal[i].left - r.left, dy: goal[i].top - r.top }; });
    }
    syncGeoFields(); renderSide();
    status(vi ? `Đã căn ${ms.length} phần tử` : `Aligned ${ms.length} element${ms.length > 1 ? 's' : ''}`);
  }

  /* ── bảng bên phải: chỉ những thứ chỉnh được của tab đang mở, từ tổng quát đến chi tiết ── */
  const editables = () => [...document.querySelectorAll<HTMLElement>('[data-edit]')];
  const elementButtons = (match: (id: string) => boolean) => editables().filter((n) => match(n.dataset.edit!)).map((node) =>
    button(node.dataset.editLabel ?? node.dataset.edit!, () => {
      node.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
      select({ kind: 'el', id: node.dataset.edit!, el: node });
    }));
  const textFold = (prefix: string, title: string, open = false) => {
    const list = elementButtons((id) => id.split('.')[0] === prefix);
    return list.length ? fold(title, { open }, el('div', { class: 'ed-list' }, ...list)) : null;
  };
  const list = (...kids: Node[]) => el('div', { class: 'ed-list' }, ...kids);
  const T = (en: string, v: string) => (vi ? v : en);
  function tabContent(): (Node | null)[] {
    switch (tab) {
      case 'home': return [
        readinessCard(readinessItems(layout, {
          works: () => openTab('works', undefined, () => select({ kind: 'work', index: 0 })),
          process: () => openTab('home', 'process', () => select({ kind: 'breakdown' })),
          hero: () => openTab('home', 'hero', () => select({ kind: 'char' })),
          about: () => openTab('about'),
        })),
        fold(T('Whole site', 'Toàn trang'), {}, list(...elementButtons((id) => id.startsWith('site.'))), introSection(vi)),
        section(T('Blocks on this page', 'Khối trên trang'), list(
          button(T('Hero character and 2D rig', 'Nhân vật hero và rig 2D'), () => { scrollToId('hero'); select({ kind: 'char' }); }),
          button(T('Process slider', 'Thanh quá trình'), () => { scrollToId('process'); select({ kind: 'breakdown' }); }))),
        textFold('hero', T('Text · Hero', 'Chữ · Hero')),
        textFold('services', T('Text · Hire teaser', 'Chữ · Mời làm việc')),
      ];
      case 'works': return [textFold('works', T('Text · Works', 'Chữ · Tác phẩm')), worksPanel(ctx)];
      case 'models': return [modelsPanel(ctx, studio!)];
      case 'gallery': return [textFold('illustration', T('Text · Gallery', 'Chữ · Gallery')), galleryPanel(ctx, sel?.kind === 'gallery' ? sel.index : galleryIndex())];
      case 'about': return [
        docSection('cv'), docSection('portfolio'),
        section(T('Lists', 'Danh sách'), list(button(T('Skills and tools', 'Kỹ năng và công cụ'), () => select({ kind: 'skills' })), button(T('Channels', 'Kênh liên hệ'), () => select({ kind: 'channels' })))),
        textFold('about', T('Text · About', 'Chữ · Giới thiệu'), true),
        textFold('studio', T('Text · Studio', 'Chữ · Studio')),
        textFold('skills', T('Text · Skills', 'Chữ · Kỹ năng')),
      ];
      case 'contact': return [
        section(T('Lists', 'Danh sách'), list(button(T('Channels', 'Kênh liên hệ'), () => select({ kind: 'channels' })))),
        textFold('contact', T('Text · Contact', 'Chữ · Liên hệ'), true),
      ];
      case 'music': return [musicPanel()];
      case 'story': return [storyPanel({
        status, changed: refreshBar,
        published: () => layout.intro.story,
        setPublished: (on) => ctx.commit((l) => { l.intro.story = on; }),
      })];
    }
  }
  const tabName = () => { const def = TABS.find((x) => x.id === tab)!; return vi ? def.vi : def.en; };
  function renderSide() {
    const keep = side.scrollTop;
    side.replaceChildren();
    side.dataset.tab = tab;
    geoInputs = {};
    if (group.length > 1) side.append(groupPanel());
    else if (sel && DETAIL.has(sel.kind)) {
      const title = sel.kind === 'el' ? (sel.el.dataset.editLabel ?? sel.id) : ({ char: T('Character', 'Nhân vật'), price: 'Services & pricing', skills: T('Skills', 'Kỹ năng'), channels: T('Channels', 'Kênh liên hệ'), breakdown: T('Process slider', 'Quá trình') } as Record<string, string>)[sel.kind];
      side.append(
        el('div', { class: 'ed-side__head' }, button(`‹ ${tabName()}`, () => select(null), 'ed-mini ed-back'), el('b', { text: title })),
        sel.kind === 'el' ? textInspector(sel) : sel.kind === 'char' ? characterPanel(ctx) : sel.kind === 'price' ? pricingPanel(ctx) : sel.kind === 'skills' ? skillsPanel(ctx) : sel.kind === 'channels' ? channelsPanel(ctx) : breakdownPanel(ctx));
    } else {
      side.append(el('div', { class: 'ed-side__head' }, el('b', { text: tabName() })), el('div', { class: 'ed-panel ed-index' }, ...tabContent().filter((n): n is Node => !!n)));
    }
    side.scrollTop = keep;
  }
  // the "current page" in the character panel follows scrolling
  let lastScene = scene();
  new MutationObserver(() => { if (scene() !== lastScene) { lastScene = scene(); if (sel?.kind === 'char' && !side.contains(document.activeElement)) renderSide(); } }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-scene'] });

  syncStage();
  if (tab === 'gallery') select({ kind: 'gallery', index: galleryIndex() });
  else renderSide();
  refreshBar();
  mountInbox(ctx);
  // the custom star cursor hides the real one, which makes the editor impossible to use
  document.documentElement.classList.remove('has-cursor');
  new MutationObserver(() => { if (document.documentElement.classList.contains('has-cursor')) document.documentElement.classList.remove('has-cursor'); }).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  (window as any).__editor = { ctx, select, writeSession };
}
