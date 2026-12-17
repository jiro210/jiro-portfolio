/* Launcher-bubble support chat after Lucian UX/UI Prompt #215 (MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#215):
   the window grows out of the bubble, the channel is picked with chips, and a reply appears after three bouncing dots. */
import { isCosmicMotionReduced } from './cosmic-motion';
import { rest } from '../lib/supabase-public';

const EMAIL = 'akatsukijiro04@gmail.com';
const MESSENGER = 'https://m.me/0jiro';
const reduced = () => isCosmicMotionReduced();

const root = document.querySelector<HTMLElement>('[data-chat]');
if (root) {
  const panel = root.querySelector<HTMLElement>('[data-chat-panel]')!;
  const log = root.querySelector<HTMLElement>('[data-chat-log]')!;
  const form = root.querySelector<HTMLFormElement>('[data-chat-form]')!;
  const channelLabel = root.querySelector<HTMLElement>('[data-chat-channel]')!;
  const launcher = root.querySelector<HTMLButtonElement>('[data-chat-launcher]')!;
  const chips = [...root.querySelectorAll<HTMLButtonElement>('[data-chat-channel-btn]')];
  let channel: 'gmail' | 'messenger' = 'gmail';

  const scroll = () => { log.scrollTop = log.scrollHeight; };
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
    scroll();
  };
  /* three bouncing dots, then the answer */
  const reply = (text: string, links?: { label: string; href: string }[]) => {
    if (reduced()) { bubble(text, false, links); return; }
    const dots = document.createElement('div');
    dots.className = 'chat__typing';
    dots.innerHTML = '<i></i><i></i><i></i>';
    log.append(dots);
    scroll();
    window.setTimeout(() => { dots.remove(); bubble(text, false, links); }, 900);
  };
  const setChannel = (next: 'gmail' | 'messenger') => {
    channel = next;
    channelLabel.textContent = next === 'gmail' ? 'Gmail' : 'Messenger';
    chips.forEach((chip) => chip.setAttribute('aria-pressed', String(chip.dataset.chatChannelBtn === next)));
    const sendBtn = form.querySelector<HTMLElement>('[data-chat-send]');
    if (sendBtn) sendBtn.textContent = next === 'gmail' ? form.dataset.sendGmail! : form.dataset.sendMessenger!;
  };
  const open = () => {
    panel.hidden = false;
    root.classList.add('is-open');
    launcher.setAttribute('aria-expanded', 'true');
    launcher.setAttribute('aria-label', launcher.dataset.close ?? '');
    requestAnimationFrame(() => panel.classList.add('is-in'));
    window.setTimeout(() => (form.elements.namedItem('name') as HTMLInputElement).focus({ preventScroll: true }), reduced() ? 0 : 350);
  };
  const close = () => {
    panel.classList.remove('is-in');
    root.classList.remove('is-open');
    launcher.setAttribute('aria-expanded', 'false');
    launcher.setAttribute('aria-label', launcher.dataset.open ?? '');
    window.setTimeout(() => { if (!root.classList.contains('is-open')) panel.hidden = true; }, reduced() ? 0 : 450);
    launcher.focus({ preventScroll: true });
  };
  launcher.addEventListener('click', () => (root.classList.contains('is-open') ? close() : open()));
  chips.forEach((chip) => chip.addEventListener('click', () => setChannel(chip.dataset.chatChannelBtn as 'gmail' | 'messenger')));
  root.querySelector('[data-chat-close]')?.addEventListener('click', close);
  window.addEventListener('keydown', (event) => { if (event.key === 'Escape' && root.classList.contains('is-open')) close(); });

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
    if (channel === 'gmail') {
      const url = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(EMAIL)}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(fullText)}`;
      const win = window.open(url, '_blank', 'noopener');
      reply(win ? (root.dataset.gmailOpened ?? '') : (root.dataset.blocked ?? ''), win ? undefined : [
        { label: 'Gmail', href: url },
        { label: 'mailto', href: `mailto:${EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(fullText)}` },
      ]);
    } else {
      // m.me links cannot carry text for a personal profile, so the text is copied for a one-tap paste.
      void navigator.clipboard?.writeText(fullText).catch(() => {});
      const win = window.open(MESSENGER, '_blank', 'noopener');
      reply(win ? (root.dataset.messengerOpened ?? '') : (root.dataset.blocked ?? ''), win ? undefined : [{ label: 'Messenger', href: MESSENGER }]);
    }
    // Quiet backup copy in the owner's admin inbox. Never blocks or shows an error to the visitor.
    void rest('inquiries', { method: 'POST', body: { name, contact: channel, message }, prefer: 'return=minimal' }).catch(() => {});
    form.reset();
  });
  setChannel('gmail');
}
