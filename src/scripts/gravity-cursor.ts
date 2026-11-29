import { flareGravityWell, readGravityWell } from './gravity-well';

type Point = { x: number; y: number };
type Flight = { start: number; center: Point; radius: number; angle: number; edge: Point; landing: Point };
const closeIn = 470;
const emerge = 555;
const impact = 800;
const release = 1230;
const dissolve = 170;
void dissolve;
const rearmDistance = 1.06;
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

function trajectory(center: Point, previousEdge: number) {
  const direction = (previousEdge + 1 + Math.floor(Math.random() * 2)) % 3;
  const offset = .3 + Math.random() * .54;
  const edge = direction === 0 ? { x: 10, y: innerHeight * offset }
    : direction === 1 ? { x: innerWidth - 10, y: innerHeight * offset }
    : { x: innerWidth * offset, y: innerHeight - 10 };
  const landing = {
    x: innerWidth * (.5 + (direction === 0 ? .12 : direction === 1 ? -.12 : (edge.x < center.x ? .13 : -.13))),
    y: innerHeight * (.47 + Math.random() * .13),
  };
  return { direction, edge, landing };
}

/** The pointer's drawing can fly, while the OS pointer keeps its normal input coordinates. */
export function createGravityCursor() {
  let flight: Flight | null = null;
  let hit = false;
  let armed = true;
  let previous: Point | null = null;
  let lastEdge = -1;
  /** After an ejection the arrow keeps moving from where it landed (the real pointer is still inside the hole). The gap closes slowly with the distance the mouse travels, so the arrow never jumps back to the hole. */
  let drift: { offset: Point; last: Point } | null = null;
  return {
    cancel() { flight = null; armed = false; previous = null; drift = null; },
    step(now: number, pointer: Point, velocity: Point, rendered: Point, enabled: boolean, surface: boolean) {
      const well = readGravityWell();
      const dx = well.x - pointer.x, dy = well.y - pointer.y;
      const distance = Math.hypot(dx, dy);
      const near = well.radius ? distance / well.radius : Infinity;
      if (near > rearmDistance) armed = true;
      if (!enabled || !well.radius || well.y + well.radius < 0) {
        flight = null;
        previous = null;
        drift = null;
        return plain(pointer);
      }
      if (drift && !flight) {
        if (!surface) drift = null;                                       // over a button or link the arrow must sit on the real pointer
        else {
          const travelled = Math.hypot(pointer.x - drift.last.x, pointer.y - drift.last.y);
          drift.last = { ...pointer };
          const keep = Math.exp(-travelled / 700);
          drift.offset = { x: drift.offset.x * keep, y: drift.offset.y * keep };
          if (Math.hypot(drift.offset.x, drift.offset.y) < 1.5) drift = null;
          else return { ...plain(pointer), x: clamp(pointer.x + drift.offset.x, 0, innerWidth), y: clamp(pointer.y + drift.offset.y, 0, innerHeight), follow: .3, keepTicking: false };
        }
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
      const crossed = previous && near < 2.2 && Math.hypot(previous.x - well.x, previous.y - well.y) > well.radius
        && crossesHorizon(previous, pointer, well, well.radius * .98);
      if (!flight && surface && armed && (inner || crossed)) {
        const x = rendered.x - well.x, y = rendered.y - well.y;
        const { direction, edge, landing } = trajectory(well, lastEdge);
        lastEdge = direction;
        flight = { start: now, center: { x: well.x, y: well.y }, radius: Math.min(well.radius * 1.38, Math.hypot(x, y)), angle: Math.atan2(y, x), edge, landing };
        hit = false;
        armed = false;
      }
      previous = surface ? pointer : null;
      if (flight) {
        const age = now - flight.start;
        const { center, edge, landing } = flight;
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
        if (age < impact) {
          const p = (age - emerge) / (impact - emerge);
          const k = 1 - (1 - p) ** 1.45;
          return { ...fixed, state: 'ejected', x: center.x + (edge.x - center.x) * k,
            y: center.y + (edge.y - center.y) * k, scale: .74 + k * .48, rotate: 400 * (1 - k), alpha: clamp(p * 7) };
        }
        if (age < release) {
          const p = (age - impact) / (release - impact);
          const k = easeOut(p);
          const arc = Math.sin(k * Math.PI);
          const verticalEdge = edge.x < 12 || edge.x > innerWidth - 12;
          return { ...fixed, state: 'bouncing', x: edge.x + (landing.x - edge.x) * k + (verticalEdge ? 0 : arc * 52),
            y: edge.y + (landing.y - edge.y) * k - (verticalEdge ? arc * 42 : 0),
            scale: 1 + .24 * (1 - p) ** 4, rotate: -40 * arc, alpha: 1 };
        }
        if (age < release + dissolve) return { ...fixed, ...landing, state: 'recovering',
          scale: 1, rotate: 0, alpha: 1 };
        flight = null;
        armed = near > rearmDistance;
        drift = { offset: { x: landing.x - pointer.x, y: landing.y - pointer.y }, last: { ...pointer } };
        return { ...plain(pointer), ...landing, follow: 1, keepTicking: false };
      }
      if (!surface || !armed || !proximity) return { ...plain(pointer), follow: 1 };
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
