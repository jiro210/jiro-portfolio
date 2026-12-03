import * as THREE from 'three';

/** Procedural eye (screen-space quad): iris follows `look`, blinks, can snap to a wide fierce stare. */
export function createEye() {
  const u = {
    uTime: { value: 0 }, uAspect: { value: 1 }, uLook: { value: new THREE.Vector2() }, uOpen: { value: 1 }, uSnap: { value: 0 },
    uZoom: { value: 1 }, uAlpha: { value: 1 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: /* glsl */`
      precision highp float; varying vec2 vUv;
      uniform float uTime,uAspect,uOpen,uSnap,uZoom,uAlpha; uniform vec2 uLook;
      float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
      float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
      void main(){
        vec2 q=(vUv-.5)*vec2(uAspect,1.)/uZoom;
        float w=.34, x=q.x/w; float lid=max(1.-x*x,0.);
        float open=uOpen*(1.+uSnap*.55);
        float up=.15*lid*open, lo=.095*lid*(.6+.4*open);
        float inside=step(abs(x),1.)*step(q.y,up)*step(-lo,q.y);
        // iris
        vec2 c=uLook*vec2(.11,.05); vec2 r=q-c; float rr=length(r);
        float irisR=.104-uSnap*.012, pupilR=.040*(1.+.25*sin(uTime*1.3))*(1.-uSnap*.35);
        float ang=atan(r.y,r.x);
        float fib=n(vec2(ang*7.,rr*40.))*.6+n(vec2(ang*19.,rr*80.))*.4;
        vec3 irisCol=mix(vec3(.18,.22,.12),vec3(.52,.55,.30),smoothstep(pupilR,irisR,rr)*(.5+.5*fib));
        irisCol=mix(irisCol,vec3(.06,.09,.07),smoothstep(irisR*.78,irisR,rr)); // limbal ring
        vec3 sclera=vec3(.72,.70,.70)*(.55+.45*smoothstep(1.,.2,abs(x)));
        vec3 col=sclera;
        float irisMask=smoothstep(irisR,irisR-.006,rr);
        col=mix(col,irisCol,irisMask);
        col=mix(col,vec3(0.),smoothstep(pupilR,pupilR-.004,rr));
        // cornea highlights
        col+=vec3(1.)*smoothstep(.014,.004,length(q-c-vec2(.034,.03)))*.95;
        col+=vec3(.7,.85,1.)*smoothstep(.02,.006,length(q-c+vec2(.04,.025)))*.25;
        // lid shadow
        float edgeU=smoothstep(0.,.05,up-q.y), edgeL=smoothstep(0.,.03,q.y+lo);
        col*=mix(.18,1.,edgeU)*mix(.45,1.,edgeL);
        col*=.82+.18*smoothstep(1.,.0,abs(x));
        // dark lash line on the upper lid
        float lash=smoothstep(.012,0.,abs(q.y-up))*step(abs(x),1.02);
        // skin around the eye, fading to ink
        float skinD=length(q*vec2(.8,1.25));
        vec3 skin=vec3(.11,.08,.075)*smoothstep(.55,.12,skinD)*(.6+.4*n(q*60.));
        float lensIn=smoothstep(.42,.36,length(q*vec2(1.,1.04)));
        skin*=mix(1.,.06,lensIn);
        vec3 outc=mix(skin,vec3(0.),lash*.9);
        vec3 fin=mix(outc,col,inside)+vec3(.02,.03,.05)*smoothstep(.5,.0,skinD)*.4*(1.-lensIn);
        fin*=smoothstep(.62,.18,length(q*vec2(.75,1.)));   // ink vignette
        // round spectacle frame + lens glare (storyboard shot 01)
        float rd=length(q*vec2(1.,1.04));
        float rim=smoothstep(.0075,.0,abs(rd-.40))*smoothstep(.62,.3,length(q));
        float lens=smoothstep(.40,.34,rd);
        float glare=smoothstep(.05,.0,abs((q.x*.7+q.y)-.16+.05*sin(uTime*.4)))*lens*.10;
        fin+=vec3(.62,.68,.74)*rim*(.35+.65*smoothstep(-.4,.4,q.x+q.y))+vec3(.55,.75,1.)*glare;
        fin+=vec3(.004,.008,.012)*lens;
        gl_FragColor=vec4(fin,uAlpha);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); mesh.frustumCulled = false; mesh.renderOrder = 1;
  return { mesh, u };
}
