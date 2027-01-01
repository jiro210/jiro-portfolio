// @ts-nocheck
// Trình chỉnh web trên bản đã build: các tab, khung 3D của Models, tab Story, ẩn Story với khách. Máy chủ Supabase được giả lập hoàn toàn.
// Dùng: pnpm build && pnpm preview --port 4399 &  rồi  node tests/editor/editor-tabs.cjs [thư mục ảnh] [địa chỉ gốc]
const {chromium}=require('playwright'),fs=require('fs'),path=require('path'),os=require('os'),{execFileSync}=require('child_process');
const [,, shots, base='http://127.0.0.1:4399']=process.argv;
let fails=0;const ok=(c,n,info='')=>{console.log((c?'PASS ':'FAIL ')+n+(c?'':'  '+info));if(!c)fails++};
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'ed-')),GLB=path.join(tmp,'two.glb'),RED=path.join(tmp,'red.png'),CLIP=path.join(tmp,'load.webm');
execFileSync('node',[path.join(__dirname,'make-fixture.mjs'),GLB]);
const WAVE=path.join(tmp,'wave.glb');execFileSync('node',[path.join(__dirname,'make-fixture.mjs'),WAVE,'anim']);
execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=c=red:s=64x64','-frames:v','1',RED]);
const HALF=path.join(tmp,'half.png');execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=c=red:s=64x64,format=rgba,colorchannelmixer=aa=0.5','-frames:v','1',HALF]);
execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=c=0x203040:s=320x180:d=1:r=24','-c:v','libvpx',CLIP]);
const MODEL={id:'m1',title:'Nhân vật thử',note:'',url:'https://x.supabase.co/storage/v1/object/public/media/models/two.glb',thumb:'/favicon.svg',tris:4,textures:0,bones:0,materials:['skin','hair'],createdAt:'2026-12-29'};
(async()=>{
const b=await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const errs=[],db={models:{items:[MODEL]}},posts=[];const uploads=[],deleted=[];let listing={};let slowUpload=0,glbDelay=0,slowModel=0;
const json=(r,body,status=200)=>r.fulfill({status,contentType:'application/json',headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'},body:JSON.stringify(body)});
const file=(r,p,type)=>r.fulfill({status:200,headers:{'access-control-allow-origin':'*'},contentType:type,body:fs.readFileSync(p)});
async function supabase(r){
  const q=r.request(),u=q.url(),m=q.method();
  if(m==='OPTIONS')return json(r,{});
  if(u.includes('/rest/v1/admins'))return json(r,[{user_id:'1'}]);
  if(u.includes('/rest/v1/site_settings')){
    if(m==='POST'){const body=q.postDataJSON();posts.push(body);db[body.key]=body.value;return json(r,[body])}
    const key=(u.match(/key=eq\.(\w+)/)||[])[1];
    if(key)return json(r,db[key]?[{value:db[key]}]:[]);
    return json(r,Object.entries(db).map(([key,value])=>({key,value})));
  }
  if(u.includes('/storage/v1/object/public/')&&/big-thumb\.png/.test(u))return file(r,path.join(tmp,'big-alpha.png'),'image/png');
  if(u.includes('/storage/v1/object/public/')&&/big.*\.png/.test(u))return file(r,BIG,'image/png');
  if(u.includes('/storage/v1/object/public/')){
    if(/wave\.glb/.test(u))return file(r,WAVE,'model/gltf-binary');
    if(/\.glb/.test(u)&&slowModel)await new Promise(x=>setTimeout(x,slowModel));
    if(/\.glb/.test(u))return file(r,GLB,'model/gltf-binary');
    if(/\.webm/.test(u))return file(r,CLIP,'video/webm');
    return file(r,/half\.png/.test(u)?HALF:RED,'image/png');
  }
  if(u.includes('/storage/v1/object/list/media'))return json(r,listing[q.postDataJSON().prefix]??[]);
  if(u.includes('/storage/v1/object/media')&&m==='DELETE'){const x=q.postDataJSON().prefixes;deleted.push(...x);return json(r,x.map(name=>({name})))}
  if(u.includes('/storage/v1/object/')&&m==='POST')uploads.push({url:u,type:q.headers()['content-type'],size:q.postDataBuffer()?.length??0});
  if(u.includes('/storage/v1/object/')&&!u.includes('/public/')){if(slowUpload)await new Promise(x=>setTimeout(x,slowUpload));return json(r,{Key:'ok'})}
  return json(r,[]);
}
async function context(viewport,admin=true,userAgent){
  const ctx=await b.newContext({viewport,userAgent});
  await ctx.route('**/*.supabase.co/**',supabase);
  await ctx.route('**/world/story-mc.glb',async r=>{if(glbDelay)await new Promise(x=>setTimeout(x,glbDelay));await r.continue()});
  if(admin)await ctx.addInitScript(()=>localStorage.setItem('jiro-admin-session',JSON.stringify({access_token:'t',refresh_token:'t',expires_at:4e9,user:{email:'test@example.invalid'}})));
  const p=await ctx.newPage();
  p.on('pageerror',e=>errs.push(e.message));p.on('console',x=>{if(x.type()==='error')errs.push(x.text())});
  p.on('dialog',d=>d.accept());
  return{ctx,p};
}
let{ctx,p}=await context({width:1280,height:780});
const shot=async name=>{if(shots){fs.mkdirSync(shots,{recursive:true});await p.screenshot({path:`${shots}/${name}.png`})}};
const side=()=>p.textContent('.ed-side');
const goto=async id=>{await p.click(`.ed-tab[data-tab="${id}"]`);await p.waitForSelector(`.ed-side[data-tab="${id}"]`,{timeout:60000})};

/* ── các tab ── */
await p.goto(base+'/?edit=1');await p.waitForSelector('.ed-side[data-tab="home"]',{timeout:60000});
ok(await p.locator('.ed-tab').count()===8&&await p.getAttribute('.ed-tab[data-tab="home"]','aria-selected')==='true','thanh trên có 8 tab, đang ở Home');
ok(!(await p.locator('a.ed-chip[href="/admin/story"]').count()),'không còn nút Story mở trang riêng');
let text=await side();ok(/Ready to publish/.test(text)&&/Toàn trang|Whole site/.test(text)&&!/Lời thoại|Thư viện model|Nhạc nền toàn|Site background/.test(text),'tab Home chỉ có đồ của trang chủ',text.slice(0,200));
await shot('tab-home');
await goto('works');ok(new URL(p.url()).pathname==='/'&&/tab=works/.test(p.url()),'Works cùng trang thì đổi tại chỗ',p.url());
ok(!/Toàn trang|Whole site|Ready to publish/.test(await side()),'tab Works không lẫn đồ của Home');await shot('tab-works');
await goto('music');ok(await p.locator('.ed-side audio').count()===1&&!/Toàn trang|Whole site/.test(await side()),'tab Nhạc chỉ có phần nhạc');
for(const[id,route]of[['gallery','/gallery'],['about','/hire'],['contact','/contact']]){
  await goto(id);ok((new URL(p.url()).pathname.replace(/\/$/,'')||'/')===route&&await p.getAttribute(`.ed-tab[data-tab="${id}"]`,'aria-selected')==='true',`tab ${id} mở đúng trang`,p.url());await shot('tab-'+id);
  if(id==='about'){
    ok(/CV file/.test(await side())&&/Portfolio file/.test(await side()),'About có chỗ tải CV và Portfolio');
    await p.locator('.ed-side .ed-btn',{hasText:/Skills and tools|Kỹ năng và công cụ/}).click();
    ok(await p.locator('.ed-back').count()===1,'mở mục con thì có nút quay lại');await p.click('.ed-back');
    ok(await p.locator('.ed-back').count()===0&&/CV file/.test(await side()),'quay lại danh sách của tab');
  }
}

/* ── Models: khung 3D realtime ── */
await goto('models');ok(new URL(p.url()).pathname.startsWith('/models'),'tab Models mở trang models');
await p.waitForSelector('.ed-studio__part',{timeout:90000});
ok(await p.locator('.ed-studio__part').count()===2,'danh sách có đủ 2 phần');
const meshes=()=>p.getAttribute('[data-studio-uv]','data-meshes');
ok(await meshes()==='2','UV hiện cả 2 phần');
const uvInk=()=>p.evaluate(()=>{const c=document.querySelector('[data-studio-uv]');const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;const seen=new Set();for(let i=0;i<d.length;i+=16)seen.add(d[i]+','+d[i+1]+','+d[i+2]);return seen.size});
ok(await uvInk()>1,'bản vẽ UV không trống');
const reds=async()=>{await p.waitForTimeout(600);const png=(await p.locator('.ed-studio__host').screenshot()).toString('base64');return p.evaluate(async src=>{const i=new Image();i.src='data:image/png;base64,'+src;await i.decode();const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const g=c.getContext('2d');g.drawImage(i,0,0);const d=g.getImageData(0,0,c.width,c.height).data;let n=0;for(let k=0;k<d.length;k+=4)if(d[k]>80&&d[k+1]<d[k]*.45&&d[k+2]<d[k]*.45)n++;return n},png)};
const before=await reds();
await p.click('.ed-mat[data-mat="skin"] > summary');await p.waitForSelector('.ed-studio__part.is-on');
ok((await p.textContent('.ed-studio__part.is-on')).includes('skin'),'mở material nào thì phần dùng nó được tô sáng');
ok(await meshes()==='1','UV chuyển sang phần đang chọn');
await p.click('.ed-studio__part.is-on .ed-studio__name');
slowUpload=5000;posts.length=0;
await p.locator('.ed-mat[data-mat="skin"] input[data-slot="diffuse"]').setInputFiles(RED);
await p.waitForFunction(()=>document.querySelector('.ed-studio__host').dataset.textures==='1',null,{timeout:20000});
const during=await reds();ok(!posts.length&&during>before+2000,'model đổi màu ngay, trước khi tải lên xong',`${before} -> ${during}`);await shot('models-texture');
await p.waitForFunction(()=>document.querySelector('.ed-mat[data-mat="skin"] .ed-slot img[src^="https"]'),null,{timeout:30000});slowUpload=0;
ok(posts.at(-1)?.key==='models'&&/\/media\/models\/.*red\.png$/.test(posts.at(-1).value.items[0].maps.skin.diffuse),'texture được lưu bằng link đã tải lên',JSON.stringify(posts.at(-1)?.value.items[0].maps));
ok(await p.getAttribute('.ed-mat[data-mat="skin"]','open')!==null,'material đang mở vẫn mở sau khi lưu');
ok(await reds()>before+2000,'sau khi lưu model vẫn giữ texture mới');
/* tắt / mở phần */
await p.locator('.ed-studio__part',{hasText:'skin'}).locator('[data-part-eye]').click();
ok(await p.locator('.ed-studio__part.is-off').count()===1&&await reds()<during/3,'tắt phần thì biến khỏi khung 3D');
await p.click('.ed-studio__side header .ed-mini');ok(await p.locator('.ed-studio__part.is-off').count()===0,'hiện lại tất cả');
await p.locator('.ed-studio__part',{hasText:'hair'}).locator('[data-part-solo]').click();ok((await p.textContent('.ed-studio__part.is-off')).includes('skin'),'"Chỉ" tắt các phần còn lại');
await p.click('.ed-studio__side header .ed-mini');
/* gỡ texture thì về như cũ */
await p.locator('.ed-mat[data-mat="skin"] .ed-slot button[title="Remove"], .ed-mat[data-mat="skin"] .ed-slot button[title="Gỡ"]').first().click();
await p.waitForFunction(()=>document.querySelector('.ed-studio__host').dataset.textures==='0',null,{timeout:20000});ok(await reds()<before+200,'gỡ texture thì model về màu gốc');
/* Color Ramp của Diffuse + Alpha: ảnh alpha 0.5, ngưỡng cắt 0.4 */
{const ramp=sel=>p.locator('.ed-mat[data-mat="skin"] '+sel);
const rampSaved=()=>db.models.items[0].maps.skin?.ramp;
const waitReds=async(test)=>{let n=0;for(let i=0;i<20;i++){n=await reds();if(test(n))break}return n};
await ramp('input[data-slot="diffuseAlpha"]').setInputFiles(HALF);await ramp('[data-ramp]').waitFor({timeout:30000});
let n=await waitReds(n=>n>before+2000);ok(n>before+2000,'ảnh alpha hiện ra khi chưa chỉnh ramp',String(n));
await ramp('[data-ramp-stop]').nth(1).click();await ramp('[data-ramp-value]').fill('0.3');
n=await waitReds(n=>n<before+200);ok(n<before+200,'hạ mốc trắng thì phần alpha bị cắt',String(n));
await p.waitForTimeout(800);ok(rampSaved()?.stops.at(-1).value===0.3,'ramp được lưu',JSON.stringify(rampSaved()));
await shot('models-ramp');
const bar=await ramp('[data-ramp-bar]').boundingBox();await p.mouse.click(bar.x+bar.width*.25,bar.y+bar.height/2);await p.waitForTimeout(800);
ok(await ramp('[data-ramp-stop]').count()===3&&rampSaved().stops.length===3,'bấm vào thanh là thêm mốc',JSON.stringify(rampSaved()));
const h=await ramp('[data-ramp-stop]').nth(1).boundingBox();await p.mouse.move(h.x+h.width/2,h.y+h.height/2);await p.mouse.down();await p.mouse.move(bar.x+bar.width*.6,h.y+h.height/2,{steps:6});await p.mouse.up();await p.waitForTimeout(800);
ok(Math.abs(rampSaved().stops[1].pos-.6)<.05,'kéo được mốc',JSON.stringify(rampSaved()));
await ramp('[data-ramp-mode]').selectOption('constant');await p.waitForTimeout(800);ok(rampSaved().mode==='constant','đổi Linear / Constant');
await ramp('[data-ramp-delete]').click();await p.waitForTimeout(800);ok(rampSaved().stops.length===2,'xoá mốc');
await ramp('[data-ramp-reset]').click();n=await waitReds(n=>n>before+2000);ok(!rampSaved()&&n>before+2000,'đặt lại thì như ảnh gốc',String(n));
await ramp('.ed-slot button[title="Remove"]').click();await p.waitForFunction(()=>document.querySelector('.ed-studio__host').dataset.textures==='0',null,{timeout:20000});}
/* menu shading dưới nút Lit */
await p.hover('.ed-studio__bar [data-mode="shaded"]');await p.locator('[data-vm-shaders] [data-shader]').first().waitFor();
ok(await p.locator('.ed-studio [data-vm-shaders] [data-shader]').count()===4,'admin: rê vào Lit xổ 4 bóng');await p.waitForTimeout(400);await shot('models-shaders');
await p.click('.ed-studio [data-shader="cycles"]');await p.waitForFunction(()=>/Ray trac/.test(document.querySelector('.ed-studio__rt').textContent),null,{timeout:60000});
ok(/1024|not available/.test(await p.textContent('.ed-studio__rt')),'admin: Cycles chạy path tracing 1024 mẫu',await p.textContent('.ed-studio__rt'));
await p.fill('.ed-studio [data-vm-samples]','48');await p.press('.ed-studio [data-vm-samples]','Enter');
await p.waitForFunction(()=>/\/48|✓|not available/.test(document.querySelector('.ed-studio__rt').textContent),null,{timeout:60000});ok(true,'admin: nhập số sample cho Cycles');
await p.hover('.ed-studio__bar [data-mode="shaded"]');await p.click('.ed-studio [data-shader="off"]');ok(await p.textContent('.ed-studio__rt')==='','quay về Lit thì hết ray tracing');
/* chế độ xem và UV toàn màn hình */
for(const mode of['uv','wire','clay','normals','texture','shaded'])await p.click(`.ed-studio__bar [data-mode="${mode}"]`);
ok(await p.locator('.ed-studio__channel').isHidden(),'đổi chế độ xem được');
await p.locator('.ed-studio__side .ed-btn').click();ok(await p.locator('.uvv').isVisible(),'mở được UV toàn màn hình');await shot('models-uv');
await p.click('.uvv [data-z="x"]');ok(await p.locator('.uvv').count()===0,'đóng được UV toàn màn hình');
/* outliner + Weight Mode trong admin (trang /models bên dưới có bản riêng đang ẩn, nên tìm trong .ed-studio) */
const ed=sel=>p.locator('.ed-studio '+sel);
await ed('[data-vm-bones-tab]').click();await p.waitForTimeout(500);
ok(await ed('[data-vm-tree] li[data-part]').count()===2,'admin có outliner liệt kê mesh');
await ed('[data-vm-tree] li[data-part="0"] .vm-eye').click();ok(await p.locator('.ed-studio__part.is-off').count()===1,'ẩn ở outliner thì bảng phần cập nhật');
await ed('[data-vm-tree] li[data-part="0"] .vm-eye').click();await shot('models-outliner');await ed('[data-vm-bones-tab]').click();
ok(await ed('[data-vm-weight-mode]').isHidden(),'model không rig thì không có nút Weight Mode');
/* model có xương */
{const two=fs.readFileSync(GLB);execFileSync('node',[path.join(__dirname,'make-fixture.mjs'),GLB,'rigged']);
db.models={items:[{...MODEL,url:MODEL.url.replace('two','rig'),bones:4}]};
await goto('music');await p.reload();await p.waitForSelector('.ed-side',{timeout:60000});slowModel=4000;await goto('models');
await p.locator('.ed-studio__loading').waitFor({timeout:30000});ok(true,'admin: đang tải model thì có màn loading');await shot('models-loading');slowModel=0;
await p.waitForSelector('.ed-studio__part',{timeout:90000});await p.locator('.ed-studio__loading').waitFor({state:'hidden'});ok(true,'tải xong thì màn loading tắt');
await ed('[data-vm-weight-mode]').click();await ed('.vm-weight').waitFor();
await ed('[data-vm-bones-tab]').click();await ed('[data-vm-tree] li[data-bone="Hips"] .vm-bname').click();await p.waitForTimeout(600);
ok((await ed('[data-vm-weight-name]').textContent())==='Hips','admin: bật Weight Mode rồi chọn bone thì hiện weight');
ok(await ed('[data-vm-rig]').isVisible(),'admin: mở outliner thì có bộ xương');await shot('models-weight');
await p.setViewportSize({width:390,height:760});await p.waitForTimeout(800);await shot('models-weight-phone');await p.setViewportSize({width:1280,height:780});
/* animation rời */
await ed('[data-vm-weight-mode]').click();await ed('[data-vm-bones-tab]').click();
const drop=title=>p.locator('.ed-drop',{hasText:title}).locator('input[type=file]');
const saved=()=>db.models.items[0];
posts.length=0;await drop('Add animation').setInputFiles(WAVE);
await p.locator('.ed-animrow').waitFor({timeout:60000});
ok(saved().anims?.length===1&&saved().anims[0].name==='wave'&&/wave\.glb$/.test(saved().anims[0].url),'thêm animation: lưu vào model',JSON.stringify(saved().anims));
await ed('[data-vm-anim]').waitFor({timeout:30000});
const view=async()=>{await p.waitForTimeout(500);return(await p.locator('.ed-studio__host').screenshot()).toString('base64')};
const still=await view();await ed('[data-vm-anim-play]').click();ok(await view()!==still,'admin: play thì model chuyển động');await shot('models-anim');
await ed('[data-vm-anim-stop]').click();
await p.locator('.ed-animrow input').fill('Vẫy tay');await p.locator('.ed-animrow input').blur();
await p.waitForFunction(()=>document.querySelector('.ed-studio [data-vm-anim-open]')?.textContent.includes('Vẫy tay'),null,{timeout:20000});ok(saved().anims[0].name==='Vẫy tay','đổi tên animation');
/* tải lại model: giữ tên, animation, texture theo material; material không còn thì báo tên */
db.models.items[0].maps={skin:{diffuse:MODEL.url.replace('two.glb','red.png')},ghost:{diffuse:MODEL.url.replace('two.glb','red.png')}};
const oldUrl=saved().url;await drop('Re-upload this model').setInputFiles(GLB);
await p.waitForFunction(()=>/ghost/.test(document.body.textContent),null,{timeout:90000});
ok(saved().url!==oldUrl&&saved().id==='m1'&&saved().title===MODEL.title,'tải lại model: file mới, giữ tên',JSON.stringify(saved()).slice(0,300));
ok(saved().maps.skin?.diffuse&&saved().maps.ghost&&saved().anims.length===1&&db.models.items.length===1,'giữ texture theo material và animation',JSON.stringify(saved().maps));
await p.locator('.ed-animrow button').click();await p.waitForFunction(()=>!document.querySelector('.ed-animrow'),null,{timeout:20000});
ok(saved().anims.length===0&&await ed('[data-vm-anim]').isHidden(),'xoá animation');
fs.writeFileSync(GLB,two);db.models={items:[MODEL]};
await goto('music');await p.reload();await p.waitForSelector('.ed-side',{timeout:60000});await goto('models');await p.waitForSelector('.ed-studio__part',{timeout:90000});}
await shot('tab-models');
await goto('gallery');ok(await p.locator('.ed-studio').count()===0&&await p.locator('.ed-stage').isHidden(),'rời tab Models thì khung 3D đóng');

/* ── Story ── */
await p.goto(base+'/admin/story');await p.waitForSelector('.ed-side[data-tab="story"]',{timeout:60000});
ok(true,'đường dẫn /admin/story cũ đưa vào tab Story');
await p.waitForSelector('.story-tabs button');
ok(/\/world\/\?draft=1/.test(await p.waitForSelector('iframe[data-story-preview][src]').then(f=>f.getAttribute('src'))),'có khung chơi thử bên cạnh');
const sub=()=>p.evaluate(()=>document.querySelector('iframe[data-story-preview]').contentDocument?.querySelector('#sub')?.textContent??'');
const stab=name=>p.getByRole('tab',{name,exact:true}).click();
/* sửa lời thoại khi game đang tải: không phải tải lại vẫn thấy câu mới */
glbDelay=7000;await p.click('[data-stage="vi"]');await p.click('[data-stage="start"]');await p.waitForTimeout(1500);const src=await p.getAttribute('iframe[data-story-preview]','src');
await stab('Lời thoại');await p.locator('details[data-key="lines:Mở đầu và hành lang"] > summary').click();
const wake=p.locator('.story-item',{has:p.locator('code',{hasText:/^wake$/})});
await wake.locator('textarea').first().fill('Câu mới từ trình chỉnh.');
await p.waitForFunction(()=>document.querySelector('iframe[data-story-preview]').contentDocument?.querySelector('#sub')?.textContent==='Câu mới từ trình chỉnh.',null,{timeout:60000}).then(async()=>ok(await p.getAttribute('iframe[data-story-preview]','src')===src,'sửa chữ là khung chơi thử đổi theo, không tải lại'),async()=>ok(false,'sửa chữ là khung chơi thử đổi theo',await sub()));
glbDelay=0;await shot('tab-story');
ok((await p.textContent('.ed-bar .is-primary')).includes('●'),'nút Save báo có thay đổi');
await p.click('[data-stage="phone"]');ok(await p.evaluate(()=>document.querySelector('iframe[data-story-preview]').style.width)==='390px','xem theo cỡ điện thoại');await shot('story-phone');await p.click('[data-stage="pc"]');
/* mã sai thì không lưu */
posts.length=0;await stab('Manh mối');await p.getByLabel('Mật mã',{exact:true}).fill('12');await p.click('.ed-bar .is-primary');
await p.waitForSelector('.ed-status.is-error');ok((await p.textContent('.ed-status')).includes('4 chữ số')&&!posts.some(x=>x.key==='story'),'mật mã sai thì không lưu',await p.textContent('.ed-status'));
await p.getByLabel('Mật mã',{exact:true}).fill('2345');
/* video loading */
await stab('Cài đặt');await p.locator('.story-item input[type=file]').first().setInputFiles(CLIP);await p.waitForSelector('.story-item video');
ok(true,'tải được video loading');
/* bật cho khách + lưu */
await p.getByLabel('Hiện Story 3D cho khách').check();posts.length=0;await p.click('.ed-bar .is-primary');
await p.waitForFunction(()=>document.querySelector('.ed-bar .is-primary').textContent==='Saved',null,{timeout:30000});
const story=posts.find(x=>x.key==='story')?.value,layout=posts.find(x=>x.key==='layout')?.value;
ok(story&&JSON.stringify(Object.keys(story).sort())==='["code","lines","loadingVideo"]','chỉ lưu phần story đã sửa',JSON.stringify(Object.keys(story??{})));
ok(/\/media\/story\/.*load\.webm$/.test(story?.loadingVideo??''),'link video loading được lưu',story?.loadingVideo);
ok(layout?.intro?.story===true,'công tắc hiện cho khách được lưu',JSON.stringify(layout?.intro));
await goto('music');ok(await p.locator('iframe[data-story-preview]').count()===0,'rời tab Story thì game dừng');
await ctx.close();

/* ── khách: Story ẩn hay hiện ── */
delete db.story;delete db.layout;
({ctx,p}=await context({width:1100,height:700},false));
await p.goto(base+'/world/');await p.waitForURL(u=>['/','/vi/'].includes(new URL(u).pathname),{timeout:20000}).then(()=>ok(true,'đang ẩn: khách mở /world bị đưa về trang chủ'),()=>ok(false,'đang ẩn: khách mở /world bị đưa về trang chủ',p.url()));
await ctx.close();({ctx,p}=await context({width:1100,height:700},false,'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36'));
await p.goto(base+'/');await p.waitForSelector('[data-intro-root]',{state:'detached',timeout:30000}).then(()=>ok(true,'đang ẩn: mở đầu tự tan, không có nút vào Story'),()=>ok(false,'đang ẩn: mở đầu tự tan'));
db.layout={intro:{story:true}};
await p.goto(base+'/');await p.waitForSelector('.intro--ready',{timeout:30000}).then(()=>ok(true,'đang hiện: có nút Nhấn để vào'),()=>ok(false,'đang hiện: có nút Nhấn để vào'));
await p.goto(base+'/world/');await p.waitForTimeout(2500);ok(new URL(p.url()).pathname.startsWith('/world'),'đang hiện: khách vào được /world',p.url());
await ctx.close();

/* ── điện thoại ── */
({ctx,p}=await context({width:390,height:760}));
for(const t of['story','models']){
  await p.goto(base+(t==='models'?'/models/?edit=1&tab=models':'/?edit=1&tab=story'));await p.waitForSelector(t==='models'?'.ed-studio__part':'.story-tabs button',{timeout:90000});await p.waitForTimeout(800);await shot('dien-thoai-'+t);
  ok(await p.evaluate(()=>document.querySelector('.ed-stage').scrollWidth<=innerWidth+1&&document.querySelector('.ed-side').scrollWidth<=document.querySelector('.ed-side').clientWidth+1),`điện thoại: tab ${t} không tràn ngang`);
}
/* nén ảnh: tải mới và ảnh cũ */
const BIG=path.join(tmp,'big.png');execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','testsrc2=s=3000x3000','-vf','noise=alls=20','-frames:v','1','-pix_fmt','rgb24',BIG]);
// ảnh bìa trong suốt một phần: vẫn phải nén được
execFileSync('ffmpeg',['-v','error','-i',BIG,'-vf','format=rgba,colorchannelmixer=aa=0.5','-frames:v','1',path.join(tmp,'big-alpha.png')]);
{const root='https://x.supabase.co/storage/v1/object/public/media/models/';
db.models={items:[{...MODEL,thumb:root+'big-thumb.png',maps:{skin:{diffuse:root+'big-d.png',normal:root+'big-n.png'},hair:{packed:{url:root+'big-orm.png',r:'ao',g:'roughness',b:'metallic'}}}}]};
const{ctx:c2,p:p2}=await context({width:1280,height:780});await p2.goto(base+'/?edit=1');await p2.waitForSelector('.ed-side',{timeout:60000});await p2.click('.ed-tab[data-tab="models"]');await p2.waitForSelector('[data-compress]:not([disabled])',{timeout:60000});
posts.length=0;uploads.length=0;await p2.click('[data-compress]');await p2.waitForSelector('[data-restore]',{timeout:120000});
const e=posts.at(-1).value.items[0],urls=[e.thumb,e.maps.skin.diffuse,e.maps.skin.normal,e.maps.hair.packed.url];
ok(urls.every(u=>/\.webp$/.test(u))&&uploads.length===4&&uploads.every(u=>u.type==='image/webp'&&u.size<fs.statSync(BIG).size/2),'nén texture cũ thành WebP nhỏ hơn',JSON.stringify(uploads.map(u=>[u.type,u.size])));
ok(Object.keys(e.originals??{}).length===4&&e.originals[e.thumb]===root+'big-thumb.png'&&e.maps.hair.packed.g==='roughness','giữ đường dẫn ảnh gốc');
await p2.click('[data-restore]');await p2.waitForSelector('[data-restore]',{state:'detached',timeout:30000});
const back=posts.at(-1).value.items[0];ok(back.thumb===root+'big-thumb.png'&&back.maps.skin.normal===root+'big-n.png'&&back.maps.hair.packed.url===root+'big-orm.png'&&!back.originals,'dùng lại được ảnh gốc');
uploads.length=0;await p2.locator('input[data-slot="diffuse"]').first().setInputFiles(BIG);
for(let k=0;k<100&&!uploads.length;k++)await p2.waitForTimeout(300);
ok(uploads[0]?.type==='image/webp'&&uploads[0].size<fs.statSync(BIG).size/2,'ảnh tải mới được nén',JSON.stringify(uploads[0]));
await p2.waitForTimeout(1000);await c2.close();}
/* xoá file không dùng */
{const root='https://x.supabase.co/storage/v1/object/public/media/models/';
db.layout={works:{items:[{title:'a',image:root.replace('models/','works/')+'shown.png'}]}};
db.models={items:[{...MODEL,thumb:root+'new.webp',originals:{[root+'new.webp']:root+'old-original.png'}}]};
const f=(name,created='2026-01-01T00:00:00Z')=>({name,id:name,created_at:created,metadata:{size:1048576}});
listing={'':[{name:'models',id:null},{name:'works',id:null}],models:[f('two.glb'),f('new.webp'),f('old-original.png'),f('replaced.fbx'),f('just-uploaded.png',new Date().toISOString())],works:[f('shown.png'),f('unused.png')]};
const{ctx:c4,p:p4}=await context({width:1280,height:780});await p4.goto(base+'/?edit=1');await p4.waitForSelector('.ed-side',{timeout:60000});await p4.click('.ed-tab[data-tab="models"]');await p4.waitForSelector('[data-clean]:not([disabled])',{timeout:60000});
posts.length=0;await p4.click('[data-clean]');await p4.waitForFunction(()=>/Deleted|Đã xoá/.test(document.querySelector('.ed-status')?.textContent??''),null,{timeout:30000});
ok(JSON.stringify([...deleted].sort())===JSON.stringify(['models/old-original.png','models/replaced.fbx','works/unused.png']),'chỉ xoá file web không dùng',JSON.stringify(deleted));
ok(posts.at(-1)?.value.items[0]&&!posts.at(-1).value.items[0].originals,'bỏ ghi nhớ ảnh gốc đã xoá');
deleted.length=0;delete db.layout;await p4.click('[data-clean]');await p4.waitForTimeout(2000);ok(!deleted.length,'không đọc được cài đặt thì không xoá gì');await c4.close();}
/* khung chờ thay cho câu "sắp có" */
{let release;const gate=new Promise(x=>release=x);const c3=await b.newContext({viewport:{width:1280,height:780}});
await c3.route('**/*.supabase.co/**',async r=>{await gate;await json(r,[])});const p3=await c3.newPage();
const html=await (await p3.request.get(base+'/')).text();ok(!/>\s*Selected works are being finished/.test(html),'HTML tĩnh không còn câu "đang hoàn thiện"');
await p3.goto(base+'/',{waitUntil:'domcontentloaded'});await p3.waitForTimeout(800);
ok(await p3.locator('[data-wc-loading]').count()===1&&await p3.locator('.wc__soon').isHidden(),'đang tải thì hiện khung chờ');
release();await p3.waitForSelector('[data-wc-loading]',{state:'detached',timeout:30000});
ok((await p3.textContent('.wc__soon')).length>20,'không có tác phẩm thì mới hiện câu "sắp có"');await c3.close();}
const bad=errs.filter(e=>!/403|404|Failed to load resource|Content Security Policy|Transition was aborted/.test(e));
ok(!bad.length,'không lỗi trang',bad.slice(0,4).join(' | '));
console.log(fails?`${fails} FAIL`:'ALL PASS');await b.close();process.exit(fails?1:0)})().catch(e=>{console.error(e);process.exit(2)});
