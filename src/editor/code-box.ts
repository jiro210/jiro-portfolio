import { el } from './dom';
import { button, hint, section, textArea } from './fields';

/** TypeScript → JavaScript in the browser (types are stripped; they are not type-checked). */
export async function compileTs(ts: string): Promise<string> {
  const { transform } = await import('sucrase');
  return transform(ts, { transforms: ['typescript'] }).code;
}

export function codeBox(o: {
  title: string; intro: string; api: string[]; examples: { label: string; code: string }[];
  ts: string; bare?: boolean; onApply: (ts: string, js: string) => void; onStatus: (m: string, err?: boolean) => void;
}) {
  let draft = o.ts;
  const area = textArea(o.ts, (v) => { draft = v; }, { rows: 9, mono: true, placeholder: '// TypeScript — e.g. hero.every(6000, () => hero.next());' });
  const msg = el('p', { class: 'ed-hint' });
  const apply = async () => {
    try {
      const js = draft.trim() ? await compileTs(draft) : '';
      new Function(js || '');          // syntax check only (does not run it)
      o.onApply(draft, js);
      msg.textContent = draft.trim() ? '✓ Compiled and running on this page. Press Save to publish.' : 'Script removed.';
      msg.className = 'ed-hint is-ok';
    } catch (e) {
      msg.textContent = `✗ ${(e as Error).message}`; msg.className = 'ed-hint is-error';
    }
  };
  const examples = el('select', { class: 'ed-input' }, el('option', { value: '', text: 'Insert example…' }), ...o.examples.map((x, i) => el('option', { value: String(i), text: x.label })));
  examples.addEventListener('change', () => {
    const ex = o.examples[Number(examples.value)];
    if (ex) { area.value = (area.value.trim() ? area.value.replace(/\s*$/, '\n\n') : '') + ex.code; draft = area.value; }
    examples.value = '';
  });
  const kids = [
    hint(o.intro),
    el('details', { class: 'ed-details' }, el('summary', { text: 'Available commands' }), el('pre', { class: 'ed-pre', text: o.api.join('\n') })),
    examples, area,
    el('div', { class: 'ed-actions' }, button('Apply & test', apply, 'is-primary'), button('Clear', () => { area.value = ''; draft = ''; void apply(); })),
    msg];
  return o.bare ? el('div', { class: 'ed-sub-block' }, el('h5', { class: 'ed-sub', text: o.title }), ...kids) : section(o.title, ...kids);
}
