/** Animation list shared by the /models viewer and the admin Models tab: pick a clip to play, pause or stop it. */
import type { ModelViewer } from './model-viewer';

type Hooks = { t: (en: string, vi: string) => string; viewer: () => ModelViewer | null };

export function createAnimList(stage: HTMLElement, { t, viewer }: Hooks) {
  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string>, text = '') => {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    node.textContent = text;
    return node;
  };
  const box = make('div', { class: 'vm-anim', 'data-vm-anim': '' });
  const list = make('div', { class: 'vm-anim__list', role: 'group', 'aria-label': t('Animations', 'Danh sách animation') });
  const play = make('button', { type: 'button', class: 'vm-anim__btn', 'data-vm-anim-play': '' });
  const open = make('button', { type: 'button', class: 'vm-anim__name', 'data-vm-anim-open': '', 'aria-expanded': 'false' });
  const stop = make('button', { type: 'button', class: 'vm-anim__btn', 'data-vm-anim-stop': '', 'aria-label': t('Stop, back to rest pose', 'Dừng, về tư thế gốc'), title: t('Stop', 'Dừng') }, '■');
  const bar = make('div', { class: 'vm-anim__bar' });
  bar.append(play, open, stop);
  const wait = make('p', { class: 'vm-anim__wait', role: 'status' }, t('Loading animations…', 'Đang tải animation…'));
  wait.hidden = true;
  box.append(list, wait, bar);
  box.hidden = true; list.hidden = true;
  stage.append(box);

  const toggleList = (on: boolean) => { list.hidden = !on; open.setAttribute('aria-expanded', String(on)); };
  function render() {
    const v = viewer(), clips = v?.animationList() ?? [];
    box.hidden = !clips.length;
    wait.hidden = true; bar.hidden = false;
    if (!clips.length) { toggleList(false); list.replaceChildren(); return; }
    const current = clips.find((c) => c.id === v!.currentAnimation) ?? clips[0];
    const playing = v!.playing && current.id === v!.currentAnimation;
    play.textContent = playing ? '❚❚' : '▶';
    play.setAttribute('aria-label', playing ? t('Pause', 'Tạm dừng') : t('Play', 'Chạy'));
    play.setAttribute('aria-pressed', String(playing));
    open.textContent = `${current.name} ▾`;
    open.dataset.current = current.id;
    list.replaceChildren(...clips.map((c) => {
      const row = make('button', { type: 'button', 'data-vm-clip': c.id, 'aria-pressed': String(c.id === v!.currentAnimation) });
      row.append(make('span', {}, c.name), make('small', {}, `${c.duration.toFixed(1)}s`));
      row.addEventListener('click', () => { if (c.id !== v!.currentAnimation || !v!.playing) v!.playAnimation(c.id); render(); });
      return row;
    }));
  }
  play.addEventListener('click', () => { const v = viewer(); if (v && open.dataset.current) v.playAnimation(open.dataset.current); render(); });
  stop.addEventListener('click', () => { viewer()?.stopAnimation(); render(); });
  open.addEventListener('click', () => toggleList(list.hidden));

  /** Shown while separately uploaded animation files download. */
  const loading = () => { box.hidden = false; bar.hidden = true; toggleList(false); wait.hidden = false; };
  return { render, loading, reset() { box.hidden = true; toggleList(false); list.replaceChildren(); } };
}
