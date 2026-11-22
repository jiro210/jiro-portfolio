/** Skills section: one card per tool, with a proficiency bar only when the owner has set a level (nothing is claimed otherwise). */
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
    const icon = normalizeUrl(s.icon ?? '');
    if (/^https:\/\//i.test(icon)) {
      const img = document.createElement('img');
      img.className = 'skill-card__icon';
      img.src = icon; img.alt = ''; img.loading = 'lazy'; img.decoding = 'async';
      img.addEventListener('error', () => img.remove(), { once: true });
      top.append(img);
    }
    top.append(label);
    card.append(top);
    const note = (vi && s.noteVi) || s.note;
    if (note) { const p = document.createElement('p'); p.textContent = note; card.append(p); }
    if (typeof s.level === 'number') {
      const bar = document.createElement('div'); bar.className = 'skill-card__bar';
      bar.setAttribute('role', 'img'); bar.setAttribute('aria-label', `${s.name}: ${s.level}%`);
      const fill = document.createElement('i'); fill.style.setProperty('--lv', String(s.level / 100));
      const pct = document.createElement('b'); pct.textContent = `${s.level}%`;
      bar.append(fill); card.append(bar, pct);
    }
    return card;
  }));
}
