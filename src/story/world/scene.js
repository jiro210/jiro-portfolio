// @ts-nocheck
// Dựng hình khối tạm: hành lang, phòng ngủ, đèn dầu, tay chân người chơi.
// Thay bằng .glb thật sau, giữ nguyên các handle được trả về.
import * as THREE from 'three';
import {tr} from '../core/i18n.js';

export function buildWorld(S) {
const V=(x,y,z)=>new THREE.Vector3(x,y,z);
/* ---------- hành lang ---------- */
const mat=(c,o={})=>new THREE.MeshStandardMaterial({color:c,roughness:.9,...o});
function box(w,h,d,m,x,y,z,p=S){const b=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);b.position.set(x,y,z);p.add(b);return b}
function tex(w,h,draw){const c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'),w,h);const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t}
const stone=mat(0x4a4d55),floor=mat(0x23201f,{roughness:.55}),wood=mat(0x3a2415,{roughness:.7}),brass=mat(0xb08a45,{metalness:.8,roughness:.35});
box(4.4,.1,36,floor,0,-.05,-16);box(4.4,.1,36,stone,0,4.55,-16);
box(.2,4.5,36,stone,-2.2,2.25,-16);box(.2,4.5,36,stone,2.2,2.25,-16);box(4.4,4.5,.2,stone,0,2.25,2);
box(1.2,.012,36,mat(0x3d1016),0,.006,-16);
for(let z=-3;z>-34;z-=5){for(const x of[-2,2])box(.25,4.5,.35,stone,x,2.25,z);box(4.4,.3,.35,stone,0,4.35,z)}
const rainT=tex(128,256,(g,w,h)=>{g.fillStyle='#1b2740';g.fillRect(0,0,w,h);g.strokeStyle='#9db4dd88';for(let i=0;i<110;i++){const x=Math.random()*w,y=Math.random()*h;g.beginPath();g.moveTo(x,y);g.lineTo(x-3,y+14+Math.random()*14);g.stroke()}});
rainT.wrapS=rainT.wrapT=THREE.RepeatWrapping;
const glass=new THREE.MeshBasicMaterial({map:rainT,fog:false,color:0x8892a8});
for(const[x,z]of[[2.09,-5.5],[-2.09,-15.5],[2.09,-15.5],[-2.09,-23],[2.09,-28.5]]){
  const g=new THREE.Group();g.position.set(x,2.2,z);g.rotation.y=x>0?-Math.PI/2:Math.PI/2;S.add(g);
  const p=new THREE.Mesh(new THREE.PlaneGeometry(1.1,2),glass);g.add(p);
  const top=new THREE.Mesh(new THREE.CircleGeometry(.55,20,0,Math.PI),glass);top.position.y=1;g.add(top);
  for(const[w,h,px,py]of[[.06,2,0,0],[1.1,.06,0,.3],[.1,2,-.58,0],[.1,2,.58,0],[1.3,.14,0,-1.05]])box(w,h,.08,wood,px,py,.02,g)}
const pics=[];
[[-2.08,-11,'I'],[2.08,-21,'II'],[-2.08,-28,'III']].forEach(([x,z,n],i)=>{const g=new THREE.Group();g.position.set(x,1.75,z);g.rotation.y=x>0?-Math.PI/2:Math.PI/2;S.add(g);
  box(1.3,1.6,.08,brass,0,0,0,g);const p=new THREE.Mesh(new THREE.PlaneGeometry(1.1,1.4),mat(0xffffff,{emissive:0x4a4036,map:tex(220,280,(c,w,h)=>{c.fillStyle='#2b241d';c.fillRect(0,0,w,h);c.fillStyle='#cbb995';c.font='60px Georgia';c.textAlign='center';c.fillText(n,w/2,h/2);c.font='18px sans-serif';c.fillText(tr('chờ tác phẩm','coming soon'),w/2,h/2+40)})}));p.position.z=.05;g.add(p);pics.push({n,i,pos:V(x,1.6,z),mesh:p});});
const door=[-1,1].map(s=>{const g=new THREE.Group();g.position.set(s*1.6,0,-33.9);S.add(g);box(1.58,3.6,.14,wood,-s*.8,1.8,0,g);for(const y of[.6,1.8,3])box(1.58,.08,.18,brass,-s*.8,y,0,g);box(.1,.1,.24,brass,-s*1.42,1.5,0,g);return g});
box(.7,4.5,.3,stone,-1.95,2.25,-34);box(.7,4.5,.3,stone,1.95,2.25,-34);box(4.4,1,.3,stone,0,4.1,-34);

/* ---------- phòng ngủ: x -4..4, z -34.2..-43 ---------- */
box(8.2,.1,9,wood,0,-.05,-38.5);box(8.2,.1,9,stone,0,4.55,-38.5);
box(.2,4.5,9,stone,-4.1,2.25,-38.5);box(.2,4.5,9,stone,4.1,2.25,-38.5);box(8.2,4.5,.2,stone,0,2.25,-43.1);
box(2,4.5,.3,stone,-3.1,2.25,-34.05);box(2,4.5,.3,stone,3.1,2.25,-34.05);
box(3,.012,2.6,mat(0x3d1016),0,.006,-38.5);
const linen=mat(0x6d6a72),dark=mat(0x2a1a10);
box(1.6,.09,1,wood,0,.76,-38.5);for(const x of[-.72,.72])for(const z of[-38.92,-38.08])box(.09,.76,.09,dark,x,.38,z);
box(2.1,.08,2.7,wood,2.85,.37,-40.8);box(2,.16,2.6,linen,2.85,.49,-40.8);for(const x of[1.9,3.8])for(const z of[-39.55,-42.05])box(.12,.34,.12,dark,x,.17,z);box(1.5,.18,.5,mat(0x9c988f),2.9,.66,-41.8);box(2.1,1.3,.12,dark,2.85,.75,-42.2);
/* gương vỡ */
box(.1,2.2,1.3,brass,-3.98,1.35,-38);
const mirror=new THREE.Mesh(new THREE.PlaneGeometry(1.1,2),mat(0xffffff,{metalness:.3,roughness:.25,map:tex(220,400,(g,w,h)=>{const gr=g.createLinearGradient(0,0,w,h);gr.addColorStop(0,'#56657a');gr.addColorStop(1,'#151b26');g.fillStyle=gr;g.fillRect(0,0,w,h);g.strokeStyle='#e6eefc';g.lineWidth=2;for(let i=0;i<11;i++){g.beginPath();g.moveTo(120,150);let x=120,y=150,a=i*.57;for(let k=0;k<5;k++){x+=Math.cos(a+Math.sin(k*9+i)*.5)*55;y+=Math.sin(a+Math.sin(k*7+i)*.5)*55;g.lineTo(x,y)}g.stroke()}})}));
mirror.position.set(-3.92,1.35,-38);mirror.rotation.y=Math.PI/2;S.add(mirror);
/* cửa sổ */
{const p=new THREE.Mesh(new THREE.PlaneGeometry(1.3,2),glass);p.position.set(-2,2.15,-42.98);S.add(p);for(const[w,h,x,y]of[[.07,2,-2,2.15],[1.3,.07,-2,2.4],[.1,2,-2.7,2.15],[.1,2,-1.3,2.15],[1.5,.1,-2,3.2]])box(w,h,.08,wood,x,y,-42.95);box(1.7,.1,.3,wood,-2,1.08,-42.85)}
/* cửa thoát */
const beyond=new THREE.Mesh(new THREE.PlaneGeometry(1.2,2.6),new THREE.MeshBasicMaterial({color:0xffedcf,fog:false}));beyond.position.set(1.5,1.3,-42.99);S.add(beyond);
const exitDoor=new THREE.Group();exitDoor.position.set(.9,0,-42.92);S.add(exitDoor);
box(1.2,2.6,.1,wood,.6,1.3,0,exitDoor);box(.09,.14,.18,brass,1.02,1.2,0,exitDoor);
for(const[w,h,x,y]of[[.14,2.75,.8,1.37],[.14,2.75,2.2,1.37],[1.54,.14,1.5,2.68]])box(w,h,.16,dark,x,y,-42.92);
for(const[x,y,z,c,i]of[[-3,2.8,-36,0xff9a45,6],[-1.5,2.6,-42,0x6f8cff,5]]){const l=new THREE.PointLight(c,i,10,1.7);l.position.set(x,y,z);S.add(l)}
/* đồ vật tương tác */
const paperMat=new THREE.MeshStandardMaterial({color:0xe8dcc0,emissive:0x8a7a55,emissiveIntensity:.6});
const paper=(x,y,z,ry)=>{const m=box(.24,.012,.3,paperMat,x,y,z);m.rotation.y=ry;return m};
const papers=[paper(.45,.815,-38.3,.3),paper(-3.45,.02,-37.5,-.6),paper(1.95,.58,-39.75,.2),paper(-1.75,1.14,-42.8,.1)];
const lockbox=new THREE.Group();lockbox.position.set(-.4,.805,-38.5);S.add(lockbox);box(.42,.18,.28,brass,0,.09,0,lockbox);const lid=box(.44,.05,.3,dark,0,.205,0,lockbox);box(.12,.07,.02,dark,0,.09,.145,lockbox);
S.add(new THREE.AmbientLight(0x6b7894,.9));
const sky=new THREE.HemisphereLight(0xb8ccff,0x1a140f,.35);S.add(sky);
for(const[x,z]of[[-1.85,-8],[1.85,-18],[-1.85,-32]]){const l=new THREE.PointLight(0xff9a45,5,9,1.8);l.position.set(x,2.6,z);S.add(l);box(.08,.25,.08,brass,x*1.08,2.4,z);box(.07,.12,.07,new THREE.MeshBasicMaterial({color:0xffc070}),x*1.04,2.6,z)}

/* ---------- đèn dầu ---------- */
const lamp=new THREE.Group(),lampIn=new THREE.Group();lamp.scale.setScalar(.85);S.add(lamp);lamp.add(lampIn);
const cyl=(a,b,h,m,y)=>{const c=new THREE.Mesh(new THREE.CylinderGeometry(a,b,h,14),m);c.position.y=y;lampIn.add(c);return c};
cyl(.09,.11,.05,brass,-.15);cyl(.065,.075,.19,new THREE.MeshStandardMaterial({color:0xffd9a0,emissive:0xff9020,emissiveIntensity:1.1,transparent:true,opacity:.75}),-.03);cyl(.03,.095,.07,brass,.1);
const ring=new THREE.Mesh(new THREE.TorusGeometry(.065,.008,8,20),brass);ring.position.y=.19;lampIn.add(ring);
const lampL=new THREE.PointLight(0xffa040,4,8,1.7);lamp.add(lampL);
const LAMP=V(.26,.11,-14);
function dropLamp(){lamp.position.copy(LAMP);lampIn.rotation.set(0,.4,1.45)}

/* ---------- người chơi A: 2 tay, 2 chân ---------- */
const skin=mat(0x8a6a58),cloth=mat(0x20242d);
const body=new THREE.Group();S.add(body);
function limb(len,r,m,parent,x,y,z){const g=new THREE.Group();g.position.set(x,y,z);parent.add(g);const c=new THREE.Mesh(new THREE.CapsuleGeometry(r,len-r*2,4,10),m);c.position.y=-len/2;g.add(c);return g}
const legs=[-1,1].map(s=>{const g=limb(.86,.085,cloth,body,s*.13,.9,0);box(.14,.09,.27,wood,0,-.85,-.07,g);return g});
const arms=[-1,1].map(s=>{const g=limb(.66,.055,cloth,body,s*.3,1.37,-.05);const h=new THREE.Mesh(new THREE.SphereGeometry(.058,10,8),skin);h.position.y=-.68;g.add(h);return g});


/* ---------- tủ, hộp thiếc, mảnh gương, vạch bệ cửa, núm số ---------- */
box(.8,1.9,1.3,dark,-3.6,.95,-41.2);for(const z of[-41.5,-40.9])box(.04,.5,.04,brass,-3.18,1,z);box(.9,.08,1.4,wood,-3.6,1.94,-41.2);
const tin=new THREE.Group();S.add(tin);box(.3,.16,.22,new THREE.MeshStandardMaterial({color:0x9aa4ad,metalness:.7,roughness:.4,emissive:0x1c2430}),0,.08,0,tin);
const TIN_TOP=V(-3.3,1.98,-41.2),TIN_FLOOR=V(-2.85,.01,-41.2);tin.position.copy(TIN_TOP);
const shardMat=new THREE.MeshStandardMaterial({color:0xcfe0ff,metalness:.9,roughness:.15,emissive:0x2a3a5c,side:THREE.DoubleSide});
function shardMesh(){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute([-.11,0,.05,.12,0,.02,-.02,0,-.13],3));g.computeVertexNormals();return new THREE.Mesh(g,shardMat)}
const shard=shardMesh();shard.position.set(-.45,.02,-38.3);S.add(shard);
const hole=new THREE.Mesh(new THREE.CircleGeometry(.2,3),new THREE.MeshBasicMaterial({color:0x05070a}));hole.position.set(-3.91,.75,-37.68);hole.rotation.y=Math.PI/2;S.add(hole);
const marks=new THREE.Mesh(new THREE.PlaneGeometry(.7,.16),new THREE.MeshBasicMaterial({transparent:true,opacity:0,depthWrite:false}));marks.position.set(-2,1.14,-42.69);marks.rotation.x=-Math.PI/2.6;S.add(marks);
function drawMarks(n){marks.material.map=tex(280,64,(g,w,h)=>{g.strokeStyle='#ffe2b0';g.lineWidth=5;for(let i=0;i<n;i++){g.beginPath();g.moveTo(30+i*24,10);g.lineTo(24+i*24,54);g.stroke()}});marks.material.needsUpdate=true}
const knob=new THREE.Mesh(new THREE.CylinderGeometry(.035,.035,.03,12),brass);knob.rotation.x=Math.PI/2;knob.position.set(.14,.09,.155);knob.visible=false;lockbox.add(knob);
const lampOnTable=()=>{lamp.position.set(.12,.95,-38.75);lampIn.rotation.set(0,0,0);lamp.scale.setScalar(.85)};

return {sky,glass,rainT,pics,door,exitDoor,papers,lockbox,lid,lamp,lampIn,lampL,LAMP,dropLamp,lampOnTable,body,legs,arms,
  tin,TIN_TOP,TIN_FLOOR,shard,shardMesh,hole,marks,drawMarks,knob,art:pics};
}
