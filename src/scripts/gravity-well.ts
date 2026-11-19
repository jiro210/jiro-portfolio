// The disk, lens and visual cursor share the same center in viewport pixels.
const center = { x: 0, y: 0, radius: 0, pageY: 0 };
let impact = -Infinity;

export function setGravityWell(bounds: DOMRectReadOnly, radius: number) {
  center.x = bounds.left + bounds.width / 2;
  center.pageY = bounds.top + scrollY - radius * .23;
  center.radius = radius;
}

export function readGravityWell() {
  center.y = center.pageY - scrollY;
  return center;
}

export function flareGravityWell(now: number) { impact = now; }
export function gravityFlare(now: number) {
  const age = now - impact;
  return age >= 0 && age < 780 ? Math.exp(-age / 230) : 0;
}
