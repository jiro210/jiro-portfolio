// @ts-nocheck
// Bàn phím, chuột, cảm ứng và Player Controller.
import * as THREE from 'three';
import {$, cardOpen} from './ui.js';
import {clampPlayer, separate} from './core/logic.js';

const LOCKED = ['LOADING', 'PULL', 'END', 'TURN', 'ASK', 'TALK', 'ASK2', 'COME', 'GRAB2', 'ENTER', 'EXIT'];

export function createInput(game, camera, actions) {
  const keys = {}, joy = {x: 0, y: 0}, drags = new Map(), canvas = $('c');
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let stepAcc = 0, armTimer = 0;
  const free = () => !LOCKED.includes(game.state) && !cardOpen();
  /** Người chơi đang tự điều khiển (xoay nhìn hoặc đi): camera tự động phải nhường. */
  const busy = () => [...drags.values()].some(d => !d.stick) || joy.x !== 0 || joy.y !== 0
    || ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].some(k => keys[k]);

  addEventListener('keydown', e => {
    keys[e.code] = true;
    if (e.code === 'KeyE' && !e.repeat) actions.interact();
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
      if (game.state !== 'LOADING') { P.yaw -= dx * k; P.pitch = THREE.MathUtils.clamp(P.pitch - dy * k, -1.35, 1); }
      d.x = e.clientX; d.y = e.clientY;
    }
  });
  const release = e => {
    if (drags.get(e.pointerId)?.stick) { joy.x = joy.y = 0; $('joy').hidden = true; $('joy').firstChild.style.transform = ''; }
    drags.delete(e.pointerId);
  };
  canvas.addEventListener('pointerup', release); canvas.addEventListener('pointercancel', release);

  function move(dt) {
    const {P, state, world} = game, {body, legs, arms} = world;
    let f = 0, s = 0;
    if (free()) {
      f = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - joy.y;
      s = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + joy.x;
    }
    const l = Math.hypot(f, s); if (l > 1) { f /= l; s /= l; }
    const sin = Math.sin(P.yaw), cos = Math.cos(P.yaw), v = 1.9 * dt;
    let [x, z] = clampPlayer(P.pos.x + (-sin * f + cos * s) * v, P.pos.z + (-cos * f - sin * s) * v, state, P.pos);
    if (!LOCKED.includes(state)) { /* không đi xuyên qua MC */
      const hit = separate([x, z], [game.mc.position.x, game.mc.position.z], .9);
      if (hit.hit) { [x, z] = clampPlayer(hit.pos[0], hit.pos[1], state, P.pos); if (l > .2) game.bump(); }
    }
    P.pos.x = x; P.pos.z = z;
    const amt = state === 'PULL' ? 1 : Math.min(1, l);
    if (amt > .05) { P.phase += dt * 7 * amt; stepAcc += dt * amt; if (stepAcc > .48) { stepAcc = 0; game.audio.burst(380, .22, .09); } }
    const sw = Math.sin(P.phase) * .5 * amt;
    body.position.set(x, 0, z); body.rotation.y = P.yaw;
    legs[0].rotation.x = sw; legs[1].rotation.x = -sw;
    arms[0].rotation.set(-sw * .6 + .12, 0, -.04); arms[1].rotation.set(sw * .6 + .12, 0, .04);
    if (['GRAB', 'PULL'].includes(state)) arms[0].rotation.x = 1.35;
    if (['GRAB2', 'ENTER'].includes(state)) arms[1].rotation.x = 1.35;
    if (armTimer > 0) { armTimer -= dt; arms[1].rotation.x = 1.3; }
    const bob = calm ? 0 : Math.abs(Math.sin(P.phase)) * .035 * amt;
    camera.position.set(x - sin * .12, 1.62 + bob, z - cos * .12); camera.rotation.set(P.pitch, P.yaw, 0);
  }
  return {move, free, busy, reach: () => armTimer = .5};
}
