/** Click delegation for the About CV / Portfolio buttons. The heavy viewer (pdf.js) loads only on first click. */
document.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement | null)?.closest?.<HTMLElement>('.about-doc');
  if (!b || document.documentElement.classList.contains('is-editing')) return;
  const url = b.dataset.docUrl;
  if (!url) return;
  e.preventDefault();
  void import('./doc-viewer').then((m) => m.openDoc(url, (b.textContent ?? '').replace('↗', '').trim(), b)).catch(() => window.open(url, '_blank', 'noopener'));
});
