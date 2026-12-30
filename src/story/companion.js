// @ts-nocheck
// FSM của MC: hành lang dẫn đường, đoạn hỏi "sẵn sàng chưa", tuần tra phòng ngủ.
import * as THREE from 'three';
import {tr} from './core/i18n.js';
import {shouldWait, shouldResume, wrapAngle, frameYaw, towStep, NEAR} from './core/logic.js';
import {SPEED} from './char/CharacterAnimController.js';
import {line, cfg, t as tx} from './content.js';
import {say, ask, cardOpen} from './ui.js';
import {createSocial} from './social.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const DETOUR = [-1.2, -39.7];
const FRAMED = ['STILL', 'TURN', 'ASK', 'TALK', 'ASK2', 'COME', 'GRAB2'];
const ENTRY = [[0, -34.4], [-.9, -36.2]];
const TALK = [['talk1', 'MC_Talk_Point'], ['talk2', 'MC_Talk_Nape'], ['talk3', 'MC_Talk_Chin'], ['talk4', 'MC_Talk_Shrug']];
const IDLES = ['MC_Idle_Stretch', 'MC_Idle_Yawn', 'MC_Idle_LookAround', 'MC_Idle_Akimbo', 'MC_Idle_Nape', 'MC_Idle_Chin'];
/* đường tới cửa lớn: ghé ngắm một bức, đi chậm lại nhìn bức kia */
const ROUTE = [
  {to: [1.15, -20.6], look: [2.08, 1.75, -21], stay: 3.6, say: 'pic2'},
  {to: [0, -25]},
  {to: [-.6, -29.2], look: [-2.08, 1.75, -28], pace: .45, say: 'pic3'},
  {to: [0, -32.9]},
];
/* vòng đi trong phòng: mỗi điểm một dáng đứng riêng */
const SPOTS = [
  {path: [[-3, -38]], face: [-4, -38], slot: 'MC_Idle_Mirror', time: 7, say: 'mutterMirror'},
  {path: [[-2.2, -41.7]], face: [-2, -43], slot: 'MC_Idle_Window', time: 6, say: 'mutterWindow'},
  {path: [DETOUR, [1.3, -40.9]], face: [0, -40.9], slot: 'MC_Idle_Sit', time: 8, say: 'mutterBed', seatX: 2.15},
  {path: [DETOUR, [-1.15, -38.5]], face: [0, -38.5], slot: 'MC_Idle_Chin', time: 6, say: 'mutterTable'},
];
export const TABLE = {x: -1.15, z: -38.5, face: [0, -38.5]};

export function createCompanion(game) {
  const {mc, P, world, audio} = game;
  const social = createSocial(game);
  let spot, leg, stay, spoke, talkIndex, waitBack, path, called, road, linger, told, entry, idle, idleAt, stuck, lastPos;

  function reset() {
    spot = 0; leg = 0; stay = 0; spoke = -99; talkIndex = 0; called = false; waitBack = 'TO_LAMP';
    path = SPOTS[0].path; road = 0; linger = 0; told = -1; entry = 0; idle = null; idleAt = 0; stuck = 0; lastPos = V(0, 0, 0); social?.reset(); parked = false;
  }
  const gap = () => Math.hypot(P.pos.x - mc.position.x, P.pos.z - mc.position.z);
  const meP = () => V(P.pos.x, game.eye(), P.pos.z);
  const where = () => ({playerZ: P.pos.z, mcZ: mc.position.z, gap: gap()});
  /** camera chỉ tự xoay khi người chơi đang để yên */
  const hands = () => !game.busy() && game.idleLook() > 2;

  /* kéo người chơi theo MC, camera hướng theo */
  function tow(min, dt) {
    const p = P.pos, m = mc.position;
    [p.x, p.z] = towStep([p.x, p.z], [m.x, m.z], min, SPEED * 1.1, dt);
    if (hands()) P.yaw += wrapAngle(Math.atan2(-(m.x - p.x), -(m.z - p.z)) - P.yaw) * Math.min(1, dt * 1.5);
  }
  function turnPlayerToMC(dt) {
    if (!hands()) return;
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
    if (!shouldWait(where(), cfg().rules.waitFar)) return false;
    game.go('WAIT'); waitBack = back; idle = null; idleAt = 3; say(line('keepUp')); return true;
  }
  const guide = (x, z, back, dt, pace) => !lagging(back) && mc.walkTo(x, z, dt, .05, pace, P.pos);
  /* ngang qua khung tranh đầu tiên thì đi chậm lại và liếc nhìn */
  function glance() {
    if (mc.position.z > -8.5 || mc.position.z < -12.5) return 1;
    mc.lookAt(V(-2.08, 1.75, -11)); return .65;
  }
  /* đứng rảnh: thỉnh thoảng đổi một động tác */
  function fidget(now) {
    if (now < idleAt) { if (idle === 'MC_Idle_LookAround') mc.lookAt(V(mc.position.x + Math.sin(now * 1.4) * 3, 1.6 + Math.sin(now * .9) * .5, mc.position.z + Math.cos(now * 1.1) * 3)); }
    else { if (idle) mc.drop(idle); idle = idle ? null : IDLES[Math.floor(Math.random() * IDLES.length)]; if (idle) mc.act(idle); idleAt = now + (idle ? 3 : 3 + Math.random() * 3); }
  }
  const stopFidget = () => { if (idle) mc.drop(idle); idle = null; };

  /** Trả về true khi đã tới cửa lớn. */
  function stroll(dt) {
    const step = ROUTE[road], [x, z] = step.to, look = step.look && V(...step.look);
    const say1 = () => { if (told !== road) { told = road; say(line(step.say), 3.4); } };
    if (step.pace && mc.position.z < look.z + 2) { mc.lookAt(look); say1(); }
    if (!guide(x, z, 'TO_DOOR', dt, step.pace)) return false;
    if (step.stay && linger < step.stay) { /* đứng ngắm */
      linger += dt; mc.face(look.x, look.z, dt); mc.lookAt(look); mc.act('MC_Look_Painting'); say1();
      if (hands()) frameMC(dt);
      return false;
    }
    mc.drop('MC_Look_Painting');
    if (road === ROUTE.length - 1) return true;
    road++; linger = 0; return false;
  }
  function talk(i) {
    const [key, slot] = TALK[i]; say(line(key), 4.2);
    for (const [, s] of TALK) mc.set(s, s === slot);
    audio.burst(900, .03, .1);
  }
  const hushTalk = () => { for (const [, s] of TALK) mc.drop(s); mc.drop('MC_Turn_Ask'); };
  function ready() { game.go('COME'); hushTalk(); say(line('good'), 1.2); }
  function decline() { game.go('DECLINE'); hushTalk(); $hide(); say(line('decline'), 3); }
  const $hide = () => { document.getElementById('dlg').hidden = true; };
  const options = first => [[tr('Tôi đã sẵn sàng.', 'I am ready.'), ready],
    first ? [tr('Ý bạn là sao?', 'What do you mean?'), () => { game.go('TALK'); talkIndex = 0; mc.drop('MC_Turn_Ask'); talk(0); }] : null,
    [tr('Tôi không muốn tham gia.', 'I do not want to join.'), decline]].filter(Boolean);

  let parked = false; // chỉ dùng khi chạy thử: giữ MC đứng yên để kiểm tra tương tác
  function patrol(dt) {
    if (parked) { interrupt(); return; }
    const sp = SPOTS[spot], close = gap() < 2.5, sulking = social.level >= 2;
    mc.lookAt(close && !sulking ? meP() : null);
    if (leg < path.length) {
      stopFidget(); for (const s of SPOTS) mc.drop(s.slot);
      const [x, z] = path[leg], m = mc.position;
      /* người chơi đứng ngay chỗ định tới thì xin đường rồi bỏ qua điểm đó */
      const onTarget = Math.hypot(P.pos.x - x, P.pos.z - z) < .95 && gap() < 1.5;
      lastPos.copy(m); const arrived = mc.walkTo(x, z, dt, .08, 1, P.pos);
      stuck = !arrived && m.distanceTo(lastPos) < SPEED * dt * .25 ? stuck + dt : Math.max(0, stuck - dt);
      if (gap() < 1.05 && game.time - spoke > 6) { spoke = game.time; say(line('excuse'), 2.2); social.gesture('MC_Excuse_Me', 1.2); }
      if (arrived || onTarget || stuck > 2.5) { leg++; stay = 0; stuck = 0; }
      return;
    }
    const off = mc.face(sp.face[0], sp.face[1], dt); stay += dt;
    if (sp.seatX) { const edge = sp.path.at(-1)[0]; mc.position.x = edge + (sp.seatX - edge) * mc.amount(sp.slot); }
    if (off < .4) { if (stay < sp.time * .6 || sp.seatX) mc.act(sp.slot); else { mc.drop(sp.slot); fidget(game.time); } }
    if (close && !sulking && game.time - spoke > 14) { spoke = game.time; say(line(sp.say), 3); }
    if (stay > sp.time && !close) {
      mc.drop(sp.slot); stopFidget();
      if (mc.amount(sp.slot) < .05) { spot = (spot + 1) % SPOTS.length; leg = 0; path = SPOTS[spot].path; }
    }
  }
  /* bị ngắt giữa chừng (nói chuyện, chạm) thì bỏ dáng đang đứng */
  const interrupt = () => { stopFidget(); for (const s of SPOTS) if (!s.seatX) mc.drop(s.slot); };

  function think(dt) {
    const t = game.t;
    mc.lookAt(null);
    if (game.state !== 'ROOM') social.closeTalk();
    switch (game.state) {
      case 'WAKE': if (t > .5) mc.drop('MC_Wake_Lean'); if (t > 1.6) { game.go('APPROACH'); say(line('wake')); } break;
      case 'APPROACH': if (mc.walkTo(P.pos.x, P.pos.z, dt, NEAR)) { game.go('GRAB'); mc.act('MC_Reach_Offer'); say(line('go')); } break;
      case 'GRAB':
        mc.face(P.pos.x, P.pos.z, dt);
        if (gap() > 1.9) { mc.drop('MC_Reach_Offer'); game.go('TO_LAMP'); say(line('walkedOff')); }
        else if (t > 1) { mc.drop('MC_Reach_Offer'); mc.act('MC_Pull_Player'); game.go('PULL'); }
        break;
      case 'PULL':
        mc.walkTo(0, -12.5, dt, .05, glance()); tow(1, dt); if (hands()) P.pitch += (-.18 - P.pitch) * Math.min(1, dt * 2);
        if (t > 3) { mc.drop('MC_Pull_Player'); game.go('TO_LAMP'); } break;
      case 'FREED': /* người chơi giật tay ra: quay lại thắc mắc, rồi chỉ đi trước và đợi */
        mc.drop('MC_Pull_Player'); mc.face(P.pos.x, P.pos.z, dt); mc.lookAt(meP());
        if (t < dt * 2) say(line('freed'), 2.4);
        mc.set('MC_Freed_Puzzled', t < mc.duration('MC_Freed_Puzzled', 2));
        if (t > 2.6) { mc.drop('MC_Freed_Puzzled'); game.go('TO_LAMP'); say(line('freedWait'), 3); }
        break;
      case 'TO_LAMP': if (guide(0, world.LAMP.z + .55, 'TO_LAMP', dt, glance())) { game.go('PICK'); say(line('lamp')); } break;
      case 'PICK': {
        const at = mc.eventTime('MC_Pick_Lantern'), end = mc.duration('MC_Pick_Lantern', 2.6);
        mc.face(mc.position.x, mc.position.z - 1, dt);
        mc.set('MC_Pick_Lantern', t > .3 && t < end - .5);
        if (t > at && !game.holding) { game.holding = true; mc.act('MC_Hold_Lantern'); audio.burst(3000, .12, .2); }
        if (t > end) { mc.drop('MC_Pick_Lantern'); game.go('BECKON'); say(line('thisWay')); }
        break;
      }
      case 'BECKON': mc.face(P.pos.x, P.pos.z, dt); mc.set('MC_Beckon_Call', t < 1.8); if (t > 2.2) game.go('TO_DOOR'); break;
      case 'TO_DOOR': mc.drop('MC_Beckon_Call'); if (stroll(dt)) { game.go('DOOR'); say(line('here')); } break;
      case 'WAIT':
        mc.drop('MC_Look_Painting'); mc.face(P.pos.x, P.pos.z, dt); mc.lookAt(meP());
        if (t > 4) fidget(game.time);
        if (shouldResume(where(), cfg().rules.waitNear)) { stopFidget(); game.go(waitBack); }
        break;
      case 'DOOR': {
        const open = mc.eventTime('MC_Push_Door') + .4;
        mc.face(0, -40, dt); mc.set('MC_Push_Door', t > .4 && t < 2.6);
        if (t > open) { if (!game.doorOpen) audio.burst(300, .5, 1.8); game.doorOpen = Math.min(1, game.doorOpen + dt / 1.8); }
        if (t > 2.8) { mc.drop('MC_Push_Door'); game.go('ASIDE'); }
        break;
      }
      case 'ASIDE': if (mc.walkTo(-.95, -33.1, dt, .08, 1, P.pos)) game.go('STILL'); break;
      case 'STILL': /* chỉ hỏi khi người chơi đang đứng gần, để đoạn kéo tay đưa được họ vào phòng */
        mc.face(-.6, -40, dt);
        if (t > 3.5) {
          if (gap() < 3.5 && !cardOpen()) game.go('TURN');
          else if (!called && !cardOpen()) { called = true; say(line('comeHere')); }
        }
        break;
      case 'TURN': case 'ASK': { /* quay nửa người: giữa hướng phòng và người chơi, đầu nhìn người chơi */
        const toPlayer = Math.atan2(P.pos.x - mc.position.x, P.pos.z - mc.position.z), half = Math.PI + wrapAngle(toPlayer - Math.PI) * .55;
        mc.group.rotation.y += wrapAngle(half - mc.group.rotation.y) * Math.min(1, dt * 2.5); mc.lookAt(meP()); mc.act('MC_Turn_Ask');
        if (game.state === 'TURN' && t > 1.6) { game.go('ASK'); say(line('askReady'), 999); ask(options(true)); }
        break;
      }
      case 'TALK':
        mc.face(P.pos.x * .5, P.pos.z, dt * .4); mc.lookAt(t % 4.4 < 3 ? meP() : V(0, 1.2, -39));
        if (t > 4.4) {
          talkIndex++; game.t = 0;
          if (talkIndex < TALK.length) talk(talkIndex);
          else { game.go('ASK2'); hushTalk(); say(line('askReadyAgain'), 999); ask(options(false)); }
        }
        break;
      case 'ASK2': mc.face(P.pos.x, P.pos.z, dt * .4); mc.lookAt(meP()); break;
      case 'DECLINE':
        mc.face(P.pos.x, P.pos.z, dt); mc.lookAt(meP()); mc.act('MC_Wave_Farewell');
        game.fade = Math.min(1, Math.max(0, t - 1) / 1.4); if (t > 2.5) game.finish();
        break;
      case 'COME': /* bước tới sát người chơi đã, rồi mới nắm tay */
        mc.lookAt(meP());
        if (mc.walkTo(P.pos.x, P.pos.z, dt, NEAR)) { game.go('GRAB2'); say(line('giveHand'), 1.6); }
        break;
      case 'GRAB2': /* nắm tay, rồi quay nửa người, mắt nhìn vào phòng */
        mc.act('MC_Take_Hand');
        if (t < .8) { mc.face(P.pos.x, P.pos.z, dt); mc.lookAt(meP()); }
        else { mc.face(mc.position.x + 1, mc.position.z - .35, dt * .6); mc.lookAt(V(.2, 1.3, -40)); }
        if (t > 1.8) { game.go('ENTER'); entry = 0; say(line('comeOn'), 2); }
        break;
      case 'ENTER': { /* qua giữa khung cửa rồi mới rẽ vào; đây là đoạn duy nhất bắt buộc đi theo */
        const [x, z] = ENTRY[entry];
        if (mc.walkTo(x, z, dt, .1)) entry++;
        mc.lookAt(V(.4, 1.3, -41)); tow(.95, dt);
        if (entry >= ENTRY.length) { mc.drop('MC_Take_Hand'); game.shutDoor(); game.go('PLACE'); say(line('putLamp')); }
        break;
      }
      case 'PLACE':
        if (mc.walkTo(TABLE.x, TABLE.z, dt, .08, 1, P.pos) || t > 7) {
          if (game.arrived === null) game.arrived = t;
          const s = t - game.arrived, at = mc.eventTime('MC_Place_Lantern');
          mc.face(...TABLE.face, dt); mc.set('MC_Place_Lantern', s > .1 && s < at + .6);
          if (s > at && game.holding) { game.holding = false; world.lampOnTable(); mc.drop('MC_Hold_Lantern'); audio.burst(2000, .15, .2); }
          if (s > at + .8) { mc.drop('MC_Place_Lantern'); game.go('ROOM'); spot = 0; leg = 0; path = [DETOUR, [-3, -38]]; say(line('lookAround'), 4); game.entered(); }
        }
        break;
      case 'ROOM':
        if (social.update(dt)) interrupt(); else patrol(dt);
        break;
      case 'EXIT':
        mc.lookAt(meP()); mc.face(P.pos.x, P.pos.z, dt); mc.act('MC_Wave_Farewell');
        game.exitOpen = Math.min(1, game.exitOpen + dt / 1.6); game.fade = Math.min(1, Math.max(0, t - .8) / 1.6);
        if (t > 2.6) game.finish();
        break;
    }
    if (game.state === 'APPROACH' || game.state === 'GRAB') turnPlayerToMC(dt);
    if (FRAMED.includes(game.state) && hands()) frameMC(dt);
  }
  reset();
  return {think, reset, gap, social, park: v => { parked = v; }, get spot() { return spot; }};
}
