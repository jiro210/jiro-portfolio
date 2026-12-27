// @ts-nocheck
// Khởi tạo, chuyển cảnh và vòng lặp chính.
import * as THREE from 'three';
import {$, say, hush, show, close, cardOpen} from './ui.js';
import {createAudio} from './audio.js';
import {buildWorld} from './world/scene.js';
import {CharacterAnimController} from './char/CharacterAnimController.js';
import {createCompanion} from './companion.js';
import {createPuzzle} from './puzzle.js';
import {createInput} from './input.js';
import {pickTarget} from './core/logic.js';
import {setLang, isVi, tr} from './core/i18n.js';

const qs = new URLSearchParams(location.search);
setLang(qs.get('lang') ?? document.documentElement.lang);
document.documentElement.lang = isVi() ? 'vi' : 'en';
/** `?nav=0` giữ người xem lại trang này (để thử); `?debug` hiện thông số. */
const stay = qs.get('nav') === '0', debug = qs.has('debug'), homeHref = isVi() ? '/vi/' : '/';
const MC_URL = '/world/story-mc.glb';

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, coarse = matchMedia('(pointer: coarse)').matches;
const renderer = new THREE.WebGLRenderer({canvas: $('c'), antialias: !coarse, powerPreference: 'high-performance'});
renderer.setPixelRatio(Math.min(devicePixelRatio, coarse ? 1.25 : 1.5));
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.35;
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x07090d); scene.fog = new THREE.FogExp2(0x07090d, .055);
const camera = new THREE.PerspectiveCamera(65, 1, .05, 60); camera.rotation.order = 'YXZ';
let halfFov;
function resize() {
  const w = $('stage').clientWidth, h = $('stage').clientHeight; renderer.setSize(w, h, false); camera.aspect = w / h;
  camera.fov = Math.min(85, Math.max(60, 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(30)) / camera.aspect) * 180 / Math.PI));
  camera.updateProjectionMatrix();
  halfFov = Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * camera.aspect);
}
addEventListener('resize', () => { resize(); game.halfFov = halfFov; }); resize();

const audio = createAudio(), world = buildWorld(scene), mc = new CharacterAnimController(scene);
const game = {
  state: 'LOADING', t: 0, time: 0, holding: false, doorOpen: 0, exitOpen: 0, fade: 0,
  P: {pos: new THREE.Vector3(0, 0, -6), yaw: .1, pitch: -.05, phase: 0},
  world, mc, audio, halfFov,
  go(s) { this.state = s; this.t = 0; },
  entered: () => puzzle.draw(),
  finish: () => portfolio(),
};
const companion = createCompanion(game), puzzle = createPuzzle(game);
const input = createInput(game, camera, {interact, hint, close});
game.busy = input.busy;
game.hintText = puzzle.text;
game.bump = () => { if (game.state === 'ROOM') companion.social.bump(); };
let near = null, flash = 0, nextBolt = 4, fps = 60, loaded = false;

function reset() {
  game.go('LOADING'); Object.assign(game, {holding: false, doorOpen: 0, exitOpen: 0, fade: 0});
  world.door.forEach(d => d.rotation.y = 0); world.exitDoor.rotation.y = 0; world.dropLamp();
  game.P.pos.set(0, 0, -6); game.P.yaw = .1; game.P.pitch = -.05;
  mc.position.set(-1.72, 0, -9.1); mc.group.rotation.set(0, Math.PI / 2 - .45, 0); mc.reset(); mc.snapPose('lean', 1);
  companion.reset(); puzzle.reset(); close(); $('dlg').hidden = true; hush();
}
function interact() {
  if (cardOpen() && game.state !== 'END') { close(); return; }
  if (!near || !input.free()) return;
  companion.social.closeTalk(); input.reach(); near.f();
}
function hint() {
  if (game.state === 'END') return;
  close(); puzzle.hint();
}
/** Hết truyện: vào web chính. */
function portfolio() {
  game.go('END'); game.fade = 0; $('load').hidden = true; $('dlg').hidden = true; hush(); puzzle.draw();
  if (!stay) { location.assign(homeHref); return; }
  show(tr('Portfolio chính', 'Main portfolio'), homeHref, [[tr('Chơi từ đầu', 'Play again'), replay]]);
}
/** Nhảy thẳng tới hồi 2 (thêm #hoi2 vào link). */
function act2() {
  reset(); $('load').hidden = true; mc.snapPose('lean', 0); mc.snapPose('hold', 1); game.doorOpen = 1; game.holding = true;
  mc.position.set(-.9, 0, -36.2); mc.group.rotation.y = Math.PI; game.P.pos.set(0, 0, -35.4); game.P.yaw = .15; game.P.pitch = -.15; game.go('PLACE');
}
function replay() { reset(); if (loaded) { $('load').hidden = true; flash = 1; game.go('WAKE'); } else $('load').hidden = false; }

/** Đặt nút E nhỏ ngay trên vật đang chọn, luôn nằm trong màn hình. */
const spotOnScreen = new THREE.Vector3();
function placeKey(thing) {
  if ($('tip').textContent !== thing.label) $('tip').textContent = thing.label;
  camera.updateMatrixWorld();
  spotOnScreen.set(thing.pos.x, thing.y ?? thing.pos.y, thing.pos.z).project(camera);
  const w = $('stage').clientWidth, h = $('stage').clientHeight, behind = spotOnScreen.z > 1;
  $('act').style.left = THREE.MathUtils.clamp(behind ? w / 2 : (spotOnScreen.x + 1) / 2 * w, 96, w - 96) + 'px';
  $('act').style.top = THREE.MathUtils.clamp(behind ? h * .62 : (1 - spotOnScreen.y) / 2 * h, 110, h * .62) + 'px';
}
function step(dt) {
  const loading = game.state === 'LOADING'; world.body.visible = !loading;
  game.t += dt; game.time += dt;
  companion.think(dt); puzzle.tick(dt); input.move(dt);
  world.door.forEach((d, i) => d.rotation.y = (i ? -1 : 1) * game.doorOpen * 1.7); world.exitDoor.rotation.y = -game.exitOpen * 1.6;
  mc.update(dt, game.time, game.P.pos);
  const {lamp, lampIn, lampL} = world, time = game.time;
  if (game.holding && mc.socket) { mc.socket.getWorldPosition(lamp.position); lamp.position.y -= .2; lampIn.rotation.set(0, 0, Math.sin(time * 3) * .05 * mc.walkWeight); }
  lampL.intensity = (game.holding ? 6 : lamp.position.y > .5 ? 9 : 3.5) * (1 + Math.sin(time * 13) * .05 + Math.sin(time * 7.3) * .05);
  if (loading) { camera.position.set(.75 + Math.sin(time * .25) * .12, 1.05, -5.6); camera.lookAt(-.75, .85, -10.5); }
  nextBolt -= dt;
  if (nextBolt < 0) { nextBolt = 7 + Math.random() * 7; flash = Math.max(flash, calm ? .25 : .8); setTimeout(() => audio.burst(180, .9, 2.8), 600 + Math.random() * 900); }
  flash = Math.max(0, flash - dt * 2.2);
  world.sky.intensity = .35 + flash * 2.4; world.glass.color.setScalar(.6 + flash * 1.4); world.rainT.offset.y = (world.rainT.offset.y + dt * 1.1) % 1;
  $('flash').style.opacity = game.fade || (calm ? 0 : Math.max(0, flash - .5) * .9); $('flash').style.background = game.fade ? '#fff3dc' : '';
  const things = puzzle.things(), person = companion.social.thing();
  if (person) things.push(person);
  near = pickTarget(things, game.P.pos.x, game.P.pos.z, game.P.yaw);
  const usable = near && input.free();
  $('act').hidden = !usable;
  if (usable) placeKey(near);
}
$('dbg').hidden = !debug;
const clock = new THREE.Timer();
renderer.setAnimationLoop(() => {
  clock.update(); const raw = clock.getDelta(); step(Math.min(raw, .05)); renderer.render(scene, camera);
  fps += (1 / Math.max(raw, .001) - fps) * .05;
  if (debug) $('dbg').textContent = `${game.state}\nMC ${companion.gap().toFixed(1)} m\n${fps.toFixed(0)} fps`;
});

addEventListener('pointerdown', audio.unlock); addEventListener('keydown', audio.unlock);
let muted = false;
const soundLabel = () => tr('Âm thanh: ', 'Sound: ') + (muted ? tr('tắt', 'off') : tr('bật', 'on'));
$('snd').onclick = () => { muted = audio.toggle(); $('snd').textContent = soundLabel(); };
$('snd').textContent = soundLabel(); $('hint').textContent = tr('Gợi ý', 'Hint');
$('skip').textContent = tr('Vào web ›', 'Skip ›'); $('skip').href = homeHref;
$('act').onclick = interact;
$('hint').onclick = hint;
$('skip').onclick = e => { if (stay) { e.preventDefault(); portfolio(); } };

const progress = p => { $('pct').textContent = `${tr('Đang thắp đèn…', 'Lighting the lamp…')} ${p}%`; $('bar').firstChild.style.width = p + '%'; };
reset();
(async () => {
  try {
    const t0 = performance.now(); progress(20);
    const res = await fetch(MC_URL);
    if (!res.ok) throw new Error(`${MC_URL}: ${res.status}`);
    const bytes = await res.arrayBuffer(); progress(55);
    await mc.load(bytes); progress(95);
    await new Promise(r => setTimeout(r, Math.max(0, 3500 - (performance.now() - t0)))); progress(100);
    loaded = true;
    if (game.state !== 'LOADING') return; // đã bấm Skip trong lúc tải
    if (location.hash === '#hoi2') act2();
    else { $('load').hidden = true; flash = 1; audio.burst(180, .9, 2.8); game.go('WAKE'); }
  } catch (e) { $('pct').textContent = tr('Không tải được nhân vật. Tải lại trang hoặc bấm vào web.', 'Could not load the character. Reload, or skip to the site.'); console.error(e); }
})();

// Cửa sau cho test tự động (tests/story/e2e.cjs), chỉ mở khi ?nav=0.
if (stay) window.__t = {
  P: game.P, mc: mc.group, cam: camera, step, act2, interact,
  get state() { return game.state; }, get near() { return near && near.label; }, get react() { return companion.social.reaction; }, get inv() { return {...puzzle.state, spot: companion.spot}; },
  sim(sec, auto) {
    for (let i = 0; i < sec * 30; i++) {
      if (auto && input.free() && game.state !== 'ROOM') game.P.pos.z = Math.max(Math.min(mc.position.z + 1.8, game.P.pos.z), game.P.pos.z - .063);
      step(1 / 30);
    }
    renderer.render(scene, camera);
  },
};
