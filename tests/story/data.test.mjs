// @ts-nocheck
import test from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_STORY,ANIM_SLOTS,GROUPS,mergeStory,fillCode,safeUrl,diffStory,LINE_GROUPS} from '../../src/story/data/story-data.ts';

test('không có gì lưu thì dùng mặc định',()=>{for(const v of[undefined,null,'rác',[],{}]){const s=mergeStory(v);assert.equal(s.code,'1843');assert.equal(s.lines.wake[0].vi,DEFAULT_STORY.lines.wake[0].vi);assert.equal(s.riddles.length,2)}});
test('chỉ phần đã sửa bị ghi đè, thiếu tiếng nào giữ tiếng đó',()=>{
  const s=mergeStory({lines:{wake:[{vi:'Dậy rồi à.'}],khongCo:[{vi:'x'}]},code:'2222',rules:{askEvery:60}});
  assert.equal(s.lines.wake[0].vi,'Dậy rồi à.');assert.equal(s.lines.wake[0].en,DEFAULT_STORY.lines.wake[0].en);
  assert.equal(s.lines.khongCo,undefined);assert.equal(s.code,'2222');assert.equal(s.rules.askEvery,60);assert.equal(s.rules.hintDelay,40)});
test('giá trị sai bị bỏ',()=>{
  const s=mergeStory({code:'12a4',rules:{hintDelay:9999,waitFar:'x'},anims:{MC_Beckon_Call:{url:'javascript:alert(1)',blend:99,layer:'sai'},Khong_Co:{url:'/a.glb'}},riddles:[{q:{vi:'?'},options:[{t:{vi:'a'},ok:false}]}],lines:{wake:[]}});
  assert.equal(s.code,'1843');assert.equal(s.rules.hintDelay,120);assert.equal(s.rules.waitFar,4.5);
  assert.deepEqual(s.anims,{MC_Beckon_Call:{blend:2}});assert.equal(s.riddles.length,2,'câu đố không có đáp án đúng bị bỏ');assert.equal(s.lines.wake.length,1)});
test('link chỉ nhận https hoặc đường dẫn nội bộ',()=>{assert.equal(safeUrl('https://a.b/c.glb'),'https://a.b/c.glb');assert.equal(safeUrl('/world/a.glb'),'/world/a.glb');for(const bad of['//evil.com/a','http://a/b','javascript:x','data:x',5])assert.equal(safeUrl(bad),'')});
test('manh mối ghép đúng số của mật mã',()=>{assert.equal(fillCode('{d1}-{d2}-{d4}','1843'),'1-8-3');assert.equal(fillCode('{tally}','1843'),'I I I I')});
test('khe animation: tên duy nhất, đúng mẫu, đúng nhóm',()=>{
  const ids=ANIM_SLOTS.map(a=>a.id);assert.equal(new Set(ids).size,ids.length);
  for(const a of ANIM_SLOTS){assert.match(a.id,/^(MC|Player)_[A-Za-z]+(_[A-Za-z]+)+$/);assert.ok(GROUPS.includes(a.group),a.id);assert.equal(a.actor,a.id.startsWith('MC_')?'mc':'hands')}});
test('lời thoại nào cũng đủ hai tiếng',()=>{for(const[k,list]of Object.entries(DEFAULT_STORY.lines))for(const v of list)assert.ok(v.vi&&v.en,k)});
test('mỗi lời thoại có đúng một nhãn tiếng Việt cho trang admin',()=>{
  const keys=LINE_GROUPS.flatMap(([,items])=>Object.keys(items));
  assert.deepEqual([...keys].sort(),Object.keys(DEFAULT_STORY.lines).sort())});
test('chỉ lưu phần khác mặc định, và ghép lại ra đúng bản đã sửa',()=>{
  assert.deepEqual(diffStory(mergeStory({})),{});
  const s=mergeStory({});
  s.lines.wake=[{vi:'Dậy.',en:'Up.'},{vi:'Tỉnh rồi à.',en:'Awake?'}];s.code='2345';s.rules.askEvery=60;s.anims={MC_Idle_Yawn:{url:'/a.glb',clip:'x'}};
  s.clues[1].title={vi:'Gương vỡ',en:'Mirror'};s.paintings[0].src='/t.webp';s.riddles=[s.riddles[0]];
  const d=diffStory(s);
  assert.deepEqual(Object.keys(d).sort(),['anims','clues','code','lines','paintings','riddles','rules']);
  assert.deepEqual(Object.keys(d.lines),['wake']);assert.deepEqual(d.rules,{askEvery:60});
  assert.deepEqual(mergeStory(JSON.parse(JSON.stringify(d))),s)});
test('video loading: chỉ nhận link an toàn, được lưu, thiếu bản dọc thì dùng bản ngang',async()=>{
  const{pickVideo}=await import('../../src/story/intro-video.js');
  assert.equal(mergeStory({loadingVideo:'javascript:x'}).loadingVideo,'');
  const s=mergeStory({loadingVideo:'https://a.b/pc.mp4'});
  assert.deepEqual(diffStory(s),{loadingVideo:'https://a.b/pc.mp4'});
  assert.equal(pickVideo(s,true),'https://a.b/pc.mp4');
  s.loadingVideoPhone='https://a.b/m.mp4';assert.equal(pickVideo(s,true),'https://a.b/m.mp4');assert.equal(pickVideo(s,false),'https://a.b/pc.mp4');
  assert.equal(pickVideo(mergeStory({}),false),'')});

test('sửa bản đã ghép không đụng tới nội dung mặc định', () => {
  const s = mergeStory({});
  s.lines.wake[0].vi = 'khác'; s.riddles[0].q.vi = 'khác'; s.paintings[0].title.vi = 'khác';
  assert.deepEqual(Object.keys(diffStory(s)).sort(), ['lines', 'paintings', 'riddles']);
});
