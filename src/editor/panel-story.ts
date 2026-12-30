/** Tab "Story 3D" của trình chỉnh web: sửa câu chuyện ở /world, lưu vào `site_settings` khóa `story` (chỉ phần khác mặc định).
 *  Bản nháp được ghi vào localStorage ngay khi sửa để khung chơi thử bên cạnh đổi theo. */
import { uploadMedia } from '../lib/media';
import { accessToken } from '../lib/session';
import { rest } from '../lib/supabase-public';
import {
  ANIM_SLOTS, DEFAULT_STORY, GROUPS, LINE_GROUPS, diffStory, mergeStory, safeUrl,
  type AnimOverride, type AnimSlot, type L, type Question, type Story,
} from '../story/data/story-data';
import { clone, el } from './dom';
import { button, hint, section } from './fields';

export const DRAFT_KEY = 'jiro-story-draft';

export type StoryEnv = {
  status(message: string, error?: boolean): void;
  /** Gọi sau mỗi lần sửa để thanh trên cập nhật nút Save. */
  changed(): void;
  /** Story có đang hiện cho khách không (lưu chung với layout). */
  published(): boolean;
  setPublished(on: boolean): void;
};

let story: Story = mergeStory({});
let saved = '{}';
let loaded = false;
let loading: Promise<void> | null = null;
let tab = 'rules';
let env: StoryEnv;
const open = new Set<string>(['group:Di chuyển']);
/** Tên clip đọc được từ file .glb, theo link. */
const clipNames = new Map<string, string[]>();

/* ── tiện ích ── */
const status = (text: string, error = false) => env.status(text, error);
const lang = (value: L): L => ({ vi: value.vi.trim() || value.en.trim(), en: value.en.trim() || value.vi.trim() });
export const storyDirty = () => loaded && JSON.stringify(diffStory(clean(story))) !== saved;

let draftTimer = 0;
function writeDraft() {
  clearTimeout(draftTimer);
  draftTimer = 0;
  try { localStorage.setItem(DRAFT_KEY, JSON.stringify(diffStory(clean(story)))); }
  catch { status('Trình duyệt chặn lưu nháp, khung chơi thử không đổi theo được.', true); }
}
/** Ghi nháp ngay (trước khi mở hoặc tải lại khung chơi thử). */
export const flushStoryDraft = () => { if (loaded) writeDraft(); };
const changed = () => {
  if (!draftTimer) draftTimer = window.setTimeout(writeDraft, 250);
  env.changed();
};

/** Bỏ dòng trống, thiếu tiếng nào thì dùng tiếng kia. */
function clean(source: Story): Story {
  const out = clone(source);
  for (const key of Object.keys(out.lines)) {
    const kept = out.lines[key].map(lang).filter((v) => v.vi);
    out.lines[key] = kept.length ? kept : clone(DEFAULT_STORY.lines[key]);
  }
  const questions = (list: Question[]) => list.map((q) => ({ ...q, q: lang(q.q), options: q.options.map((o) => ({ ...o, t: lang(o.t), reply: lang(o.reply) })).filter((o) => o.t.vi) })).filter((q) => q.q.vi && q.options.length);
  out.questions = questions(out.questions);
  out.riddles = questions(out.riddles);
  out.clues = out.clues.map((c) => ({ title: lang(c.title), text: lang(c.text) }));
  return out;
}
function problems(): string[] {
  const out: string[] = [];
  if (!/^[1-9]{4}$/.test(story.code)) out.push('Mật mã phải gồm đúng 4 chữ số từ 1 đến 9.');
  clean(story).riddles.forEach((r, i) => { if (!r.options.some((o) => o.ok)) out.push(`Câu đố ${i + 1} chưa đánh dấu đáp án đúng.`); });
  return out;
}

/* ── ô nhập ── */
const field = (label: string, control: Node) => el('label', { class: 'ed-field' }, el('span', { text: label }), control);
function input(label: string, value: string, set: (v: string) => void, props: Record<string, unknown> = {}) {
  return field(label, el('input', { type: 'text', class: 'ed-input', maxlength: 600, ...props, value, oninput: (e: Event) => { set((e.target as HTMLInputElement).value); changed(); } }));
}
function area(label: string, value: string, set: (v: string) => void) {
  return field(label, el('textarea', { rows: 2, class: 'ed-input ed-textarea', maxlength: 600, value, oninput: (e: Event) => { set((e.target as HTMLTextAreaElement).value); changed(); } }));
}
const pair = (name: string, value: L, ...extra: Node[]) => el('div', { class: 'story-pair' },
  area(`${name} (tiếng Việt)`, value.vi, (v) => { value.vi = v; }), area(`${name} (English)`, value.en, (v) => { value.en = v; }), ...extra);
const small = (text: string, onclick: () => void, label?: string) => el('button', { class: 'ed-mini story-small', type: 'button', text, 'aria-label': label, onclick });
const check = (label: string, checked: boolean, set: (v: boolean) => void) =>
  el('label', { class: 'ed-check' }, el('input', { type: 'checkbox', checked, onchange: (e: Event) => set((e.target as HTMLInputElement).checked) }), el('span', { text: label }));
const select = (label: string, value: string, options: [string, string][], set: (v: string) => void) =>
  field(label, el('select', { class: 'ed-input', onchange: (e: Event) => set((e.target as HTMLSelectElement).value) },
    ...options.map(([id, text]) => el('option', { value: id, text, selected: id === value }))));

/** Khối tự vẽ lại khi thêm hoặc xóa dòng, không đụng phần còn lại của bảng. */
function live(build: (redraw: () => void) => Node[], className = '') {
  const box = el('div', { class: className });
  const redraw = () => { box.replaceChildren(...build(() => { redraw(); changed(); })); };
  redraw();
  return box;
}
function details(key: string, className: string, summary: Node[], body: () => Node) {
  const node = el('details', { class: className, 'data-key': key }, el('summary', {}, ...summary));
  let built = false;
  const build = () => { if (!built) { built = true; node.append(body()); } };
  node.addEventListener('toggle', () => { if (node.open) { open.add(key); build(); } else open.delete(key); });
  if (open.has(key)) { node.open = true; build(); }
  return node;
}

async function upload(file: File, types: RegExp): Promise<string | null> {
  if (!types.test(file.name)) { status('Sai loại file.', true); return null; }
  try {
    status(`Đang tải ${file.name}…`);
    const url = await uploadMedia(file, 'story', (f) => status(`Đang tải ${file.name}: ${Math.round(f * 100)}%`));
    status('Đã tải xong. Bấm Save để đưa lên web.');
    return url;
  } catch (e) { status((e as Error).message, true); return null; }
}
const fileInput = (label: string, accept: string, done: (file: File) => void) =>
  field(label, el('input', { type: 'file', class: 'ed-input', accept, onchange: (e: Event) => { const file = (e.target as HTMLInputElement).files?.[0]; if (file) done(file); } }));

/** Tên các animation trong file .glb (đọc phần JSON ở đầu file). */
async function glbClips(file: File): Promise<string[]> {
  try {
    const head = new DataView(await file.slice(0, 20).arrayBuffer());
    if (head.getUint32(0, true) !== 0x46546c67) return [];
    const json = JSON.parse(await file.slice(20, 20 + head.getUint32(12, true)).text());
    return (json.animations ?? []).map((a: { name?: string }) => a.name ?? '').filter(Boolean);
  } catch { return []; }
}

/* ── tab Animation ── */
const usedFiles = () => [...new Set(Object.values(story.anims).map((a) => a.url).filter(Boolean) as string[])];
/** Ghi một mục chỉnh; bằng mặc định thì bỏ đi. */
function override<K extends keyof AnimOverride>(slot: AnimSlot, key: K, value: AnimOverride[K], fallback?: AnimOverride[K]) {
  const next: AnimOverride = { ...story.anims[slot.id] };
  if (value === undefined || value === '' || value === fallback) delete next[key]; else next[key] = value;
  if (Object.keys(next).length) story.anims[slot.id] = next; else delete story.anims[slot.id];
  changed();
}
const spec = (s: AnimSlot) => [
  `${s.frames} frame ở 30 fps`, s.loop ? 'Loop' : 'One-shot', s.layer === 'upper' ? 'UpperBody' : 'FullBody', `blend ${s.blend}s`,
  s.event ? `${s.event} ở giây ${s.eventTime}` : '', s.seam ?? '',
].filter(Boolean).join(' · ');

/** Đứng và đi đã có clip đi kèm nhân vật. */
const BUILT_IN = ['MC_Idle_Base', 'MC_Walk_Guide'];
const countText = () => {
  const mc = ANIM_SLOTS.filter((s) => s.actor === 'mc');
  return `Đã tải file riêng cho ${mc.filter((s) => story.anims[s.id]?.url).length}/${mc.length} khe của nhân vật. Khe chưa có file vẫn chạy bằng clip có sẵn hoặc dáng tạm. Bộ xương Mixamo, 30 fps, một file có thể chứa nhiều clip và dùng cho nhiều khe.`;
};
const paintCount = () => { const node = document.querySelector('[data-count]'); if (node) node.textContent = countText(); };

function slotPanel(slot: AnimSlot) {
  const chip = el('span', { class: 'story-chip' });
  const paint = () => {
    const file = slot.actor === 'mc' ? !!story.anims[slot.id]?.url : !!story.handsUrl;
    chip.classList.toggle('is-file', file);
    chip.textContent = file ? 'Có file' : BUILT_IN.includes(slot.id) ? 'Clip có sẵn' : 'Dáng tạm';
    paintCount();
  };
  paint();
  return details(`slot:${slot.id}`, 'story-slot', [el('b', { text: slot.label }), el('code', { text: slot.id }), chip], () => live((redraw) => {
    paint();
    const a = story.anims[slot.id] ?? {};
    const kids: Node[] = [hint(`Dùng khi: ${slot.when}. Cần: ${spec(slot)}.`)];
    if (slot.actor === 'hands') {
      kids.push(hint('Tay người chơi dùng chung một file .glb (tải ở tab Cài đặt). Đặt tên clip trong file đúng bằng tên khe, hoặc ghi tên khác dưới đây.'));
      kids.push(input('Tên clip trong file tay', a.clip ?? '', (v) => override(slot, 'clip', v.trim()), { placeholder: slot.id }));
      return kids;
    }
    const base = BUILT_IN.includes(slot.id);
    kids.push(fileInput('Tải file animation (.glb hoặc .fbx, tối đa 50 MB)', '.glb,.fbx', async (file) => {
      const names = /\.glb$/i.test(file.name) ? await glbClips(file) : [];
      const url = await upload(file, /\.(glb|fbx)$/i);
      if (!url) return;
      clipNames.set(url, names);
      override(slot, 'url', url);
      override(slot, 'clip', names.includes(slot.id) ? slot.id : names[0] ?? '');
      redraw();
    }));
    const files = `files-${slot.id}`;
    kids.push(input('Hoặc dán link file (https hoặc /đường-dẫn)', a.url ?? '', (v) => { override(slot, 'url', safeUrl(v.trim())); paint(); }, { list: files }),
      el('datalist', { id: files }, ...usedFiles().map((u) => el('option', { value: u }))));
    const list = `clips-${slot.id}`;
    kids.push(input('Tên clip trong file (để trống thì lấy clip đầu)', a.clip ?? '', (v) => override(slot, 'clip', v.trim()), { list }),
      el('datalist', { id: list }, ...(clipNames.get(a.url ?? '') ?? []).map((n) => el('option', { value: n }))));
    const fields = el('div', { class: 'story-fields' });
    if (!base) {
      fields.append(
        check('Lặp vòng (loop)', a.loop ?? slot.loop, (v) => override(slot, 'loop', v, slot.loop)),
        select('Phần cơ thể', a.layer ?? slot.layer, [['full', 'Toàn thân'], ['upper', 'Chỉ thân trên']], (v) => override(slot, 'layer', v as 'full' | 'upper', slot.layer)),
        input('Chuyển tiếp (giây)', String(a.blend ?? slot.blend), (v) => override(slot, 'blend', v === '' ? undefined : Number(v), slot.blend), { type: 'number', min: 0, max: 2, step: .05 }),
      );
    }
    fields.append(check('Đứng tại chỗ (in-place)', a.inPlace ?? true, (v) => override(slot, 'inPlace', v, true)));
    if (slot.event) fields.append(input(`Giây xảy ra: ${slot.event}`, String(a.eventTime ?? slot.eventTime ?? 0), (v) => override(slot, 'eventTime', v === '' ? undefined : Number(v), slot.eventTime), { type: 'number', min: 0, max: 10, step: .05 }));
    kids.push(fields);
    if (story.anims[slot.id]) kids.push(small('Bỏ file đã tải', () => { delete story.anims[slot.id]; redraw(); }));
    return kids;
  }, 'story-body'));
}
function animTab() {
  return [section('Animation theo từng tương tác',
    el('p', { class: 'ed-hint', 'data-count': true, text: countText() }),
    ...GROUPS.map((group) => details(`group:${group}`, 'story-group', [document.createTextNode(`${group} (${ANIM_SLOTS.filter((s) => s.group === group).length})`)],
      () => el('div', {}, ...ANIM_SLOTS.filter((s) => s.group === group).map(slotPanel)))))];
}

/* ── tab Lời thoại ── */
function lineRows(key: string, label: string) {
  return live((redraw) => {
    const list = story.lines[key];
    return [
      el('p', { class: 'story-key' }, `${label} `, el('code', { text: key })),
      ...list.map((value, i) => pair('Câu', value, list.length > 1 ? small('Xóa', () => { list.splice(i, 1); redraw(); }, `Xóa câu ${i + 1}: ${label}`) : el('span'))),
      ...(list.length < 8 ? [small('+ Thêm câu khác', () => { list.push({ vi: '', en: '' }); redraw(); }, `Thêm câu: ${label}`)] : []),
    ];
  }, 'story-item');
}
function linesTab() {
  return [section('Lời thoại', hint('Mỗi mục có nhiều câu thì MC chọn ngẫu nhiên, không lặp câu vừa nói. Ô để trống cả hai tiếng thì bỏ.'),
    ...LINE_GROUPS.map(([title, items]) => details(`lines:${title}`, 'story-group', [document.createTextNode(title)],
      () => el('div', {}, ...Object.entries(items).map(([key, label]) => lineRows(key, label))))))];
}

/* ── tab Câu hỏi và câu đố ── */
function questionList(list: Question[], riddle: boolean, name: string) {
  return live((redraw) => [
    ...list.map((q, i) => el('div', { class: 'story-item' },
      el('h5', { text: `${name} ${i + 1}` }),
      pair('Câu hỏi', q.q),
      ...q.options.map((o, j) => el('div', { class: 'story-item' },
        pair(`Lựa chọn ${j + 1}`, o.t),
        pair('MC đáp lại', o.reply),
        ...(riddle ? [check('Đáp án đúng', o.ok, (v) => { o.ok = v; changed(); })] : []),
        ...(q.options.length > 1 ? [small('Xóa lựa chọn', () => { q.options.splice(j, 1); redraw(); }, `Xóa lựa chọn ${j + 1} của ${name} ${i + 1}`)] : []),
      )),
      ...(q.options.length < 4 ? [small('+ Thêm lựa chọn', () => { q.options.push({ t: { vi: '', en: '' }, ok: !riddle, reply: { vi: '', en: '' } }); redraw(); })] : []),
      small(`Xóa ${name.toLowerCase()} này`, () => { list.splice(i, 1); redraw(); }, `Xóa ${name} ${i + 1}`),
    )),
    small(`+ Thêm ${name.toLowerCase()}`, () => { list.push({ id: `${riddle ? 'r' : 'q'}${Date.now().toString(36)}`, q: { vi: '', en: '' }, options: [{ t: { vi: '', en: '' }, ok: true, reply: { vi: '', en: '' } }] }); redraw(); }),
  ]);
}
const quizTab = () => [
  section('Câu đố để lấy núm số', hint('Người chơi phải trả lời đúng lần lượt tất cả câu mới được núm số. Xóa hết thì dùng lại câu mặc định.'), questionList(story.riddles, true, 'Câu đố')),
  section('Câu MC tự lại hỏi', hint('Không có đúng sai, MC đáp theo lựa chọn. Xóa hết thì dùng lại câu mặc định.'), questionList(story.questions, false, 'Câu hỏi')),
];

/* ── tab Manh mối ── */
const CLUE_PLACES = ['Cuốn nhật ký trên bàn', 'Sau khi gắn mảnh gương', 'Gầm giường', 'Hộp thiếc trên nóc tủ', 'Bệ cửa sổ', 'Đáy núm số'];
const cluesTab = () => [
  section('Mật mã hộp khóa', hint('4 chữ số, mỗi số từ 1 đến 9. Chữ trong các manh mối, số vạch ở bệ cửa và gương đổi theo mật mã. Nhớ kiểm tra lại câu chữ nếu có nhắc số bằng lời.'),
    input('Mật mã', story.code, (v) => { story.code = v.trim(); }, { maxlength: 4, inputmode: 'numeric', pattern: '[1-9]{4}' })),
  section('Sáu tờ manh mối', hint('{d1} {d2} {d3} {d4} là từng chữ số của mật mã, {tally} là số vạch khắc bằng chữ số thứ ba.'),
    ...story.clues.map((c, i) => el('div', { class: 'story-item' }, el('h5', { text: `${i + 1}. ${CLUE_PLACES[i] ?? ''}` }), pair('Tiêu đề', c.title), pair('Nội dung', c.text)))),
];

/* ── tab Tranh ── */
const paintingsTab = () => [section('Ba khung tranh ở hành lang', hint('Ảnh dọc hoặc vuông, dạng .webp, .jpg, .png. Chưa có ảnh thì khung hiện hình tạm.'),
  ...story.paintings.map((p, i) => live((redraw) => [
    el('h5', { text: `Khung ${i + 1}` }),
    ...(p.src ? [el('img', { src: p.src, alt: p.title.vi })] : []),
    fileInput('Tải ảnh', 'image/webp,image/jpeg,image/png', async (file) => { const url = await upload(file, /\.(webp|jpe?g|png)$/i); if (url) { p.src = url; redraw(); } }),
    input('Hoặc dán link ảnh', p.src, (v) => { p.src = safeUrl(v.trim()); }),
    ...(p.src ? [small('Bỏ ảnh', () => { p.src = ''; redraw(); })] : []),
    pair('Tên tranh', p.title), pair('Chú thích', p.caption),
  ], 'story-item')))];

/* ── tab Cài đặt ── */
const RULES: [keyof Story['rules'], string, number, number, number][] = [
  ['hintDelay', 'Kẹt bao nhiêu giây thì tự gợi ý', 15, 120, 1],
  ['askEvery', 'Mỗi bao nhiêu giây MC lại hỏi', 15, 600, 5],
  ['waitFar', 'Người chơi tụt xa hơn (m) thì MC đợi', 3, 10, .5],
  ['waitNear', 'Lại gần trong (m) thì MC đi tiếp', 1.2, 2.8, .1],
  ['bumpCool', 'Bao nhiêu giây thì hết giận', 5, 600, 5],
];
const VIDEO_SLOTS: ['loadingVideo' | 'loadingVideoPhone', string][] = [['loadingVideo', 'Màn hình ngang (16:9, 1920×1080)'], ['loadingVideoPhone', 'Điện thoại cầm dọc (9:16, 1080×1920)']];
const loadingBox = () => section('Video loading đầu game',
  hint('Video chạy trong lúc tải trang /world, hết video là vào game luôn. Làm khung cuối giống khung đầu game (đứng trong hành lang, MC dựa tường) thì chuyển cảnh không lộ. MP4 H.264 hoặc WebM, dài 5–8 giây, dưới 8 MB. Để trống thì dùng màn loading chữ JIRO.'),
  ...VIDEO_SLOTS.map(([key, label]) => live((redraw) => [
    el('h5', { text: label }),
    ...(story[key] ? [el('video', { src: story[key], muted: true, controls: true, playsinline: true, preload: 'metadata' })] : []),
    fileInput('Tải video (tối đa 50 MB)', 'video/mp4,video/webm', async (file) => {
      if (file.size > 50_000_000) { status('Video lớn hơn 50 MB.', true); return; }
      const url = await upload(file, /\.(mp4|webm)$/i);
      if (url) { story[key] = url; redraw(); }
    }),
    input('Hoặc dán link video', story[key], (v) => { story[key] = safeUrl(v.trim()); }),
    ...(story[key] ? [small('Bỏ video', () => { story[key] = ''; redraw(); }, `Bỏ video: ${label}`)] : []),
  ], 'story-item')));
const settingsTab = () => [
  loadingBox(),
  section('Nhịp chơi', el('div', { class: 'story-fields' }, ...RULES.map(([key, label, min, max, step]) =>
    input(label, String(story.rules[key]), (v) => { const n = Number(v); if (v !== '' && Number.isFinite(n)) story.rules[key] = n; }, { type: 'number', min, max, step })))),
  section('Bàn tay người chơi', hint('Một file .glb có sẵn bàn tay phải và các clip Player_* (tên ở nhóm "Tay người chơi"). Để trống thì dùng tay tạm.'),
    live((redraw) => [
      fileInput('Tải file tay (.glb)', '.glb', async (file) => { const url = await upload(file, /\.glb$/i); if (url) { story.handsUrl = url; redraw(); } }),
      input('Hoặc dán link', story.handsUrl, (v) => { story.handsUrl = safeUrl(v.trim()); }),
      ...(story.handsUrl ? [small('Bỏ file tay', () => { story.handsUrl = ''; redraw(); })] : []),
    ], 'story-body')),
];

/* Từ tổng quát đến chi tiết: nhịp chơi → lời và câu đố → tranh → từng animation. */
const TABS: [string, string, () => Node[]][] = [
  ['rules', 'Cài đặt', settingsTab], ['lines', 'Lời thoại', linesTab], ['quiz', 'Câu đố', quizTab],
  ['clues', 'Manh mối', cluesTab], ['paint', 'Tranh', paintingsTab], ['anim', 'Animation', animTab],
];

/* ── lưu ── */
export function loadStory(): Promise<void> {
  return (loading ??= (async () => {
    const rows = await rest<{ value: unknown }[]>('site_settings?select=value&key=eq.story', { token: await accessToken() });
    story = mergeStory(rows[0]?.value);
    saved = JSON.stringify(diffStory(clean(story)));
    loaded = true;
    writeDraft();
  })().catch((e) => { loading = null; throw e; }));
}
export async function saveStory(): Promise<void> {
  const bad = problems();
  if (bad.length) throw new Error(bad.join(' '));
  const next = clean(story), value = diffStory(next);
  const rows = await rest<unknown[]>('site_settings?on_conflict=key', { method: 'POST', token: await accessToken(), prefer: 'resolution=merge-duplicates,return=representation', body: { key: 'story', value, updated_at: new Date().toISOString() } });
  if (!rows?.length) throw new Error('Máy chủ không ghi được. Kiểm tra lại quyền admin.');
  saved = JSON.stringify(value);
  // đang gõ dở thì không thay object, tránh làm mất chữ vừa nhập trong lúc chờ máy chủ
  writeDraft();
}

export function storyPanel(environment: StoryEnv): HTMLElement {
  env = environment;
  const root = el('div', { class: 'ed-panel ed-story', 'data-story': true });
  const body = el('div', { class: 'story-tabbody' });
  const tabs = el('div', { class: 'story-tabs', role: 'tablist' });
  const paint = () => {
    tabs.replaceChildren(...TABS.map(([id, label]) => el('button', { type: 'button', role: 'tab', class: 'ed-mini', text: label, 'aria-selected': String(id === tab), onclick: () => { tab = id; paint(); } })));
    body.replaceChildren(...TABS.find(([id]) => id === tab)![2]());
  };
  root.append(
    section('Chung',
      check('Hiện Story 3D cho khách', env.published(), (v) => env.setPublished(v)),
      hint('Đang tắt thì khách không thấy nút "Press to enter" và mở /world sẽ quay về trang chủ. Bạn vẫn chơi thử được ở khung bên cạnh.'),
      button('Đưa nội dung về mặc định', () => {
        if (!confirm('Đưa toàn bộ nội dung về mặc định? Chỉ có hiệu lực sau khi bấm Save.')) return;
        story = mergeStory({});
        paint();
        changed();
      })),
    tabs, body);
  body.append(hint('Đang mở…'));
  void loadStory().then(paint, (e) => body.replaceChildren(el('p', { class: 'ed-hint is-error', text: `Không tải được nội dung: ${(e as Error).message}` })));
  return root;
}
