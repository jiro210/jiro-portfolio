// @ts-nocheck
// Trang /models trên bản đã build: outliner (mesh + bone), xem weight, texture set ⇄ UV, nút cầu chế độ xem. Supabase giả lập.
// Dùng: pnpm build && pnpm preview --port 4399 &  rồi  node tests/editor/models-page.cjs [thư mục ảnh] [địa chỉ gốc]
const {chromium}=require('playwright'),fs=require('fs'),path=require('path'),os=require('os'),{execFileSync}=require('child_process');
const [,, shots, base='http://127.0.0.1:4399']=process.argv;
let fails=0;const ok=(c,n,info='')=>{console.log((c?'PASS ':'FAIL ')+n+(c?'':'  '+info));if(!c)fails++};
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'vm-')),GLB=path.join(tmp,'rig.glb'),RED=path.join(tmp,'red.png');
execFileSync('node',[path.join(__dirname,'make-fixture.mjs'),GLB,'rigged']);
execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=c=0x808080:s=64x64','-frames:v','1',RED]);
const WAVE=path.join(tmp,'wave.glb');execFileSync('node',[path.join(__dirname,'make-fixture.mjs'),WAVE,'anim']);
const url='https://x.supabase.co/storage/v1/object/public/media/models/';
const MODEL={id:'m1',title:'Nhân vật thử',note:'',url:url+'rig.glb',thumb:'/favicon.svg',tris:4,textures:2,bones:4,materials:['skin','hair'],maps:{skin:{diffuse:url+'a.png'},hair:{diffuse:url+'b.png',roughness:url+'c.png'}},createdAt:'2026-12-30',anims:[{id:'a1',name:'Vẫy tay',url:url+'wave.glb',index:0}]};
(async()=>{
const b=await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const errs=[];
const json=(r,body)=>r.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'},body:JSON.stringify(body)});
async function open(viewport,extra={}){
  const ctx=await b.newContext({viewport,...extra});
  await ctx.route('**/*.supabase.co/**',r=>{const u=r.request().url();
    if(u.includes('/rest/v1/site_settings'))return json(r,/key=eq\.models/.test(u)?[{value:{items:[MODEL]}}]:[]);
    if(/wave\.glb/.test(u))return r.fulfill({status:200,headers:{'access-control-allow-origin':'*'},contentType:'model/gltf-binary',body:fs.readFileSync(WAVE)});
    if(/\.glb/.test(u))return r.fulfill({status:200,headers:{'access-control-allow-origin':'*'},contentType:'model/gltf-binary',body:fs.readFileSync(GLB)});
    if(/\.png/.test(u))return r.fulfill({status:200,headers:{'access-control-allow-origin':'*'},contentType:'image/png',body:fs.readFileSync(RED)});
    return json(r,[])});
  const p=await ctx.newPage();
  p.on('pageerror',e=>errs.push(e.message));p.on('console',x=>{if(x.type()==='error')errs.push(x.text())});
  await p.goto(base+'/models/?m=m1');await p.waitForSelector('[data-vm-loading]',{state:'hidden',timeout:90000});await p.waitForTimeout(600);
  return{ctx,p};
}
let{ctx,p}=await open({width:1280,height:780});
const shot=async name=>{if(shots){fs.mkdirSync(shots,{recursive:true});await p.screenshot({path:`${shots}/${name}.png`})}};
/** số điểm ảnh đỏ / xanh dương đậm trong khung 3D */
const colours=async()=>{await p.waitForTimeout(500);const png=(await p.locator('[data-vm-host]').screenshot()).toString('base64');return p.evaluate(async src=>{const i=new Image();i.src='data:image/png;base64,'+src;await i.decode();const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const g=c.getContext('2d');g.drawImage(i,0,0);const d=g.getImageData(0,0,c.width,c.height).data;let red=0,blue=0;for(let k=0;k<d.length;k+=4){if(d[k]>110&&d[k+1]<d[k]*.4&&d[k+2]<d[k]*.4)red++;if(d[k+2]>110&&d[k]<d[k+2]*.4&&d[k+1]<d[k+2]*.6)blue++}return{red,blue}},png)};
const rows=()=>p.$$eval('[data-vm-tree] li',l=>l.map(x=>x.querySelector('.vm-bname').textContent));
const isOpen=()=>p.evaluate(()=>document.querySelector('[data-vm-bones]').classList.contains('is-open'));
await shot('vm-start');
/* danh sách animation */
await p.locator('[data-vm-anim]').waitFor({timeout:30000});
const view=async()=>{await p.waitForTimeout(500);return(await p.locator('[data-vm-host]').screenshot()).toString('base64')};
const still=await view();
await p.click('[data-vm-anim-open]');ok(await p.locator('[data-vm-clip]').count()===1&&(await p.textContent('[data-vm-clip="a1"]')).includes('Vẫy tay'),'danh sách animation có clip tải riêng');
await p.click('[data-vm-clip="a1"]');ok(await p.getAttribute('[data-vm-anim-play]','aria-pressed')==='true','chọn trong danh sách là chạy');
ok(await view()!==still,'model chuyển động theo animation');await shot('vm-anim');
await p.click('[data-vm-anim-stop]');await p.click('[data-vm-anim-open]');ok(await view()===still,'dừng thì về tư thế gốc');
/* nút cầu */
ok(await p.locator('.vm-shade [data-mode]').count()===6,'góc phải có 6 nút cầu chế độ xem');
const box=await p.locator('.vm-shade').boundingBox(),stage=await p.locator('[data-vm-stage]').boundingBox();
ok(box.x+box.width>stage.x+stage.width-30&&box.y<stage.y+40,'nằm ở góc trên bên phải',JSON.stringify(box));
await p.click('.vm-shade [data-mode="wire"]');ok(await p.getAttribute('[data-mode="wire"]','aria-pressed')==='true'&&/Wireframe|Lưới/.test(await p.textContent('[data-vm-modes-label]')),'bấm là chuyển ngay');
await p.click('.vm-shade [data-mode="shaded"]');
/* menu shading */
await p.hover('[data-vm-modes] [data-mode="shaded"]');await p.locator('[data-vm-shaders] [data-shader]').first().waitFor();
ok(await p.locator('[data-vm-stage] [data-vm-shaders] [data-shader]').count()===4,'rê vào Lit xổ 4 bóng');await shot('vm-shaders');
await p.click('[data-vm-stage] [data-shader="lumen"]');ok(await p.inputValue('[data-vm-fx-preset]')==='lumen'&&(await p.textContent('[data-vm-modes-label]'))==='Lumen','chọn Lumen');
await p.hover('[data-vm-modes] [data-mode="shaded"]');await p.click('[data-vm-stage] [data-shader="pathtrace"]');
await p.locator('[data-vm-rt]').waitFor({timeout:60000}).catch(()=>{});ok(await p.inputValue('[data-vm-fx-preset]')==='pathtrace','chọn Ray Tracing');
await p.hover('[data-vm-modes] [data-mode="shaded"]');await p.click('[data-vm-stage] [data-shader="off"]');
ok(await p.locator('[data-vm-rt]').isHidden()&&await p.locator('[data-vm-shaders]').isHidden(),'về Lit, menu tự đóng sau khi chọn');await p.mouse.move(600,400);
/* bảng Render cũ đã gộp vào menu này */
ok(await p.locator('[data-tool="fx"]').count()===0,'không còn nút Render riêng ở cột dưới');
await p.hover('[data-vm-modes] [data-mode="shaded"]');await p.click('[data-vm-stage] [data-shader="cycles"]');
ok(await p.locator('[data-vm-samples]').isVisible(),'chọn Cycles thì menu ở lại và có ô số sample');
await p.fill('[data-vm-samples]','64');await p.press('[data-vm-samples]','Enter');
await p.waitForFunction(()=>/\/64|✓|not available/.test(document.querySelector('[data-vm-rt]').textContent),null,{timeout:60000});ok(true,'Cycles dùng số sample đã nhập');
await p.click('.vm-shaders__more summary');await p.mouse.move(200,600,{steps:5});await p.waitForTimeout(600);
ok(await p.locator('[data-vm-fx-exposure]').isVisible(),'mở Tuỳ chỉnh thì menu không tự đóng');await shot('vm-shaders-settings');
await p.click('[data-vm-stage] [data-shader="off"]');
/* outliner: bấm mới mở, bấm lại mới đóng */
ok(!(await isOpen()),'outliner đóng sẵn');
await p.hover('[data-vm-bones-tab]');await p.waitForTimeout(400);ok(!(await isOpen()),'rê chuột không tự mở');
await p.click('[data-vm-bones-tab]');await p.waitForTimeout(500);ok(await isOpen(),'bấm thì xổ ra');
await p.mouse.move(700,400,{steps:8});await p.waitForTimeout(700);ok(await isOpen(),'đưa chuột ra vẫn mở');
ok(await p.locator('[data-tool="rig"]').count()===0,'không còn nút xem xương riêng');
const overlap=()=>p.evaluate(()=>{const o=document.querySelector('[data-vm-bones]').getBoundingClientRect();return[...document.querySelectorAll('.vm-tools button,.vm-modes button,[data-vm-bones-tab],[data-vm-weight-mode]')].filter(b=>{const r=b.getBoundingClientRect();return r.width&&r.left<o.right&&r.right>o.left&&r.top<o.bottom&&r.bottom>o.top}).length});
ok(await overlap()===0,'danh sách không che nút nào');
ok(await p.evaluate(()=>[...document.querySelectorAll('[data-vm-tree] li')].every(li=>li.firstElementChild.classList.contains('vm-eye'))),'mọi dòng có mắt ở bên trái');
let list=await rows();ok(JSON.stringify(list)===JSON.stringify(['Armature','Body','Hair','Hips','Spine','Leg_L']),'cây: Armature, mesh, rồi bone gốc và con trực tiếp',JSON.stringify(list));
await p.locator('[data-vm-tree] li[data-bone="Spine"] .vm-caret').click();
list=await rows();ok(list.indexOf('Head')===list.indexOf('Spine')+1,'mở nhánh thì thấy bone con',JSON.stringify(list));
const depth=n=>p.evaluate(n=>+document.querySelector(`[data-vm-tree] li[data-bone="${n}"]`).style.getPropertyValue('--d'),n);
ok(await depth('Hips')<await depth('Spine')&&await depth('Spine')<await depth('Head'),'thụt vào theo cấp cha con');
ok(await p.locator('[data-vm-rig-collect]').count()===0&&!(await p.textContent('[data-vm-tree]')).includes('Spine L'),'không còn collection');
/* ẩn / hiện mesh */
await p.locator('[data-vm-tree] li[data-part] .vm-eye').nth(1).click();
ok(await p.locator('[data-vm-tree] li[data-part="1"].is-dim').count()===1,'tắt được mesh trong outliner');
await p.locator('[data-vm-tree] li[data-part="1"] .vm-eye').click();
/* weight mode */
const before=await colours();
await p.locator('[data-vm-tree] li[data-bone="Head"] .vm-bname').click();await p.waitForTimeout(300);
ok(await p.locator('[data-vm-weight]').isHidden(),'chưa bật Weight Mode thì chọn bone không tô weight');
await p.click('[data-vm-weight-mode]');
await p.waitForSelector('[data-vm-weight]:not([hidden])',{timeout:30000});
const head=await colours();
ok((await p.textContent('[data-vm-weight-name]'))==='Head'&&/2 (vertices|đỉnh)/.test(await p.textContent('[data-vm-weight-count]')),'bật Weight Mode thì hiện weight của bone đang chọn',await p.textContent('[data-vm-weight-count]'));
ok(head.red>before.red+500&&head.blue>before.blue+500,'mesh tô đỏ chỗ bone kéo, xanh chỗ không',JSON.stringify({before,head}));
await shot('vm-weight-head');
await p.locator('[data-vm-weight-opacity]').fill('0.2');const faint=await colours();
ok(faint.red<head.red/2,'hạ độ đậm thì màu weight mờ đi',JSON.stringify({head,faint}));
await p.locator('[data-vm-weight-opacity]').fill('1');
await p.locator('[data-vm-tree] li[data-bone="Leg_L"] .vm-bname').click();await p.waitForTimeout(300);
const leg=await colours();ok((await p.textContent('[data-vm-weight-name]'))==='Leg_L'&&leg.red<head.red/3&&leg.blue>head.blue,'đổi bone thì weight đổi theo',JSON.stringify(leg));
{const hb=await p.locator('[data-vm-host]').boundingBox(),was=await p.textContent('[data-vm-set-name]');for(const fx of[.62,.66,.7]){await p.mouse.click(hb.x+hb.width*fx,hb.y+hb.height*.3);await p.waitForTimeout(200)}
ok(await p.textContent('[data-vm-set-name]')===was,'đang Weight Mode thì bấm model không chọn mesh')}
/* bấm vào thân bone (không phải khớp) cũng chọn được */
await p.locator('[data-vm-tree] li[data-bone="Head"] .vm-bname').click();await p.waitForTimeout(300);
await p.click('[data-vm-weight-off]');const off=await colours();ok(off.blue<head.blue/5,'tắt xem weight thì về như cũ',JSON.stringify(off));
await shot('vm-outliner');
/* texture set ⇄ UV */
await p.mouse.move(800,500,{steps:5});await p.waitForTimeout(600);
ok(await p.locator('[data-vm-textures] .vm-texset').count()===0,'không còn liệt kê hết các set');
const setName=()=>p.textContent('[data-vm-set-name]'),uvN=()=>p.getAttribute('[data-vm-uv-canvas]','data-meshes'),cards=()=>p.locator('[data-vm-textures] .vm-tex').count();
ok(await setName()==='skin'&&await cards()===1,'mở set đầu tiên',`${await setName()} ${await cards()}`);
await p.hover('[data-vm-set] button');await p.waitForTimeout(450);ok(await p.locator('[data-set]').first().isVisible(),'rê chuột thì danh sách set xổ ra');
await p.click('[data-set="hair"]');await p.waitForTimeout(400);
ok(await setName()==='hair'&&await cards()===2&&await uvN()==='1','chọn set thì map và UV đổi theo',`${await setName()} ${await cards()} ${await uvN()}`);
ok((await p.$eval('[data-vm-uv-mesh]',s=>[...s.options].map(o=>o.textContent))).includes('Hair'),'danh sách UV chỉ có mesh của set đang mở');
await p.locator('[data-vm-tree] li[data-part="0"] .vm-bname').click();await p.waitForTimeout(300);
ok(await setName()==='skin'&&await cards()===1&&await p.inputValue('[data-vm-uv-mesh]')==='0','chọn mesh ở outliner thì set và UV nhảy theo',await setName());
await p.mouse.move(800,500,{steps:5});await p.waitForTimeout(600);
await shot('vm-set');
/* bấm lên model cũng chọn mesh */
await p.click('[data-vm-bones-tab]');await p.waitForTimeout(400);ok(!(await isOpen()),'bấm lại thì đóng');
const h=await p.locator('[data-vm-host]').boundingBox();let hit=false;
for(const fx of[.62,.58,.66,.7,.54]){await p.mouse.click(h.x+h.width*fx,h.y+h.height*.5);await p.waitForTimeout(200);if(await setName()==='hair'){hit=true;break}}
ok(hit,'bấm lên model thì set đổi theo phần đó',await setName());
await p.click('[data-vm-uv-open]');ok(await p.waitForSelector('.uvv',{timeout:20000}).then(()=>true,()=>false),'UV toàn màn hình mở được');await p.click('.uvv [data-z="x"]');
/* đóng outliner thì xương tắt, mở lại thì có */
ok(await p.locator('[data-vm-rig]').isHidden(),'đóng outliner thì bộ xương tắt');
await p.click('[data-vm-bones-tab]');await p.waitForSelector('[data-vm-rig]:not([hidden])');ok(true,'mở lại thì bộ xương bật');await shot('vm-rig');
await p.click('.vm-top [data-vm-close]');await ctx.close();
/* điện thoại */
({ctx,p}=await open({width:390,height:780},{isMobile:true,hasTouch:true}));
await p.tap('[data-vm-bones-tab]');await p.waitForTimeout(400);ok(await isOpen(),'điện thoại: chạm để mở outliner');await shot('vm-phone-outliner');
await p.locator('[data-vm-tree] li[data-bone="Spine"] .vm-caret').tap();ok(await isOpen(),'thao tác trong danh sách không làm đóng');
await p.tap('[data-vm-bones-tab]');await p.waitForTimeout(400);ok(!(await isOpen()),'chạm lần nữa thì đóng');
await shot('vm-phone');
ok(await p.evaluate(()=>{const s=document.querySelector('.vm-shade').getBoundingClientRect();const t=document.querySelector('[data-vm-bones-tab]').getBoundingClientRect();return s.left>t.right&&s.right<=innerWidth&&document.querySelector('.vm-panel').scrollWidth<=innerWidth}),'điện thoại: nút không đè nhau, không tràn ngang');
await ctx.close();
const bad=errs.filter(e=>!/403|404|Failed to load resource|Content Security Policy|Transition was aborted/.test(e));
ok(!bad.length,'không lỗi trang',bad.slice(0,4).join(' | '));
console.log(fails?`${fails} FAIL`:'ALL PASS');await b.close();process.exit(fails?1:0)})().catch(e=>{console.error(e);process.exit(2)});
