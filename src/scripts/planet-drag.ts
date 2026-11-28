import type { Solar } from './solar';
import type { BodyId } from './planet-paths';
import { isCosmicMotionReduced } from './cosmic-motion';

const protectedSurface = 'a, button, input, textarea, select, label, [role="button"], dialog, [contenteditable], .ed-ui, .skill-card, .gallery__slot';

export function bindPlanetDrag(solar: Solar) {
  const root = document.documentElement;
  let drag: { planet: BodyId; id: number; x: number; time: number; velocity: number } | null = null;
  const hit = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse' || (event.target as Element)?.closest?.(protectedSurface)) return null;
    return solar.hitPlanet(event.clientX / innerWidth * 2 - 1, 1 - event.clientY / innerHeight * 2);
  };
  const move = (event: PointerEvent) => {
    if (!drag) { root.classList.toggle('planet-grab', !!hit(event)); return; }
    if (drag.id !== event.pointerId) return;
    const elapsed = Math.max(8, event.timeStamp - drag.time);
    // dragging right must carry the surface to the right; the Earth texture runs the other way round, so only it is flipped
    const angle = (drag.planet === 'earth' ? -1 : 1) * (event.clientX - drag.x) * .012;
    solar.turnPlanet(drag.planet, angle);
    drag.velocity = drag.velocity * .45 + (angle / elapsed * 1000) * .55;
    drag.x = event.clientX; drag.time = event.timeStamp;
  };
  const begin = (event: PointerEvent) => {
    const planet = hit(event);
    if (!planet || event.button !== 0 || drag) return;
    event.preventDefault();
    drag = { planet, id: event.pointerId, x: event.clientX, time: event.timeStamp, velocity: 0 };
    solar.turnPlanet(planet, 0);
    root.classList.add('planet-drag');
  };
  const end = (event?: PointerEvent) => {
    if (drag && event && drag.id !== event.pointerId) return;
    if (drag && event?.type === 'pointerup' && event.timeStamp - drag.time < 110 && !isCosmicMotionReduced()) {
      solar.releasePlanet(drag.planet, Math.max(-7, Math.min(7, drag.velocity)));
    }
    drag = null;
    root.classList.remove('planet-drag');
    root.classList.toggle('planet-grab', !!event && event.type === 'pointerup' && !!hit(event));
  };
  const reset = () => end();
  window.addEventListener('pointermove', move, { passive: true });
  window.addEventListener('pointerdown', begin);
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
  window.addEventListener('blur', reset);
  root.addEventListener('pointerleave', reset);
  return () => {
    reset();
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerdown', begin);
    window.removeEventListener('pointerup', end);
    window.removeEventListener('pointercancel', end);
    window.removeEventListener('blur', reset);
    root.removeEventListener('pointerleave', reset);
  };
}
