// @ts-nocheck
import test from 'node:test';
import assert from 'node:assert/strict';
import {wrapAngle,shouldWait,shouldResume,clampPlayer,checkCode,nextStep,pickTarget,separate,bumpMood,frameYaw,towStep,steer,breakFree,jumpStep,eyeHeight,spread,pickCenter,pickLine,NEAR,PERSONAL} from '../../src/story/core/logic.js';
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
test('mã khóa so đúng 4 số đang cấu hình',()=>{assert.equal(checkCode([1,8,4,3],'1843'),true);assert.equal(checkCode([1,8,4,4],'1843'),false);assert.equal(checkCode([1,8,4],'1843'),false)});
test('gợi ý trong phòng đi theo đúng thứ tự việc còn thiếu',()=>{
  const p={diary:false,lamp:false,shard:false,mirror:false,bed:false,tin:false,sill:false,knob:false,fitted:false,key:false,holdingKey:false};
  const order=['diary','lamp','shard','mirror','bed','tin','sill','knob','fitted','key','holdingKey'],names=['hintDiary','hintLamp','hintShard','hintMirror','hintBed','hintTin','hintSill','hintKnob','hintFit','hintCode','hintHold','hintDoor'];
  for(let i=0;i<=order.length;i++){assert.equal(nextStep(p),names[i]);if(i<order.length)p[order[i]]=true}});
test('MC đi vòng khi người chơi đứng chắn, không đứng yên',()=>{
  const[dx,dz]=steer([0,0],[0,-4],[.1,-1],.95);
  assert.ok(Math.abs(dx)>.5,'phải lách sang bên');assert.ok(dx<0,'lách về phía xa người chơi');near(Math.hypot(dx,dz),1);
  assert.deepEqual(steer([0,0],[0,-4],[0,2],.95),[0,-1],'người chơi ở sau thì đi thẳng');
  assert.deepEqual(steer([0,0],[0,-4],[2,-1],.95),[0,-1],'người chơi lệch xa thì đi thẳng')});
test('đi vòng liên tục thì tới được đích dù người chơi đứng giữa đường',()=>{
  let p=[0,0];const to=[0,-4],player=[0,-2];
  for(let i=0;i<400&&Math.hypot(to[0]-p[0],to[1]-p[1])>.1;i++){const[dx,dz]=steer(p,to,player,.95);p=separate([p[0]+dx*.03,p[1]+dz*.03],player,.8).pos}
  assert.ok(Math.hypot(to[0]-p[0],to[1]-p[1])<.15,`kẹt ở ${p}`)});
test('giật tay ra: chỉ tính khi đi ngược hoặc ngang so với MC đủ lâu',()=>{
  const run=(move,sec)=>{let a=0,free=false;for(let t=0;t<sec;t+=1/30){const r=breakFree(a,move,[0,-1],1/30);a=r.acc;free=free||r.free}return free};
  assert.equal(run([0,1],.8),true,'kéo lùi');assert.equal(run([1,0],.8),true,'kéo ngang');
  assert.equal(run([0,-1],2),false,'đi theo MC');assert.equal(run([0,1],.15),false,'chạm nhẹ');assert.equal(run([0,0],2),false,'đứng yên')});
test('nhảy lên rồi rơi về đất, đủ cao để với nóc tủ',()=>{
  let s={y:0,vy:3.4},top=0;for(let i=0;i<60;i++){s=jumpStep(s.y,s.vy,1/60);top=Math.max(top,s.y)}
  assert.ok(top>.5&&top<.7,String(top));assert.equal(s.y,0);assert.equal(s.vy,0);
  assert.ok(eyeHeight('stand')+top>2.1);assert.ok(eyeHeight('crouch')<1.1);assert.ok(eyeHeight('lie')<.4)});
test('các nút E trên người không đè lên nhau',()=>{
  const out=spread([{id:'a',x:100,y:100},{id:'b',x:105,y:110},{id:'c',x:98,y:112}],34);
  for(const a of out)for(const b of out)if(a!==b)assert.ok(Math.abs(a.y-b.y)>=33.9||Math.abs(a.x-b.x)>=96,`${a.id} đè ${b.id}`)});
test('phím E chọn nút gần tâm màn hình nhất',()=>{assert.equal(pickCenter([{id:1,x:10,y:10},{id:2,x:190,y:110}],200,100).id,2);assert.equal(pickCenter([],0,0),null)});
test('lời thoại không lặp lại câu vừa nói',()=>{const list=['a','b','c'];let last=-1;for(let i=0;i<50;i++){const k=pickLine(list,last,Math.random());assert.notEqual(k,last);last=k}assert.equal(pickLine(['a'],0,.9),0)});
test('cửa đóng sau lưng thì không quay ra hành lang được',()=>{assert.equal(clampPlayer(0,0,'ROOM')[1],-34.5);assert.equal(clampPlayer(0,-10,'PLACE')[1],-34.5);assert.equal(clampPlayer(0,-10,'TO_DOOR')[1],-10)});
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
test('MC dừng ngoài vùng va chạm nên không ủi người chơi vào tường',()=>{
  assert.ok(NEAR>PERSONAL+.2);
  assert.equal(separate([0,-6],[0,-6-NEAR+.01],PERSONAL).hit,false)});
