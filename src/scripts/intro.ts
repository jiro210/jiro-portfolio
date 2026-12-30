/** Opening screen: a looping video (or the logo) while the site loads, a counter to 100 %, then an optional reveal video and a dissolve into the page. */
const root = document.querySelector<HTMLElement>('[data-intro-root]');
const html = document.documentElement;

if (root && html.dataset.intro === 'on') {   // look and loop: see the inline script after the overlay in BaseLayout
  const stage: HTMLElement = root;
  const loop = root.querySelector<HTMLVideoElement>('[data-intro-loop]')!;
  const reveal = root.querySelector<HTMLVideoElement>('[data-intro-reveal]')!;
  const count = root.querySelector<HTMLElement>('[data-intro-count]')!;
  const bar = root.querySelector<HTMLElement>('[data-intro-bar]')!;
  const skip = root.querySelector<HTMLElement>('[data-intro-skip]')!;
  let cfg: { loop?: string; reveal?: string } = {};
  try { cfg = JSON.parse(localStorage.getItem('jiro-intro') || '{}'); } catch { /* none yet: the logo alone */ }
  const saver = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
  const saved = () => { try { return JSON.parse(localStorage.getItem('jiro-intro') || '{}') as { loop?: string; reveal?: string }; } catch { return {}; } };
  // The inline script in the page has normally started the loop already; this is only the fallback.
  if (cfg.loop && !saver && !loop.getAttribute('src')) { loop.src = cfg.loop; loop.classList.add('is-on'); void loop.play().catch(() => loop.classList.remove('is-on')); }
  if (cfg.reveal && !saver) { reveal.src = cfg.reveal; reveal.load(); }

  const MIN_MS = 3000;
  const born = performance.now();
  const flags = { dom: document.readyState !== 'loading', load: document.readyState === 'complete', fonts: false, layout: false };
  if (!flags.dom) document.addEventListener('DOMContentLoaded', () => { flags.dom = true; });
  if (!flags.load) addEventListener('load', () => { flags.load = true; });
  void document.fonts?.ready.then(() => { flags.fonts = true; }).catch(() => { flags.fonts = true; });
  if (!document.fonts) flags.fonts = true;
  addEventListener('portfolio:layout', () => { flags.layout = true; }, { once: true });
  setTimeout(() => { flags.layout = true; }, 3500);   // the settings request never holds the opening up for long

  // On the home page the opening can end at a "Press to enter" button that leads into the 3D hall (/world), when the owner has
  // switched the story on in the editor (Story 3D tab). Otherwise, and on every other page, it simply dissolves.
  const home = /^\/(vi\/?)?$/.test(location.pathname) && !/[?&]world=0/.test(location.search);
  const enter = root.querySelector<HTMLElement>('[data-intro-enter]');
  let shown = 0, done = false, raf = 0, ready = false;
  const goal = () => {
    const t = performance.now() - born;
    const steps = (flags.dom ? 25 : 8) + (flags.load ? 30 : 0) + (flags.fonts ? 20 : 0) + (flags.layout ? 20 : 0);
    const real = t > 11000 ? 100 : steps >= 95 ? 100 : Math.min(steps, 92);
    return Math.min(real, t / MIN_MS * 100);   // never faster than the minimum time: the screen stays at least 3 s
  };
  const tick = () => {
    if (done) return;
    shown += Math.max(0.2, (goal() - shown) * 0.08);
    if (shown > goal()) shown = goal();
    const v = Math.round(shown);
    count.textContent = String(v); bar.style.transform = `scaleX(${shown / 100})`; count.style.setProperty('--fill', `${shown}%`);
    if (shown >= 99.5) { count.textContent = '100'; bar.style.transform = 'scaleX(1)'; count.style.setProperty('--fill', '100%'); void play(); return; }
    raf = requestAnimationFrame(tick);
  };

  const dissolve = () => {
    if (done) return; done = true; cancelAnimationFrame(raf);
    stage.classList.add('intro--out');
    if (!stage.classList.contains('intro--reveal')) stage.classList.add('intro--lift');   // no reveal video: the screen lifts away instead
    setTimeout(() => { stage.remove(); delete html.dataset.intro; dispatchEvent(new Event('portfolio:intro-done')); }, 1500);
  };
  const finish = () => {
    if (!home || !enter || (saved() as { story?: boolean }).story !== true) { dissolve(); return; }
    if (ready || done) return; ready = true;
    stage.classList.remove('intro--reveal'); stage.classList.add('intro--ready');
    enter.focus({ preventScroll: true });
  };
  const go = () => {
    if (!ready || done) return; done = true; cancelAnimationFrame(raf);
    stage.classList.add('intro--leave');
    setTimeout(() => location.assign(`/world/?from=intro&lang=${html.lang === 'vi' ? 'vi' : 'en'}`), 700);
  };
  enter?.addEventListener('click', go);
  addEventListener('keydown', (e) => { if (ready && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); go(); } });
  let playing = false;
  async function play() {
    if (playing) return; playing = true;
    cfg = saved();   // the very first visit gets its settings late: read them again now
    if (cfg.reveal && !reveal.getAttribute('src') && !saver) { reveal.src = cfg.reveal; reveal.load(); }
    if (!cfg.reveal || !reveal.getAttribute('src') || saver) { finish(); return; }
    if (reveal.readyState < 2) await new Promise<void>((ok) => { reveal.addEventListener('canplay', () => ok(), { once: true }); setTimeout(ok, 1500); });
    if (reveal.readyState < 2) { finish(); return; }
    try {
      stage.classList.add('intro--reveal');
      reveal.classList.add('is-on');
      reveal.addEventListener('ended', finish, { once: true });
      reveal.addEventListener('error', finish, { once: true });
      setTimeout(finish, 14000);              // a reveal clip never keeps the visitor out
      await reveal.play();
    } catch { finish(); }
  }
  skip.addEventListener('click', () => { playing = true; ready = false; dissolve(); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape') { playing = true; ready = false; dissolve(); } });
  raf = requestAnimationFrame(tick);
}
