// @ts-nocheck
// Tương tác với MC trong phòng: hỏi chuyện, vỗ vai, va phải. Mỗi kiểu có động tác và thái độ riêng.
import * as THREE from 'three';
import {tr} from './core/i18n.js';
import {clampPlayer, bumpMood, moodLevel, wrapAngle} from './core/logic.js';
import {$, say, ask} from './ui.js';

/* turn: MC quay đi đâu; shake/nod: lắc hoặc gật đầu */
const REACT = {
  startled: {dur: 1.8, pose: 'flinch', turn: 'you', line: () => tr('Ơ! Đi cẩn thận chứ.', 'Oh! Watch where you are going.')},
  annoyed: {dur: 2.8, pose: 'cross', turn: 'you', shake: true, line: () => tr('Lại nữa? Tôi đứng đây rõ ràng mà.', 'Again? I am standing right here.')},
  angry: {dur: 5, pose: 'cross', turn: 'away', line: () => tr('…Tôi không nói chuyện với bạn nữa.', '…I am not talking to you anymore.')},
  who: {dur: 4, pose: 'nape', turn: 'side', line: () => tr('Tôi á? Tôi cũng đang cố nhớ lại đây.', 'Me? I am still trying to remember.')},
  where: {dur: 4, pose: 'point', turn: 'you', line: () => tr('Phòng của tôi. Cánh cửa kia là lối ra duy nhất.', 'My room. That door is the only way out.')},
  hint: {dur: 4.5, pose: 'chin', turn: 'you'},
  pat: {dur: 3, pose: 'shrug', turn: 'you', line: () => tr('Hả? …Làm tôi giật mình. Có chuyện gì?', 'Huh? …You startled me. What is it?')},
  sorry: {dur: 3, turn: 'you', nod: true, line: () => tr('…Được rồi. Lần sau nhìn đường nhé.', '…Fine. Look where you walk next time.')},
  ignore: {dur: 2.5, pose: 'cross', turn: 'away', line: () => tr('Hừ.', 'Hmph.')},
};
const LEVELS = ['startled', 'annoyed', 'angry'];

export function createSocial(game) {
  const {mc, P, audio} = game;
  let mood, act, talking, touched;

  function reset() { mood = {level: 0, last: 0}; stop(); closeTalk(); touched = -9; }
  const gap = () => Math.hypot(P.pos.x - mc.position.x, P.pos.z - mc.position.z);
  const meP = () => new THREE.Vector3(P.pos.x, 1.55, P.pos.z);

  function stop() { if (act && REACT[act.kind].pose) mc.pose(REACT[act.kind].pose, 0, .4); act = null; }
  function play(kind, text) {
    stop(); act = {kind, t: 0};
    const r = REACT[kind];
    if (r.pose) mc.pose(r.pose, 1, .25);
    say(text ?? r.line(), r.dur); audio.burst(700, .05, .12);
    if (kind === 'startled' && mc.weight('sit') < .5) { /* lùi nửa bước */
      const d = gap() || 1, p = mc.position;
      [p.x, p.z] = clampPlayer(p.x + (p.x - P.pos.x) / d * .35, p.z + (p.z - P.pos.z) / d * .35, 'ROOM');
    }
  }

  function face(turn, dt) {
    if (mc.weight('sit') > .5) return;
    const dx = P.pos.x - mc.position.x, dz = P.pos.z - mc.position.z;
    const angle = Math.atan2(dx, dz) + (turn === 'away' ? Math.PI : turn === 'side' ? .9 : 0);
    mc.group.rotation.y += wrapAngle(angle - mc.group.rotation.y) * Math.min(1, dt * 6);
  }

  /** Trả về true khi MC đang bận với người chơi (tạm dừng đi tuần). */
  function update(dt) {
    if (talking) {
      if (gap() > 2.6 || $('dlg').hidden) closeTalk();
      else { face('you', dt); mc.lookAt(meP()); return true; }
    }
    if (!act) return false;
    const r = REACT[act.kind]; act.t += dt; face(r.turn, dt);
    if (r.turn !== 'away') {
      const look = meP();
      if (r.shake) { look.x += Math.cos(P.yaw) * Math.sin(act.t * 10) * .8; look.z -= Math.sin(P.yaw) * Math.sin(act.t * 10) * .8; }
      if (r.nod) look.y += Math.sin(act.t * 9) * .5;
      mc.lookAt(look);
    }
    if (act.t >= r.dur) stop();
    return true;
  }

  function bump() {
    if (game.time - touched > .6) { mood = bumpMood(mood, game.time); closeTalk(); play(LEVELS[mood.level - 1]); }
    touched = game.time; // đang dính vào nhau thì chỉ tính một lần va
  }

  const choose = (label, run) => [label, () => { talking = false; run(); }];
  function talk() {
    stop(); talking = true;
    const level = moodLevel(mood, game.time);
    if (level >= 3) {
      say(tr('…Gì?', '…What?'), 3);
      ask([
        choose(tr('Xin lỗi.', 'I am sorry.'), () => { mood = {level: 0, last: game.time}; play('sorry'); }),
        choose(tr('Kệ bạn.', 'Suit yourself.'), () => play('ignore')),
      ]);
      return;
    }
    say(level ? tr('Chuyện gì nữa đây?', 'What now?') : tr('Gì thế?', 'Yes?'), 3);
    ask([
      choose(tr('Bạn là ai?', 'Who are you?'), () => play('who')),
      choose(tr('Đây là đâu?', 'Where is this?'), () => play('where')),
      choose(tr('Gợi ý giúp tôi.', 'Give me a hint.'), () => play('hint', (level >= 2 ? tr('Thôi được… ', 'Fine… ') : '') + game.hintText())),
      choose(tr('Vỗ nhẹ vai', 'Tap on the shoulder'), () => play('pat')),
    ]);
  }
  function closeTalk() { if (!talking) return; talking = false; $('dlg').hidden = true; }

  const thing = () => game.state === 'ROOM' && !talking ? {pos: mc.position, y: 1.35, r: 1.8, label: tr('Nói chuyện', 'Talk'), f: talk} : null;

  reset();
  return {reset, update, bump, thing, closeTalk, get reaction() { return act?.kind ?? null; }, get level() { return moodLevel(mood, game.time); }};
}
