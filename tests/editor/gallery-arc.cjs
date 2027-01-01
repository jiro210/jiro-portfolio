// @ts-nocheck
// Gallery: nút đổi sang vòng cung (supabase giả lập). Dùng: pnpm build && pnpm preview --port 4399 &  rồi  node tests/editor/gallery-arc.cjs [thư mục ảnh]
const {chromium}=require('playwright'),fs=require('fs'),path=require('path'),os=require('os'),{execFileSync}=require('child_process');
const [,, shots, base='http://127.0.0.1:4399']=process.argv;
let fails=0;const ok=(c,n,i='')=>{console.log((c?'PASS ':'FAIL ')+n+(c?'':'  '+i));if(!c)fails++};
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'arc-'));
const pics=[...Array(9)].map((_,i)=>{const f=path.join(tmp,i+'.png');execFileSync('ffmpeg',['-v','error','-f','lavfi','-i',`gradients=s=${i%2?'900x600':'600x900'}:c0=0x${['c04060','2060c0','30a060','c09030','8040c0','30b0b0','b05020','607080','a0a040'][i]}:c1=0x101018:n=2`,'-frames:v','1',f]);return f});
const items=pics.map((_,i)=>({title:'Tranh '+(i+1)+(i===6?' với một cái tên rất dài để kiểm tra phần chữ vượt quá khung hiển thị của nút':''),image:`https://oxaahlpurfexwmpzepkz.supabase.co/storage/v1/object/public/media/g/${i}.png`,collections:['illustration']}));
(async()=>{const b=await chromium.launch();const errs=[];
for(const [name,viewport,extra] of [['desk',{width:1366,height:720},{}],['phone',{width:390,height:780},{isMobile:true,hasTouch:true}]]){
const c=await b.newContext({viewport,...extra});
await c.route('**/*.supabase.co/**',r=>{const u=r.request().url(),h={'access-control-allow-origin':'*','access-control-allow-headers':'*'};
 const m=u.match(/g\/(\d)\.png/);if(m)return r.fulfill({headers:h,contentType:'image/png',body:fs.readFileSync(pics[+m[1]])});
 return r.fulfill({headers:h,contentType:'application/json',body:JSON.stringify(/site_settings/.test(u)?[{key:'layout',value:{works:{items}}}]:[])})});
const widths=new Set();await c.route('**/_vercel/image**',r=>{const q=new URL(r.request().url()).searchParams;widths.add(q.get('w'));const m=q.get('url').match(/g\/(\d)\.png/);return r.fulfill({contentType:'image/png',body:fs.readFileSync(pics[+m[1]])})});
await c.addInitScript(q=>localStorage.setItem('jiro-quality',q),name==='phone'?'hd':'full');
const p=await c.newPage();p.on('pageerror',e=>errs.push(e.message));
await p.goto(base+'/gallery/');await p.waitForSelector('.gallery__item',{timeout:30000});await p.waitForSelector('.intro',{state:'detached',timeout:20000}).catch(()=>{});await p.waitForTimeout(1200);
const toggle=p.locator('[data-gallery-view]');ok(await toggle.isVisible()&&!(await p.locator('[data-gallery-arc]').count()),name+': mặc định là lưới, có nút đổi view');
await toggle.click();await p.waitForSelector('[data-gallery-arc]');await p.waitForTimeout(1500);
ok(await p.locator('.gallery[data-gallery]').isHidden()&&await p.locator('.gallery-arc__card').count()===9,name+': chuyển sang vòng cung');
const cap=()=>p.textContent('.gallery-arc__nav p');const next=p.locator('.gallery-arc__nav button').last();
for(let i=0;i<4;i++)await next.click();await p.waitForTimeout(1400);ok(/Tranh 5 · 5 \/ 9/.test(await cap()),name+': mũi tên chuyển ảnh',await cap());
if(shots){fs.mkdirSync(shots,{recursive:true});await p.screenshot({path:`${shots}/arc-${name}.png`})}
ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name+': không tràn ngang');
const front=p.locator('.gallery-arc__card.is-front');await front.click();ok(await p.waitForSelector('dialog.gallery-viewer[open]',{timeout:5000}).then(()=>true,()=>false),name+': bấm ảnh giữa thì zoom');
const anim=()=>p.evaluate(()=>document.querySelector('dialog.gallery-viewer img')?.getAnimations().length||0);
await p.waitForTimeout(700);
const view=()=>p.evaluate(()=>{const d=document.querySelector('dialog.gallery-viewer'),i=d.querySelector('img'),r=i.getBoundingClientRect(),s=d.querySelector('.gallery-viewer__stage'),c=d.querySelector('.gallery-viewer__controls p').getBoundingClientRect();return{src:i.src,fill:Math.max(r.width/s.clientWidth,r.height/s.clientHeight),b:[...d.querySelectorAll('button')].map(b=>{const q=b.getBoundingClientRect();return q.width+'x'+q.height}),mid:Math.abs(c.left+c.width/2-innerWidth/2)}});
const v=await view();ok(/supabase\.co/.test(v.src)&&!/_vercel/.test(v.src),name+': zoom dùng ảnh gốc',v.src);ok(v.fill>0.98,name+': ảnh chiếm hết khung xem',v.fill);ok(v.b.every(x=>x==='44x44')&&v.mid<3,name+': nút tròn 2 bên, tên ở giữa',JSON.stringify(v));
if(shots)await p.screenshot({path:`${shots}/view-${name}.png`});
await p.keyboard.press('ArrowRight');await p.waitForTimeout(900);await p.keyboard.press('Escape');ok(await anim()>0,name+': đóng có hiệu ứng thu nhỏ (cả sau khi chuyển ảnh)');await p.waitForSelector('dialog.gallery-viewer',{state:'detached',timeout:5000});await p.waitForTimeout(900);ok(/6 \/ 9/.test(await cap()),name+': đóng zoom thì vòng quay tới ảnh đang xem',await cap());
const s=await p.locator('.gallery-arc__stage').boundingBox();await p.mouse.move(s.x+s.width*.6,s.y+s.height*.4);await p.mouse.down();await p.mouse.move(s.x+s.width*.2,s.y+s.height*.4,{steps:8});await p.mouse.up();await p.waitForTimeout(1200);
ok(!/6 \/ 9/.test(await cap())&&!(await p.locator('dialog.gallery-viewer').count()),name+': kéo để xoay, không bị mở zoom',await cap());
await p.locator('.gallery-arc__stage').focus();for(let i=0;i<9;i++)await p.keyboard.press('ArrowLeft');for(let i=0;i<6;i++)await p.keyboard.press('ArrowRight');await p.waitForTimeout(1400);
const nav=await p.evaluate(()=>{const t=document.querySelector('.gallery-arc__title'),n=document.querySelector('.gallery-arc__nav');return{cut:t.scrollWidth>t.clientWidth,b:[...n.querySelectorAll('button')].map(b=>{const r=b.getBoundingClientRect();return[Math.round(r.width),Math.round(r.height),r.right<=innerWidth&&r.left>=0]}),h:Math.round(n.querySelector('p').getBoundingClientRect().height),count:n.querySelector('small').getBoundingClientRect().right<=innerWidth}});
ok(nav.cut&&nav.count&&nav.h<30&&nav.b.every(([w,h,v])=>w===44&&h===44&&v),name+': tên dài bị cắt "…", nút giữ nguyên',JSON.stringify(nav));
if(shots)await p.screenshot({path:`${shots}/arc-long-${name}.png`});
const want=name==='phone'?'720':'1080';ok(widths.size===1&&widths.has(want),name+': ảnh giới hạn '+want+'px',[...widths].join());
const url=p.url(),was=await cap();await p.locator('.gallery-arc__stage').focus();await p.keyboard.press('ArrowLeft');await p.waitForTimeout(500);ok(p.url()===url&&await cap()!==was,name+': phím ← xoay ảnh, không nhảy trang');
await p.reload();await p.waitForSelector('[data-gallery-arc]',{timeout:30000});ok(true,name+': nhớ chế độ đã chọn');await p.waitForSelector('.intro',{state:'detached',timeout:20000}).catch(()=>{});
await p.locator('[data-gallery-view]').click();await p.waitForTimeout(1500);await p.locator('.gallery__item').first().click();await p.waitForSelector('dialog.gallery-viewer[open]');await p.waitForTimeout(60);ok(await anim()>0,name+': lưới mở có hiệu ứng phóng to');await p.waitForTimeout(700);await p.keyboard.press('Escape');ok(await anim()>0,name+': lưới đóng có hiệu ứng thu nhỏ');await p.waitForSelector('dialog.gallery-viewer',{state:'detached'});
await p.locator('button[data-cosmic-motion]').evaluate(b=>b.click());await p.locator('.gallery__item').first().click();await p.waitForTimeout(60);ok(await anim()===0,name+': tắt Effect thì không có hiệu ứng');await p.keyboard.press('Escape');await p.waitForSelector('dialog.gallery-viewer',{state:'detached'});await p.locator('button[data-cosmic-motion]').evaluate(b=>b.click());
await p.locator('[data-gallery-view]').click();await p.waitForSelector('[data-gallery-arc]');await p.waitForTimeout(800);
await p.locator('[data-gallery-view]').click();ok(await p.locator('.gallery[data-gallery]').isVisible()&&!(await p.locator('[data-gallery-arc]').count()),name+': quay lại lưới được');
await c.close();}
ok(!errs.length,'không lỗi trang',errs.join('|'));console.log(fails?fails+' FAIL':'ALL PASS');await b.close()})();
