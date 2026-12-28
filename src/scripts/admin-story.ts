/** Trang /admin/story: sửa nội dung câu chuyện 3D, lưu vào `site_settings` khóa `story` (chỉ phần khác mặc định). */
import { el, clone } from '../editor/dom';
import { uploadMedia } from '../lib/media';
import { accessToken, authCall, readSession, toSession, writeSession } from '../lib/session';
import { rest } from '../lib/supabase-public';
import {
  ANIM_SLOTS, DEFAULT_STORY, GROUPS, LINE_GROUPS, diffStory, mergeStory, safeUrl,
  type AnimOverride, type AnimSlot, type L, type Question, type Story,
} from '../story/data/story-data';

const DRAFT_KEY = 'jiro-story-draft';
const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!;

let story: Story = mergeStory({});
let saved = '{}';
let tab = 'anim';
const open = new Set<string>(['group:Di chuyển']);
/** Tên clip đọc được từ file .glb, theo link. */
const clipNames = new Map<string, string[]>();

/* ── tiện ích ── */
const status = (text: string, error = false) => { const node = $('[data-status]'); node.textContent = text; node.classList.toggle('is-error', error); };
const dirty = () => JSON.stringify(diffStory(clean(story))) !== saved;
const changed = () => status(dirty() ? 'Có thay đổi chưa lưu.' : '');
const lang = (value: L): L => ({ vi: value.vi.trim() || value.en.trim(), en: value.en.trim() || value.vi.trim() });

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
function input(label: string, value: string, set: (v: string) => void, props: Record<string, unknown> = {}) {
  return el('label', {}, label, el('input', { type: 'text', maxlength: 600, ...props, value, oninput: (e: Event) => { set((e.target as HTMLInputElement).value); changed(); } }));
}
function area(label: string, value: string, set: (v: string) => void) {
  return el('label', {}, label, el('textarea', { rows: 2, maxlength: 600, value, oninput: (e: Event) => { set((e.target as HTMLTextAreaElement).value); changed(); } }));
}
const pair = (name: string, value: L, ...extra: Node[]) => el('div', { class: 'story-pair' },
  area(`${name} (tiếng Việt)`, value.vi, (v) => { value.vi = v; }), area(`${name} (English)`, value.en, (v) => { value.en = v; }), ...extra);
const small = (text: string, onclick: () => void, label?: string) => el('button', { class: 'story-small', type: 'button', text, 'aria-label': label, onclick });
const help = (text: string) => el('p', { class: 'admin-help', text });
const card = (title: string, ...kids: Node[]) => el('section', { class: 'admin-card' }, el('h2', { text: title }), ...kids);

/** Khối tự vẽ lại khi thêm hoặc xóa dòng, không đụng phần còn lại của trang. */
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
    status('Đã tải xong. Bấm "Lưu lên web" để dùng.');
    return url;
  } catch (e) { status((e as Error).message, true); return null; }
}
const fileInput = (label: string, accept: string, done: (file: File) => void) =>
  el('label', {}, label, el('input', { type: 'file', accept, onchange: (e: Event) => { const file = (e.target as HTMLInputElement).files?.[0]; if (file) done(file); } }));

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
    const kids: Node[] = [help(`Dùng khi: ${slot.when}. Cần: ${spec(slot)}.`)];
    if (slot.actor === 'hands') {
      kids.push(help('Tay người chơi dùng chung một file .glb (tải ở tab Cài đặt). Đặt tên clip trong file đúng bằng tên khe, hoặc ghi tên khác dưới đây.'));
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
        el('label', { class: 'story-check' }, el('input', { type: 'checkbox', checked: a.loop ?? slot.loop, onchange: (e: Event) => override(slot, 'loop', (e.target as HTMLInputElement).checked, slot.loop) }), 'Lặp vòng (loop)'),
        el('label', {}, 'Phần cơ thể', el('select', { onchange: (e: Event) => override(slot, 'layer', (e.target as HTMLSelectElement).value as 'full' | 'upper', slot.layer) },
          el('option', { value: 'full', text: 'Toàn thân', selected: (a.layer ?? slot.layer) === 'full' }),
          el('option', { value: 'upper', text: 'Chỉ thân trên', selected: (a.layer ?? slot.layer) === 'upper' }))),
        input('Chuyển tiếp (giây)', String(a.blend ?? slot.blend), (v) => override(slot, 'blend', v === '' ? undefined : Number(v), slot.blend), { type: 'number', min: 0, max: 2, step: .05 }),
      );
    }
    fields.append(el('label', { class: 'story-check' }, el('input', { type: 'checkbox', checked: a.inPlace ?? true, onchange: (e: Event) => override(slot, 'inPlace', (e.target as HTMLInputElement).checked, true) }), 'Đứng tại chỗ (in-place)'));
    if (slot.event) fields.append(input(`Giây xảy ra: ${slot.event}`, String(a.eventTime ?? slot.eventTime ?? 0), (v) => override(slot, 'eventTime', v === '' ? undefined : Number(v), slot.eventTime), { type: 'number', min: 0, max: 10, step: .05 }));
    kids.push(fields);
    if (story.anims[slot.id]) kids.push(small('Bỏ file đã tải', () => { delete story.anims[slot.id]; redraw(); }));
    return kids;
  }, 'story-body'));
}
function animTab() {
  return [card('Animation theo từng tương tác',
    el('p', { class: 'admin-help', 'data-count': true, text: countText() }),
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
  return [card('Lời thoại', help('Mỗi mục có nhiều câu thì MC chọn ngẫu nhiên, không lặp câu vừa nói. Ô để trống cả hai tiếng thì bỏ.'),
    ...LINE_GROUPS.map(([title, items]) => details(`lines:${title}`, 'story-group', [document.createTextNode(title)],
      () => el('div', {}, ...Object.entries(items).map(([key, label]) => lineRows(key, label))))))];
}

/* ── tab Câu hỏi và câu đố ── */
function questionList(list: Question[], riddle: boolean, name: string) {
  return live((redraw) => [
    ...list.map((q, i) => el('div', { class: 'story-item' },
      el('h3', { text: `${name} ${i + 1}` }),
      pair('Câu hỏi', q.q),
      ...q.options.map((o, j) => el('div', { class: 'story-item' },
        pair(`Lựa chọn ${j + 1}`, o.t),
        pair('MC đáp lại', o.reply),
        ...(riddle ? [el('label', { class: 'story-check' }, el('input', { type: 'checkbox', checked: o.ok, onchange: (e: Event) => { o.ok = (e.target as HTMLInputElement).checked; changed(); } }), 'Đáp án đúng')] : []),
        ...(q.options.length > 1 ? [small('Xóa lựa chọn', () => { q.options.splice(j, 1); redraw(); }, `Xóa lựa chọn ${j + 1} của ${name} ${i + 1}`)] : []),
      )),
      ...(q.options.length < 4 ? [small('+ Thêm lựa chọn', () => { q.options.push({ t: { vi: '', en: '' }, ok: !riddle, reply: { vi: '', en: '' } }); redraw(); })] : []),
      small(`Xóa ${name.toLowerCase()} này`, () => { list.splice(i, 1); redraw(); }, `Xóa ${name} ${i + 1}`),
    )),
    small(`+ Thêm ${name.toLowerCase()}`, () => { list.push({ id: `${riddle ? 'r' : 'q'}${Date.now().toString(36)}`, q: { vi: '', en: '' }, options: [{ t: { vi: '', en: '' }, ok: true, reply: { vi: '', en: '' } }] }); redraw(); }),
  ]);
}
const quizTab = () => [
  card('Câu đố để lấy núm số', help('Người chơi phải trả lời đúng lần lượt tất cả câu mới được núm số. Xóa hết thì dùng lại câu mặc định.'), questionList(story.riddles, true, 'Câu đố')),
  card('Câu MC tự lại hỏi', help('Không có đúng sai, MC đáp theo lựa chọn. Xóa hết thì dùng lại câu mặc định.'), questionList(story.questions, false, 'Câu hỏi')),
];

/* ── tab Manh mối ── */
const CLUE_PLACES = ['Cuốn nhật ký trên bàn', 'Sau khi gắn mảnh gương', 'Gầm giường', 'Hộp thiếc trên nóc tủ', 'Bệ cửa sổ', 'Đáy núm số'];
const cluesTab = () => [
  card('Mật mã hộp khóa', help('4 chữ số, mỗi số từ 1 đến 9. Chữ trong các manh mối, số vạch ở bệ cửa và gương đổi theo mật mã. Nhớ kiểm tra lại câu chữ nếu có nhắc số bằng lời.'),
    input('Mật mã', story.code, (v) => { story.code = v.trim(); }, { maxlength: 4, inputmode: 'numeric', pattern: '[1-9]{4}' })),
  card('Sáu tờ manh mối', help('{d1} {d2} {d3} {d4} là từng chữ số của mật mã, {tally} là số vạch khắc bằng chữ số thứ ba.'),
    ...story.clues.map((c, i) => el('div', { class: 'story-item' }, el('h3', { text: `${i + 1}. ${CLUE_PLACES[i] ?? ''}` }), pair('Tiêu đề', c.title), pair('Nội dung', c.text)))),
];

/* ── tab Tranh ── */
const paintingsTab = () => [card('Ba khung tranh ở hành lang', help('Ảnh dọc hoặc vuông, dạng .webp, .jpg, .png. Chưa có ảnh thì khung hiện hình tạm.'),
  ...story.paintings.map((p, i) => live((redraw) => [
    el('h3', { text: `Khung ${i + 1}` }),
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
const settingsTab = () => [
  card('Nhịp chơi', el('div', { class: 'story-fields' }, ...RULES.map(([key, label, min, max, step]) =>
    input(label, String(story.rules[key]), (v) => { const n = Number(v); if (v !== '' && Number.isFinite(n)) story.rules[key] = n; }, { type: 'number', min, max, step })))),
  card('Bàn tay người chơi', help('Một file .glb có sẵn bàn tay phải và các clip Player_* (tên ở nhóm "Tay người chơi"). Để trống thì dùng tay tạm.'),
    live((redraw) => [
      fileInput('Tải file tay (.glb)', '.glb', async (file) => { const url = await upload(file, /\.glb$/i); if (url) { story.handsUrl = url; redraw(); } }),
      input('Hoặc dán link', story.handsUrl, (v) => { story.handsUrl = safeUrl(v.trim()); }),
      ...(story.handsUrl ? [small('Bỏ file tay', () => { story.handsUrl = ''; redraw(); })] : []),
    ], 'story-body')),
];

const TABS: [string, string, () => Node[]][] = [
  ['anim', 'Animation', animTab], ['lines', 'Lời thoại', linesTab], ['quiz', 'Câu hỏi và câu đố', quizTab],
  ['clues', 'Manh mối và mật mã', cluesTab], ['paint', 'Tranh', paintingsTab], ['rules', 'Cài đặt', settingsTab],
];
function render() {
  $('[data-tabs]').replaceChildren(...TABS.map(([id, label]) => el('button', { type: 'button', role: 'tab', text: label, 'aria-selected': String(id === tab), onclick: () => { tab = id; render(); } })));
  $('[data-panel]').replaceChildren(...TABS.find(([id]) => id === tab)![2]());
}

/* ── lưu, xem thử ── */
async function save() {
  const bad = problems();
  if (bad.length) { status(bad.join(' '), true); return; }
  const button = $<HTMLButtonElement>('[data-save]');
  button.disabled = true;
  try {
    status('Đang lưu…');
    const next = clean(story), value = diffStory(next);
    const rows = await rest<unknown[]>('site_settings?on_conflict=key', { method: 'POST', token: await accessToken(), prefer: 'resolution=merge-duplicates,return=representation', body: { key: 'story', value, updated_at: new Date().toISOString() } });
    if (!rows?.length) throw new Error('Máy chủ không ghi được. Kiểm tra lại quyền admin.');
    story = next;
    saved = JSON.stringify(value);
    render();
    status('Đã lưu. Trang /world dùng bản mới khi tải lại.');
  } catch (e) { status(`Chưa lưu được: ${(e as Error).message}`, true); }
  finally { button.disabled = false; }
}
function preview(hash: string) {
  try { localStorage.setItem(DRAFT_KEY, JSON.stringify(diffStory(clean(story)))); }
  catch { status('Trình duyệt chặn lưu nháp, không xem thử được.', true); return; }
  window.open(`/world/?draft=1${hash}`, '_blank');
}

/* ── đăng nhập ── */
const view = (name: 'login' | 'boot' | 'app') => { for (const key of ['login', 'boot', 'app']) $(`[data-${key}]`).hidden = key !== name; };
const loginError = (text: string) => { const node = $('[data-login-error]'); node.textContent = text; node.hidden = !text; };

async function enter() {
  view('boot');
  const token = await accessToken();
  const admins = await rest<unknown[]>('admins?select=user_id', { token });
  if (!admins.length) throw new Error('Tài khoản này không phải admin.');
  const rows = await rest<{ value: unknown }[]>('site_settings?select=value&key=eq.story', { token });
  story = mergeStory(rows[0]?.value);
  saved = JSON.stringify(diffStory(clean(story)));
  $('[data-email]').textContent = readSession()?.user?.email ?? '';
  view('app');
  render();
  status('');
}
function fail(error: unknown) { writeSession(null); view('login'); loginError((error as Error).message); }

$<HTMLFormElement>('[data-login-form]').addEventListener('submit', async (event) => {
  event.preventDefault();
  loginError('');
  const form = new FormData(event.currentTarget as HTMLFormElement);
  try {
    writeSession(toSession(await authCall('token?grant_type=password', { email: String(form.get('email')).trim(), password: String(form.get('password')) })));
    await enter();
  } catch (error) { fail(error); }
});
$('[data-logout]').addEventListener('click', () => { writeSession(null); view('login'); });
$('[data-save]').addEventListener('click', () => void save());
for (const button of document.querySelectorAll<HTMLElement>('[data-preview]')) button.addEventListener('click', () => preview(button.dataset.preview ?? ''));
$('[data-defaults]').addEventListener('click', () => {
  if (!confirm('Đưa toàn bộ nội dung về mặc định? Chỉ có hiệu lực sau khi bấm "Lưu lên web".')) return;
  story = mergeStory({});
  render();
  changed();
});
addEventListener('beforeunload', (event) => { if (!$('[data-app]').hidden && dirty()) { event.preventDefault(); event.returnValue = true; } });

if (readSession()) enter().catch(fail);
else view('login');
