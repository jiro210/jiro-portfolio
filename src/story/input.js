// @ts-nocheck
// Bàn phím, chuột, cảm ứng và Player Controller (đi, nhảy, cúi, nằm, giật tay ra).
import * as THREE from 'three';
import {$, cardOpen} from './ui.js';
import {clampPlayer, separate, breakFree, jumpStep, eyeHeight, PERSONAL} from './core/logic.js';

/* chỉ khoá lúc đang được kéo qua cửa, lúc ra cửa và khi hết truyện */
const LOCKED = ['LOADING', 'GRAB2', 'ENTER', 'END', 'EXIT'];
const MOVE_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
const EYE = {stand: eyeHeight('stand'), crouch: eyeHeight('crouch'), lie: eyeHeight('lie'), bed: .98};
const SPEEDS = {stand: 1, crouch: .55, lie: .3, bed: 0};

export function createInput(game, camera, actions) {
  const keys = {}, joy = {x: 0, y: 0}, drags = new Map(), canvas = $('c');
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let stepAcc = 0, breakT = 0, lookedAt = -9, posture, eye, jumpY, vy, before;

  function reset() { posture = 'stand'; eye = EYE.stand; jumpY = 0; vy = 0; breakT = 0; lookedAt = -9; before = null; marks(); }
  const marks = () => { for (const b of $('moves').children) b.setAttribute('aria-pressed', String(posture === b.dataset.p || (b.dataset.p === 'lie' && posture === 'bed'))); };
  const free = () => !LOCKED.includes(game.state) && !cardOpen();
  const moving = () => joy.x !== 0 || joy.y !== 0 || MOVE_KEYS.some(k => keys[k]);
  /** Người chơi đang tự điều khiển (xoay nhìn hoặc đi): camera tự động phải nhường. */
  const busy = () => [...drags.values()].some(d => !d.stick) || moving();

  function setPosture(p) {
    if (!free()) return;
    if (posture === 'bed') { game.P.pos.set(before.x, 0, before.z); posture = 'stand'; marks(); return; }
    posture = posture === p ? 'stand' : p; marks();
  }
  function jump() {
    if (!free()) return;
    if (posture !== 'stand') { setPosture('stand'); return; }
    if (jumpY === 0 && vy === 0) { vy = 3.4; jumpY = 1e-4; game.audio.burst(600, .12, .12); actions.jumped(); }
  }
  function lieOnBed() { before = game.P.pos.clone(); posture = 'bed'; game.P.pos.set(2.35, 0, -40.7); game.P.yaw = 2.4; game.P.pitch = .1; marks(); }

  addEventListener('keydown', e => {
    keys[e.code] = true;
    if (!e.repeat) {
      if (e.code === 'KeyE') actions.interact();
      if (e.code === 'Space') { e.preventDefault(); jump(); }
      if (e.code === 'KeyC') setPosture('crouch');
      if (e.code === 'KeyZ') setPosture('lie');
    }
    const n = +e.key; if (n && !$('dlg').hidden) $('dlg').children[n - 1]?.click();
    if (e.code === 'KeyH') actions.hint();
    if (e.code === 'Escape' && game.state !== 'END') actions.close();
  });
  addEventListener('keyup', e => keys[e.code] = false);
  addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
  canvas.addEventListener('pointerdown', e => {
    const r = $('stage').getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    const stick = e.pointerType !== 'mouse' && x < r.width * .45 && ![...drags.values()].some(d => d.stick);
    drags.set(e.pointerId, {stick, x: e.clientX, y: e.clientY}); canvas.setPointerCapture(e.pointerId);
    if (stick) { $('joy').hidden = false; $('joy').style.left = x + 'px'; $('joy').style.top = y + 'px'; }
  });
  canvas.addEventListener('pointermove', e => {
    const d = drags.get(e.pointerId); if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (d.stick) {
      const l = Math.max(1, Math.hypot(dx, dy) / 48); joy.x = dx / l / 48; joy.y = dy / l / 48;
      $('joy').firstChild.style.transform = `translate(${dx / l}px,${dy / l}px)`;
    } else {
      const k = e.pointerType === 'mouse' ? .0035 : .006, P = game.P;
      if (game.state !== 'LOADING') { P.yaw -= dx * k; P.pitch = THREE.MathUtils.clamp(P.pitch - dy * k, -1.35, 1); if (Math.abs(dx) + Math.abs(dy) > 1) lookedAt = game.time; }
      d.x = e.clientX; d.y = e.clientY;
    }
  });
  const release = e => {
    if (drags.get(e.pointerId)?.stick) { joy.x = joy.y = 0; $('joy').hidden = true; $('joy').firstChild.style.transform = ''; }
    drags.delete(e.pointerId);
  };
  canvas.addEventListener('pointerup', release); canvas.addEventListener('pointercancel', release);
  for (const b of $('moves').children) b.onclick = () => b.dataset.p === 'jump' ? jump() : setPosture(b.dataset.p);

  function move(dt) {
    const {P, state, world, mc} = game, {body, legs, arms} = world;
    let f = 0, s = 0;
    if (free()) {
      f = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - joy.y;
      s = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + joy.x;
    }
    const l = Math.hypot(f, s); if (l > 1) { f /= l; s /= l; }
    if (l > .1) { lookedAt = game.time; if (posture === 'bed') setPosture('stand'); }
    const sin = Math.sin(P.yaw), cos = Math.cos(P.yaw), v = 1.9 * dt * SPEEDS[posture];
    const wx = -sin * f + cos * s, wz = -cos * f - sin * s;
    /* đang bị kéo ở đầu hành lang: đi ngược hoặc ngang là tuột tay */
    if (state === 'PULL') {
      const r = breakFree(breakT, [wx, wz], [mc.position.x - P.pos.x, mc.position.z - P.pos.z], dt);
      breakT = r.acc; if (r.free) { breakT = 0; game.freed(); }
    } else breakT = 0;
    if (posture !== 'bed') {
      let [x, z] = clampPlayer(P.pos.x + wx * v, P.pos.z + wz * v, state, P.pos);
      if (!LOCKED.includes(state) && state !== 'PULL' && posture !== 'lie') { /* không đi xuyên qua MC */
        const hit = separate([x, z], [mc.position.x, mc.position.z], PERSONAL);
        if (hit.hit) { [x, z] = clampPlayer(hit.pos[0], hit.pos[1], state, P.pos); if (l > .2) game.bump(); }
      }
      P.pos.x = x; P.pos.z = z;
    }
    if (vy !== 0 || jumpY > 0) { ({y: jumpY, vy} = jumpStep(jumpY, vy, dt)); if (jumpY === 0) game.audio.burst(300, .2, .12); }
    eye += (EYE[posture] - eye) * Math.min(1, dt * 7);

    const amt = state === 'ENTER' ? 1 : posture === 'bed' ? 0 : Math.min(1, l);
    if (amt > .05 && jumpY === 0) { P.phase += dt * 7 * amt * SPEEDS[posture]; stepAcc += dt * amt * SPEEDS[posture]; if (stepAcc > .48) { stepAcc = 0; game.audio.burst(380, .22, .09); } }
    const sw = Math.sin(P.phase) * .5 * amt, {x, z} = P.pos;
    body.visible = state !== 'LOADING' && posture === 'stand';
    body.position.set(x, jumpY, z); body.rotation.y = P.yaw;
    legs[0].rotation.x = sw; legs[1].rotation.x = -sw;
    arms[0].rotation.set(-sw * .6 + .12, 0, -.04); arms[1].rotation.set(sw * .6 + .12, 0, .04);
    if (['GRAB', 'PULL'].includes(state)) arms[0].rotation.x = 1.35;
    if (['GRAB2', 'ENTER'].includes(state)) arms[1].rotation.x = 1.35;
    arms[1].visible = !game.handShown();
    const bob = calm || jumpY > 0 ? 0 : Math.abs(Math.sin(P.phase)) * .035 * amt;
    const back = posture === 'stand' || posture === 'crouch' ? .12 : 0;
    camera.position.set(x - sin * back, eye + jumpY + bob, z - cos * back); camera.rotation.set(P.pitch, P.yaw, 0);
  }
  reset();
  return {move, free, busy, reset, lieOnBed,
    idleLook: () => game.time - lookedAt, eye: () => eye + jumpY, posture: () => posture, jumping: () => jumpY > 0};
}
