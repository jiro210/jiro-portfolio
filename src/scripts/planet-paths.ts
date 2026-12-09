export type BodyId = 'earth' | 'moon' | 'jupiter';
export const bodyIds = ['earth', 'moon', 'jupiter'] as const;
export type Pose = { x: number; y: number; radius: number; depth: number };
export type Layout = Record<BodyId, Pose>;
type Arc = { from: Pose; to: Pose; bend: number; normal: { x: number; y: number } };

const margin = .075; // atmosphere, idle drift and a little clear space
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => {
  const k = Math.max(0, Math.min(1, t));
  return k * k * (3 - 2 * k);
};
export const distance = (a: Pose, b: Pose) => Math.hypot(a.x - b.x, a.y - b.y);
const space = (a: Pose, b: Pose) => distance(a, b) - (a.radius + b.radius) * 1.06 - margin;

function sample({ from, to, bend, normal }: Arc, t: number): Pose {
  const p = smooth(t);
  const offset = Math.sin(Math.PI * p) * bend;
  // During a transfer the camera pulls back, then each planet settles at its destination size.
  const travelRadius = Math.min(from.radius, to.radius, .34);
  let radius = travelRadius;
  if (t < .36) radius = lerp(from.radius, travelRadius, smooth(t / .36));
  if (t > .68) radius = lerp(travelRadius, to.radius, smooth((t - .68) / .32));
  return { x: lerp(from.x, to.x, p) + offset * normal.x, y: lerp(from.y, to.y, p) + offset * normal.y,
    depth: lerp(from.depth, to.depth, p), radius };
}

/** Choose three curved paths together. Evaluating them at the same time catches crossing routes. */
export function planPlanetArcs(from: Layout, to: Layout) {
  const candidates = bodyIds.map((id) => {
    const a = from[id], b = to[id];
    const dx = b.x - a.x, dy = b.y - a.y;
    const travel = Math.hypot(dx, dy);
    const normal = travel > .001 ? { x: -dy / travel, y: dx / travel } : { x: 0, y: 0 };
    const scale = Math.min(1, travel / .8);
    return [-1.9, -1.24, -.65, .65, 1.24, 1.9].map((amount) => {
      const arc = { from: a, to: b, normal, bend: amount * scale };
      const samples = Array.from({ length: 45 }, (_, i) => sample(arc, i / 44));
      // Planets travel like an orbit: the sweep bows outward, away from the middle of the frame, so every tab change turns the same way.
      const midX = (a.x + b.x) / 2 + amount * scale * normal.x * .5, midY = (a.y + b.y) / 2 + amount * scale * normal.y * .5;
      const inward = Math.hypot(midX, midY) < Math.hypot((a.x + b.x) / 2, (a.y + b.y) / 2) ? .06 : 0;
      return { arc, samples, penalty: Math.abs(amount) * .028 * scale + inward * scale };
    });
  });
  let score = -Infinity;
  let chosen = candidates.map((group) => group[2].arc);
  for (const a of candidates[0]) for (const b of candidates[1]) for (const c of candidates[2]) {
    let clearance = 1;
    for (let i = 0; i < a.samples.length; i++) {
      const [x, y, z] = [a.samples[i], b.samples[i], c.samples[i]];
      clearance = Math.min(clearance, space(x, y), space(x, z), space(y, z));
    }
    const value = Math.min(clearance, .18) - a.penalty - b.penalty - c.penalty;
    if (value > score) { score = value; chosen = [a.arc, b.arc, c.arc]; }
  }
  return (t: number): Layout => ({
    earth: sample(chosen[0], t), moon: sample(chosen[1], t), jupiter: sample(chosen[2], t),
  });
}

/** Account for narrow screens and the small idle wobble between the planner's samples. */
export function limitPlanetRadii(layout: Layout) {
  for (let i = 0; i < bodyIds.length; i++) for (let j = i + 1; j < bodyIds.length; j++) {
    const a = layout[bodyIds[i]], b = layout[bodyIds[j]];
    const budget = Math.max(0, (distance(a, b) - .015) / 1.055);
    const sum = a.radius + b.radius;
    if (sum > budget) {
      const factor = budget / sum;
      a.radius *= factor;
      b.radius *= factor;
    }
  }
}

/** Pick a flyby lane by checking the whole arc against the settled planets. */
export function planFlyby(layout: Layout, aspect: number, radius: number, direction: number, preferred: number) {
  const lanes = [preferred, preferred * .68, -preferred * .82, preferred * 1.12, -preferred];
  for (const lane of lanes) {
    const point = (t: number): Pose => ({
      x: direction * (-1.30 + t * 2.60) * aspect,
      y: lane + Math.sin(t * Math.PI) * .19 * Math.sign(lane) - (t - .5) * .12,
      radius, depth: .9,
    });
    if (Array.from({ length: 40 }, (_, i) => point(i / 39))
      .every((position) => bodyIds.every((id) => space(position, layout[id]) > .025))) return point;
  }
  return null;
}
