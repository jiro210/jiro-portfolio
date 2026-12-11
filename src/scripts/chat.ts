import { rest } from '../lib/supabase-public';

const EMAIL = 'akatsukijiro04@gmail.com';

const root = document.querySelector<HTMLElement>('[data-chat]');
if (root) {
  const panel = root.querySelector<HTMLElement>('[data-chat-panel]')!;
  const log = root.querySelector<HTMLElement>('[data-chat-log]')!;
  const form = root.querySelector<HTMLFormElement>('[data-chat-form]')!;
  let lastFab: HTMLElement | null = null;

  const bubble = (text: string, me = false, links?: { label: string; href: string }[]) => {
    const p = document.createElement('p');
    p.className = `chat__bubble chat__bubble--${me ? 'me' : 'them'}`;
    p.textContent = text;
    if (links) {
      const row = document.createElement('span');
      row.className = 'chat__links';
      for (const link of links) {
        const a = document.createElement('a');
        a.href = link.href;
        a.textContent = link.label;
        a.target = '_blank';
        a.rel = 'noreferrer';
        row.append(a);
      }
      p.append(row);
    }
    log.append(p);
    log.scrollTop = log.scrollHeight;
  };
  const open = (fab: HTMLElement) => {
    lastFab = fab;
    panel.hidden = false;
    root.classList.add('is-open');
    requestAnimationFrame(() => panel.classList.add('is-in'));
    (form.elements.namedItem('name') as HTMLInputElement).focus({ preventScroll: true });
  };
  const close = () => {
    panel.classList.remove('is-in');
    root.classList.remove('is-open');
    window.setTimeout(() => { panel.hidden = true; }, 280);
    lastFab?.focus({ preventScroll: true });
  };
  root.querySelectorAll<HTMLElement>('[data-chat-open]').forEach((fab) => fab.addEventListener('click', () => {
    if (!panel.hidden) close(); else open(fab);
  }));
  root.querySelector('[data-chat-close]')?.addEventListener('click', close);
  window.addEventListener('keydown', (event) => { if (event.key === 'Escape' && !panel.hidden) close(); });

  /* Send = open Gmail with everything pre-filled, so the visitor only presses Send there.
     window.open must run synchronously inside the click, otherwise pop-up blockers stop it. */
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const data = new FormData(form);
    const name = String(data.get('name') ?? '').trim();
    const message = String(data.get('message') ?? '').trim();
    if (!name || !message) return;
    bubble(message, true);
    const fullText = `${message}\n\n— ${name}`;
    const subject = `${root.dataset.subject ?? 'Message'} — ${name}`;
    const url = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(EMAIL)}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(fullText)}`;
    const win = window.open(url, '_blank', 'noopener');
    bubble(win ? (root.dataset.gmailOpened ?? '') : (root.dataset.blocked ?? ''), false, win ? undefined : [
      { label: 'Gmail', href: url },
      { label: 'mailto', href: `mailto:${EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(fullText)}` },
    ]);
    // Quiet backup copy in the owner's admin inbox. Never blocks or shows an error to the visitor.
    void rest('inquiries', { method: 'POST', body: { name, contact: 'gmail', message }, prefer: 'return=minimal' }).catch(() => {});
    form.reset();
  });
}
