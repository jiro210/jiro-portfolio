import { rest } from '../lib/supabase-public';

const EMAIL = 'akatsukijiro04@gmail.com';
const MESSENGER = 'https://m.me/0jiro';

const root = document.querySelector<HTMLElement>('[data-chat]');
if (root) {
  const panel = root.querySelector<HTMLElement>('[data-chat-panel]')!;
  const log = root.querySelector<HTMLElement>('[data-chat-log]')!;
  const form = root.querySelector<HTMLFormElement>('[data-chat-form]')!;
  const contact = root.querySelector<HTMLInputElement>('[data-chat-contact]')!;
  const channelLabel = root.querySelector<HTMLElement>('[data-chat-channel]')!;
  let channel: 'gmail' | 'messenger' = 'gmail';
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
  const setChannel = (next: 'gmail' | 'messenger') => {
    channel = next;
    channelLabel.textContent = next === 'gmail' ? 'Gmail' : 'Messenger';
    contact.placeholder = next === 'gmail' ? form.dataset.gmailLabel! : form.dataset.messengerLabel!;
    contact.type = next === 'gmail' ? 'email' : 'text';
    contact.autocomplete = next === 'gmail' ? 'email' : 'off';
    root.dataset.channel = next;
  };
  const open = (next: 'gmail' | 'messenger', fab: HTMLElement) => {
    setChannel(next);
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
    const next = fab.dataset.chatOpen as 'gmail' | 'messenger';
    if (!panel.hidden && channel === next) close();
    else open(next, fab);
  }));
  root.querySelector('[data-chat-close]')?.addEventListener('click', close);
  window.addEventListener('keydown', (event) => { if (event.key === 'Escape' && !panel.hidden) close(); });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const data = new FormData(form);
    const name = String(data.get('name') ?? '').trim();
    const message = String(data.get('message') ?? '').trim();
    const via = String(data.get('contact') ?? '').trim();
    if (!name || !message) return;
    bubble(message, true);
    const button = form.querySelector<HTMLButtonElement>('[data-chat-send]')!;
    button.disabled = true;
    try {
      await rest('inquiries', { method: 'POST', body: { name, contact: via ? `${channel}: ${via}` : channel, message }, prefer: 'return=minimal' });
      bubble(`${root.dataset.sent} ${channel === 'gmail' ? 'Gmail' : 'Messenger'} ✓`);
      form.reset();
    } catch {
      bubble(root.dataset.fail ?? '', false, [
        { label: 'Gmail', href: `https://mail.google.com/mail/?view=cm&to=${EMAIL}&su=${encodeURIComponent('Message from ' + name)}&body=${encodeURIComponent(message)}` },
        { label: 'Messenger', href: MESSENGER },
      ]);
    } finally {
      button.disabled = false;
    }
  });
}
