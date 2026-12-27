// @ts-nocheck
// Chơi hết hai hồi trong trình duyệt giả lập, trên bản đã build.
// Dùng: pnpm build && pnpm preview --port 4399 &  rồi  node tests/story/e2e.cjs [d|m] [thư mục ảnh] [địa chỉ gốc]
const {chromium}=require('playwright'),fs=require('fs');
const [,, mode='d', shots, base='http://127.0.0.1:4399']=process.argv;
let fails=0;const ok=(c,n,info='')=>{console.log((c?'PASS ':'FAIL ')+n+(c?'':'  '+info));if(!c)fails++};
(async()=>{
const b=await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const ctx=await b.newContext(mode==='m'?{viewport:{width:390,height:760},hasTouch:true,isMobile:true}:{viewport:{width:1100,height:660}});
const p=await ctx.newPage(),errs=[];
p.on('pageerror',e=>errs.push(e.message));p.on('console',x=>{if(x.type()==='error'&&!x.text().includes('ERR_FAILED'))errs.push(x.text())});
await p.goto(base+'/world/?nav=0&debug');await p.waitForFunction(()=>window.__t&&__t.state!=='LOADING',null,{timeout:90000});
const st=()=>p.evaluate(()=>__t.state);
const sim=(s,a=false)=>p.evaluate(([s,a])=>__t.sim(s,a),[s,a]);
const run=async(u,a=true,max=90)=>{for(let i=0;i<max*2;i++){if(await st()===u)return true;await sim(.5,a)}ok(false,'đến trạng thái '+u,'đang ở '+await st());return false};
let n=0;const shot=async(name)=>{if(shots){fs.mkdirSync(shots,{recursive:true});await p.screenshot({path:`${shots}/${mode}_${String(++n).padStart(2,'0')}_${name}.png`})}};
const at=async(x,z,yaw,pitch)=>{await p.evaluate(a=>{__t.P.pos.set(a[0],0,a[1]);__t.P.yaw=a[2];__t.P.pitch=a[3]},[x,z,yaw,pitch]);await sim(.2)};
const E=async()=>{await p.keyboard.press('KeyE');await sim(.1)};
const bone=name=>p.evaluate(name=>{const o=__t.mc.getObjectByName(name),w=__t.mc.position.clone().setFromMatrixPosition(o.matrixWorld),v=w.clone().project(__t.cam);return{x:w.x,y:w.y,z:w.z,sx:v.x,sy:v.y,sz:v.z}},name);
const txt=s=>p.evaluate(s=>document.querySelector(s).textContent,s);
const shown=s=>p.evaluate(s=>{const e=document.querySelector(s);return !!e&&!e.hidden},s);
const me=()=>p.evaluate(()=>({x:__t.P.pos.x,z:__t.P.pos.z,yaw:__t.P.yaw}));
const him=()=>p.evaluate(()=>({x:__t.mc.position.x,z:__t.mc.position.z,ry:__t.mc.rotation.y}));
const gap=async()=>{const a=await me(),b=await him();return Math.hypot(a.x-b.x,a.z-b.z)};
const put=(x,z)=>p.evaluate(a=>__t.mc.position.set(a[0],0,a[1]),[x,z]);

// hồi 1: chờ người chơi
await run('TO_DOOR');await run('WAIT',false,30);ok(await st()==='WAIT','MC dừng chờ khi người chơi tụt lại');
await run('TO_DOOR',true,30);
let visit=0,still=0,last=null,seenAtArt=false;
for(let i=0;i<120&&await st()!=='DOOR';i++){await sim(.5,true);const m=await him();
  if(m.x>.8&&m.z>-22&&m.z<-19.5){visit++;if(last&&Math.hypot(m.x-last.x,m.z-last.z)<.05)still++;if(still===3){const h=await bone('Head');seenAtArt=h.sz<1&&Math.abs(h.sx)<.85;await shot('tranh')}}last=m}
ok(visit>0,'MC rẽ sang xem bức tranh giữa hành lang');ok(seenAtArt,'người chơi đứng yên thì vẫn thấy MC đang ngắm tranh');ok(still>=4,'MC đứng lại ngắm tranh rồi mới đi tiếp',String(still));
await run('DOOR',true,30);
// chữ debug không được nằm dưới hàng nút
ok(await p.evaluate(()=>{const a=document.querySelector('#dbg').getBoundingClientRect();return [...document.querySelectorAll('.top button')].every(x=>{const c=x.getBoundingClientRect();return a.right<=c.left||a.left>=c.right||a.bottom<=c.top||a.top>=c.bottom})}),'chữ debug không bị nút đè');
// đoạn hỏi sẵn sàng
await run('STILL',false);await at(0,-20,0,0);await sim(7);ok(await st()==='STILL','MC chưa hỏi khi người chơi còn ở xa',await st());
await at(0,-31.5,0,-.15);await run('ASK',false);await sim(1);await shot('ask');
let h=await bone('Head');ok(h.sz<1&&Math.abs(h.sx)<.85&&Math.abs(h.sy)<.95,'đầu MC nằm trong khung khi hỏi',JSON.stringify({sx:+h.sx.toFixed(2),sy:+h.sy.toFixed(2)}));
await p.click('text=Ý bạn là sao?');await sim(2);ok(await st()==='TALK','nhánh hỏi thêm');
h=await bone('Head');ok(Math.abs(h.sx)<.85,'đầu MC nằm trong khung khi giải thích','sx='+h.sx.toFixed(2));
await run('ASK2',false);ok(await p.evaluate(()=>document.querySelectorAll('#dlg button').length)===1,'cuối nhánh chỉ còn 1 lựa chọn');
const before=await me();await p.click('text=Tôi sẵn sàng');await sim(.3);
ok(await st()==='COME','MC bước tới trước khi kéo tay',await st());
await run('GRAB2',false);const g=await gap(),after=await me();
ok(g<1.05,'MC đứng sát rồi mới nắm tay',g.toFixed(2));ok(Math.hypot(after.x-before.x,after.z-before.z)<.05,'người chơi chưa bị kéo khi MC còn đang bước tới');
await sim(1);await shot('namtay');await run('ENTER',false);await sim(1.2);await shot('keo');
await run('ROOM',false);await shot('phong');
ok((await p.evaluate(()=>__t.P.pos.z))<-34.2,'được kéo vào tới trong phòng');
const hintBtn=p.getByRole('button',{name:'Gợi ý'});
ok(await hintBtn.count()===1,'có nút gợi ý để bấm trên điện thoại');
if(await hintBtn.count()){await hintBtn.click();ok((await txt('#sub')).includes('cạnh đèn'),'nút gợi ý hiện đúng gợi ý')}
// hồi 2
await put(3.2,-35);await at(.5,-37.2,0,-.5);
const box=await p.evaluate(()=>{const e=document.querySelector('#act');if(e.hidden)return null;const r=e.getBoundingClientRect();return{w:r.width,h:r.height,cx:r.x+r.width/2,cy:r.y+r.height/2,key:e.querySelector('kbd')?.textContent,W:innerWidth,H:innerHeight}});
ok(box&&box.key==='E'&&box.h<=36&&box.w<=220,'nút E nhỏ gọn',JSON.stringify(box));
ok(box&&Math.abs(box.cx-box.W/2)<box.W*.3&&box.cy<box.H*.66,'nút E nổi gần vật đang nhìn',JSON.stringify(box));await shot('nutE');
await at(.5,-37.2,Math.PI,-.3);ok(!await shown('#act'),'quay lưng lại vật thì nút E ẩn');
await put(3.2,-35);await at(.5,-37.2,0,-.5);await E();await p.waitForTimeout(600);
ok(await p.evaluate(()=>+getComputedStyle(document.querySelector('#sub')).opacity)<.05,'phụ đề ẩn khi đang đọc giấy');await shot('nhatky');
await p.click('text=Cất vào túi');
for(const a of[[-3.1,-37.2,.9,-.8],[1.2,-39.7,-1.2,-.5],[-1.8,-41.8,0,-.4]]){await put(3.2,-35);await at(...a);await E();await p.click('text=Cất vào túi')}
ok((await p.evaluate(()=>__t.inv.n))===4,'gom đủ 4 mảnh giấy');
await put(3.2,-35);await at(1.5,-41.6,0,-.05);await E();ok(await st()==='ROOM'&&(await txt('#sub')).includes('Cần chìa'),'cửa khóa khi chưa có chìa');
await put(3.2,-35);await at(-.4,-37.3,0,-.6);await E();
await p.getByRole('button',{name:'Mở',exact:true}).click();ok((await p.evaluate(()=>__t.inv.keyState))===0,'mã sai không mở');
for(const[i,k]of[[1,1],[2,8],[3,4]])for(let j=0;j<k;j++)await p.click(`[aria-label="Số ${i} tăng"]`);
await p.getByRole('button',{name:'Mở',exact:true}).click();await sim(.3);ok((await p.evaluate(()=>__t.inv.keyState))===1,'mã 184 mở hộp');
await put(3.2,-35);await at(1.5,-41.6,0,-.05);await E();ok(await st()==='ROOM','có chìa nhưng chưa cầm thì chưa mở');
await p.click('#inv >> text=Chìa đồng');await put(3.2,-35);await at(1.5,-41.6,0,-.05);await E();ok(await st()==='EXIT','cầm chìa thì mở cửa');
await run('END',false);ok((await txt('#cardT'))==='Portfolio chính','vào portfolio');
// va chạm và trò chuyện với MC trong phòng
await p.evaluate(()=>__t.act2());await run('ROOM',false);
const react=()=>p.evaluate(()=>__t.react);
const walkInto=async()=>{await sim(6);await put(0,-35.6);await at(0,-34.5,0,-.2);await p.keyboard.down('KeyW');let kind=null,min=9;
  for(let i=0;i<12;i++){await sim(.1);min=Math.min(min,await gap());kind=kind||await react()}await p.keyboard.up('KeyW');await sim(.3);return{kind,min}};
let r=await walkInto();ok(r.min>.8,'không đi xuyên qua MC, không chui sát vào đầu',r.min.toFixed(2));ok(r.kind==='startled','va lần 1: MC giật mình',String(r.kind));
ok((await txt('#sub')).includes('cẩn thận'),'va lần 1 có lời thoại');await sim(.5);await shot('va1');
r=await walkInto();ok(r.kind==='annoyed','va lần 2: MC khó chịu',String(r.kind));
r=await walkInto();ok(r.kind==='angry','va lần 3: MC giận',String(r.kind));await sim(1.5);await shot('gian');
let a=await me(),m=await him();const facing=()=>Math.abs(Math.atan2(Math.sin(Math.atan2(a.x-m.x,a.z-m.z)-m.ry),Math.cos(Math.atan2(a.x-m.x,a.z-m.z)-m.ry)));
ok(facing()>2,'MC giận thì quay lưng lại',facing().toFixed(2));
const talkTo=async()=>{await sim(7);await put(0,-35.6);await at(0,-34.5,0,-.15);await E()};
const opts=()=>p.evaluate(()=>[...document.querySelectorAll('#dlg:not([hidden]) button')].map(b=>b.textContent.replace(/^\d\. /,'')));
await talkTo();let o=await opts();ok(o.length===2&&o[0]==='Xin lỗi.','đang giận chỉ còn xin lỗi hoặc kệ',o.join('|'));
await p.click('text=Xin lỗi.');await sim(.3);ok(await react()==='sorry','xin lỗi thì MC bỏ qua',String(await react()));
await talkTo();o=await opts();ok(o.length===4,'hỏi MC có 4 lựa chọn',o.join('|'));
ok(await p.evaluate(()=>{const s=document.querySelector('#sub').getBoundingClientRect(),d=document.querySelector('#dlg').getBoundingClientRect();return s.bottom<=d.top}),'phụ đề không bị các nút chọn đè');await shot('hoi');
await p.click('text=Bạn là ai?');await sim(1);ok(await react()==='who'&&!await shown('#dlg'),'hỏi "Bạn là ai?" có động tác riêng',String(await react()));
await talkTo();await p.click('text=Gợi ý giúp tôi.');await sim(.5);ok(await react()==='hint'&&(await txt('#sub')).includes('cạnh đèn'),'MC đưa gợi ý',await txt('#sub'));
await talkTo();await p.click('text=Vỗ nhẹ vai');await sim(1.2);ok(await react()==='pat','vỗ vai có phản ứng riêng',String(await react()));
a=await me();m=await him();ok(facing()<.6,'vỗ vai thì MC quay lại',facing().toFixed(2));
await talkTo();await at(0,-31,0,0);await sim(.3);ok(!await shown('#dlg'),'đi ra xa thì hộp thoại đóng');
// MC ngồi giường
await p.evaluate(()=>__t.act2());await run('ROOM',false);await at(-3,-35.5,-.7,-.15);
let sat=false;for(let i=0;i<120;i++){await sim(1);const hp=await bone('Hips');if(hp.y<.75){await sim(1.5);sat=true;break}}
ok(sat,'MC có ngồi xuống');
if(sat){const hp=await bone('Hips');ok(hp.x>1.9&&hp.x<3.8&&hp.y>.55&&hp.y<.82,'hông MC nằm trên nệm khi ngồi',JSON.stringify({x:+hp.x.toFixed(2),y:+hp.y.toFixed(2)}));
  const cx=hp.x-2.1,cz=hp.z+.5;await at(cx,cz,Math.atan2(-(hp.x-cx),-(hp.z-cz)),-.38);await shot('ngoi');
  const h2=await bone('Head');ok(h2.sz<1&&Math.abs(h2.sx)<.8&&Math.abs(h2.sy)<.95,'ảnh ngồi giường có thấy MC',JSON.stringify({sx:+h2.sx.toFixed(2),sy:+h2.sy.toFixed(2)}))}
await p.click('#skip');ok(await st()==='END','Skip vào thẳng portfolio');
ok(!errs.length,'không lỗi trang',errs.slice(0,3).join(' | '));
console.log(fails?`${fails} FAIL`:'ALL PASS');await b.close();process.exit(fails?1:0)})();
