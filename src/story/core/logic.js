// @ts-nocheck
// Hàm thuần, không phụ thuộc DOM hay three.js. Test: tests/logic.test.mjs
export const WAIT_FAR = 4.5, WAIT_NEAR = 2.5;
/** Bán kính va chạm giữa người chơi và MC. */
export const PERSONAL = .9;
/** MC đi tới chỗ người chơi thì dừng ở khoảng này. Phải lớn hơn PERSONAL, nếu không MC cứ ủi người chơi vào tường. */
export const NEAR = 1.15;
/** Sau khi cửa phòng đóng, không lùi qua vạch này. */
export const DOOR_Z = -34.5;
export const wrapAngle = a => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** MC dừng chờ: người chơi ở phía sau (z lớn hơn) và quá xa. */
export const shouldWait = ({playerZ, mcZ, gap}, far = WAIT_FAR) => playerZ > mcZ && gap > far;
export const shouldResume = ({playerZ, mcZ, gap}, near = WAIT_NEAR) => gap < near || playerZ < mcZ;

const INSIDE = ['ROOM', 'EXIT', 'PLACE', 'END'];
const SHUT = ['ROOM', 'EXIT', 'PLACE'];
export const OBSTACLES = [[-1.05, 1.05, -39.25, -37.75] /* bàn */, [1.55, 4, -42.4, -39.2] /* giường */, [-4, -3.1, -41.9, -40.5] /* tủ */];
/** Giữ người chơi trong hành lang / khung cửa / phòng và ngoài đồ đạc. */
export function clampPlayer(x, z, state, from) {
  z = clamp(z, INSIDE.includes(state) ? -42.5 : state === 'ENTER' ? -40 : -33.2, SHUT.includes(state) ? DOOR_Z : .8);
  // tường trước của phòng: đi từ trong ra mà lệch khung cửa thì bị chặn, không hút ngang
  if (from && from.z <= -34.6 && z > -34.6 && Math.abs(x) > 1.3) z = -34.6;
  const half = z > -33.6 ? 1.65 : z > -34.6 ? 1.3 : 3.7;
  x = clamp(x, -half, half);
  for (const [x0, x1, z0, z1] of OBSTACLES) {
    if (x <= x0 || x >= x1 || z <= z0 || z >= z1) continue;
    const d = [x - x0, x1 - x, z - z0, z1 - z], i = d.indexOf(Math.min(...d));
    if (i < 2) x = i ? x1 : x0; else z = i === 3 ? z1 : z0;
  }
  return [x, z];
}

/** Kéo điểm `from` về phía `to` với vận tốc `speed`, dừng khi còn cách `min`. Không phụ thuộc khung/giây. */
export function towStep(from, to, min, speed, dt) {
  const dx = to[0] - from[0], dz = to[1] - from[1], d = Math.hypot(dx, dz);
  if (d <= min) return from;
  const k = Math.min(d - min, speed * dt) / d;
  return [from[0] + dx * k, from[1] + dz * k];
}

export const checkCode = (digits, code) => digits.join('') === code;

/** Việc còn thiếu đầu tiên trong phòng: trả về khoá lời gợi ý. */
export function nextStep(p) {
  const steps = [['diary', 'hintDiary'], ['lamp', 'hintLamp'], ['shard', 'hintShard'], ['mirror', 'hintMirror'], ['bed', 'hintBed'], ['tin', 'hintTin'],
    ['sill', 'hintSill'], ['knob', 'hintKnob'], ['fitted', 'hintFit'], ['key', 'hintCode'], ['holdingKey', 'hintHold']];
  return steps.find(([k]) => !p[k])?.[1] ?? 'hintDoor';
}

/** Hướng đi (vector đơn vị) tới `to`, lách sang bên nếu `other` đứng chắn. */
export function steer(from, to, other, radius) {
  const dx = to[0] - from[0], dz = to[1] - from[1], d = Math.hypot(dx, dz) || 1, dir = [dx / d, dz / d];
  const ox = other[0] - from[0], oz = other[1] - from[1];
  const ahead = ox * dir[0] + oz * dir[1], side = ox * -dir[1] + oz * dir[0];
  if (ahead <= 0 || ahead > Math.min(d + radius, radius + .5) || Math.abs(side) >= radius) return dir;
  const s = side > 0 ? -1 : 1, k = 1.4 - Math.abs(side) / radius, forward = ahead < radius ? .15 : .7;
  const x = dir[0] * forward - dir[1] * s * k, z = dir[1] * forward + dir[0] * s * k, len = Math.hypot(x, z) || 1;
  return [x / len, z / len];
}

/** Người chơi đi ngang hoặc ngược so với MC đủ lâu thì tay tuột ra. */
export function breakFree(acc, move, toOther, dt) {
  const m = Math.hypot(move[0], move[1]), o = Math.hypot(toOther[0], toOther[1]) || 1;
  const against = m > .3 && (move[0] * toOther[0] + move[1] * toOther[1]) / (m * o) < .35;
  const next = against ? acc + dt : Math.max(0, acc - dt * 2);
  return {acc: next, free: next > .35};
}

export function jumpStep(y, vy, dt) {
  const nvy = vy - 9.8 * dt, ny = y + nvy * dt;
  return ny <= 0 ? {y: 0, vy: 0} : {y: ny, vy: nvy};
}
export const eyeHeight = posture => ({stand: 1.62, crouch: 1, lie: .32})[posture];

/** Tách các nút chồng nhau trên màn hình theo chiều dọc. */
export function spread(points, gap) {
  const out = [];
  for (const p of [...points].sort((a, b) => a.y - b.y)) {
    let y = p.y;
    for (const q of out) if (Math.abs(q.x - p.x) < 96 && y - q.y < gap) y = q.y + gap;
    out.push({...p, y});
  }
  return out;
}
/** Nút gần tâm màn hình nhất. */
export const pickCenter = (points, cx, cy) => points.reduce((best, p) => !best || Math.hypot(p.x - cx, p.y - cy) < Math.hypot(best.x - cx, best.y - cy) ? p : best, null);
/** Chọn một câu khác câu vừa nói; r trong [0,1). */
export function pickLine(list, last, r) {
  if (list.length < 2) return 0;
  const i = Math.floor(r * (list.length - (last >= 0 ? 1 : 0)));
  return last >= 0 && i >= last ? i + 1 : i;
}

/** Mọi vật bấm E được: trong bán kính riêng và ở phía trước mặt (yaw 0 là nhìn về -z), vật giữa tầm nhìn đứng trước. */
export function inReach(things, x, z, yaw, cone = 1.2) {
  return things.flatMap(t => {
    const dx = t.pos.x - x, dz = t.pos.z - z, d = Math.hypot(dx, dz);
    if (d >= t.r) return [];
    const angle = Math.abs(wrapAngle(Math.atan2(-dx, -dz) - yaw));
    return angle > cone && d > .45 ? [] : [{t, score: angle + d * .3}];
  }).sort((a, b) => a.score - b.score).map(o => o.t);
}
export const pickTarget = (things, x, z, yaw, cone) => inReach(things, x, z, yaw, cone)[0] ?? null;

/** Hai người không đè lên nhau: đẩy `pos` ra xa `other` cho đủ `radius`. */
export function separate(pos, other, radius) {
  const dx = pos[0] - other[0], dz = pos[1] - other[1], d = Math.hypot(dx, dz);
  if (d >= radius) return {pos, hit: false};
  if (d < 1e-6) return {pos: [other[0], other[1] + radius], hit: true};
  return {pos: [other[0] + dx / d * radius, other[1] + dz / d * radius], hit: true};
}

/** Thái độ của MC khi bị va: 1 giật mình, 2 khó chịu, 3 giận. Cứ 30 giây yên ổn thì nguội một bậc. */
export const moodLevel = (mood, time, cool = 30) => Math.max(0, mood.level - Math.floor((time - mood.last) / cool));
export const bumpMood = (mood, time, cool = 30) => ({level: Math.min(3, moodLevel(mood, time, cool) + 1), last: time});

/** Góc camera gần `desired` nhất mà `subject` vẫn cách mép khung ít nhất `margin` (radian). */
export function frameYaw(desired, subject, halfFov, margin) {
  const limit = Math.max(0, halfFov - margin), d = wrapAngle(subject - desired);
  return Math.abs(d) <= limit ? desired : wrapAngle(subject - Math.sign(d) * limit);
}
