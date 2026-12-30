// @ts-nocheck
// Chơi hết truyện trong trình duyệt giả lập, trên bản đã build. Máy chủ Supabase được giả lập.
// Dùng: pnpm build && pnpm preview --port 4399 &  rồi  node tests/story/e2e.cjs [d|m|l] [thư mục ảnh] [địa chỉ gốc]
const {chromium}=require('playwright'),fs=require('fs');
const [,, mode='d', shots, base='http://127.0.0.1:4399']=process.argv;
let fails=0;const ok=(c,n,info='')=>{console.log((c?'PASS ':'FAIL ')+n+(c?'':'  '+info));if(!c)fails++};
(async()=>{
const b=await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const errs=[];let n=0;
async function open(story,query=''){
  const ctx=await b.newContext(mode==='m'?{viewport:{width:390,height:760},hasTouch:true,isMobile:true}:mode==='l'?{viewport:{width:760,height:390},hasTouch:true,isMobile:true}:{viewport:{width:1100,height:660}});
  await ctx.route('**/*.supabase.co/**',r=>r.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'},body:JSON.stringify(story?[{value:story}]:[])}));
  const p=await ctx.newPage();
  p.on('pageerror',e=>errs.push(e.message));p.on('console',x=>{if(x.type()==='error')errs.push(x.text());if(x.type()==='warning'&&x.text().includes('[story]'))errs.push(x.text())});
  await p.goto(base+'/world/?nav=0&debug'+query);await p.waitForFunction(()=>window.__t&&__t.state!=='LOADING',null,{timeout:90000});
  const g={p,ctx};
  g.st=()=>p.evaluate(()=>__t.state);
  g.get=k=>p.evaluate(k=>__t[k],k);
  g.sim=(s,a=false)=>p.evaluate(([s,a])=>__t.sim(s,a),[s,a]);
  g.run=async(u,a=true,max=120)=>{for(let i=0;i<max*2;i++){if(await g.st()===u)return true;await g.sim(.5,a)}ok(false,'đến trạng thái '+u,'đang ở '+await g.st());return false};
  g.shot=async name=>{if(shots){fs.mkdirSync(shots,{recursive:true});await p.screenshot({path:`${shots}/${mode}_${String(++n).padStart(2,'0')}_${name}.png`})}};
  g.me=()=>p.evaluate(()=>({x:__t.P.pos.x,z:__t.P.pos.z,yaw:__t.P.yaw}));
  g.him=()=>p.evaluate(()=>({x:__t.mc.position.x,z:__t.mc.position.z,ry:__t.mc.rotation.y}));
  g.put=(x,z,ry)=>p.evaluate(a=>{__t.mc.position.set(a[0],0,a[1]);if(a[2]!==null)__t.mc.rotation.y=a[2]},[x,z,ry??null]);
  g.at=async(x,z,yaw=0,pitch=0)=>{await p.evaluate(a=>{__t.P.pos.set(a[0],0,a[1]);__t.P.yaw=a[2];__t.P.pitch=a[3]},[x,z,yaw,pitch]);await g.sim(.1)};
  /* đứng ở (x,z) và ngắm vào điểm (tx,ty,tz) */
  g.aim=async(x,z,tx,ty,tz)=>{await g.at(x,z);const eye=await g.get('eye');await g.at(x,z,Math.atan2(-(tx-x),-(tz-z)),Math.atan2(ty-eye,Math.hypot(tx-x,tz-z)))};
  g.click=async id=>{const found=await p.evaluate(id=>{const e=document.querySelector(`#acts button[data-id="${id}"]`);if(e)e.click();return !!e},id);ok(found,`có nút "${id}"`,JSON.stringify(await g.get('prompts'))+' ở '+await g.st());await g.sim(.1);return found};
  g.key=async k=>{await p.keyboard.press(k);await g.sim(.1)};
  g.txt=s=>p.evaluate(s=>document.querySelector(s)?.textContent??'',s);
  g.opts=()=>p.evaluate(()=>[...document.querySelectorAll('#dlg:not([hidden]) button')].map(b=>b.textContent.replace(/^\d\. /,'')));
  g.choose=async t=>{const found=await p.evaluate(t=>{const e=[...document.querySelectorAll('#dlg:not([hidden]) button')].find(b=>b.textContent.includes(t));if(e)e.click();return !!e},t);ok(found,`có lựa chọn "${t}"`,(await g.opts()).join('|'));await g.sim(.2)};
  g.button=async t=>{await p.getByRole('button',{name:t,exact:true}).click();await g.sim(.1)};
  g.hold=async(k,sec)=>{await p.keyboard.down(k);await g.sim(sec);await p.keyboard.up(k);await g.sim(.1)};
  g.gap=async()=>{const a=await g.me(),c=await g.him();return Math.hypot(a.x-c.x,a.z-c.z)};
  return g;
}

/* ── đầu game: MC tiến lại không được ủi người chơi ── */
let g=await open();let p0=await g.me();await g.run('GRAB',false,40);let p1=await g.me();
ok(Math.hypot(p1.x-p0.x,p1.z-p0.z)<.02,'đứng yên thì MC tiến lại không đẩy đi đâu',`bị đẩy ${Math.hypot(p1.x-p0.x,p1.z-p0.z).toFixed(2)} m`);
ok(await g.gap()>1,'MC dừng trước mặt, không áp sát',(await g.gap()).toFixed(2));await g.ctx.close();

/* ── hành lang: bị kéo, giật tay ra ── */
g=await open();
await g.run('PULL');await g.at(...await g.p.evaluate(()=>[__t.P.pos.x,__t.P.pos.z]),0,0);
await g.hold('KeyS',.8);ok(['FREED','TO_LAMP'].includes(await g.st()),'đi ngược lại thì giật được tay ra',await g.st());
await g.sim(.6);ok((await g.get('line')).match(/giật|lạnh/),'MC quay lại thắc mắc',await g.get('line'));await g.shot('giat_tay');
await g.run('TO_LAMP',false);let a=await g.me();await g.sim(8);let c=await g.me();
ok(Math.hypot(a.x-c.x,a.z-c.z)<.05,'giật ra rồi thì không bị kéo nữa');ok(await g.st()==='WAIT','MC đứng đợi người chơi đi tiếp',await g.st());
await g.run('TO_LAMP');await g.run('DOOR');await g.run('STILL',false);await g.at(0,-31.5,0,-.15);await g.run('ASK',false);
let o=await g.opts();ok(o.length===3&&o[2]==='Tôi không muốn tham gia.','câu hỏi sẵn sàng có lựa chọn không tham gia',o.join('|'));await g.shot('hoi_san_sang');
a=await g.me();await g.hold('KeyS',.6);c=await g.me();ok(c.z-a.z>.5,'đang được hỏi vẫn đi lại được',(c.z-a.z).toFixed(2));
await g.choose('không muốn tham gia');ok(await g.st()==='DECLINE','chọn không tham gia',await g.st());await g.run('END',false);
ok(await g.txt('#cardT')==='Portfolio chính','không tham gia thì vào web chính');await g.ctx.close();

/* ── vào phòng, cửa đóng, thoát ── */
g=await open();await g.run('DOOR');await g.run('STILL',false);await g.at(0,-31.5,0,-.15);await g.run('ASK',false);
await g.choose('Tôi đã sẵn sàng');await g.run('ENTER',false);await g.sim(1);await g.shot('keo_vao');await g.run('ROOM',false);
ok(await g.get('doorOpen')===0,'cửa đóng lại sau lưng',String(await g.get('doorOpen')));
await g.put(3,-37);await g.at(0,-35.5,Math.PI,0);await g.hold('KeyW',2);a=await g.me();ok(a.z<=-34.45,'không quay ra hành lang được',a.z.toFixed(2));
await g.put(3,-37);await g.aim(0,-34.9,0,1.4,-34.2);await g.shot('cua_thoat');await g.click('leave');ok(await g.st()==='END','bấm thoát ở cửa thì vào web chính',await g.st());await g.ctx.close();

/* ── nhảy, cúi, nằm ── */
g=await open(null,'#hoi2');await g.run('ROOM',false);
const far=()=>g.put(3.3,-35);
await far();await g.at(0,-35.5);await g.key('KeyC');await g.sim(.8);let eye=await g.get('eye');ok(eye>.9&&eye<1.1,'cúi người',eye.toFixed(2));
await g.key('KeyC');await g.key('KeyZ');await g.sim(.8);eye=await g.get('eye');ok(eye<.4,'nằm xuống',eye.toFixed(2));
await g.key('KeyZ');await g.sim(.8);await g.p.keyboard.press('Space');await g.sim(.3);eye=await g.get('eye');ok(eye>2,'nhảy lên',eye.toFixed(2));await g.sim(.8);ok(Math.abs(await g.get('eye')-1.62)<.05,'rơi lại xuống đất');
ok(await g.p.evaluate(()=>{const m=document.querySelector('#moves');return !m.hidden&&m.children.length===3}),'có nút Nhảy, Cúi, Nằm cho điện thoại');

/* ── chuỗi câu đố ── */
const inv=()=>g.get('inv');
await far();await g.aim(.45,-37.3,.45,.82,-38.3);await g.click('diary');ok((await g.txt('#cardP')).includes('bốn số'),'nhật ký nói hộp có bốn số');await g.button('Cất vào túi');
await far();await g.aim(.12,-37.4,.12,1.1,-38.75);await g.click('lamp');ok((await inv()).held==='lamp'&&await g.get('hand')==='lamp','cầm đèn trên tay phải');await g.sim(.4);await g.shot('cam_den');
await far();await g.aim(-.45,-37.4,-.45,.05,-38.3);ok(!(await g.get('prompts')).includes('shard'),'đứng thẳng không nhặt được mảnh gương');
await g.key('KeyC');await g.sim(.6);await far();await g.aim(-.45,-37.4,-.45,.05,-38.3);await g.shot('duoi_ban');await g.click('shard');ok((await inv()).held==='shard','cúi xuống nhặt được mảnh gương');await g.key('KeyC');await g.sim(.6);
await far();await g.aim(-3,-38,-3.9,1.2,-38);await g.shot('cam_manh_guong');await g.click('mirror');ok((await inv()).mirrorFixed,'gắn mảnh vào gương');ok((await g.txt('#cardP')).includes('1 mảnh'),'gương hiện số thứ nhất',await g.txt('#cardP'));await g.button('Cất vào túi');
/* gầm giường: cần nằm và cầm đèn */
await far();await g.aim(1.2,-40.6,1.75,.2,-40.6);await g.click('bed');ok((await g.get('line')).includes('nằm'),'đứng thì không nhìn được gầm giường',await g.get('line'));
await g.key('KeyZ');await g.sim(.8);await far();await g.aim(1.2,-40.6,1.75,.2,-40.6);await g.click('bed');ok((await g.get('line')).includes('đèn'),'không có đèn thì tối quá',await g.get('line'));
await g.p.click('#inv >> text=Đèn dầu');await far();await g.aim(1.2,-40.6,1.75,.2,-40.6);await g.shot('gam_giuong');await g.click('bed');ok((await g.txt('#cardP')).includes('8'),'nằm soi đèn thấy giấy dưới gầm');await g.button('Cất vào túi');await g.key('KeyZ');await g.sim(.8);
/* nóc tủ: nhảy */
await far();await g.aim(-2.1,-41.2,-3.4,1.7,-41.2);await g.click('wardrobe');ok((await g.get('line')).includes('nhảy'),'với không tới nóc tủ',await g.get('line'));
await g.p.keyboard.press('Space');await g.sim(.35);await g.sim(1.2);ok((await inv()).tin==='floor','nhảy thì hộp thiếc rơi xuống',(await inv()).tin);
await far();await g.aim(-1.9,-41.2,-2.85,.15,-41.2);await g.shot('hop_thiec');await g.click('tin');ok((await g.txt('#cardP')).includes('bệ cửa'),'giấy trong hộp chỉ tới bệ cửa');await g.button('Cất vào túi');
/* bệ cửa: cầm đèn */
if((await inv()).held!=='lamp')await g.p.click('#inv >> text=Đèn dầu');await far();await g.aim(-2,-41.7,-2,1.15,-42.7);await g.sim(.8);await g.shot('be_cua');await g.click('sill');ok((await g.txt('#cardP')).includes('I I I I'),'bệ cửa có bốn vạch',await g.txt('#cardP'));await g.button('Cất vào túi');
/* hộp khóa thiếu núm */
await far();await g.aim(-.4,-37.4,-.4,.82,-38.5);await g.click('box');ok((await g.get('line')).includes('ba núm'),'hộp thiếu núm số',await g.get('line'));
const meet=async()=>{await g.sim(4);if((await g.opts()).length){await g.p.evaluate(()=>document.querySelector('#dlg button').click());await g.sim(4)}await g.at(0,-35.6,0,-.15);await g.put(0,-36.9,0);await g.sim(.1)};
await meet();await g.click('talk');o=await g.opts();ok(o.length===4&&o.some(x=>x.includes('núm')),'hỏi được về núm số',o.join('|'));await g.shot('hoi_num');
ok(await g.p.evaluate(()=>{const s=document.querySelector('#sub').getBoundingClientRect(),d=document.querySelector('#dlg').getBoundingClientRect();return s.bottom<=d.top+1}),'phụ đề nằm trên ô chọn, không bị che');
ok(await g.p.evaluate(()=>{const d=document.querySelector('#dlg').getBoundingClientRect();return [...document.querySelectorAll('#moves button')].every(b=>{const r=b.getBoundingClientRect();return r.right<=d.left||r.left>=d.right||r.bottom<=d.top||r.top>=d.bottom})}),'nút nhảy cúi nằm không đè ô chọn');
await g.choose('núm số');await g.sim(3);o=await g.opts();ok(o.some(x=>x.includes('Cái hố')),'MC ra câu đố thứ nhất',o.join('|'));
await g.choose('Ngọn lửa');ok(await g.get('react')==='wrong','trả lời sai bị lắc đầu',String(await g.get('react')));ok(!(await inv()).have.includes('knob'),'sai thì chưa được núm');
await meet();await g.click('talk');await g.choose('núm số');await g.sim(3);await g.choose('Cái hố');await g.sim(2.5);o=await g.opts();ok(o.includes('Ba.')||o.some(x=>x.endsWith('Ba.')),'câu đố thứ hai về khung tranh',o.join('|'));await g.shot('cau_do');
await g.choose('Ba.');ok((await inv()).have.includes('knob'),'trả lời đúng cả hai thì được núm số');ok((await g.txt('#cardP')).includes('3 lần'),'núm khắc số thứ tư',await g.txt('#cardP'));await g.button('Cất vào túi');
if((await inv()).held!=='knob')await g.p.click('#inv >> text=Núm số');
await far();await g.aim(-.4,-37.4,-.4,.82,-38.5);await g.click('box');ok((await inv()).knobFitted,'gắn núm vào hộp');
await far();await g.aim(-.4,-37.4,-.4,.82,-38.5);await g.click('box');ok(await g.p.evaluate(()=>document.querySelectorAll('#lock > div').length)===4,'ổ khóa có bốn số');
await g.button('Mở');ok((await inv()).keyState===0,'mã sai không mở');
for(const[i,k]of[[2,7],[3,3],[4,2]])for(let j=0;j<k;j++)await g.p.click(`[aria-label="Số ${i} tăng"]`);
await g.shot('o_khoa');await g.button('Mở');ok((await inv()).keyState===1,'mã 1843 mở hộp');
await far();await g.aim(1.5,-41.7,1.5,1.1,-42.9);await g.click('door');ok(await g.st()==='ROOM','chìa còn trong túi thì chưa mở');
await g.p.click('#inv >> text=Chìa đồng');ok(await g.get('hand')==='key','chìa hiện trên tay');await far();await g.aim(1.5,-41.7,1.5,1.1,-42.9);await g.click('door');ok(await g.st()==='EXIT','cầm chìa thì mở cửa',await g.st());await g.run('END',false);
await g.ctx.close();

/* ── tương tác với MC ── */
g=await open(null,'#hoi2');await g.run('ROOM',false);
const face=async(dist=1.35,ry=0)=>{await g.sim(5);if((await g.opts()).length){await g.p.evaluate(()=>document.querySelector('#dlg button').click());await g.sim(4)}await g.p.evaluate(()=>__t.park(true));await g.at(0,-35.4,0,-.2);await g.put(0,-35.4-dist,ry);await g.sim(.05)};
await face();let ids=await g.get('prompts');ok(['talk','head','shoulder','hand'].every(i=>ids.includes(i))&&!ids.includes('back'),'lại gần thì có nút E ở đầu, vai, tay',ids.join(','));
ok(await g.p.evaluate(()=>{const r=[...document.querySelectorAll('#acts button')].map(e=>e.getBoundingClientRect());return r.every((a,i)=>r.every((c,j)=>i===j||a.right<=c.left||a.left>=c.right||a.bottom<=c.top||a.top>=c.bottom))&&r.every(a=>a.left>=0&&a.right<=innerWidth&&a.top>=0&&a.bottom<=innerHeight)}),'các nút không đè nhau, không tràn màn hình');
ok(await g.p.evaluate(()=>[...document.querySelectorAll('#acts kbd')].filter(k=>k.textContent==='E').length)===1,'chỉ một nút mang phím E');await g.shot('nut_tren_nguoi');
await g.click('head');ok(await g.get('react')==='head','xoa đầu có phản ứng',String(await g.get('react')));ok(await g.get('hand')==='Player_Touch_Head','tay người chơi đưa lên xoa đầu');await g.sim(.5);await g.shot('xoa_dau');
await face();await g.click('head');ok(await g.get('react')==='headAnnoyed','xoa đầu lần hai thì gạt ra',String(await g.get('react')));
await face();await g.click('shoulder');ok(await g.get('react')==='shoulder','vỗ vai',String(await g.get('react')));
await face();await g.click('hand');ok(await g.get('react')==='hand','nắm tay',String(await g.get('react')));await g.sim(.5);await g.shot('nam_tay');
await face(1.35,Math.PI);ids=await g.get('prompts');ok(ids.includes('back'),'đứng sau lưng thì chọc lưng được',ids.join(','));await g.click('back');ok(await g.get('react')==='back','chọc lưng giật nảy',String(await g.get('react')));
/* va chạm */
const walkInto=async(ry=0)=>{await g.sim(5);if((await g.opts()).length){await g.p.evaluate(()=>document.querySelector('#dlg button').click());await g.sim(5)}await g.put(0,-37,ry);await g.at(0,-35.4,0,-.2);await g.p.keyboard.down('KeyW');let kind=null,min=9;
  for(let i=0;i<14;i++){await g.sim(.1);min=Math.min(min,await g.gap());const r=await g.get('react');kind=kind||(['startled','annoyed','angry'].includes(r)?r:null)}await g.p.keyboard.up('KeyW');await g.sim(.3);return{kind,min}};
await g.sim(40);let r=await walkInto();ok(r.min>.8,'không đi xuyên qua MC',r.min.toFixed(2));ok(r.kind==='startled','va lần 1: giật mình',String(r.kind));await g.shot('va_cham');
r=await walkInto();ok(r.kind==='annoyed','va lần 2: khó chịu',String(r.kind));r=await walkInto();ok(r.kind==='angry','va lần 3: giận',String(r.kind));
await face();await g.click('talk');o=await g.opts();ok(o.length===2&&o[0].includes('Xin lỗi'),'đang giận chỉ còn xin lỗi hoặc kệ',o.join('|'));await g.choose('Xin lỗi');ok(await g.get('react')==='sorry','xin lỗi thì bỏ qua');
await g.sim(40);await walkInto(Math.PI);ok((await g.get('line')).match(/sau lưng|Ai đấy/),'va từ sau lưng có lời thoại riêng',await g.get('line'));
/* đưa đồ cho xem */
await far();await g.aim(.12,-37.4,.12,1.1,-38.75);await g.click('lamp');await face();ids=await g.get('prompts');ok(ids.includes('show'),'đang cầm đồ thì đưa cho xem được',ids.join(','));await g.click('show');ok((await g.get('line')).includes('dầu'),'MC nhận xét về đồ đang cầm',await g.get('line'));await g.sim(.7);await g.shot('dua_xem');
/* lách qua người chơi, không đứng khựng */
await g.p.evaluate(()=>__t.act2());await g.run('ROOM',false);await g.sim(1);
await g.put(0,-36,null);await g.at(-1.3,-36.9,0,0);const start=await g.him();let best=9;for(let i=0;i<20;i++){await g.sim(.5);const m=await g.him();best=Math.min(best,Math.hypot(m.x+3,m.z+38))}
ok(best<.6,'người chơi đứng chắn thì MC lách qua chứ không đứng khựng',`còn cách đích ${best.toFixed(2)} m`);
/* dáng đứng rảnh và chủ động hỏi */
const seen=new Set();await g.at(0,-35,0,0);for(let i=0;i<120;i++){await g.sim(1);for(const x of await g.get('acts'))if(x.startsWith('MC_Idle'))seen.add(x);if((await g.opts()).length){await g.p.evaluate(()=>document.querySelector('#dlg button').click());await g.sim(3)}}
ok(seen.size>=4,'MC có nhiều dáng đứng rảnh',[...seen].join(','));
await g.p.evaluate(()=>__t.act2());await g.run('ROOM',false);await g.at(0,-35.2,0,-.1);await g.put(2,-37,null);await g.p.evaluate(()=>__t.askNow());await g.sim(6);
o=await g.opts();ok(o.length>=2,'MC tự lại hỏi người chơi',o.join('|'));ok(await g.gap()<1.8,'MC bước tới gần rồi mới hỏi',String((await g.gap()).toFixed(2)));await g.shot('mc_hoi');
a=await g.me();await g.hold('KeyS',.3);ok((await g.me()).z>a.z,'đang bị hỏi vẫn đi được');await g.choose((await g.opts())[0]);ok(await g.get('react')==='answer','trả lời thì MC đáp lại',String(await g.get('react')));
/* phản ứng theo tư thế */
await face(1.8);await g.sim(8);await face(1.8);await g.key('KeyC');ok(await g.get('react')==='crouch','cúi gần MC thì MC nhìn theo',String(await g.get('react')));await g.shot('mc_nhin_cui');await g.key('KeyC');
await g.sim(8);await far();await g.aim(1.3,-39.5,1.6,.62,-39.6);await g.click('liebed');ok(await g.get('posture')==='bed','nằm lên giường được');await g.sim(6);
let m=await g.him();ok(m.x>1.7&&Math.abs(m.z+40.2)<.3,'MC lại ngồi cạnh giường',JSON.stringify(m));await g.shot('nam_giuong');ok(await g.p.evaluate(()=>{const c=__t.cam,v=__t.mc.position.clone();v.y=1.1;v.project(c);return v.z<1&&Math.abs(v.x)<1&&Math.abs(v.y)<1}),'nằm trên giường thì thấy MC ngồi cạnh');await g.key('KeyC');ok(await g.get('posture')==='stand','ngồi dậy được');
await g.p.click('#skip');ok(await g.st()==='END','Skip vào thẳng web chính');await g.ctx.close();

/* ── nội dung chỉnh từ admin ── */
const custom={lines:{wake:[{vi:'Câu chỉnh từ admin.',en:'x'}],lookAround:[{vi:'Phòng đã chỉnh.'}]},code:'2222',anims:{MC_Bump_Startle:{url:'/world/story-mc.glb',clip:'MC_Walk_Guide'},MC_Beckon_Call:{url:'/khong-co.glb'}}};
g=await open(custom);await g.run('APPROACH',false);ok(await g.get('line')==='Câu chỉnh từ admin.','lời thoại lấy từ admin',await g.get('line'));
await g.sim(.5);ok((await g.get('clips')).includes('MC_Bump_Startle'),'clip admin tải lên được gắn vào khe',String(await g.get('clips')));ok(!(await g.get('clips')).includes('MC_Beckon_Call'),'file hỏng thì khe đó dùng dáng tạm');
await g.p.evaluate(()=>__t.act2());await g.run('ROOM',false);await g.sim(1);await g.p.evaluate(()=>__t.park(true));await g.put(0,-37,0);await g.at(0,-35.4,0,-.2);await g.p.keyboard.down('KeyW');await g.sim(1);await g.p.keyboard.up('KeyW');ok((await g.get('acts')).includes('MC_Bump_Startle'),'va chạm phát đúng khe đã gắn clip');
await g.ctx.close();
const bad=errs.filter(e=>!/khong-co|404|Failed to load resource/.test(e));
ok(!bad.length,'không lỗi trang',bad.slice(0,4).join(' | '));
console.log(fails?`${fails} FAIL`:'ALL PASS');await b.close();process.exit(fails?1:0)})();
