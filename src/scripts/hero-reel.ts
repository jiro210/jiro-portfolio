/** Showreel dialog for the hero button. The video is only fetched when the visitor opens it. */
const dialog = document.querySelector<HTMLDialogElement>('[data-showreel-dialog]');
const video = dialog?.querySelector<HTMLVideoElement>('video');
if (dialog && video) {
  let opener: HTMLElement | null = null;
  const open = (from: HTMLElement) => {
    opener = from;
    if (!video.src && video.dataset.src) video.src = video.dataset.src;
    dialog.showModal();
    void video.play().catch(() => { /* the controls are visible; the visitor can press play */ });
  };
  const close = () => dialog.close();
  document.addEventListener('click', (event) => {
    const target = event.target as HTMLElement | null;
    const trigger = target?.closest<HTMLElement>('[data-showreel-open]');
    if (trigger) { event.preventDefault(); open(trigger); return; }
    if (target?.closest('[data-showreel-close]') || target === dialog) close();   // × button, or a click on the dark backdrop
  });
  dialog.addEventListener('close', () => { video.pause(); opener?.focus(); });
}
