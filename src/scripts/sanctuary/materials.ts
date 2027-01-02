/**
 * Surfaces of the set. Everything is written straight in display (sRGB) values, the renderer does no colour conversion.
 * The two textures are baked once on the GPU, so the background downloads no images.
 */
import type * as T from 'three';
import { REF } from './layout';

type Three = typeof import('three');

/** Shared with the post effect: the colour of the air, described in reference-picture pixels, and how thick it gets. */
export const HAZE = /* glsl */ `
vec2 refPixel(vec3 dir){ return vec2(${REF.cx}. + dir.x/-dir.z*${REF.f}., ${REF.horizon}. - dir.y/-dir.z*${REF.f}.); }
float blob(vec2 p, vec2 c, vec2 r){ vec2 q=(p-c)/r; return exp(-dot(q,q)); }
vec3 hazeColor(vec2 p){
  vec3 col=mix(vec3(.096,.122,.140), vec3(.150,.186,.208), smoothstep(-40.,440.,p.y));
  col+=vec3(.205,.248,.275)*blob(p, vec2(655.,405.), vec2(240.,210.));
  col+=vec3(.044,.058,.064)*blob(p, vec2(760.,60.), vec2(420.,240.));
  col+=vec3(.130,.160,.180)*blob(p, vec2(610.,215.), vec2(130.,170.));
  col+=vec3(.062,.080,.096)*blob(p, vec2(940.,400.), vec2(340.,300.));
  col+=vec3(.022,.004,.034)*blob(p, vec2(1060.,460.), vec2(200.,170.));
  col*=1.-.55*smoothstep(330.,-120.,p.x)-.35*smoothstep(1050.,1500.,p.x);
  return col;
}
float hazeAmount(float dist){ return 1.-exp(-pow(max(dist-11.,0.)/63., 1.3)); }
`;

const PERIODIC = /* glsl */ `
float h2(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vn(vec2 p, float per){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  vec2 a=mod(i,per), b=mod(i+1.,per);
  return mix(mix(h2(a),h2(vec2(b.x,a.y)),f.x), mix(h2(vec2(a.x,b.y)),h2(b),f.x), f.y); }
float fbm(vec2 uv, float per){ float s=0., a=.5; for(int i=0;i<5;i++){ s+=a*vn(uv*per,per); per*=2.; a*=.52; } return s; }
`;

function bake(THREE: Three, renderer: T.WebGLRenderer, size: number, fragment: string): T.WebGLRenderTarget {
  const target = new THREE.WebGLRenderTarget(size, size, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
  target.texture.anisotropy = 4;
  const geometry = new THREE.PlaneGeometry(2, 2);
  const material = new THREE.ShaderMaterial({ vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: PERIODIC + fragment });
  renderer.setRenderTarget(target);
  renderer.render(new THREE.Mesh(geometry, material), new THREE.Camera());
  renderer.setRenderTarget(null);
  geometry.dispose();
  material.dispose();
  return target;
}

/** rg = surface slope, b = roughness, a = tone. Tilted Voronoi plates give broken, flat-faced stone with hairline joints. */
export const rockTexture = (THREE: Three, renderer: T.WebGLRenderer, size: number) => bake(THREE, renderer, size, /* glsl */ `
  varying vec2 vUv;
  vec2 h22(vec2 p){ return vec2(h2(p), h2(p+17.17)); }
  float plates(vec2 uv, float per){
    vec2 p=uv*per, i=floor(p), f=fract(p);
    float d1=9., d2=9.; vec2 r1=vec2(0.), id=vec2(0.);
    for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){
      vec2 g=vec2(x,y), c=mod(i+g,per), r=g+h22(c)-f;
      float d=dot(r,r);
      if(d<d1){ d2=d1; d1=d; r1=r; id=c; } else if(d<d2) d2=d;
    }
    vec2 tilt=h22(id+3.1)-.5;
    return dot(-r1,tilt)*.9 + h2(id+9.7)*.12 - (1.-smoothstep(0.,.035,sqrt(d2)-sqrt(d1)))*.035*h2(id+5.3);
  }
  float height(vec2 uv){
    vec2 w=vec2(fbm(uv+.31,6.), fbm(uv+.77,6.))-.5;
    float strata=vn(vec2(uv.x*3.+w.x, (uv.y*3.+uv.x+w.y*1.4)*9.), 27.);
    float crack=pow(1.-abs(fbm(uv+w*.4+.2,5.)*2.-1.), 18.);
    return plates(uv+w*.13,3.)/3.*1.35 + plates(uv+w*.08+.41,8.)/8.*.5 - crack*.014 + strata*.006 + fbm(uv+.19,16.)*.009 + fbm(uv+.6,96.)*.005;
  }
  void main(){
    float e=1./${size}.;
    float h=height(vUv), hx=height(vUv+vec2(e,0.)), hy=height(vUv+vec2(0.,e));
    vec2 slope=clamp(vec2(h-hx,h-hy)/e*.8, -1., 1.);
    float rough=clamp(smoothstep(.34,.66,fbm(vUv+.63,6.))*.75+fbm(vUv+.4,48.)*.35-.05, .08, 1.);
    float tone=fbm(vUv+.9,7.)*.8+fbm(vUv+.1,60.)*.35;
    gl_FragColor=vec4(slope*.5+.5, rough, clamp(tone,0.,1.));
  }
`);

/** Four independent soft noises, for fog, puddles and light. */
export const noiseTexture = (THREE: Three, renderer: T.WebGLRenderer) => bake(THREE, renderer, 512, /* glsl */ `
  varying vec2 vUv;
  void main(){ gl_FragColor=vec4(fbm(vUv,4.), fbm(vUv+.37,6.), fbm(vUv+.71,8.), fbm(vUv+.13,24.)); }
`);

export type Shared = {
  uRock: { value: T.Texture | null };
  uNoise: { value: T.Texture | null };
  uReflect: { value: T.Texture | null };
  uRes: { value: T.Vector2 };
  uMirror: { value: number };
  uTime: { value: number };
};

export function stoneMaterial(THREE: Three, u: Shared): T.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uRock: u.uRock, uMirror: u.uMirror },
    vertexShader: /* glsl */ `
      attribute vec3 aLook; varying vec3 vW; varying vec3 vN; varying vec3 vLook;
      void main(){ vLook=aLook; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vN=mat3(modelMatrix)*normal; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: HAZE + /* glsl */ `
      uniform sampler2D uRock; uniform float uMirror;
      varying vec3 vW; varying vec3 vN; varying vec3 vLook;
      float spec(vec3 n, vec3 v, vec3 l, float rough){
        vec3 h=normalize(l+v);
        float gloss=mix(150.,7.,rough);
        return pow(max(dot(n,h),0.),gloss)*(gloss+8.)/70.*(1.-rough*.72)*step(0.,dot(n,l));
      }
      void main(){
        vec3 p=vW, v=normalize(cameraPosition-vW), n=normalize(vN);
        if(uMirror>.5){ p.y=-p.y; v.y=-v.y; n.y=-n.y; }
        // triplanar: broad breaks + fine grain
        vec3 w=pow(abs(n),vec3(4.)); w/=w.x+w.y+w.z;
        vec4 ax=texture2D(uRock,p.zy*.19), ay=texture2D(uRock,p.xz*.19), az=texture2D(uRock,p.xy*.19);
        vec4 bx=texture2D(uRock,p.zy*.83+.37), by=texture2D(uRock,p.xz*.83+.37), bz=texture2D(uRock,p.xy*.83+.37);
        vec2 sx=(ax.rg*2.-1.)*1.05+(bx.rg*2.-1.)*.28, sy=(ay.rg*2.-1.)*1.05+(by.rg*2.-1.)*.28, sz=(az.rg*2.-1.)*1.05+(bz.rg*2.-1.)*.28;
        n=normalize(n + (w.x*vec3(0.,sx.y,sx.x) + w.y*vec3(sy.x,0.,sy.y) + w.z*vec3(sz.x,sz.y,0.))*vLook.x);
        vec4 a=ax*w.x+ay*w.y+az*w.z, b=bx*w.x+by*w.y+bz*w.z;
        float rough=clamp(a.b*.65+b.b*.45-.08, .06, 1.);
        float albedo=mix(.022,.105, a.a*.65+b.a*.35);
        vec3 tint=vec3(.88,.98,1.12);

        vec3 col=albedo*tint*mix(.35,1.05, n.y*.5+.5);
        // cold key from high on the right: the wet highlights
        vec3 l1=normalize(vec3(.62,.62,.34));
        col+=albedo*tint*max(dot(n,l1),0.)*1.15;
        col+=vec3(.52,.60,.70)*spec(n,v,l1,rough)*.42*vLook.y;
        vec3 l3=normalize(vec3(.25,.95,.1));
        col+=vec3(.40,.47,.56)*spec(n,v,l3,rough*.8)*.3*vLook.y;
        // the opening the shafts come from, behind the second pillar
        vec3 to=vec3(-4.,19.,-31.)-p; float r=length(to); vec3 l2=to/r;
        float fall=1./(1.+r*r*.0016);
        col+=vec3(.36,.44,.52)*(max(dot(n,l2),0.)*(albedo*5.+.05)+spec(n,v,l2,rough)*.22)*fall;
        vec3 to4=vec3(.6,6.2,-3.2)-p; float r4=length(to4); vec3 l4=to4/r4;
        float near=1./(1.+r4*r4*.045);
        col+=vec3(.55,.63,.74)*(max(dot(n,l4),0.)*(albedo*2.4+.02)+spec(n,v,l4,rough*.85)*.55+spec(n,v,l4,.86)*.8)*near*max(vLook.y-.45,0.);
        // wet film: mirrors the sky at grazing angles
        float fres=pow(1.-max(dot(n,v),0.),4.);
        vec3 refl=reflect(-v,n);
        vec3 env=mix(vec3(.04,.05,.064), vec3(.25,.31,.37), smoothstep(-.1,.9,refl.y))+vec3(.20,.25,.30)*pow(max(dot(refl,normalize(vec3(.2,.25,-1.))),0.),3.);
        col+=env*(fres*.7+.045)*(1.-rough*.75)*vLook.y;
        col*=vLook.z*mix(.45,1.,smoothstep(0.,1.6,p.y));      // grime and contact shadow at the foot
        float alpha=1.;
        if(uMirror>.5){ vec3 d=vW-cameraPosition; col=mix(col, hazeColor(refPixel(d)), hazeAmount(length(d))); }
        gl_FragColor=vec4(col,alpha);
      }`,
  });
}

export function floorMesh(THREE: Three, u: Shared): T.Mesh {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(260, 110), new THREE.ShaderMaterial({
    uniforms: { uNoise: u.uNoise, uRock: u.uRock, uReflect: u.uReflect, uRes: u.uRes, uTime: u.uTime },
    vertexShader: 'varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: HAZE + /* glsl */ `
      uniform sampler2D uNoise,uRock,uReflect; uniform vec2 uRes; uniform float uTime;
      varying vec3 vW;
      void main(){
        vec3 p=vW, toCam=cameraPosition-p, v=normalize(toCam);
        float wide=texture2D(uNoise,p.xz*.021).r, fine=texture2D(uNoise,p.xz*.12).g;
        float puddle=smoothstep(.42,.5, wide*.6+fine*.4);
        vec4 rock=texture2D(uRock,p.xz*.13);
        vec2 slope=(rock.rg*2.-1.);
        vec2 ripple=vec2(texture2D(uNoise,p.xz*.35+uTime*.006).b, texture2D(uNoise,p.xz*.35-uTime*.005).r)-.5;
        vec2 bend=ripple*mix(.012,.003,puddle)+slope*mix(.016,.0015,puddle);
        vec2 uv=gl_FragCoord.xy/uRes+bend*vec2(.5,1.);
        float lod=mix(3.2,.2,puddle);
        // stretched vertically, as on a wet floor
        vec4 refl=textureLod(uReflect,uv,lod)*.5
                 +textureLod(uReflect,uv+vec2(0.,.012*(1.2-puddle)),lod+.5)*.25
                 +textureLod(uReflect,uv-vec2(0.,.012*(1.2-puddle)),lod+.5)*.25;
        vec3 dir=-toCam; dir.y=-dir.y;
        vec3 sky=refl.rgb+hazeColor(refPixel(dir))*(1.-refl.a);
        float fres=mix(.46,.96, pow(1.-clamp(v.y,0.,1.),4.));
        vec3 base=vec3(.022,.028,.036)+(rock.a-.5)*.045;
        vec3 col=base*(1.-fres)+sky*fres*mix(.48,1.22,puddle);
        col+=vec3(.2,.25,.31)*pow(max(rock.a-.52,0.)*2.4,3.)*(1.-puddle);
        col+=vec3(.10,.13,.16)*exp(-pow((p.x-1.)/9.,2.))*exp(-pow((p.z+34.)/12.,2.))*(.4+fine);   // light lying on the far floor   // glints on the grit
        gl_FragColor=vec4(col,1.);
      }`,
  }));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.z = -50;
  return mesh;
}

/** Motes in the air: mostly faint dust, a few that catch the light. Drawn over the graded picture. */
export function dustPoints(THREE: Three, u: Shared, count: number, uScale: { value: number }): T.Points {
  let seed = 11;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const position: number[] = [], extra: number[] = [];
  for (let i = 0; i < count; i += 1) {
    const depth = 7 + random() * random() * 40;
    position.push((random() - 0.4) * depth * 1.5, random() * (2 + depth * 0.45), -depth);
    extra.push(random(), random(), i % 40 === 0 ? 1 : 0);
  }
  for (const [px, py, depth] of [[1156, 184, 12], [1240, 260, 13], [862, 376, 16], [1082, 377, 14], [801, 546, 18], [988, 667, 8], [1071, 741, 7], [1278, 470, 10]]) {
    position.push((px - REF.cx) / REF.f * depth, REF.eye + (REF.horizon - py) / REF.f * depth, -depth);
    extra.push(random(), random(), 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('aSeed', new THREE.Float32BufferAttribute(extra, 3));
  const points = new THREE.Points(geometry, new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: u.uTime, uScale },
    vertexShader: /* glsl */ `
      uniform float uTime,uScale; attribute vec3 aSeed; varying float vA;
      void main(){
        vec3 p=position;
        float glow=aSeed.z, travel=1.-glow*.85;   // the bright ones only hover
        p.x+=sin(uTime*(.05+aSeed.x*.08)+aSeed.y*40.)*(.9*travel+.08);
        p.y+=sin(uTime*(.04+aSeed.y*.06)+aSeed.x*30.)*(.6*travel+.06);
        p.z+=sin(uTime*.07+aSeed.x*20.)*.5*travel;
        vec4 mv=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp(mix(.012+aSeed.x*.018, .07+aSeed.x*.05, glow)*uScale/-mv.z, 1., 11.);
        vA=mix(.10+aSeed.y*.2, .55+.35*sin(uTime*(.5+aSeed.y)+aSeed.x*30.), glow)*smoothstep(0.,.5,p.y);
      }`,
    fragmentShader: /* glsl */ `
      varying float vA;
      void main(){
        float r=length(gl_PointCoord-.5)*2.;
        gl_FragColor=vec4(vec3(.74,.83,.94), (exp(-r*r*9.)+.22*exp(-r*r*2.2))*(1.-smoothstep(.8,1.,r))*vA);
      }`,
  }));
  points.frustumCulled = false;
  return points;
}
