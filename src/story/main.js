// @ts-nocheck
// Khởi tạo, chuyển cảnh và vòng lặp chính.
import * as THREE from 'three';
import {$, say, hush, show, close, cardOpen, prompts} from './ui.js';
import {createAudio} from './audio.js';
import {buildWorld} from './world/scene.js';
import {CharacterAnimController} from './char/CharacterAnimController.js';
import {createCompanion} from './companion.js';
import {createPuzzle} from './puzzle.js';
import {createInput} from './input.js';
import {createHands} from './hands.js';
import {loadStory, cfg, line} from './content.js';
import {inReach, pickCenter, spread} from './core/logic.js';
import {gate} from './gate.js';
import {pickVideo, playIntro} from './intro-video.js';
import {setLang, isVi, tr} from './core/i18n.js';

const qs = new URLSearchParams(location.search);
setLang(qs.get('lang') ?? document.documentElement.lang);
document.documentElement.lang = isVi() ? 'vi' : 'en';
/** `?nav=0` giữ người xem lại trang này (để thử); `?debug` hiện thông số; `?draft=1` xem bản nháp từ admin. */
const stay = qs.get('nav') === '0', debug = qs.has('debug'), draft = qs.get('draft') === '1', homeHref = isVi() ? '/vi/' : '/';
const MC_URL = '/world/story-mc.glb';
if (!stay && !draft) gate(homeHref);

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, coarse = matchMedia('(pointer: coarse)').matches;
const renderer = new THREE.WebGLRenderer({canvas: $('c'), antialias: !coarse, powerPreference: 'high-performance'});
renderer.setPixelRatio(Math.min(devicePixelRatio, coarse ? 1.25 : 1.5));
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.35;
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x07090d); scene.fog = new THREE.FogExp2(0x07090d, .055);
const camera = new THREE.PerspectiveCamera(65, 1, .05, 60); camera.rotation.order = 'YXZ'; scene.add(camera);
let halfFov;
function resize() {
  const w = $('stage').clientWidth, h = $('stage').clientHeight; renderer.setSize(w, h, false); camera.aspect = w / h;
  camera.fov = Math.min(85, Math.max(60, 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(30)) / camera.aspect) * 180 / Math.PI));
  camera.updateProjectionMatrix();
  halfFov = Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * camera.aspect);
}
addEventListener('resize', () => { resize(); game.halfFov = halfFov; }); resize();

const audio = createAudio(), world = buildWorld(scene), mc = new CharacterAnimController(scene), hands = createHands(camera, world);
const game = {
  state: 'LOADING', t: 0, time: 0, holding: false, doorOpen: 0, doorShut: false, exitOpen: 0, fade: 0, arrived: null,
  P: {pos: new THREE.Vector3(0, 0, -6), yaw: .1, pitch: -.05, phase: 0},
  world, mc, audio, halfFov,
  go(s) { this.state = s; this.t = 0; },
  entered: () => puzzle.draw(),
  finish: () => portfolio(),
  shutDoor() { this.doorShut = true; audio.burst(260, .5, 1.1); },
  freed() { if (this.state === 'PULL') { this.go('FREED'); audio.burst(900, .2, .15); } },
  hand: id => hands.play(id), handShown: () => hands.visible,
};
const companion = createCompanion(game), puzzle = createPuzzle(game);
const input = createInput(game, camera, {interact, hint, close, jumped: () => companion.social.jumped()});
Object.assign(game, {
  busy: input.busy, idleLook: input.idleLook, eye: input.eye, posture: input.posture, lieOnBed: input.lieOnBed,
  hintText: puzzle.text, wantsKnob: puzzle.wantsKnob, giveKnob: puzzle.giveKnob, held: () => puzzle.held,
  bump: () => { if (game.state === 'ROOM') companion.social.bump(); },
});
let main = null, shown = [], flash = 0, nextBolt = 4, fps = 60, loaded = false;
/* filmed: đang dùng video loading; covered: video che kín nên khỏi vẽ 3D phía sau */
let filmed = false, covered = false;

function reset() {
  game.go('LOADING'); Object.assign(game, {holding: false, doorOpen: 0, doorShut: false, exitOpen: 0, fade: 0, arrived: null});
  world.door.forEach(d => d.rotation.y = 0); world.exitDoor.rotation.y = 0; world.dropLamp(); world.lamp.scale.setScalar(.85);
  game.P.pos.set(0, 0, -6); game.P.yaw = .1; game.P.pitch = -.05;
  mc.position.set(-1.72, 0, -9.1); mc.group.rotation.set(0, Math.PI / 2 - .45, 0); mc.reset(); mc.snap('MC_Wake_Lean');
  input.reset(); hands.reset(); companion.reset(); puzzle.reset(); close(); $('dlg').hidden = true; hush();
}
function press(point) {
  if (!point || !input.free()) return;
  if (point.id !== 'talk') companion.social.closeTalk();
  point.f();
}
function interact() {
  if (cardOpen() && game.state !== 'END') { close(); return; }
  press(main);
}
function hint() {
  if (game.state === 'END') return;
  close(); puzzle.hint();
}
/** Hết truyện: vào web chính. */
function portfolio() {
  if (game.state === 'END') return;
  $('intro').pause(); covered = false;
  game.go('END'); game.fade = 0; $('load').hidden = true; $('dlg').hidden = true; hush(); puzzle.draw(); prompts([], null, press); hands.reset();
  if (!stay) { location.assign(homeHref); return; }
  show(tr('Portfolio chính', 'Main portfolio'), homeHref, [[tr('Chơi từ đầu', 'Play again'), replay]]);
}
/** Nhảy thẳng tới hồi 2 (thêm #hoi2 vào link). */
function act2() {
  reset(); $('load').hidden = true; mc.reset(); mc.snap('MC_Hold_Lantern'); game.holding = true; game.doorShut = true;
  mc.position.set(-.9, 0, -36.2); mc.group.rotation.y = Math.PI; game.P.pos.set(0, 0, -35.4); game.P.yaw = .15; game.P.pitch = -.15; game.go('PLACE');
}
function replay() { reset(); if (loaded) { $('intro').hidden = true; $('load').hidden = true; flash = 1; game.go('WAKE'); } else $('load').hidden = false; }

/* ── các nút E nổi trên vật và trên người MC ── */
const projected = new THREE.Vector3();
/* slack: điểm trên người MC hơi lố mép (đứng sát thì đỉnh đầu ra ngoài khung) vẫn hiện, kéo vào trong màn hình */
function place(thing, clampIn, slack = .9) {
  projected.set(thing.pos.x, thing.y ?? thing.pos.y, thing.pos.z).project(camera);
  const w = $('stage').clientWidth, h = $('stage').clientHeight, behind = projected.z > 1;
  if (!clampIn && (behind || Math.abs(projected.x) > .96 || Math.abs(projected.y) > slack)) return null;
  return {id: thing.id, label: thing.label, f: thing.f,
    x: THREE.MathUtils.clamp(behind ? w / 2 : (projected.x + 1) / 2 * w, 80, w - 80),
    y: THREE.MathUtils.clamp(behind ? h * .62 : (1 - projected.y) / 2 * h, 108, h * .66)};
}
/* phụ đề luôn nằm trên ô chọn, dù ô chọn có mấy dòng và túi đồ cao bao nhiêu */
function placeSubtitle() {
  const dlg = $('dlg'), stage = $('stage').getBoundingClientRect();
  const bottom = dlg.hidden ? '' : `${Math.round(Math.max(stage.height * .24, stage.bottom - dlg.getBoundingClientRect().top + 10))}px`;
  if ($('sub').style.bottom !== bottom) $('sub').style.bottom = bottom;
}
function updatePrompts() {
  placeSubtitle();
  camera.updateMatrixWorld();
  const found = [];
  /* nhiều vật sát nhau (trên bàn, dưới bàn): chọn vật gần tâm màn hình nhất, tính cả ngước hay cúi */
  const cx = $('stage').clientWidth / 2, cy = $('stage').clientHeight / 2;
  const near = inReach(puzzle.things(), game.P.pos.x, game.P.pos.z, game.P.yaw).map(thing => {
    projected.set(thing.pos.x, thing.y ?? thing.pos.y, thing.pos.z).project(camera);
    return {thing, off: projected.z > 1 ? 1e9 : Math.hypot(projected.x * cx, projected.y * cy)};
  }).sort((a, b) => a.off - b.off)[0];
  if (near) found.push(place(near.thing, true));
  for (const point of companion.social.points()) { const p = place(point, false, 1.5); if (p) found.push(p); }
  shown = input.free() ? spread(found, 38) : [];
  main = pickCenter(shown, $('stage').clientWidth / 2, $('stage').clientHeight * .45);
  prompts(shown, main, press);
}

function step(dt) {
  const loading = game.state === 'LOADING';
  game.t += dt; game.time += dt;
  companion.think(dt); puzzle.tick(dt, input.eye(), input.jumping()); input.move(dt);
  if (loading) world.body.visible = false;
  if (game.doorShut && game.doorOpen > 0) { game.doorOpen = Math.max(0, game.doorOpen - dt / 1.1); if (!game.doorOpen) audio.burst(160, .7, .4); }
  world.door.forEach((d, i) => d.rotation.y = (i ? -1 : 1) * game.doorOpen * 1.7); world.exitDoor.rotation.y = -game.exitOpen * 1.6;
  mc.update(dt, game.time, game.P.pos);
  hands.update(dt, loading || game.state === 'END' ? null : puzzle.held, game.time);
  const {lamp, lampIn, lampL} = world, time = game.time, mine = puzzle.held === 'lamp';
  if (game.holding && mc.socket) { mc.socket.getWorldPosition(lamp.position); lamp.position.y -= .2; lamp.scale.setScalar(.85); lampIn.rotation.set(0, 0, Math.sin(time * 3) * .05 * mc.walkWeight); }
  else if (mine) { camera.updateMatrixWorld(true); hands.worldPos(lamp.position); lamp.position.y += .045; lamp.scale.setScalar(.42); lampIn.rotation.set(0, 0, Math.sin(time * 2.4) * .03); }
  lampL.intensity = (mine ? 4.5 : game.holding ? 6 : lamp.position.y > .5 ? 9 : 3.5) * (1 + Math.sin(time * 13) * .05 + Math.sin(time * 7.3) * .05);
  /* có video loading thì camera đứng sẵn đúng khung đầu game, hết video là khớp */
  if (loading && !filmed) { camera.position.set(.75 + Math.sin(time * .25) * .12, 1.05, -5.6); camera.lookAt(-.75, .85, -10.5); }
  if (!(loading && filmed)) nextBolt -= dt;
  if (nextBolt < 0) { nextBolt = 7 + Math.random() * 7; flash = Math.max(flash, calm ? .25 : .8); setTimeout(() => audio.burst(180, .9, 2.8), 600 + Math.random() * 900); }
  flash = Math.max(0, flash - dt * 2.2);
  world.sky.intensity = .35 + flash * 2.4; world.glass.color.setScalar(.6 + flash * 1.4); world.rainT.offset.y = (world.rainT.offset.y + dt * 1.1) % 1;
  $('flash').style.opacity = game.fade || (calm ? 0 : Math.max(0, flash - .5) * .9); $('flash').style.background = game.fade ? '#fff3dc' : '';
  $('moves').hidden = loading || game.state === 'END';
  $('hint').hidden = loading;
  updatePrompts();
}
$('dbg').hidden = !debug;
const clock = new THREE.Timer();
renderer.setAnimationLoop(() => {
  clock.update(); const raw = clock.getDelta(); step(Math.min(raw, .05)); if (!covered) renderer.render(scene, camera);
  fps += (1 / Math.max(raw, .001) - fps) * .05;
  if (debug) $('dbg').textContent = `${game.state}\nMC ${companion.gap().toFixed(1)} m\n${fps.toFixed(0)} fps`;
});

addEventListener('pointerdown', audio.unlock); addEventListener('keydown', audio.unlock);
let muted = false;
const soundLabel = () => tr('Âm thanh: ', 'Sound: ') + (muted ? tr('tắt', 'off') : tr('bật', 'on'));
$('snd').onclick = () => { muted = audio.toggle(); $('intro').muted = muted; $('snd').textContent = soundLabel(); };
$('snd').textContent = soundLabel(); $('hint').textContent = tr('Gợi ý', 'Hint');
$('skip').textContent = tr('Vào web ›', 'Skip ›'); $('skip').href = homeHref;
for (const b of $('moves').children) b.firstChild.textContent = {jump: tr('Nhảy', 'Jump'), crouch: tr('Cúi', 'Crouch'), lie: tr('Nằm', 'Lie')}[b.dataset.p];
$('hint').onclick = hint;
$('skip').onclick = e => { if (stay) { e.preventDefault(); portfolio(); } };

const progress = p => { $('pct').textContent = `${tr('Đang thắp đèn…', 'Lighting the lamp…')} ${p}%`; $('bar').firstChild.style.width = p + '%'; };
function hangPaintings() {
  cfg().paintings.forEach((art, i) => {
    const mesh = world.pics[i]?.mesh;
    if (art.src && mesh) new THREE.TextureLoader().load(art.src, t => { t.colorSpace = THREE.SRGBColorSpace; mesh.material.map = t; mesh.material.needsUpdate = true; });
  });
}
/** Phát video loading nếu admin đã tải lên. Không có hoặc phát không được thì trả về false. */
async function film(story) {
  const url = location.hash === '#hoi2' ? '' : pickVideo(story, matchMedia('(orientation: portrait)').matches);
  if (!url) { $('load').classList.remove('is-pending'); return false; }
  filmed = true;
  $('load').classList.replace('is-pending', 'is-video'); covered = true;
  const ok = await playIntro($('intro'), url, muted);
  if (ok) $('load').classList.add('is-waiting'); /* hết video mà chưa tải xong: giữ khung cuối, hiện thanh tải */
  else { filmed = covered = false; $('intro').hidden = true; $('load').classList.remove('is-video'); }
  return ok;
}
/** Vào game. Sau video thì không chớp sét, chỉ tan nhẹ cho khớp khung. */
function begin() {
  mc.snap('MC_Wake_Lean');
  if (location.hash === '#hoi2') { act2(); return; }
  if (!filmed) { $('load').hidden = true; flash = 1; audio.burst(180, .9, 2.8); game.go('WAKE'); return; }
  covered = false; nextBolt = 6; game.go('WAKE');
  step(0); renderer.render(scene, camera);
  $('load').classList.add('is-out');
  setTimeout(() => { $('load').hidden = true; }, 400);
}
reset();
(async () => {
  try {
    const t0 = performance.now(); progress(20);
    const storyReady = loadStory(draft), video = storyReady.then(film);
    const [res, story] = await Promise.all([fetch(MC_URL), storyReady]);
    world.drawMarks(Number(story.code[2])); hangPaintings();
    if (!res.ok) throw new Error(`${MC_URL}: ${res.status}`);
    const bytes = await res.arrayBuffer(); progress(55);
    await mc.load(bytes); progress(80);
    /* clip và model tay admin tải lên: chờ tối đa 4 giây, chậm hơn thì gắn vào sau */
    await Promise.race([Promise.all([mc.loadSlots(story.anims), hands.load(story)]), new Promise(r => setTimeout(r, 4000))]); progress(95);
    renderer.render(scene, camera); /* dựng sẵn shader khi video còn che, vào game khỏi khựng */
    const played = await video;
    if (!played) await new Promise(r => setTimeout(r, Math.max(0, 3500 - (performance.now() - t0))));
    progress(100); loaded = true;
    if (game.state !== 'LOADING') return; // đã bấm Skip trong lúc tải
    begin();
  } catch (e) { covered = false; $('intro').hidden = true; $('load').className = 'veil'; $('pct').textContent = tr('Không tải được nhân vật. Tải lại trang hoặc bấm vào web.', 'Could not load the character. Reload, or skip to the site.'); console.error(e); }
})();

// Cửa sau cho test tự động (tests/story/e2e.cjs), chỉ mở khi ?nav=0.
if (stay) window.__t = {
  P: game.P, mc: mc.group, cam: camera, step, act2, interact,
  get state() { return game.state; }, get near() { return main && main.label; }, get react() { return companion.social.reaction; },
  get inv() { return {...puzzle.state, spot: companion.spot}; }, get prompts() { return shown.map(p => p.id); },
  get posture() { return input.posture(); }, get eye() { return input.eye(); }, get hand() { return hands.visible ? puzzle.held ?? hands.moving : null; },
  get acts() { return [...mc.active]; }, askNow: () => companion.social.askNow(), park: v => companion.park(v), mood: () => companion.social.level,
  get clips() { return Object.keys(mc.clips); }, get doorOpen() { return game.doorOpen; }, get line() { return document.getElementById('sub').textContent; },
  sim(sec, auto) {
    for (let i = 0; i < sec * 30; i++) {
      if (auto && input.free() && game.state !== 'ROOM' && game.state !== 'PULL') game.P.pos.z = Math.max(Math.min(mc.position.z + 1.8, game.P.pos.z), game.P.pos.z - .063);
      step(1 / 30);
    }
    renderer.render(scene, camera);
  },
};
