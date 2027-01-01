// Entrance motion modelled on affectUI (MIT, (c) 2026 Florian Höller, github.com/flohoeller/affectui): spring rise out of a blur, staggered.
const spring = 'linear(0, 0.18 8%, 0.52 17%, 0.82 27%, 1 38%, 1.06 50%, 1.03 66%, 1)';
const SELECTOR = 'main section h1, main section h2, main section h3, main section p, main section .button, main section article';

function mount() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || new URLSearchParams(location.search).has('edit')) return;
  const seen = new IntersectionObserver((entries) => {
    entries.filter((e) => e.isIntersecting).forEach((e, i) => {
      seen.unobserve(e.target);
      e.target.animate(
        [{ opacity: 0, translate: '0 22px', filter: 'blur(8px)' }, { opacity: 1, translate: '0 0', filter: 'blur(0px)' }],
        { duration: 900, delay: i * 70, easing: CSS.supports('animation-timing-function', spring) ? spring : 'ease-out', fill: 'backwards' },
      );
    });
  }, { threshold: 0.2 });
  const watch = () => document.querySelectorAll(SELECTOR).forEach((el) => seen.observe(el));
  watch();
  window.addEventListener('portfolio:chapter', watch);
}
mount();
