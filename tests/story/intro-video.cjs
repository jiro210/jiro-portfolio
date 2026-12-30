// @ts-nocheck
// Video loading đầu game: phát hết rồi mới vào game, vào thẳng; video hỏng thì dùng màn loading thường.
// Dùng: pnpm build && pnpm preview --port 4399 &  rồi  node tests/story/intro-video.cjs [thư mục ảnh khung đầu game]
const {chromium}=require('playwright'),fs=require('fs'),os=require('os'),path=require('path'),{execFileSync}=require('child_process');
const [,, shots, base='http://127.0.0.1:4399']=process.argv;
let fails=0;const ok=(c,n,info='')=>{console.log((c?'PASS ':'FAIL ')+n+(c?'':'  '+info));if(!c)fails++};
const clip=path.join(fs.mkdtempSync(path.join(os.tmpdir(),'intro-')),'t.webm');
execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=c=0x203040:s=320x180:d=2.5:r=24','-c:v','libvpx','-b:v','200k',clip]);
(async()=>{
const b=await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const errs=[];
async function open({story,viewport={width:1100,height:660},glbDelay=0}){
  const ctx=await b.newContext({viewport});
  await ctx.route('**/*.supabase.co/**',r=>r.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'},body:JSON.stringify([{value:story}])}));
  await ctx.route('**/t.webm',r=>r.fulfill({status:200,contentType:'video/webm',body:fs.readFileSync(clip)}));
  await ctx.route('**/story-mc.glb',async r=>{await new Promise(x=>setTimeout(x,glbDelay));await r.continue()});
  const p=await ctx.newPage();p.on('pageerror',e=>errs.push(e.message));
  await p.goto(base+'/world/?nav=0');
  return {p,ctx};
}
const look=p=>p.evaluate(()=>{const v=document.getElementById('intro'),l=document.getElementById('load');return{state:window.__t?.state,video:!v.hidden,time:v.currentTime,ended:v.ended,load:!l.hidden,cls:l.className,title:getComputedStyle(l.querySelector('h1')).visibility,flash:+document.getElementById('flash').style.opacity||0}});
const until=(p,f,t=90000)=>p.waitForFunction(f,null,{timeout:t,polling:50});

/* phát hết video rồi vào thẳng */
let g=await open({story:{loadingVideo:'/t.webm'}});
await until(g.p,()=>document.getElementById('intro').currentTime>.3);
let s=await look(g.p);ok(s.state==='LOADING'&&s.video&&s.title==='hidden','đang phát video, chữ JIRO ẩn',JSON.stringify(s));
await until(g.p,()=>window.__t&&__t.state!=='LOADING');
s=await look(g.p);ok(s.ended,'chỉ vào game khi video đã chạy hết',JSON.stringify(s));ok(s.flash<.05,'không chớp sét lúc chuyển cảnh',String(s.flash));
await until(g.p,()=>document.getElementById('load').hidden,5000);ok(true,'video tan đi, còn lại game');
const cam=await g.p.evaluate(()=>({x:__t.cam.position.x,y:__t.cam.position.y,z:__t.cam.position.z}));ok(Math.abs(cam.y-1.62)<.06&&Math.abs(cam.z+5.88)<.3,'camera ở đúng khung đầu game',JSON.stringify(cam));
await g.ctx.close();

/* tải chậm hơn video: giữ khung cuối, hiện thanh tải */
g=await open({story:{loadingVideo:'/t.webm'},glbDelay:6000});
await until(g.p,()=>document.getElementById('load').classList.contains('is-waiting'));
s=await look(g.p);ok(s.state==='LOADING'&&s.video&&s.ended&&s.title==='hidden','video hết mà chưa tải xong thì đứng ở khung cuối',JSON.stringify(s));
ok(await g.p.evaluate(()=>getComputedStyle(document.getElementById('bar')).visibility==='visible'),'có thanh tải nhỏ');
await until(g.p,()=>window.__t&&__t.state!=='LOADING');ok(true,'tải xong thì tự vào');await g.ctx.close();

/* video hỏng: dùng màn loading thường */
g=await open({story:{loadingVideo:'/khong-co.mp4'}});
await until(g.p,()=>window.__t&&__t.state!=='LOADING');ok(!(await look(g.p)).video,'video hỏng vẫn vào được game');await g.ctx.close();

/* ảnh khung đầu game để Jiro dựng khung cuối video */
if(shots){
  fs.mkdirSync(shots,{recursive:true});
  for(const[name,viewport]of[['khung-dau-ngang-1920x1080',{width:1920,height:1080}],['khung-dau-doc-1080x1920',{width:540,height:960}]]){
    const ctx=await b.newContext({viewport,deviceScaleFactor:name.includes('doc')?2:1});
    await ctx.route('**/*.supabase.co/**',r=>r.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'},body:JSON.stringify([{value:{loadingVideo:'/t.webm'}}])}));
    await ctx.route('**/t.webm',r=>r.fulfill({status:200,contentType:'video/webm',body:fs.readFileSync(clip)}));
    const p=await ctx.newPage();await p.goto(base+'/world/?nav=0');
    await p.waitForFunction(()=>window.__t&&__t.state!=='LOADING',null,{timeout:120000,polling:16});
    await p.addStyleTag({content:'.top,#sub,#acts,#moves,#inv,#dlg,#load,#flash{display:none!important}'});
    await p.screenshot({path:`${shots}/${name}.png`});await ctx.close();
  }
}
ok(!errs.length,'không lỗi trang',errs.slice(0,4).join(' | '));
console.log(fails?`${fails} FAIL`:'ALL PASS');await b.close();process.exit(fails?1:0)})();
