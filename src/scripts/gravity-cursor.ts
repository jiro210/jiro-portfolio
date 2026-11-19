import { flareGravityWell, readGravityWell } from './gravity-well';

type Point = { x: number; y: number };
type Flight = { start: number; center: Point; radius: number; angle: number };
const closeIn = 560;
const emerge = 660;
const land = 1110;
const release = 1320;
const end = 1620;
const clamp = (value: number, low = 0, high = 1) => Math.max(low, Math.min(high, value));
const easeOut = (t: number) => 1 - (1 - t) ** 3;
const easeIn = (t: number) => t ** 3;
const plain = (point: Point) => ({ ...point, scale: 1, rotate: 0, alpha: 1, follow: .28, state: '', keepTicking: false });

/** The pointer's drawing can fly, while the OS pointer keeps its normal input coordinates. */
export function createGravityCursor() {
  let flight: Flight | null = null;
  let hit = false;
  let cooldown = 0;
  let armed = true;
  return {
    cancel() { flight = null; armed = false; },
    step(now: number, pointer: Point, velocity: Point, rendered: Point, allowed: boolean) {
      const well = readGravityWell();
      const dx = well.x - pointer.x, dy = well.y - pointer.y;
      const distance = Math.hypot(dx, dy);
      const near = well.radius ? distance / well.radius : Infinity;
      if (near > 1.5) armed = true;
      if (!allowed || !well.radius || well.y + well.radius < 0) {
        flight = null;
        return plain(pointer);
      }

      // Velocity increases toward the disk and damps during the escape.
      const proximity = clamp((2.65 - near) / 1.75);
      const inward = dx * velocity.x + dy * velocity.y > 0;
      const lead = inward ? proximity * 29 : 0;
      const offset = proximity * (8 + 22 * proximity);
      const towards = offset / Math.max(distance, 1);
      const aim = {
        x: pointer.x + dx * towards + clamp(velocity.x * lead, -19, 19),
        y: pointer.y + dy * towards + clamp(velocity.y * lead, -19, 19),
      };

      if (!flight && armed && now >= cooldown && near < 1.12 && Math.hypot(well.x - aim.x, well.y - aim.y) <= well.radius * .87) {
        const x = rendered.x - well.x, y = rendered.y - well.y;
        flight = { start: now, center: { x: well.x, y: well.y }, radius: Math.hypot(x, y), angle: Math.atan2(y, x) };
        hit = false;
        armed = false;
        cooldown = now + 3100;
      }
      if (flight) {
        const age = now - flight.start;
        const center = flight.center;
        const middle = { x: innerWidth / 2, y: innerHeight * .51 };
        const fixed = { follow: 1, keepTicking: true };
        if (age < closeIn) {
          const k = (age / closeIn) ** 1.75;
          const radius = flight.radius * (1 - k);
          const angle = flight.angle - k * Math.PI * 2.45;
          return { ...fixed, state: 'caught', x: center.x + Math.cos(angle) * radius, y: center.y + Math.sin(angle) * radius,
            scale: 1 - k * .92, rotate: -k * 360, alpha: 1 - easeIn(k) };
        }
        if (!hit) { flareGravityWell(now); hit = true; }
        if (age < emerge) return { ...fixed, ...center, state: 'caught', scale: .08, rotate: 0, alpha: 0 };
        if (age < land) {
          const k = easeOut((age - emerge) / (land - emerge));
          return { ...fixed, state: 'ejected', x: center.x + (middle.x - center.x) * k,
            y: center.y + (middle.y - center.y) * k, scale: .23 + k * .77, rotate: 280 * (1 - k), alpha: clamp(k * 4) };
        }
        if (age < release) return { ...fixed, ...middle, state: 'ejected', scale: 1, rotate: 0, alpha: 1 };
        if (age < end) {
          const progress = (age - release) / (end - release);
          const k = easeOut(progress);
          return { ...fixed, state: 'returning', x: middle.x + (pointer.x - middle.x) * k,
            y: middle.y + (pointer.y - middle.y) * k, scale: 1, rotate: 0, alpha: 1 };
        }
        flight = null;
      }
      if (now < cooldown || !proximity) return plain(pointer);
      const wobble = 5.4 * proximity * proximity;
      return {
        x: aim.x + Math.sin(now * .047) * wobble,
        y: aim.y + Math.sin(now * .063 + 1.1) * wobble * .7,
        scale: 1 + proximity * .08,
        rotate: Math.sin(now * .046) * proximity * 7,
        alpha: 1,
        follow: inward ? .28 + proximity * .56 : .28 - proximity * .14,
        state: 'pull',
        keepTicking: proximity > .08,
      };
    },
  };
}
