/* Send animation after Lucian UX/UI Prompt #428 (MIT, c) 2026 Seokwoooo: the form folds into an envelope, the flap closes, a heart seal stamps on and it flies away. */
import { isCosmicMotionReduced } from './cosmic-motion';
import { rest } from '../lib/supabase-public';
const reduced = () => isCosmicMotionReduced();
const timers = new WeakMap<HTMLFormElement, number[]>();

function reset(form: HTMLFormElement) {
  (timers.get(form) ?? []).forEach(clearTimeout);
  timers.set(form, []);
  form.classList.remove('is-fold', 'is-fly', 'is-sent', 'is-bad', 'is-busy');
  form.style.width = ''; form.style.height = '';
  form.querySelector('.form-submit')?.removeAttribute('aria-busy');
  form.inert = false;
}

document.addEventListener('submit', (event) => {
  const form = event.target;
  if (!(form instanceof HTMLFormElement) || form.id !== 'contact-form') return;
  event.preventDefault();
  if (form.classList.contains('is-busy')) return;
  const formStatus = form.querySelector<HTMLElement>('#form-status');
  const locale = form.dataset.locale === 'vi' ? 'vi' : 'en';

  // empty or wrong fields: mark them and shake the form
  const field = (id: string) => form.querySelector<HTMLInputElement | HTMLTextAreaElement>('#' + id)!;
  const bad = [
    !field('name').value.trim() && field('name'),
    !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(field('email').value.trim()) && field('email'),
    field('brief').value.trim().length < 2 && field('brief'),
    field('references').value.trim() && !field('references').checkValidity() && field('references'),
  ].filter(Boolean) as HTMLElement[];
  form.querySelectorAll('input, textarea, select').forEach((el) => el.removeAttribute('aria-invalid'));
  if (bad.length) {
    bad.forEach((el) => el.setAttribute('aria-invalid', 'true'));
    if (formStatus) formStatus.textContent = locale === 'vi' ? 'Hãy kiểm tra các ô còn trống và định dạng email.' : 'Check the empty fields and the email format.';
    form.classList.remove('is-bad'); void form.offsetWidth; form.classList.add('is-bad');
    bad[0].focus({ preventScroll: true });
    return;
  }
  if (formStatus) formStatus.textContent = '';

  const formData = new FormData(form);
  const labelFor = (name: string) => form.querySelector<HTMLLabelElement>(`label[for="${name}"]`)?.textContent?.replace('*', '').trim() ?? name;
  const value = (name: string) => String(formData.get(name) ?? '').trim();
  const displayValue = (name: string) => name === 'service'
    ? form.querySelector<HTMLSelectElement>('#service')?.selectedOptions[0]?.textContent?.trim() ?? value(name)
    : value(name);
  const lines = ['name', 'email', 'service', 'budget', 'deadline', 'brief', 'references']
    .filter((name) => value(name))
    .map((name) => `${labelFor(name)}: ${displayValue(name)}`);
  // Saved straight into the inbox (Supabase `inquiries`, readable only by the admin) — no mail app needed.
  const message = lines.filter((l) => !l.startsWith(labelFor('name') + ':') && !l.startsWith(labelFor('email') + ':')).join('\n\n').slice(0, 2000);
  let sent: Promise<void> | null = null;
  const send = () => (sent ??= rest('inquiries', { method: 'POST', body: { name: value('name').slice(0, 80), contact: value('email').slice(0, 120), message: message || value('brief') }, prefer: 'return=minimal', signal: AbortSignal.timeout(10000) }).then(() => undefined));
  sent = null;

  const again = form.querySelector<HTMLButtonElement>('.cf-again');
  const go = form.querySelector<HTMLElement>('.form-submit');
  form.classList.remove('is-bad');
  form.classList.add('is-busy');
  go?.setAttribute('aria-busy', 'true');
  const quick = reduced();
  const later = (fn: () => void, ms: number) => {
    const list = timers.get(form) ?? [];
    list.push(window.setTimeout(() => { if (form.isConnected) fn(); }, quick ? 0 : ms));
    timers.set(form, list);
  };
  later(() => {
    form.style.width = form.offsetWidth + 'px'; form.style.height = form.offsetHeight + 'px';
    void form.offsetWidth;
    form.classList.add('is-fold');
    form.inert = true;
  }, 450);
  later(() => { void send().catch(() => {}); }, 0);
  later(() => { form.classList.add('is-fly'); }, 1900);
  later(async () => {
    try { await send(); } catch {
      reset(form);
      if (formStatus) formStatus.textContent = locale === 'vi' ? 'Chưa gửi được, hãy thử lại sau ít phút.' : 'Could not send. Please try again in a moment.';
      return;
    }
    form.classList.remove('is-fold', 'is-fly');
    form.style.width = ''; form.style.height = '';
    form.classList.add('is-sent');
    form.inert = false;
    if (again) { again.tabIndex = 0; again.focus({ preventScroll: true }); }
  }, 2550);
});

document.addEventListener('click', (event) => {
  const again = (event.target as Element | null)?.closest('.cf-again');
  const form = again?.closest('form');
  if (!(again instanceof HTMLButtonElement) || !(form instanceof HTMLFormElement)) return;
  reset(form);
  form.reset();
  again.tabIndex = -1;
  form.querySelector<HTMLInputElement>('#name')?.focus({ preventScroll: true });
});

document.addEventListener('input', (event) => {
  const el = event.target as HTMLElement | null;
  if (el?.getAttribute?.('aria-invalid')) {
    el.removeAttribute('aria-invalid');
    const form = el.closest('form');
    if (form && !form.querySelector('[aria-invalid]')) { const st = form.querySelector('#form-status'); if (st) st.textContent = ''; }
  }
});
