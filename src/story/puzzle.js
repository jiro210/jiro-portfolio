// @ts-nocheck
// Vật tương tác trong phòng, túi đồ, chuỗi câu đố, hộp khóa mã và gợi ý.
import * as THREE from 'three';
import {tr} from './core/i18n.js';
import {checkCode, nextStep} from './core/logic.js';
import {line, clue, cfg, t as tx} from './content.js';
import {$, say, show, close, cardOpen, inventory, lockDials} from './ui.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const PAPERS = 6; // nhật ký, gương, gầm giường, hộp thiếc, bệ cửa, núm số
const ITEMS = {lamp: () => tr('Đèn dầu', 'Lamp'), shard: () => tr('Mảnh gương', 'Shard'), knob: () => tr('Núm số', 'Dial'), key: () => tr('Chìa đồng', 'Brass key')};

export function createPuzzle(game) {
  const {world, audio} = game;
  let got, have, mirrorFixed, knobFitted, boxSeen, held, code, idle, tinState, tinT;

  function reset() {
    got = new Set(); have = {}; mirrorFixed = false; knobFitted = false; boxSeen = false; held = null; code = [1, 1, 1, 1]; idle = 0; tinState = 'top'; tinT = 0;
    world.lid.position.set(0, .205, 0); world.lid.rotation.x = 0; world.papers.forEach(p => p.visible = true);
    world.shard.visible = true; world.hole.visible = true; world.knob.visible = false; world.tin.position.copy(world.TIN_TOP); world.tin.rotation.set(0, 0, 0);
    world.marks.material.opacity = 0; draw();
  }
  const note = (i, extra = []) => { const c = clue(i); show(c.title, c.text, [[tr('Cất vào túi', 'Keep it'), close], ...extra]); };
  const read = i => note(i, [[tr('Cầm trên tay', 'Hold it'), () => { hold('note' + i); close(); }]]);
  function hold(id) { held = held === id ? null : id; if (held !== 'lamp' && have.lamp) world.lampOnTable(); draw(); }
  function draw() {
    const items = [...got].sort().map(i => ({t: clue(i).title, selected: held === 'note' + i, f: () => read(i)}));
    for (const id of Object.keys(ITEMS)) if (have[id]) items.push({t: ITEMS[id](), selected: held === id, f: () => { hold(id); say(held === id ? tr('Đang cầm: ', 'Holding: ') + ITEMS[id]().toLowerCase() : tr('Đã cất đi.', 'Put away.'), 2); }});
    inventory(['ROOM', 'EXIT'].includes(game.state), items);
  }
  const progressed = () => { idle = 0; draw(); audio.burst(2500, .12, .18); };
  const gain = i => { got.add(i); progressed(); };
  const take = id => { have[id] = true; held = id; if (id !== 'lamp' && have.lamp) world.lampOnTable(); game.hand('Player_Pick_Item'); progressed(); };

  function openLock() {
    show(tr('Hộp khóa đồng', 'Brass lockbox'), tr('Bốn chữ số.', 'Four digits.'), [[tr('Mở', 'Open'), () => {
      if (!checkCode(code, cfg().code)) { $('cardP').textContent = tr('Không mở. Xem lại thứ tự trong nhật ký.', 'It stays shut. Check the order in the diary.'); audio.burst(500, .3, .25); return; }
      close(); world.lid.position.set(0, .3, -.14); world.lid.rotation.x = -1.3; take('key'); held = null; draw();
      say(tr('Một chiếc chìa đồng. Chọn nó trong túi đồ.', 'A brass key. Select it in your bag.'), 4);
    }], [tr('Đóng', 'Close'), close]]);
    lockDials(code, () => audio.burst(4000, .08, .05));
  }
  function useDoor() {
    if (!have.key) { say(line('lockedNoKey'), 2.5); audio.burst(300, .3, .25); }
    else if (held !== 'key') say(line('lockedHold'), 2.5);
    else { game.go('EXIT'); held = null; draw(); audio.burst(300, .5, 1.6); say(line('farewell'), 3); }
  }

  /** Vật có thể bấm E lúc này. */
  function things() {
    const list = world.pics.map(p => ({id: 'pic' + p.n, pos: p.pos, r: 2.3, label: tr('Xem tranh', 'Look at the painting'), f: () => {
      const art = cfg().paintings[p.i];
      show(tx(art.title), tx(art.caption) || tr('Một khung tranh còn trống.', 'A frame still waiting for its picture.'), [[tr('Đóng', 'Close'), close]]);
    }}));
    if (game.state !== 'ROOM') return list;
    const add = (id, pos, r, label, f, y) => list.push({id, pos, r, label, f, y});
    add('leave', V(0, 1.4, -34.2), 1.7, tr('Thoát ra, vào web chính', 'Leave for the main site'), () => game.finish());
    add('diary', world.papers[0].position, 1.55, tr('Đọc nhật ký', 'Read the diary'), () => { world.papers[0].visible = false; if (!got.has(0)) gain(0); read(0); });
    if (!have.lamp) add('lamp', V(.12, 1.1, -38.75), 1.5, tr('Cầm cây đèn', 'Take the lamp'), () => { take('lamp'); say(tr('Cây đèn ở tay phải rồi.', 'The lamp is in your right hand.'), 2.5); });
    /* mảnh gương khuất dưới bàn: đứng thì không thấy để bấm */
    if (!have.shard && !mirrorFixed && game.posture() !== 'stand') add('shard', world.shard.position, 1.5, tr('Nhặt mảnh gương', 'Pick up the shard'), () => {
      world.shard.visible = false; take('shard'); say(tr('Một mảnh gương vỡ. Cạnh sắc.', 'A mirror shard. Sharp edges.'), 3);
    }, .06);
    add('mirror', V(-3.9, 1.2, -38), 1.6, mirrorFixed ? tr('Đọc chữ trong gương', 'Read the mirror') : held === 'shard' ? tr('Gắn mảnh gương', 'Fit the shard') : tr('Xem gương', 'Look at the mirror'), () => {
      if (mirrorFixed) return note(1);
      if (held !== 'shard') return say(line('mirrorHole'), 3);
      mirrorFixed = true; delete have.shard; held = null; world.hole.visible = false; gain(1); audio.burst(5000, .2, .4); read(1);
    });
    if (!got.has(2) && game.posture() !== 'bed') add('bed', V(1.75, .2, -40.6), 1.7, tr('Nhìn gầm giường', 'Look under the bed'), () => {
      if (game.posture() !== 'lie') return say(line('needLie'), 3.5);
      if (held !== 'lamp') return say(line('tooDark'), 3.5);
      world.papers[2].visible = false; gain(2); read(2);
    }, .2);
    if (game.posture() !== 'bed') add('liebed', V(1.6, .62, -39.6), 1.1, tr('Nằm lên giường', 'Lie on the bed'), () => game.lieOnBed(), .62);
    if (!got.has(3)) {
      if (tinState === 'floor') add('tin', world.TIN_FLOOR, 1.6, tr('Mở hộp thiếc', 'Open the tin box'), () => { gain(3); read(3); }, .15);
      else add('wardrobe', V(-3.4, 2, -41.2), 1.7, tr('Với lên nóc tủ', 'Reach the top of the wardrobe'), () => say(line('tooHigh'), 3), 1.7);
    }
    if (!got.has(4)) add('sill', V(-2, 1.15, -42.7), 1.7, tr('Xem bệ cửa sổ', 'Look at the window sill'), () => {
      if (held !== 'lamp') return say(line('sillDark'), 3);
      gain(4); read(4);
    });
    if (!have.key) add('box', world.lockbox.position, 1.5, !knobFitted && held === 'knob' ? tr('Gắn núm số', 'Fit the dial') : tr('Mở hộp khóa', 'Open the lockbox'), () => {
      if (knobFitted) return openLock();
      if (held === 'knob') { knobFitted = true; delete have.knob; held = null; world.knob.visible = true; progressed(); say(tr('Núm số khớp vào. Giờ xoay được đủ bốn số.', 'The dial clicks in. All four digits turn now.'), 3.5); return; }
      boxSeen = true; idle = 0; say(line('boxNoKnob'), 3.5);
    });
    add('door', V(1.5, 1, -42.9), 1.7, tr('Mở cửa', 'Open the door'), useDoor);
    return list;
  }

  const giveKnob = () => { if (have.knob || knobFitted) return; have.knob = true; got.add(5); progressed(); read(5); };
  const wantsKnob = () => boxSeen && !have.knob && !knobFitted;
  const progress = () => ({diary: got.has(0), lamp: !!have.lamp, shard: !!have.shard || mirrorFixed, mirror: mirrorFixed, bed: got.has(2), tin: got.has(3), sill: got.has(4),
    knob: !!have.knob || knobFitted, fitted: knobFitted, key: !!have.key, holdingKey: held === 'key'});
  const text = () => game.state === 'ROOM' ? line(nextStep(progress())) : game.state === 'WAIT' ? line('hintWait') : line('hintFollow');
  function hint() { idle = 0; say(text(), 4); }

  function tick(dt, eyeY, jumping) {
    if (game.state !== 'ROOM') { idle = 0; return; }
    /* nhảy gần tủ: hộp thiếc rung rồi rơi xuống */
    if (tinState === 'top' && jumping && eyeY > 2 && Math.hypot(game.P.pos.x + 3.3, game.P.pos.z + 41.2) < 1.7) { tinState = 'falling'; tinT = 0; audio.burst(1200, .15, .2); }
    if (tinState === 'falling') {
      tinT = Math.min(1, tinT + dt * 1.8);
      world.tin.position.lerpVectors(world.TIN_TOP, world.TIN_FLOOR, tinT * tinT); world.tin.rotation.z = tinT * Math.PI * 2;
      if (tinT === 1) { tinState = 'floor'; audio.burst(700, .3, .3); say(tr('Cạch. Một cái hộp thiếc rơi xuống.', 'Clack. A tin box falls.'), 3); idle = 0; }
    }
    const lit = held === 'lamp' && Math.hypot(game.P.pos.x + 2, game.P.pos.z + 42.7) < 2.2;
    world.marks.material.opacity += ((lit || got.has(4) ? 1 : 0) - world.marks.material.opacity) * Math.min(1, dt * 4);
    if (cardOpen()) return;
    idle += dt; if (idle > cfg().rules.hintDelay) hint();
  }

  return {reset, draw, things, hint, text, tick, giveKnob, wantsKnob,
    get held() { return held; }, get state() { return {n: [...got].filter(i => i !== 5).length, got: [...got], have: Object.keys(have), mirrorFixed, knobFitted, tin: tinState, held, keyState: have.key ? 1 : 0}; }};
}
