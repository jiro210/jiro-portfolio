// @ts-nocheck
// FSM của MC: hành lang dẫn đường, đoạn hỏi "sẵn sàng chưa", tuần tra phòng ngủ.
import * as THREE from 'three';
import {talkLines, TALK_POSES} from './core/story.js';
import {tr} from './core/i18n.js';
import {shouldWait, shouldResume, wrapAngle, frameYaw, towStep} from './core/logic.js';
import {SPEED} from './char/CharacterAnimController.js';
import {say, ask, cardOpen} from './ui.js';
import {createSocial} from './social.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const TABLE = {x: -1.15, z: -38.5, face: [0, -38.5]};
const DETOUR = [-1.2, -39.7];
const FRAMED = ['STILL', 'TURN', 'ASK', 'TALK', 'ASK2', 'COME', 'GRAB2'];
const ENTRY = [[0, -34.4], [-.9, -36.2]];
/* đường tới cửa lớn: ghé ngắm một bức, đi chậm lại nhìn bức kia */
const ROUTE = [
  {to: [1.15, -20.6], look: [2.08, 1.75, -21], stay: 3.6, line: () => tr('Bức này… hình như tôi vẽ nó trong một đêm mưa.', 'This one… I think I painted it on a rainy night.')},
  {to: [0, -25]},
  {to: [-.6, -29.2], look: [-2.08, 1.75, -28], pace: .45, line: () => tr('Còn bức kia, để lần sau kể.', 'That one is a story for later.')},
  {to: [0, -32.9]},
];

export function createCompanion(game) {
  const {mc, P, world, audio} = game;
  const spots = {
    mirror: {path: [[-3, -38]], face: [-4, -38], pose: 'chin', time: 7, line: () => tr('…Mặt gương này không còn nhận ra tôi nữa.', '…This mirror does not know me anymore.')},
    bed: {path: [DETOUR, [1.55, -40.9]], face: [0, -40.9], pose: 'sit', time: 8, line: () => tr('Nghỉ chân một chút.', 'Let me sit for a moment.'), seatX: 2.15},
    table: {path: [DETOUR, [TABLE.x, TABLE.z]], face: TABLE.face, pose: 'chin', time: 6, line: () => tr('Cái hộp này cần ba chữ số.', 'This box needs three digits.')},
  };
  const ORDER = ['mirror', 'bed', 'table'];
  const social = createSocial(game);
  let spot, leg, stay, spoke, talkIndex, waitBack, path, called, road, linger, told, entry;

  function reset() { spot = 0; leg = 0; stay = 0; spoke = -99; talkIndex = 0; called = false; waitBack = 'TO_LAMP'; path = spots.mirror.path; road = 0; linger = 0; told = -1; entry = 0; social?.reset(); }
  const gap = () => Math.hypot(P.pos.x - mc.position.x, P.pos.z - mc.position.z);
  const meP = () => V(P.pos.x, 1.55, P.pos.z);
  const where = () => ({playerZ: P.pos.z, mcZ: mc.position.z, gap: gap()});

  /* kéo người chơi theo MC, camera hướng theo */
  function tow(min, dt) {
    const p = P.pos, m = mc.position;
    [p.x, p.z] = towStep([p.x, p.z], [m.x, m.z], min, SPEED * 1.1, dt);
    P.yaw += wrapAngle(Math.atan2(-(m.x - p.x), -(m.z - p.z)) - P.yaw) * Math.min(1, dt * 1.5);
  }
  function turnPlayerToMC(dt) {
    P.yaw += wrapAngle(Math.atan2(P.pos.x - mc.position.x, P.pos.z - mc.position.z) - P.yaw) * Math.min(1, dt * 2.5);
    P.pitch += (-.16 - P.pitch) * Math.min(1, dt * 2);
  }
  /* đoạn trò chuyện ở cửa: nhìn vào phòng nhưng không để MC ra ngoài khung (quan trọng trên màn dọc) */
  function frameMC(dt) {
    const dx = mc.position.x - P.pos.x, dz = mc.position.z - P.pos.z;
    const goal = frameYaw(0, Math.atan2(-dx, -dz), game.halfFov, Math.atan(.45 / Math.max(.5, Math.hypot(dx, dz))));
    P.yaw += wrapAngle(goal - P.yaw) * Math.min(1, dt * 3);
  }
  function lagging(back) {
    if (!shouldWait(where())) return false;
    game.go('WAIT'); waitBack = back; mc.pose('pull', 0); mc.pose('chin', 0); say(tr('Này, nhanh lên.', 'Hey, keep up.')); return true;
  }
  const guide = (x, z, back, dt, pace) => !lagging(back) && mc.walkTo(x, z, dt, .05, pace);
  /* ngang qua khung tranh đầu tiên thì đi chậm lại và liếc nhìn */
  function glance() {
    if (mc.position.z > -8.5 || mc.position.z < -12.5) return 1;
    mc.lookAt(V(-2.08, 1.75, -11)); return .65;
  }
  /** Trả về true khi đã tới cửa lớn. */
  function stroll(dt) {
    const step = ROUTE[road], [x, z] = step.to, look = step.look && V(...step.look);
    const say1 = () => { if (told !== road) { told = road; say(step.line(), 3.4); } };
    if (step.pace && mc.position.z < look.z + 2) { mc.lookAt(look); say1(); }
    if (!guide(x, z, 'TO_DOOR', dt, step.pace)) return false;
    if (step.stay && linger < step.stay) { /* đứng ngắm */
      linger += dt; mc.face(look.x, look.z, dt); mc.lookAt(look); mc.pose('chin', 1, .6); say1();
      if (!game.busy()) frameMC(dt); /* đứng yên thì camera ngó theo; đang tự điều khiển thì thôi */
      return false;
    }
    mc.pose('chin', 0, .5);
    if (road === ROUTE.length - 1) return true;
    road++; linger = 0; return false;
  }
  function talk(i) {
    const [text, pose] = talkLines()[i]; say(text, 4.2);
    for (const k of TALK_POSES) mc.pose(k, k === pose ? 1 : 0, .5);
    audio.burst(900, .03, .1);
  }
  function ready() { game.go('COME'); for (const k of TALK_POSES) mc.pose(k, 0, .4); say(tr('Được.', 'Good.'), 1.2); }

  function patrol(dt) {
    const sp = spots[ORDER[spot]], close = gap() < 2.5, sulking = social.level >= 2;
    mc.lookAt(close && !sulking ? meP() : null);
    if (leg < path.length) {
      const [x, z] = path[leg], m = mc.position;
      /* người chơi đứng chắn ngay trước mặt thì dừng lại, không đẩy nhau */
      if (gap() < 1.05 && (P.pos.x - m.x) * (x - m.x) + (P.pos.z - m.z) * (z - m.z) > 0) return;
      if (mc.walkTo(x, z, dt, .08)) { leg++; stay = 0; }
      return;
    }
    const off = mc.face(sp.face[0], sp.face[1], dt); stay += dt;
    if (sp.seatX) { const edge = sp.path.at(-1)[0]; mc.position.x = edge + (sp.seatX - edge) * mc.weight('sit'); }
    if (off < .4) mc.pose(sp.pose, 1, .7);
    if (close && !sulking && game.time - spoke > 14) { spoke = game.time; say(sp.line(), 3); }
    if (stay > sp.time && !close) {
      mc.pose(sp.pose, 0, .6);
      if (mc.weight(sp.pose) < .05) { spot = (spot + 1) % ORDER.length; leg = 0; path = spot === 0 ? [[-3, -38]] : spots[ORDER[spot]].path; }
    }
  }

  function think(dt) {
    const t = game.t;
    mc.lookAt(null);
    if (game.state !== 'ROOM') social.closeTalk();
    switch (game.state) {
      case 'WAKE': if (t > .5) mc.pose('lean', 0, .9); if (t > 1.6) { game.go('APPROACH'); say(tr('Cuối cùng cũng tới.', 'You finally made it.')); } break;
      case 'APPROACH': if (mc.walkTo(P.pos.x, P.pos.z, dt, .85)) { game.go('GRAB'); mc.pose('reach', 1, .35); say(tr('Đi thôi.', "Let's go.")); } break;
      case 'GRAB': mc.face(P.pos.x, P.pos.z, dt); if (t > 1) { mc.pose('reach', 0); mc.pose('pull', 1, .5); game.go('PULL'); } break;
      case 'PULL':
        mc.walkTo(0, -12.5, dt, .05, glance()); tow(1, dt); P.pitch += (-.18 - P.pitch) * Math.min(1, dt * 2);
        if (t > 3) { mc.pose('pull', 0, .4); game.go('TO_LAMP'); } break;
      case 'TO_LAMP': if (guide(0, world.LAMP.z + .55, 'TO_LAMP', dt, glance())) { game.go('PICK'); say(tr('Chờ đã. Cái đèn…', 'Wait. The lamp…')); } break;
      case 'PICK':
        mc.face(mc.position.x, mc.position.z - 1, dt); if (t > .3) mc.pose('pick', t < 1.7 ? 1 : 0, .7);
        if (t > 1.3 && !game.holding) { game.holding = true; mc.pose('hold', 1, .6); audio.burst(3000, .12, .2); }
        if (t > 2.6) { game.go('BECKON'); say(tr('Lối này.', 'This way.')); } break;
      case 'BECKON': mc.face(P.pos.x, P.pos.z, dt); mc.pose('beckon', t < 1.8 ? 1 : 0, .3); if (t > 2.2) game.go('TO_DOOR'); break;
      case 'TO_DOOR': if (stroll(dt)) { game.go('DOOR'); say(tr('Tới rồi.', 'Here we are.')); } break;
      case 'WAIT': mc.face(P.pos.x, P.pos.z, dt); if (shouldResume(where())) game.go(waitBack); break;
      case 'DOOR':
        mc.face(0, -40, dt); if (t > .4 && t < 2.6) mc.pose('door', 1, .4);
        if (t > 1) { if (!game.doorOpen) audio.burst(300, .5, 1.8); game.doorOpen = Math.min(1, game.doorOpen + dt / 1.8); }
        if (t > 2.8) { mc.pose('door', 0, .5); game.go('ASIDE'); } break;
      case 'ASIDE': if (mc.walkTo(-.95, -33.1, dt, .08)) game.go('STILL'); break;
      case 'STILL': /* chỉ hỏi khi người chơi đang đứng gần, để đoạn kéo tay đưa được họ vào phòng */
        mc.face(-.6, -40, dt);
        if (t > 3.5) {
          if (gap() < 3.5 && !cardOpen()) game.go('TURN');
          else if (!called && !cardOpen()) { called = true; say(tr('Lại đây nào.', 'Come here.')); }
        }
        break;
      case 'TURN': case 'ASK': { /* quay nửa người: giữa hướng phòng và người chơi, đầu nhìn người chơi */
        const toPlayer = Math.atan2(P.pos.x - mc.position.x, P.pos.z - mc.position.z), half = Math.PI + wrapAngle(toPlayer - Math.PI) * .55;
        mc.group.rotation.y += wrapAngle(half - mc.group.rotation.y) * Math.min(1, dt * 2.5); mc.lookAt(meP());
        if (game.state === 'TURN' && t > 1.6) {
          game.go('ASK'); say(tr('Bạn sẵn sàng chưa?', 'Are you ready?'), 999);
          ask([[tr('Tôi đã sẵn sàng.', 'I am ready.'), ready], [tr('Ý bạn là sao?', 'What do you mean?'), () => { game.go('TALK'); talkIndex = 0; talk(0); }]]);
        }
        break;
      }
      case 'TALK':
        mc.face(P.pos.x * .5, P.pos.z, dt * .4); mc.lookAt(t % 4.4 < 3 ? meP() : V(0, 1.2, -39));
        if (t > 4.4) {
          talkIndex++; game.t = 0;
          if (talkIndex < talkLines().length) talk(talkIndex);
          else { game.go('ASK2'); for (const k of TALK_POSES) mc.pose(k, 0); say(tr('Giờ thì bạn sẵn sàng chưa?', 'So, are you ready now?'), 999); ask([[tr('Tôi sẵn sàng.', "I'm ready."), ready]]); }
        }
        break;
      case 'ASK2': mc.face(P.pos.x, P.pos.z, dt * .4); mc.lookAt(meP()); break;
      case 'COME': /* bước tới sát người chơi đã, rồi mới nắm tay */
        mc.lookAt(meP());
        if (mc.walkTo(P.pos.x, P.pos.z, dt, .85)) { game.go('GRAB2'); say(tr('Đưa tay đây.', 'Give me your hand.'), 1.6); }
        break;
      case 'GRAB2': /* nắm tay, rồi quay nửa người, mắt nhìn vào phòng */
        mc.pose('pullL', 1, .4);
        if (t < .8) { mc.face(P.pos.x, P.pos.z, dt); mc.lookAt(meP()); }
        else { mc.face(mc.position.x + 1, mc.position.z - .35, dt * .6); mc.lookAt(V(.2, 1.3, -40)); }
        if (t > 1.8) { game.go('ENTER'); entry = 0; say(tr('Đi nào.', 'Come on.'), 2); }
        break;
      case 'ENTER': { /* qua giữa khung cửa rồi mới rẽ vào */
        const [x, z] = ENTRY[entry];
        if (mc.walkTo(x, z, dt, .1)) entry++;
        mc.lookAt(V(.4, 1.3, -41)); tow(.95, dt);
        if (entry >= ENTRY.length) { mc.pose('pullL', 0, .5); game.go('PLACE'); say(tr('Để tôi đặt đèn xuống đã.', 'Let me put the lamp down.')); }
        break;
      }
      case 'PLACE':
        if (mc.walkTo(TABLE.x, TABLE.z, dt, .08)) {
          mc.face(...TABLE.face, dt); if (game.t > 1.2) mc.pose('reach', 1, .5);
          if (game.t > 2.4 && game.holding) { game.holding = false; world.lamp.position.set(.12, .95, -38.75); world.lampIn.rotation.set(0, 0, 0); mc.pose('hold', 0, .5); audio.burst(2000, .15, .2); }
          if (game.t > 3) { mc.pose('reach', 0, .5); game.go('ROOM'); spot = 0; leg = 0; path = [DETOUR, [-3, -38]]; say(tr('Xem quanh đi. Trên bàn có cuốn nhật ký.', 'Look around. There is a diary on the table.'), 4); game.entered(); }
        } else if (game.t > 8) game.t = 0;
        break;
      case 'ROOM': if (!social.update(dt)) patrol(dt); break;
      case 'EXIT':
        mc.lookAt(meP()); mc.face(P.pos.x, P.pos.z, dt);
        game.exitOpen = Math.min(1, game.exitOpen + dt / 1.6); game.fade = Math.min(1, Math.max(0, t - .8) / 1.6);
        if (t > 2.6) game.finish();
        break;
    }
    if (game.state === 'APPROACH' || game.state === 'GRAB') turnPlayerToMC(dt);
    if (FRAMED.includes(game.state) && !game.busy()) frameMC(dt);
  }
  reset();
  return {think, reset, gap, social, get spot() { return spot; }};
}
