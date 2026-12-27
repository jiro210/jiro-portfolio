// @ts-nocheck
import test from 'node:test';
import assert from 'node:assert/strict';
import {wrapAngle,shouldWait,shouldResume,clampPlayer,checkCode,hintFor,pickTarget,separate,bumpMood,frameYaw,towStep} from '../../src/story/core/logic.js';
const near=(a,b,e=1e-6)=>assert.ok(Math.abs(a-b)<e,`${a} != ${b}`);

test('wrapAngle đưa góc về (-π, π]',()=>{near(wrapAngle(3*Math.PI/2),-Math.PI/2);near(wrapAngle(-3*Math.PI/2),Math.PI/2)});
test('MC chỉ dừng chờ khi người chơi ở phía sau và xa hơn 4.5m',()=>{
  assert.equal(shouldWait({playerZ:-6,mcZ:-11,gap:5}),true);
  assert.equal(shouldWait({playerZ:-6,mcZ:-10,gap:4}),false);
  assert.equal(shouldWait({playerZ:-16,mcZ:-11,gap:5}),false)});
test('MC đi tiếp khi lại gần dưới 2.5m hoặc người chơi vượt lên',()=>{
  assert.equal(shouldResume({playerZ:-6,mcZ:-8,gap:2}),true);
  assert.equal(shouldResume({playerZ:-6,mcZ:-10,gap:4}),false);
  assert.equal(shouldResume({playerZ:-12,mcZ:-10,gap:3}),true)});
test('cửa đóng thì không qua được hành lang sang phòng',()=>{assert.deepEqual(clampPlayer(0,-40,'TO_DOOR'),[0,-33.2])});
test('trong phòng không đi xuyên bàn và giường',()=>{
  const[x,z]=clampPlayer(0,-38.4,'ROOM');assert.ok(!(x>-1.05&&x<1.05&&z>-39.25&&z<-37.75));
  assert.equal(clampPlayer(1.7,-41,'ROOM')[0],1.55)});
test('tường hành lang, khung cửa và phòng có bề rộng riêng',()=>{
  assert.equal(clampPlayer(9,-10,'TO_LAMP')[0],1.65);
  assert.equal(clampPlayer(9,-34,'ROOM')[0],1.3);
  assert.equal(clampPlayer(-9,-36,'ROOM')[0],-3.7)});
test('mã khóa 184',()=>{assert.equal(checkCode([1,8,4]),true);assert.equal(checkCode([4,8,1]),false)});
test('gợi ý trong phòng chỉ tới việc còn thiếu đầu tiên',()=>{
  const g=(a,o={})=>hintFor('ROOM',{got:new Set(a),hasKey:false,equipped:false,...o});
  assert.match(g([]),/nhật ký/);assert.match(g([0]),/gương/);assert.match(g([0,1]),/giường/);assert.match(g([0,1,2]),/cửa sổ/i);
  assert.match(g([0,1,2,3]),/hộp/i);assert.match(g([0,1,2,3],{hasKey:true}),/túi đồ/);assert.match(g([0,1,2,3],{hasKey:true,equipped:true}),/cuối phòng/)});
test('E chỉ chọn vật trong bán kính và đang ở phía trước mặt',()=>{
  const t=[{id:'trước',pos:{x:0,z:-1},r:2},{id:'sau',pos:{x:0,z:.8},r:2},{id:'xa',pos:{x:0,z:-9},r:2}];
  assert.equal(pickTarget(t,0,0,0).id,'trước');            // yaw 0 là nhìn về -z
  assert.equal(pickTarget(t,0,0,Math.PI).id,'sau');
  assert.equal(pickTarget(t,0,0,Math.PI/2),null)});          // nhìn ngang: không vật nào trước mặt
test('E ưu tiên vật nằm giữa tầm nhìn hơn vật gần nhưng lệch',()=>{
  const t=[{id:'lệch',pos:{x:.8,z:-.5},r:2},{id:'giữa',pos:{x:0,z:-1.6},r:2}];
  assert.equal(pickTarget(t,0,0,0).id,'giữa')});
test('frameYaw giữ nhân vật trong khung nhìn hẹp',()=>{
  near(frameYaw(0,.2,.5,.1),0);           // đã nằm trong khung: giữ hướng muốn nhìn
  near(frameYaw(0,.7,.26,.08),.52);       // lệch trái: quay vừa đủ
  near(frameYaw(0,-.7,.26,.08),-.52)});

test('đi vào tường trước của phòng thì bị chặn, không bị hút ngang vào khung cửa',()=>{
  assert.deepEqual(clampPlayer(3,-34.5,'ROOM',{x:3,z:-34.7}),[3,-34.6]);
  assert.deepEqual(clampPlayer(.5,-34.5,'ROOM',{x:.5,z:-34.7}),[.5,-34.5])});
test('được kéo cùng một quãng dù máy chạy 20 hay 60 khung/giây',()=>{
  const pull=fps=>{let p=[0,0];for(let i=0;i<fps*2;i++)p=towStep(p,[0,-20],1,1.5,1/fps);return p[1]};
  near(pull(20),-3);near(pull(60),-3)});
test('dây kéo không lôi người chơi sát hơn khoảng cách tối thiểu',()=>{near(towStep([0,0],[0,-1.2],1,5,1)[1],-.2)});

test('không đi xuyên qua người khác: bị đẩy ra đúng bán kính',()=>{
  const r=separate([0,0],[.2,0],.6);assert.equal(r.hit,true);near(r.pos[0],-.4);near(r.pos[1],0);
  assert.equal(separate([0,0],[1,0],.6).hit,false);
  const same=separate([1,1],[1,1],.6);assert.equal(same.hit,true);assert.ok(same.pos.every(Number.isFinite))});
test('va liên tiếp thì thái độ nặng dần, để yên thì nguội dần',()=>{
  let m={level:0,last:0};const hit=t=>(m=bumpMood(m,t)).level;
  assert.equal(hit(10),1);assert.equal(hit(14),2);assert.equal(hit(18),3);assert.equal(hit(22),3);
  assert.equal(hit(22+65),2)});                               // nguội 2 bậc rồi va thêm 1 lần
