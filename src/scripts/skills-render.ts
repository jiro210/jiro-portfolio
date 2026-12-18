/** Skills section: one card per tool, with the pipeline stages it is used for (Modeling / Sculpting, Retopo & UV, Texturing, Rigging, Real-time). No percentages. */
import { defaultSkills, type SkillItem } from '../lib/layout';
import { normalizeUrl } from '../lib/url';

let last = '';
let previousGrid: HTMLElement | null = null;
export function renderSkills(items: SkillItem[] | null) {
  const list = items ?? defaultSkills();
  const key = JSON.stringify(list);
  const root = document.querySelector<HTMLElement>('[data-skills-grid]');
  if (!root || (key === last && root === previousGrid)) return;
  last = key;
  previousGrid = root;
  const vi = document.documentElement.lang === 'vi';
  root.replaceChildren(...list.slice(0, 24).map((s, i) => {
    const card = document.createElement('article');
    card.className = 'skill-card'; card.dataset.float = ''; card.dataset.skillIndex = String(i); card.style.setProperty('--i', String(i));
    const top = document.createElement('div'); top.className = 'skill-card__top';
    const name = document.createElement('h3'); name.textContent = s.name;
    const cat = document.createElement('span'); cat.textContent = (vi && s.categoryVi) || s.category;
    const label = document.createElement('div');
    label.append(name, cat);
    const idx = document.createElement('small'); idx.className = 'skill-card__idx'; idx.textContent = String(i + 1).padStart(2, '0'); idx.setAttribute('aria-hidden', 'true');
    const icon = normalizeUrl(s.icon ?? '');
    const glyph = document.createElement('span'); glyph.className = 'skill-card__glyph'; glyph.textContent = (s.name.trim()[0] ?? '·').toUpperCase(); glyph.setAttribute('aria-hidden', 'true');
    top.append(glyph);
    if (/^https:\/\//i.test(icon)) {
      const img = document.createElement('img');
      img.className = 'skill-card__icon';
      img.src = icon; img.alt = ''; img.loading = 'lazy'; img.decoding = 'async';
      img.addEventListener('error', () => img.remove(), { once: true });
      glyph.replaceChildren(img);
    }
    top.append(label);
    card.append(idx, top);
    const note = (vi && s.noteVi) || s.note;
    if (note) { const p = document.createElement('p'); p.textContent = note; card.append(p); }
    if (s.proficiency) {
      const lv = document.createElement('span'); lv.className = `skill-card__level is-${s.proficiency.toLowerCase()}`;
      lv.textContent = vi ? ({ Advanced: 'Thành thạo', Intermediate: 'Trung bình', Basic: 'Cơ bản' } as const)[s.proficiency] : s.proficiency;
      top.append(lv);
    }
    // No percentages: each tool shows the stages of the pipeline it is used for.
    if (s.pipeline?.length) {
      const row = document.createElement('ul'); row.className = 'skill-card__pipe'; row.setAttribute('aria-label', vi ? 'Công đoạn pipeline' : 'Pipeline stages');
      for (const g of s.pipeline) { const li = document.createElement('li'); li.textContent = g; row.append(li); }
      card.append(row);
    }
    return card;
  }));
}
