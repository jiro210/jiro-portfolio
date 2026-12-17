/** Click delegation for the About CV / Portfolio buttons. The heavy viewer (pdf.js) loads only on first click. */
document.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement | null)?.closest?.<HTMLElement>('.about-doc');
  if (!b || document.documentElement.classList.contains('is-editing')) return;
  const url = b.dataset.docUrl;
  if (!url) return;
  e.preventDefault();
  // tidy download names (the stored file keeps its upload name)
  const names: Record<string, string> = { cv: 'NguyenCanhQue_3DCharacter_CV_EN.pdf', portfolio: 'NguyenCanhQue_3DCharacter_Portfolio.pdf' };
  const fileName = names[b.dataset.doc ?? ''];
  void import('./doc-viewer').then((m) => m.openDoc(url, (b.textContent ?? '').replace('↗', '').trim(), b, fileName)).catch(() => window.open(url, '_blank', 'noopener'));
});
