// @ts-nocheck
// Trang admin Story 3D trên bản đã build, máy chủ Supabase được giả lập hoàn toàn (không đăng nhập thật).
// Dùng: pnpm build && pnpm preview --port 4399 &  rồi  node tests/story/admin.cjs [thư mục ảnh] [địa chỉ gốc]
const {chromium}=require('playwright'),fs=require('fs'),path=require('path');
const [,, shots, base='http://127.0.0.1:4399']=process.argv;
let fails=0;const ok=(c,n,info='')=>{console.log((c?'PASS ':'FAIL ')+n+(c?'':'  '+info));if(!c)fails++};
const GLB=path.join(__dirname,'../../public/world/story-mc.glb');
(async()=>{
const b=await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const errs=[];let row=null,isAdmin=true,denyWrite=false;const posts=[],uploads=[];
const json=(r,body,status=200)=>r.fulfill({status,contentType:'application/json',headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'},body:JSON.stringify(body)});
const ctx=await b.newContext({viewport:{width:1100,height:760}});
await ctx.route('**/*.supabase.co/**',async r=>{
  const q=r.request(),u=q.url(),m=q.method();
  if(m==='OPTIONS')return json(r,{});
  if(u.includes('/auth/v1/token'))return json(r,{access_token:'test',refresh_token:'test',expires_in:3600,user:{email:'test@example.invalid'}});
  if(u.includes('/rest/v1/admins'))return json(r,isAdmin?[{user_id:'1'}]:[]);
  if(u.includes('/rest/v1/site_settings')){
    if(m==='POST'){if(denyWrite)return json(r,{message:'row-level security'},403);const body=q.postDataJSON();posts.push(body);row=body.value;return json(r,[body])}
    return json(r,row&&u.includes('key=eq.story')?[{value:row}]:[])}
  if(u.includes('/storage/v1/object/public/'))return r.fulfill({status:200,headers:{'access-control-allow-origin':'*'},contentType:'model/gltf-binary',body:fs.readFileSync(GLB)});
  if(u.includes('/storage/v1/object/')){uploads.push(u);return json(r,{Key:'ok'})}
  return json(r,[]);
});
const p=await ctx.newPage();
p.on('pageerror',e=>errs.push(e.message));p.on('console',x=>{if(x.type()==='error')errs.push(x.text())});
const shot=async name=>{if(shots){fs.mkdirSync(shots,{recursive:true});await p.screenshot({path:`${shots}/admin_${name}.png`})}};
const statusText=()=>p.textContent('[data-status]');
const login=async()=>{await p.fill('input[name=email]','test@example.invalid');await p.fill('input[name=password]','x');await p.click('[data-login-form] button')};
const tab=name=>p.getByRole('tab',{name,exact:true}).click();
const openBox=key=>p.locator(`details[data-key="${key}"] > summary`).first().click();

await p.goto(base+'/admin/story');
ok(await p.locator('[data-login]').isVisible()&&await p.locator('[data-app]').isHidden(),'chưa đăng nhập thì chỉ thấy ô đăng nhập');
isAdmin=false;await login();await p.waitForSelector('[data-login-error]:not([hidden])');
ok((await p.textContent('[data-login-error]')).includes('không phải admin'),'tài khoản thường bị từ chối');
isAdmin=true;await login();await p.waitForSelector('[data-app]:not([hidden])');ok(true,'admin vào được');

/* animation */
await openBox('group:Va chạm');await openBox('slot:MC_Bump_Startle');
const slot=p.locator('details[data-key="slot:MC_Bump_Startle"]');
ok((await slot.textContent()).includes('Dáng tạm'),'khe chưa có file ghi "Dáng tạm"');
await slot.locator('input[type=file]').setInputFiles(GLB);
await p.waitForFunction(()=>document.querySelector('details[data-key="slot:MC_Bump_Startle"] .story-chip').textContent==='Có file');
ok(uploads.length===1&&uploads[0].includes('/media/story/'),'file được tải vào media/story',String(uploads));
const clips=await slot.locator('datalist[id^=clips-] option').evaluateAll(o=>o.map(x=>x.value));
ok(clips.includes('MC_Walk_Guide'),'đọc được tên clip trong file .glb',clips.join(','));
await slot.getByLabel('Tên clip trong file (để trống thì lấy clip đầu)').fill('MC_Walk_Guide');await shot('anim');

/* lời thoại */
await tab('Lời thoại');await openBox('lines:Mở đầu và hành lang');
const wake=p.locator('.story-item',{has:p.locator('code',{hasText:/^wake$/})});
await wake.locator('textarea').first().fill('Câu mới từ admin.');
await wake.getByRole('button',{name:'Thêm câu: MC mở mắt'}).click();
ok(await wake.locator('textarea').count()===4,'thêm được câu thứ hai');await shot('loi_thoai');
ok((await statusText()).includes('chưa lưu'),'báo có thay đổi chưa lưu');

/* câu đố: bỏ đáp án đúng thì không cho lưu */
await tab('Câu hỏi và câu đố');const right=p.locator('input[type=checkbox]:checked').first();const box=p.locator('input[type=checkbox]').nth(1);
await box.uncheck();await p.click('[data-save]');ok((await statusText()).includes('chưa đánh dấu đáp án đúng')&&!posts.length,'câu đố thiếu đáp án đúng thì không lưu',await statusText());
await box.check();

/* mật mã */
await tab('Manh mối và mật mã');await p.getByLabel('Mật mã',{exact:true}).fill('12');await p.click('[data-save]');
ok((await statusText()).includes('4 chữ số')&&!posts.length,'mật mã sai thì không lưu',await statusText());
await p.getByLabel('Mật mã',{exact:true}).fill('2345');

/* xem thử bản nháp trên trang thật */
const [world]=await Promise.all([ctx.waitForEvent('page'),p.click('[data-preview=""]')]);
world.on('pageerror',e=>errs.push(e.message));
ok(world.url().includes('/world/?draft=1'),'xem thử mở trang /world với bản nháp',world.url());
await world.waitForFunction(()=>document.querySelector('#sub')?.textContent==='Câu mới từ admin.',null,{timeout:120000}).then(()=>ok(true,'bản xem thử dùng câu vừa sửa'),async()=>ok(false,'bản xem thử dùng câu vừa sửa',await world.textContent('#sub')));
ok(!posts.length,'xem thử không ghi lên máy chủ');await world.close();

/* lưu */
denyWrite=true;await p.click('[data-save]');await p.waitForFunction(()=>document.querySelector('[data-status]').textContent.startsWith('Chưa lưu được'));ok(true,'máy chủ từ chối thì báo lỗi');denyWrite=false;
await p.click('[data-save]');await p.waitForFunction(()=>document.querySelector('[data-status]').textContent.startsWith('Đã lưu'));
const v=posts.at(-1).value;
ok(posts.at(-1).key==='story'&&JSON.stringify(Object.keys(v).sort())==='["anims","code","lines"]','chỉ lưu phần đã sửa',JSON.stringify(Object.keys(v)));
ok(v.lines.wake.length===1&&v.lines.wake[0].vi==='Câu mới từ admin.'&&v.code==='2345','nội dung lưu đúng, dòng trống bị bỏ',JSON.stringify(v.lines));
ok(v.anims.MC_Bump_Startle.clip==='MC_Walk_Guide'&&v.anims.MC_Bump_Startle.url.includes('/media/story/'),'animation lưu đúng',JSON.stringify(v.anims));

/* tải lại trang vẫn còn */
await p.reload();await p.waitForSelector('[data-app]:not([hidden])');await tab('Manh mối và mật mã');
ok(await p.getByLabel('Mật mã',{exact:true}).inputValue()==='2345','tải lại vẫn còn bản đã lưu');
for(const name of['Tranh','Cài đặt','Animation'])await tab(name);

/* khung điện thoại không tràn ngang */
await p.setViewportSize({width:390,height:760});await tab('Câu hỏi và câu đố');await shot('dien_thoai');
ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'không tràn ngang trên điện thoại');

/* link từ trình chỉnh web */
await p.setViewportSize({width:1100,height:760});await p.goto(base+'/?edit=1');
await p.waitForSelector('a.ed-chip[href="/admin/story"]',{timeout:60000}).then(()=>ok(true,'trình chỉnh web có nút Story 3D'),()=>ok(false,'trình chỉnh web có nút Story 3D'));

const bad=errs.filter(e=>!/403|404|Failed to load resource/.test(e));
ok(!bad.length,'không lỗi trang',bad.slice(0,4).join(' | '));
console.log(fails?`${fails} FAIL`:'ALL PASS');await b.close();process.exit(fails?1:0)})();
