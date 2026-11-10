/** Messages from visitors, shown as a chat bubble on the side of the editor that opens an inbox window. */
import { accessToken } from '../lib/session';
import { rest } from '../lib/supabase-public';
import type { Ctx } from './ctx';
import { el } from './dom';

type Row = { id: string; name: string; contact: string | null; message: string; created_at: string };
const SEEN = 'jiro-inbox-seen';
const seen = () => { try { return localStorage.getItem(SEEN) ?? ''; } catch { return ''; } };
const markSeen = (v: string) => { try { localStorage.setItem(SEEN, v); } catch { /* storage blocked */ } };

export function mountInbox(ctx: Ctx) {
  const badge = el('i', { class: 'ed-inbox__badge', hidden: true });
  const bubble = el('button', { type: 'button', class: 'ed-ui ed-inbox', 'aria-label': 'Messages', title: 'Messages' }, badge);
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', 'M12 3C6.9 3 3 6.8 3 11.6c0 2.6 1.2 4.9 3.1 6.4V21l2.900-1.600c.9.3 2 .4 3 .4 5.100 0 9-3.800 9-8.600S17.100 3 12 3Z');
  svg.append(path);
  bubble.prepend(svg);
  document.body.append(bubble);
  let win: HTMLElement | null = null;
  let rows: Row[] = [];

  const unread = () => rows.filter((r) => r.created_at > seen()).length;
  const refreshBadge = () => { const n = unread(); badge.hidden = n === 0; badge.textContent = String(n); };
  async function load() {
    try { rows = await rest<Row[]>('inquiries?select=*&order=created_at.desc&limit=100', { token: await accessToken() }); refreshBadge(); draw(); }
    catch (e) { ctx.status(`Could not load messages: ${(e as Error).message}`, true); }
  }
  function replyLink(r: Row) {
    const c = r.contact ?? '';
    const m = c.match(/^gmail:\s*(\S+@\S+)/i) ?? c.match(/^(\S+@\S+)$/);
    if (m) return `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(m[1])}&su=${encodeURIComponent('Re: your message to Jiro')}`;
    const f = c.match(/https?:\/\/\S+/);
    return f ? f[0] : '';
  }
  const list = el('div', { class: 'ed-inbox__list' });
  function draw() {
    if (!win) return;
    list.replaceChildren(...(rows.length ? rows.map((r) => {
      const link = replyLink(r);
      return el('article', { class: `ed-msg${r.created_at > seenAtOpen ? ' is-new' : ''}` },
        el('header', {}, el('b', { text: r.name }), el('small', { text: new Date(r.created_at).toLocaleString() })),
        el('small', { class: 'ed-msg__via', text: r.contact ?? '' }),
        el('p', { text: r.message }),
        el('div', { class: 'ed-actions' },
          link ? el('a', { class: 'ed-btn', href: link, target: '_blank', rel: 'noreferrer noopener', text: 'Reply' }) : null,
          el('button', { type: 'button', class: 'ed-btn', text: 'Delete', onClick: async () => {
            if (!confirm('Delete this message?')) return;
            try { await rest(`inquiries?id=eq.${r.id}`, { method: 'DELETE', token: await accessToken() }); rows = rows.filter((x) => x.id !== r.id); refreshBadge(); draw(); } catch (e) { ctx.status((e as Error).message, true); }
          } })));
    }) : [el('p', { class: 'ed-hint', text: 'No messages yet.' })]));
  }
  let seenAtOpen = '';
  const close = () => { win?.remove(); win = null; };
  const open = () => {
    if (win) { close(); return; }
    seenAtOpen = seen();
    win = el('div', { class: 'ed-ui ed-inboxwin', role: 'dialog', 'aria-label': 'Messages' },
      el('div', { class: 'ed-win__head' }, el('b', { text: 'Messages' }), el('span', { text: 'sent from the site chat' }), el('button', { type: 'button', class: 'ed-mini', text: '↻', title: 'Refresh', onClick: () => void load() }), el('button', { type: 'button', class: 'ed-mini', text: '✕', 'aria-label': 'Close', onClick: close })), list);
    document.body.append(win);
    draw();
    if (rows[0]) { markSeen(rows[0].created_at); refreshBadge(); }
    void load().then(() => { if (rows[0]) { markSeen(rows[0].created_at); refreshBadge(); } });
  };
  bubble.addEventListener('click', open);
  void load();
}
