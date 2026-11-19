import { flareGravityWell, readGravityWell } from './gravity-well';

type Point = { x: number; y: number };
type Flight = { start: number; center: Point; radius: number; angle: number };
const closeIn = 610;
const emerge = 725;
const floor = 1145;
const bounce = 1590;
const release = 1770;
const end = 2040;
const clamp = (value: number, low = 0, high = 1) => Math.max(low, Math.min(high, value));
const easeOut = (t: number) => 1 - (1 - t) ** 3;
const easeIn = (t: number) => t ** 3;
const plain = (point: Point) => ({ ...point, scale: 1, rotate: 0, alpha: 1, follow: .28, state: '', keepTicking: false });

function crossesHorizon(previous: Point, next: Point, center: Point, radius: number) {
  const dx = next.x - previous.x, dy = next.y - previous.y;
  const length = dx * dx + dy * dy;
  if (length < 1) return false;
  const t = clamp(((center.x - previous.x) * dx + (center.y - previous.y) * dy) / length);
  return Math.hypot(previous.x + t * dx - center.x, previous.y + t * dy - center.y) <= radius;
}

/** The pointer's drawing can fly, while the OS pointer keeps its normal input coordinates. */
export function createGravityCursor() {
  let flight: Flight | null = null;
  let hit = false;
  let cooldown = 0;
  let armed = true;
  let previous: Point | null = null;
  return {
    cancel() { flight = null; armed = false; previous = null; },
    step(now: number, pointer: Point, velocity: Point, rendered: Point, enabled: boolean, surface: boolean) {
      const well = readGravityWell();
      const dx = well.x - pointer.x, dy = well.y - pointer.y;
      const distance = Math.hypot(dx, dy);
      const near = well.radius ? distance / well.radius : Infinity;
      if (near > 1.5) armed = true;
      if (!enabled || !well.radius || well.y + well.radius < 0) {
        flight = null;
        previous = null;
        return plain(pointer);
      }

      // Velocity increases toward the disk and damps during the escape.
      const proximity = clamp((3.15 - near) / 2.12);
      const inward = dx * velocity.x + dy * velocity.y > .12;
      const lead = inward ? proximity * 48 : 0;
      const offset = well.radius * proximity * (.14 + .51 * proximity);
      const towards = offset / Math.max(distance, 1);
      const aim = {
        x: pointer.x + dx * towards + clamp(velocity.x * lead, -32, 32),
        y: pointer.y + dy * towards + clamp(velocity.y * lead, -32, 32),
      };

      const inner = near <= .99;
      const crossed = previous && near < 2.2 && crossesHorizon(previous, pointer, well, well.radius * .98);
      if (!flight && surface && armed && now >= cooldown && (inner || crossed)) {
        const x = rendered.x - well.x, y = rendered.y - well.y;
        flight = { start: now, center: { x: well.x, y: well.y }, radius: Math.min(well.radius * 1.38, Math.hypot(x, y)), angle: Math.atan2(y, x) };
        hit = false;
        armed = false;
        cooldown = now + 3300;
      }
      previous = surface ? pointer : null;
      if (flight) {
        const age = now - flight.start;
        const center = flight.center;
        const middle = { x: innerWidth / 2, y: innerHeight * .51 };
        const bottom = { x: middle.x + Math.min(76, innerWidth * .06), y: innerHeight - 25 };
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
        if (age < floor) {
          const k = easeIn((age - emerge) / (floor - emerge));
          return { ...fixed, state: 'ejected', x: center.x + (bottom.x - center.x) * k,
            y: center.y + (bottom.y - center.y) * k, scale: .28 + k * .74, rotate: 285 * (1 - k), alpha: clamp((age - emerge) / 100) };
        }
        if (age < bounce) {
          const p = (age - floor) / (bounce - floor);
          const k = easeOut(p);
          return { ...fixed, state: 'bouncing', x: bottom.x + (middle.x - bottom.x) * k,
            y: bottom.y + (middle.y - bottom.y) * k - Math.sin(p * Math.PI) * 19,
            scale: 1 - .22 * (1 - p) ** 3, rotate: -17 * Math.sin(p * Math.PI), alpha: 1 };
        }
        if (age < release) return { ...fixed, ...middle, state: 'bouncing', scale: 1, rotate: 0, alpha: 1 };
        if (age < end) {
          const progress = (age - release) / (end - release);
          const k = easeOut(progress);
          return { ...fixed, state: 'returning', x: middle.x + (pointer.x - middle.x) * k,
            y: middle.y + (pointer.y - middle.y) * k, scale: 1, rotate: 0, alpha: 1 };
        }
        flight = null;
      }
      if (!surface || now < cooldown || !proximity) return plain(pointer);
      const wobble = 8 * proximity * proximity;
      return {
        x: aim.x + Math.sin(now * .047) * wobble,
        y: aim.y + Math.sin(now * .063 + 1.1) * wobble * .7,
        scale: 1 + proximity * .08,
        rotate: Math.sin(now * .046) * proximity * 7,
        alpha: 1,
        follow: inward ? .32 + proximity * .62 : .27 - proximity * .17,
        state: 'pull',
        keepTicking: proximity > .08,
      };
    },
  };
}
