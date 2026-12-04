import * as THREE from 'three';
import { DOOR_LIGHT } from './config';

/**
 * Stand-in for the real character: a cylinder body with a sphere head (plus thin arms, choker and round glasses so the
 * pose reads). It is honest placeholder geometry — the page labels it — and every pose is a plain function of the
 * inputs below, so scroll scrubbing works both ways. Swap this module for the GLB + AnimationMixer later.
 */
export type DummyPose = {
  k: number;        // 0 stand … 1 kneel
  bow: number;      // head bowed 0..1
  turn: number;     // head yaw (rad), negative = to the left
  snap: number;     // 0..1 head snapped up, looking at camera
  nudge: number;    // -1..1 head-pat sway
  breathe: number;  // time in seconds, drives idle breathing
  sil: number;      // 0 lit … 1 pure silhouette (back-lit)
  crossed: number;  // arms crossed 0..1 (final pose)
  push: number;     // arms pushing the doors apart 0..1
  reach: number;    // right arm reaching toward the viewer 0..1
  hip: number;      // hip-dip 0..1
  alpha: number;
  warm: number;     // 0..1 rim light tints to DOOR_LIGHT (act V silhouette)
  refl: number;     // wet-floor reflection strength 0..1
};

export const defaultPose = (): DummyPose => ({ k: 0, bow: 0, turn: 0, snap: 0, nudge: 0, breathe: 0, sil: 0, crossed: 0, push: 0, reach: 0, hip: 0, alpha: 0, warm: 0, refl: 0 });

const VERT = /* glsl */`
  varying vec3 vN; varying vec3 vV; varying vec3 vW;
  void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vN=normalize(mat3(modelMatrix)*normal); vV=normalize(cameraPosition-w.xyz); gl_Position=projectionMatrix*viewMatrix*w; }`;
const FRAG = /* glsl */`
  precision highp float; varying vec3 vN; varying vec3 vV; varying vec3 vW;
  uniform float uSil,uAlpha,uRefl,uTime; uniform vec3 uKey,uRim;
  void main(){
    vec3 n=normalize(vN), v=normalize(vV);
    float fr=pow(1.-clamp(dot(n,v),0.,1.),4.2);
    float side=pow(clamp(dot(n,normalize(uKey))*.5+.5,0.,1.),2.2);
    vec3 silver=uRim;
    vec3 base=mix(vec3(.011,.013,.019),vec3(0.),uSil);
    base+=vec3(.05,.04,.09)*clamp(dot(n,vec3(0.,.3,1.)),0.,1.)*(1.-uSil)*.18;                      // ink-violet fill
    vec3 r=reflect(-normalize(uKey),n); float spec=pow(clamp(dot(r,v),0.,1.),38.);
    vec3 col=base+silver*fr*(.35+side*2.4+uSil*1.2)+silver*spec*.5*(1.-uSil*.4);
    float a=uAlpha;
    if(uRefl>.5){ a*=.17*exp(vW.y*1.4); col*=.8; }
    gl_FragColor=vec4(col,a);
  }`;

function mkMat(refl: boolean) {
  return new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: !refl,
    uniforms: { uSil: { value: 0 }, uAlpha: { value: 1 }, uRefl: { value: refl ? 1 : 0 }, uTime: { value: 0 }, uKey: { value: new THREE.Vector3(-.7, .55, -.6) }, uRim: { value: new THREE.Color(.80, .85, .92) } },
  });
}

function build(mat: THREE.ShaderMaterial) {
  const rig = new THREE.Group();
  const body = new THREE.Group(); rig.add(body);
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(.27, .31, 1.45, 40, 1), mat); torso.position.y = .725; body.add(torso);
  const hipBand = new THREE.Mesh(new THREE.TorusGeometry(.31, .012, 8, 48), mat); hipBand.rotation.x = Math.PI / 2; hipBand.position.y = .62; body.add(hipBand);
  const neck = new THREE.Group(); rig.add(neck);
  const head = new THREE.Mesh(new THREE.SphereGeometry(.25, 48, 32), mat); neck.add(head);
  const choker = new THREE.Mesh(new THREE.TorusGeometry(.115, .02, 10, 32), mat); choker.rotation.x = Math.PI / 2; choker.position.y = -.27; neck.add(choker);
  const rim = new THREE.MeshBasicMaterial({ color: new THREE.Color(.9, .95, 1.0), transparent: true }); // thin metal frames
  const lens = (x: number) => { const m = new THREE.Mesh(new THREE.TorusGeometry(.062, .0045, 8, 40), rim); m.position.set(x, .02, .236); return m; };
  const gl = new THREE.Group(); gl.add(lens(-.09), lens(.09));
  const bridge = new THREE.Mesh(new THREE.CylinderGeometry(.0035, .0035, .05, 6), rim); bridge.rotation.z = Math.PI / 2; bridge.position.set(0, .03, .24); gl.add(bridge);
  head.add(gl);
  const armGeo = new THREE.CylinderGeometry(.045, .04, .85, 16).translate(0, -.425, 0);
  const armL = new THREE.Mesh(armGeo, mat), armR = new THREE.Mesh(armGeo, mat); rig.add(armL, armR);
  // crossed arms (final pose): two forearms laid across the chest in an X + two fists, upper arms fold down to the elbows
  const foreGeo = new THREE.CylinderGeometry(.043, .04, .56, 16).rotateZ(Math.PI / 2);
  const foreL = new THREE.Mesh(foreGeo, mat), foreR = new THREE.Mesh(foreGeo, mat);
  const fistL = new THREE.Mesh(new THREE.SphereGeometry(.05, 16, 12), mat), fistR = new THREE.Mesh(new THREE.SphereGeometry(.05, 16, 12), mat);
  const cross = new THREE.Group(); cross.add(foreL, foreR, fistL, fistR); rig.add(cross);
  return { rig, body, torso, hipBand, neck, head, choker, rim, armL, armR, cross, foreL, foreR, fistL, fistR };
}

export function createDummy() {
  const mat = mkMat(false), matR = mkMat(true);
  const warmRim = new THREE.Color(), warmCol = new THREE.Color(DOOR_LIGHT);
  const A = build(mat), B = build(matR);
  const root = new THREE.Group(); root.add(A.rig);
  const refl = new THREE.Group(); refl.scale.y = -1; refl.add(B.rig); root.add(refl);

  function apply(s: ReturnType<typeof build>, p: DummyPose) {
    const H = 1.45 * (1 - .4 * p.k) * (1 + Math.sin(p.breathe * 1.5) * .004);
    const lean = p.k * .3 + p.hip * .0 - p.snap * .12 * p.k;
    s.body.scale.y = (1 - .4 * p.k) * (1 + Math.sin(p.breathe * 1.5) * .004); s.body.rotation.x = lean; s.body.rotation.z = p.hip * .05;
    s.hipBand.visible = true;
    const top = new THREE.Vector3(Math.sin(p.hip * .05) * -H, Math.cos(lean) * H, Math.sin(lean) * H);
    s.neck.position.set(top.x * 0 + p.hip * .03, top.y + .28, top.z);
    const look = 1 - p.snap;
    s.neck.rotation.set(p.bow * .75 * look - p.snap * .12, p.turn * look, p.nudge * .16 * look + Math.sin(p.breathe * 9) * .03 * Math.abs(p.nudge));
    const sh = H * .9, rest = .07;
    const sp = THREE.MathUtils.lerp(rest, 1.42, p.push);
    const cr = p.crossed;
    s.armL.position.set(-.34, sh, top.z * .85); s.armR.position.set(.34, sh, top.z * .85);
    s.armL.rotation.set(THREE.MathUtils.lerp(p.bow * .2 * p.k, -.95, cr), 0, sp); s.armR.rotation.set(THREE.MathUtils.lerp(-p.reach * 1.5 + p.bow * .2 * p.k, -.95, cr), 0, -sp);
    s.armL.scale.y = s.armR.scale.y = THREE.MathUtils.lerp(1, .47, cr);   // upper arm shortens to shoulder → elbow
    s.cross.visible = cr > .02;
    const ey = H * .72, ez = top.z * .8 + .34;                                      // elbow height / depth in front of the torso
    s.foreL.position.set(-.07, ey + .035, ez); s.foreL.rotation.z = .16;        // left forearm: elbow (left) → across to the right
    s.foreR.position.set(.07, ey - .035, ez + .045); s.foreR.rotation.z = -.16; // right forearm in front of it
    s.fistL.position.set(.2, ey + .035 + .045, ez); s.fistR.position.set(-.2, ey - .035 - .045, ez + .045);
    s.rim.opacity = p.alpha * (1 - p.sil * .4);
  }

  function update(p: DummyPose) {
    apply(A, p); apply(B, p);
    mat.uniforms.uSil.value = matR.uniforms.uSil.value = p.sil;
    warmRim.set(.80, .85, .92).lerp(warmCol, p.warm); (mat.uniforms.uRim.value as THREE.Color).copy(warmRim); (matR.uniforms.uRim.value as THREE.Color).copy(warmRim);
    mat.uniforms.uAlpha.value = p.alpha; matR.uniforms.uAlpha.value = p.alpha * p.refl;
    refl.visible = p.refl > .01; root.visible = p.alpha > .004;
  }
  const headObj = A.head;
  return { root, update, head: headObj };
}

/** Wet black floor: only a faint silver streak and a soft pool; the mirrored dummy supplies the reflection. */
export function createFloor() {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uOp: { value: 0 }, uT: { value: 0 } },
    vertexShader: 'varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: `precision highp float; varying vec3 vW; uniform float uOp,uT;
      float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
      float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
      void main(){ vec2 q=vW.xz; float r=length(q);
        float rip=n(q*3.+uT*.05)*.6+n(q*9.-uT*.08)*.4;
        float pool=exp(-r*r*.45)*.06*(.6+rip*.8);
        float streak=exp(-q.x*q.x*6.)*exp(-max(q.y,0.)*.5)*.07*(.5+rip);
        float fade=smoothstep(7.,1.5,r);
        gl_FragColor=vec4(vec3(.55,.62,.75)*(pool+streak)*uOp,fade*uOp*(pool+streak)*4.); }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(24, 24).rotateX(-Math.PI / 2), mat); mesh.renderOrder = -1;
  return { mesh, mat };
}

/** Sparse silver dust with per-particle twinkle (>= 3 device px, <= 2.4 Hz, never a full on/off flash). */
export function createDust(count = 520) {
  const pos = new Float32Array(count * 3), seed = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    pos.set([(Math.random() - .5) * 9, Math.random() * 4.2 - .2, (Math.random() - .5) * 7], i * 3);
    seed.set([Math.random() * 6.283, .5 + Math.random() * 1.9], i * 2);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 2));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: { value: 0 }, uOp: { value: 0 }, uDpr: { value: 1 }, uCalm: { value: 1 } },
    vertexShader: `attribute vec2 aSeed; uniform float uT,uDpr,uCalm; varying float vA;
      void main(){ vec3 p=position; p.y+=sin(uT*.07*aSeed.y+aSeed.x)*.18*uCalm; p.x+=cos(uT*.05*aSeed.y+aSeed.x)*.12*uCalm;
        float tw=.6+.4*sin(uT*aSeed.y*1.2*uCalm+aSeed.x); vA=tw*(.45+.55*fract(aSeed.x*7.3));
        vec4 mv=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mv; gl_PointSize=max(3.,(2.2+aSeed.y)*uDpr); }`,
    fragmentShader: 'precision highp float; varying float vA; uniform float uOp; void main(){ float d=length(gl_PointCoord-.5); float a=smoothstep(.5,.2,d); gl_FragColor=vec4(vec3(.78,.84,.95)*vA*uOp*1.4,a*vA*uOp); }',
  });
  const pts = new THREE.Points(g, mat); pts.frustumCulled = false;
  return { pts, mat };
}
