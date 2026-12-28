// @ts-nocheck
// Tương tác với MC: va phải, chạm vào người, trò chuyện, câu đố, chủ động hỏi, phản ứng theo tư thế người chơi.
import * as THREE from 'three';
import {tr} from './core/i18n.js';
import {clampPlayer, bumpMood, moodLevel, wrapAngle, pickLine} from './core/logic.js';
import {line, cfg, t as tx} from './content.js';
import {$, say, ask, cardOpen} from './ui.js';

const SHOW_LINE = {lamp: 'show_lamp', shard: 'show_shard', knob: 'show_knob', key: 'show_key', note: 'show_note'};
const V = () => new THREE.Vector3();

export function createSocial(game) {
  const {mc, P, audio} = game;
  let mood, act, talking, touched, count, riddle, nextAsk, asking, lastQ, lastPosture, reacted, queue;

  function reset() { mood = {level: 0, last: 0}; stop(); talking = false; $('dlg').hidden = true; touched = -9; count = {}; riddle = 0; nextAsk = null; asking = null; lastQ = -1; lastPosture = 'stand'; reacted = -99; queue = null; }
  const gap = () => Math.hypot(P.pos.x - mc.position.x, P.pos.z - mc.position.z);
  const meP = () => new THREE.Vector3(P.pos.x, game.eye(), P.pos.z);
  const level = () => moodLevel(mood, game.time, cfg().rules.bumpCool);
  const sitting = () => mc.amount('MC_Idle_Sit') > .5;
  /** người chơi đang đứng sau lưng MC */
  const behind = () => Math.abs(wrapAngle(Math.atan2(P.pos.x - mc.position.x, P.pos.z - mc.position.z) - mc.group.rotation.y)) > 2.1;

  function stop() { if (act?.slot) mc.drop(act.slot); act = null; }
  /** Một phản ứng: động tác + lời nói + hướng quay. */
  function play(slot, text, o = {}) {
    stop();
    const dur = o.dur ?? Math.max(mc.duration(slot, 0), 2.8);
    act = {slot, t: 0, dur, turn: o.turn ?? 'you', shake: o.shake, nod: o.nod, kind: o.kind ?? slot, then: o.then};
    mc.act(slot); if (text) say(text, dur); audio.burst(700, .05, .12);
  }
  /** Chỉ làm động tác, không đổi hướng và không cắt lời đang nói. */
  const gesture = (slot, dur) => { if (!act) { act = {slot, t: 0, dur, turn: 'keep', kind: slot}; mc.act(slot); } };

  function face(turn, dt) {
    if (turn === 'keep' || sitting()) return;
    const dx = P.pos.x - mc.position.x, dz = P.pos.z - mc.position.z;
    const angle = Math.atan2(dx, dz) + (turn === 'away' ? Math.PI : turn === 'side' ? .9 : 0);
    mc.group.rotation.y += wrapAngle(angle - mc.group.rotation.y) * Math.min(1, dt * 6);
  }

  /* ── va phải ── */
  function bump() {
    if (game.time - touched > .6) {
      const back = behind();
      mood = bumpMood(mood, game.time, cfg().rules.bumpCool); closeTalk(); asking = null;
      const n = mood.level;
      if (n === 1) {
        play(back ? 'MC_Bump_Behind' : 'MC_Bump_Startle', line(back ? 'bumpBack' : 'bump1'), {kind: 'startled', dur: 1.9});
        if (!sitting()) { const d = gap() || 1, p = mc.position; [p.x, p.z] = clampPlayer(p.x + (p.x - P.pos.x) / d * .3, p.z + (p.z - P.pos.z) / d * .3, 'ROOM'); }
      } else if (n === 2) play('MC_Bump_Annoyed', line('bump2'), {kind: 'annoyed', shake: true, dur: 2.8});
      else play('MC_Bump_Angry', line('bump3'), {kind: 'angry', turn: 'away', dur: 5});
    }
    touched = game.time; // đang dính vào nhau thì chỉ tính một lần va
  }

  /* người chơi vừa chủ động thì MC chưa vội lại hỏi */
  const later = () => { nextAsk = game.time + cfg().rules.askEvery; asking = null; };

  /* ── chạm vào người ── */
  function touch(point) {
    closeTalk(); later();
    if (point === 'show') { game.hand('Player_Show_Item'); play('MC_Show_Item', line(SHOW_LINE[game.held()] ?? 'show_note'), {kind: 'show', dur: 3}); return; }
    const n = count[point] = (count[point] ?? 0) + 1;
    game.hand({head: 'Player_Touch_Head', shoulder: 'Player_Touch_Shoulder', hand: 'Player_Hold_Hand', back: 'Player_Poke_Back'}[point]);
    if (level() >= 3) { play('MC_Ignore_Turn', line('ignore'), {kind: 'ignore', turn: 'away', dur: 2.2}); return; }
    if (n >= 4) { mood = bumpMood(mood, game.time, cfg().rules.bumpCool); play('MC_Bump_Annoyed', line('bump2'), {kind: 'annoyed', shake: true}); return; }
    if (point === 'head') n === 1 ? play('MC_Touch_Head_Shy', line('touchHead1'), {kind: 'head'}) : play('MC_Touch_Head_Annoyed', line('touchHead2'), {kind: 'headAnnoyed', shake: true});
    if (point === 'shoulder') play('MC_Touch_Shoulder', line('touchShoulder'), {kind: 'shoulder'});
    if (point === 'hand') play('MC_Touch_Hand', line('touchHand'), {kind: 'hand'});
    if (point === 'back') play('MC_Touch_Back', line('touchBack'), {kind: 'back', dur: 2});
  }

  /* ── trò chuyện ── */
  const choose = (label, run) => [label, () => { talking = false; run(); }];
  function options(list) { talking = true; ask(list); }
  function riddleStep() {
    const list = cfg().riddles, q = list[riddle];
    say(tx(q.q), 999);
    options(q.options.map(o => choose(tx(o.t), () => {
      if (!o.ok) { riddle = 0; play('MC_Answer_Wrong', `${tx(o.reply)} ${line('knobWrong')}`, {kind: 'wrong', shake: true, dur: 3.6}); return; }
      riddle++;
      if (riddle < list.length) play('MC_Answer_Correct', tx(o.reply), {kind: 'right', nod: true, dur: 2, then: riddleStep});
      else { riddle = 0; play('MC_Answer_Correct', `${tx(o.reply)} ${line('knobGive')}`, {kind: 'knob', nod: true, dur: 3.4}); game.giveKnob(); }
    })));
  }
  function talk() {
    stop(); later();
    const n = level();
    if (n >= 3) {
      say(line('whatAngry'), 3);
      options([
        choose(tr('Xin lỗi.', 'I am sorry.'), () => { mood = {level: 0, last: game.time}; play('MC_Apology_Accept', line('sorry'), {kind: 'sorry', nod: true, dur: 3}); }),
        choose(tr('Kệ bạn.', 'Suit yourself.'), () => play('MC_Ignore_Turn', line('ignore'), {kind: 'ignore', turn: 'away', dur: 2.5})),
      ]);
      return;
    }
    say(line(n ? 'whatAnnoyed' : 'what'), 3);
    options([
      choose(tr('Bạn là ai?', 'Who are you?'), () => play('MC_Talk_Who', line('who'), {kind: 'who', turn: 'side', dur: 4})),
      choose(tr('Đây là đâu?', 'Where is this?'), () => play('MC_Talk_Where', line('where'), {kind: 'where', dur: 4})),
      choose(tr('Gợi ý giúp tôi.', 'Give me a hint.'), () => play('MC_Talk_Hint', (n >= 2 ? tr('Thôi được… ', 'Fine… ') : '') + game.hintText(), {kind: 'hint', dur: 4.5})),
      game.wantsKnob()
        ? choose(tr('Cái núm số còn thiếu…', 'About the missing dial…'), () => play('MC_Talk_Hint', line('knobWant'), {kind: 'knobWant', dur: 2.6, then: riddleStep}))
        : choose(tr('Bạn ổn không?', 'Are you all right?'), () => play('MC_Talk_Who', line('okay'), {kind: 'okay', dur: 4})),
    ]);
  }
  function closeTalk() { if (!talking) return; talking = false; $('dlg').hidden = true; }

  /* ── tự lại hỏi ── */
  function proactive(dt) {
    const every = cfg().rules.askEvery;
    if (nextAsk === null) nextAsk = game.time + every;
    if (asking === null) {
      if (game.time < nextAsk || cardOpen() || level() >= 2 || sitting()) return false;
      asking = 'walk';
    }
    if (gap() > 5) { asking = null; nextAsk = game.time + every; return false; }
    mc.lookAt(meP());
    if (!mc.walkTo(P.pos.x, P.pos.z, dt, 1.35, 1, P.pos) && gap() > 1.45) return true;
    const list = cfg().questions;
    lastQ = pickLine(list, lastQ, Math.random());
    const q = list[lastQ];
    asking = null; nextAsk = game.time + every;
    mc.act('MC_Ask_Player'); act = {slot: 'MC_Ask_Player', t: 0, dur: 2.2, turn: 'you', kind: 'ask'};
    say(tx(q.q), 999); audio.burst(900, .04, .1);
    options(q.options.map(o => choose(tx(o.t), () => play('MC_Answer_Correct', tx(o.reply), {kind: 'answer', nod: true, dur: 3}))));
    return true;
  }

  /* ── phản ứng khi người chơi cúi, nằm, nhảy ── */
  function posture(now) {
    const changed = now !== lastPosture; lastPosture = now;
    if (!changed || now === 'stand' || talking || game.time - reacted < 6) return;
    if (now === 'bed') { reacted = game.time; queue = 'bed'; return; }
    if (gap() > 2.8 || act) return;
    reacted = game.time;
    const [slot, key] = {crouch: ['MC_React_Crouch', 'reactCrouch'], lie: ['MC_React_Lie', 'reactLie'], jump: ['MC_React_Jump', 'reactJump']}[now];
    play(slot, line(key), {kind: now, dur: 2.4});
  }
  /* người chơi nằm trên giường: MC tới ngồi cạnh */
  function sitBeside(dt) {
    if (game.posture() !== 'bed') { queue = null; mc.drop('MC_Sit_Beside'); return false; }
    mc.lookAt(meP());
    if (queue === 'bed') {
      if (!mc.walkTo(1.3, -40.2, dt, .1)) return true;
      queue = 'sitting'; say(line('reactBed'), 4);
    }
    mc.face(0, -40.2, dt); mc.act('MC_Sit_Beside'); mc.position.x = 1.3 + .85 * mc.amount('MC_Sit_Beside');
    return true;
  }

  /** Trả về true khi MC đang bận với người chơi (tạm dừng đi tuần). */
  function update(dt) {
    posture(game.posture());
    if (queue) return sitBeside(dt);
    if (talking) {
      if (gap() > 3.2) { closeTalk(); riddle = 0; say(line('askDrop'), 2); stop(); }
      else if ($('dlg').hidden) talking = false;
      else { face('you', dt); mc.lookAt(meP()); if (act) { act.t += dt; if (act.t >= act.dur) stop(); } return true; }
    }
    if (!act) return proactive(dt);
    act.t += dt; face(act.turn, dt);
    if (act.turn !== 'away' && act.turn !== 'keep') {
      const look = meP();
      if (act.shake) { look.x += Math.cos(P.yaw) * Math.sin(act.t * 10) * .8; look.z -= Math.sin(P.yaw) * Math.sin(act.t * 10) * .8; }
      if (act.nod) look.y += Math.sin(act.t * 9) * .5;
      mc.lookAt(look);
    }
    const keep = act.turn === 'keep';
    if (act.t >= act.dur) { const then = act.then; stop(); then?.(); }
    return !keep;
  }

  const boneAt = (name, up = 0) => { const v = mc.bones[name].getWorldPosition(V()); v.y += up; return v; };
  const nearer = (a, b) => { const pa = boneAt(a), pb = boneAt(b), me = meP(); return pa.distanceToSquared(me) < pb.distanceToSquared(me) ? pa : pb; };
  /** Các nút E trên người MC. */
  function points() {
    const room = game.state === 'ROOM', waiting = game.state === 'WAIT';
    if ((!room && !waiting) || talking || !mc.bones.Head || gap() > 2.2 || game.posture() === 'bed') return [];
    const out = [];
    if (room) out.push({id: 'talk', pos: boneAt('HeadTop_End', .16), label: tr('Nói chuyện', 'Talk'), f: talk});
    if (gap() > 1.6 || game.posture() === 'lie') return out;
    out.push({id: 'head', pos: boneAt('Head', .08), label: tr('Xoa đầu', 'Pat the head'), f: () => touch('head')},
      {id: 'shoulder', pos: nearer('LeftArm', 'RightArm'), label: tr('Vỗ vai', 'Tap the shoulder'), f: () => touch('shoulder')},
      {id: 'hand', pos: boneAt('LeftHand'), label: tr('Nắm tay', 'Take the hand'), f: () => touch('hand')});
    if (behind()) out.push({id: 'back', pos: boneAt('Spine2'), label: tr('Chọc lưng', 'Poke the back'), f: () => touch('back')});
    else if (game.held()) out.push({id: 'show', pos: boneAt('Spine1'), label: tr('Đưa cho xem', 'Show it'), f: () => touch('show')});
    return out;
  }

  reset();
  return {reset, update, bump, points, gesture, closeTalk,
    jumped: () => { lastPosture = 'stand'; if (game.state === 'ROOM') posture('jump'); },
    get reaction() { return act?.kind ?? null; }, get level() { return level(); }, askNow: () => { nextAsk = game.time; }};
}
