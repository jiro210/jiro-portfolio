// @ts-nocheck
// Hàm thuần, không phụ thuộc DOM hay three.js. Test: tests/logic.test.mjs
import {tr} from './i18n.js';

export const WAIT_FAR = 4.5, WAIT_NEAR = 2.5;
export const wrapAngle = a => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** MC dừng chờ: người chơi ở phía sau (z lớn hơn) và quá xa. */
export const shouldWait = ({playerZ, mcZ, gap}) => playerZ > mcZ && gap > WAIT_FAR;
export const shouldResume = ({playerZ, mcZ, gap}) => gap < WAIT_NEAR || playerZ < mcZ;

const INSIDE = ['ROOM', 'EXIT', 'PLACE', 'END'];
export const OBSTACLES = [[-1.05, 1.05, -39.25, -37.75] /* bàn */, [1.55, 4, -42.4, -39.2] /* giường */];
/** Giữ người chơi trong hành lang / khung cửa / phòng và ngoài đồ đạc. */
export function clampPlayer(x, z, state, from) {
  z = clamp(z, INSIDE.includes(state) ? -42.5 : state === 'ENTER' ? -40 : -33.2, .8);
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

export const checkCode = digits => digits.join('') === '184';

export function hintFor(state, {got, hasKey, equipped}) {
  if (state === 'ROOM') {
    const next = [0, 1, 2, 3].find(i => !got.has(i));
    if (next !== undefined) return [
      tr('Cuốn nhật ký nằm trên bàn, cạnh đèn.', 'The diary is on the table, next to the lamp.'),
      tr('Thử nhìn xuống dưới tấm gương.', 'Look down, under the mirror.'),
      tr('Mép giường có gì đó kìa.', 'There is something on the edge of the bed.'),
      tr('Cửa sổ. Chỗ bệ đang mưa ấy.', 'The window. On the sill, where the rain is.')][next];
    if (!hasKey) return tr('Cái hộp trên bàn. Ánh mắt, giấc ngủ, cơn bão.', 'The box on the table. The gaze, sleep, the storm.');
    return equipped ? tr('Cánh cửa ở cuối phòng.', 'The door at the far end of the room.') : tr('Cầm chiếc chìa trong túi đồ đi.', 'Take the key out of your bag.');
  }
  return {WAIT: tr('Đang chờ bạn. Lại gần hơn.', 'Waiting for you. Come closer.'), TO_LAMP: tr('Đi theo sau.', 'Follow.'),
    TO_DOOR: tr('Đi theo tới cánh cửa lớn.', 'Follow to the great door.')}[state] || tr('Cứ đi theo.', 'Just follow.');
}

/** Vật để bấm E: trong bán kính riêng và ở phía trước mặt (yaw 0 là nhìn về -z); ưu tiên vật giữa tầm nhìn. */
export function pickTarget(things, x, z, yaw, cone = 1.2) {
  let best = null, bestScore = Infinity;
  for (const t of things) {
    const dx = t.pos.x - x, dz = t.pos.z - z, d = Math.hypot(dx, dz);
    if (d >= t.r) continue;
    const angle = Math.abs(wrapAngle(Math.atan2(-dx, -dz) - yaw));
    if (angle > cone && d > .45) continue;
    const score = angle + d * .3;
    if (score < bestScore) { best = t; bestScore = score; }
  }
  return best;
}

/** Hai người không đè lên nhau: đẩy `pos` ra xa `other` cho đủ `radius`. */
export function separate(pos, other, radius) {
  const dx = pos[0] - other[0], dz = pos[1] - other[1], d = Math.hypot(dx, dz);
  if (d >= radius) return {pos, hit: false};
  if (d < 1e-6) return {pos: [other[0], other[1] + radius], hit: true};
  return {pos: [other[0] + dx / d * radius, other[1] + dz / d * radius], hit: true};
}

/** Thái độ của MC khi bị va: 1 giật mình, 2 khó chịu, 3 giận. Cứ 30 giây yên ổn thì nguội một bậc. */
export const moodLevel = (mood, time) => Math.max(0, mood.level - Math.floor((time - mood.last) / 30));
export const bumpMood = (mood, time) => ({level: Math.min(3, moodLevel(mood, time) + 1), last: time});

/** Góc camera gần `desired` nhất mà `subject` vẫn cách mép khung ít nhất `margin` (radian). */
export function frameYaw(desired, subject, halfFov, margin) {
  const limit = Math.max(0, halfFov - margin), d = wrapAngle(subject - desired);
  return Math.abs(d) <= limit ? desired : wrapAngle(subject - Math.sign(d) * limit);
}
