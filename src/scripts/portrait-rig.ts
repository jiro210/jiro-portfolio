import { isCosmicMotionReduced } from './cosmic-motion';
import type { PortraitRig } from '../lib/layout';

function image(url: string, name: string) {
  const node = new Image();
  node.src = url;
  node.alt = '';
  node.className = 'portrait-rig__' + name;
  node.draggable = false;
  return node;
}

export function mountPortraitRig(host: HTMLElement, rig: PortraitRig) {
  const wrapper = document.createElement('div');
  wrapper.className = 'portrait-rig';
  wrapper.hidden = true;
  wrapper.setAttribute('aria-hidden', 'true');
  wrapper.style.setProperty('--neck', rig.neck + '%');
  const headSlot = document.createElement('div');
  headSlot.className = 'portrait-rig__face';
  const body = image(rig.body, 'body');
  const head = image(rig.head, 'head');
  const eyes = rig.eyes ? image(rig.eyes, 'eyes') : null;
  const blink = rig.blink ? image(rig.blink, 'blink') : null;
  headSlot.append(head);
  if (eyes) headSlot.append(eyes);
  if (blink) headSlot.append(blink);
  wrapper.append(body, headSlot);
  host.append(wrapper);

  let cancelled = false;
  void Promise.all([body, head, eyes, blink].map(async (layer) => {
    if (!layer) return;
    try { await layer.decode(); }
    catch (error) {
      if (layer === body || layer === head) throw error;
      layer.remove();
    }
  })).then(() => {
    if (!cancelled) { wrapper.hidden = false; host.classList.add('has-portrait-rig'); }
  }).catch(() => wrapper.remove());

  const fine = matchMedia('(pointer: fine)');
  function look(x: number, y: number) {
    wrapper.style.setProperty('--rig-x', String(x));
    wrapper.style.setProperty('--rig-y', String(y));
  }
  const move = (event: PointerEvent) => {
    if (fine.matches && !isCosmicMotionReduced() && event.pointerType !== 'touch' && document.documentElement.dataset.scene === 'hero') {
      look(event.clientX / innerWidth * 2 - 1, event.clientY / innerHeight * 2 - 1);
    }
  };
  const reset = () => look(0, 0);
  addEventListener('pointermove', move, { passive: true });
  document.addEventListener('pointerleave', reset);
  fine.addEventListener('change', reset);
  return () => {
    cancelled = true;
    wrapper.remove();
    host.classList.remove('has-portrait-rig');
    removeEventListener('pointermove', move);
    document.removeEventListener('pointerleave', reset);
    fine.removeEventListener('change', reset);
  };
}
