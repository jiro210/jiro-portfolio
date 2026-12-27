// @ts-nocheck
// Vật tương tác, túi đồ, hộp khóa mã và gợi ý.
import * as THREE from 'three';
import {clues} from './core/story.js';
import {tr} from './core/i18n.js';
import {WORLD} from '../world/config';
import {checkCode, hintFor} from './core/logic.js';
import {$, say, show, close, cardOpen, inventory, lockDials} from './ui.js';

export function createPuzzle(game) {
  const {world, audio} = game, got = new Set();
  let hasKey = false, equipped = false, code = [0, 0, 0], idle = 0;

  function reset() {
    got.clear(); hasKey = false; equipped = false; code = [0, 0, 0]; idle = 0;
    world.lid.position.set(0, .205, 0); world.lid.rotation.x = 0; world.papers.forEach(p => p.visible = true);
    draw();
  }
  const read = i => show(clues()[i].title, clues()[i].text, [[tr('Cất vào túi', 'Keep it'), close]]);
  function draw() {
    const items = clues().map((c, i) => ({t: got.has(i) ? c.slot : '?', off: !got.has(i), f: () => read(i)}));
    items.push({t: hasKey ? tr('Chìa đồng', 'Brass key') : '?', off: !hasKey, selected: equipped, f: () => { equipped = !equipped; draw(); say(equipped ? tr('Đã cầm chìa. Tới cửa rồi bấm E.', 'Key in hand. Go to the door and press E.') : tr('Đã cất chìa.', 'Key put away.'), 2.5); }});
    inventory(['ROOM', 'EXIT'].includes(game.state), items);
  }
  const progressed = () => { idle = 0; draw(); audio.burst(2500, .12, .18); };

  function openLock() {
    show(tr('Hộp khóa đồng', 'Brass lockbox'), tr('Ba chữ số.', 'Three digits.'), [[tr('Mở', 'Open'), () => {
      if (!checkCode(code)) { $('cardP').textContent = tr('Không mở. Xem lại thứ tự trong nhật ký.', 'It stays shut. Check the order in the diary.'); audio.burst(500, .3, .25); return; }
      hasKey = true; close(); world.lid.position.set(0, .3, -.14); world.lid.rotation.x = -1.3; progressed();
      say(tr('Một chiếc chìa đồng. Chọn nó trong túi đồ.', 'A brass key. Select it in your bag.'), 4);
    }], [tr('Đóng', 'Close'), close]]);
    lockDials(code, () => audio.burst(4000, .08, .05));
  }
  function useDoor() {
    if (!hasKey) { say(tr('Cửa khóa. Cần chìa.', 'Locked. You need a key.'), 2.5); audio.burst(300, .3, .25); }
    else if (!equipped) say(tr('Chọn chìa đồng trong túi đồ trước.', 'Select the brass key in your bag first.'), 2.5);
    else { game.go('EXIT'); equipped = false; draw(); audio.burst(300, .5, 1.6); say(tr('Đi đi. Nhớ quay lại.', 'Go. Come back some day.'), 3); }
  }

  function things() {
    const list = world.pics.map(p => ({pos: p.pos, r: 2.3, label: tr('Xem tranh', 'Look at the painting'), f: () => {
      const art = WORLD.paintings[p.i], lang = tr('vi', 'en');
      show(art?.title[lang] ?? tr('Khung tranh', 'Frame') + ' ' + p.n, art?.caption[lang] || tr('Một khung tranh còn trống.', 'A frame still waiting for its picture.'), [[tr('Đóng', 'Close'), close]]);
    }}));
    if (game.state !== 'ROOM') return list;
    world.papers.forEach((m, i) => { if (m.visible) list.push({pos: m.position, r: i === 3 ? 1.7 : 1.55, label: i ? tr('Nhặt mảnh giấy', 'Pick up the note') : tr('Đọc nhật ký', 'Read the diary'), f: () => { m.visible = false; got.add(i); progressed(); read(i); }}); });
    if (!hasKey) list.push({pos: world.lockbox.position, r: 1.5, label: tr('Mở hộp khóa', 'Open the lockbox'), f: openLock});
    list.push({pos: new THREE.Vector3(1.5, 1, -42.9), r: 1.7, label: tr('Mở cửa', 'Open the door'), f: useDoor});
    return list;
  }

  const text = () => hintFor(game.state, {got, hasKey, equipped});
  function hint() { idle = 0; say(text(), 4); }
  /** Tự gợi ý sau 40 giây không tiến triển trong phòng. */
  function tick(dt) { if (game.state !== 'ROOM') { idle = 0; return; } if (cardOpen()) return; idle += dt; if (idle > 40) hint(); }

  return {reset, draw, things, hint, text, tick, get state() { return {n: got.size, keyState: hasKey ? 1 : 0, equipped}; }};
}
