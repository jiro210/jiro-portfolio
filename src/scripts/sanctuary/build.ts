/** Geometry and shaders of the "Dark Brutalist Sanctuary". Colours are written straight in sRGB (no tone mapping). */
import type * as T from 'three';

type Three = typeof import('three');
export type Uniforms = { uTime: { value: number }; uDpr: { value: number }; uScale: { value: number } };

const NOISE = /* glsl */ `
float hash(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float noise(vec3 x){ vec3 i=floor(x),f=fract(x); f=f*f*(3.-2.*f);
  return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z); }
`;
/** Exponential-squared fog shared by every surface, violet-leaning toward the left. */
const FOG = /* glsl */ `
vec3 fogColor(vec3 p){ return mix(vec3(.082,.064,.122), vec3(.118,.145,.188), smoothstep(-8.,6.,p.x)); }
float fogAmount(float d){ float f=d*.043; return 1.-exp(-f*f); }
`;
const WORLD_VERT = /* glsl */ `
varying vec3 vWorld; varying vec2 vUv;
void main(){ vUv=uv; vec4 w=modelMatrix*vec4(position,1.); vWorld=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }
`;

// x, base y, z, width, height, depth, turn, lean
const SLABS: number[][] = [
  [-9.6, 0, 1.0, 3.2, 12, 2.4, 0.35, 0.02],   // foreground, frames the dark left side
  [-6.4, 0, -7.5, 2.4, 10, 1.6, -0.2, -0.015],
  [-2.6, 0, -15, 2.8, 13, 2.0, 0.15, 0],
  [1.4, 0, -20, 2.2, 11, 1.8, -0.35, 0.02],
  [5.0, 0, -13, 2.6, 15, 2.0, 0.25, -0.02],
  [9.0, 0, -6, 2.6, 13, 2.2, -0.3, 0.025],
  [12.5, 0, -14, 3.6, 16, 2.6, 0.4, 0],
  [-12, 0, -18, 5, 17, 3, 0.1, 0],
  [7.4, -0.4, 3.2, 3.4, 1.5, 2.4, 0.6, 0.12],   // low broken blocks in the foreground
  [-6.2, -0.3, 3.8, 2.6, 1.0, 2.0, -0.5, -0.1],
];

/** All slabs merged into one geometry: chipped, bevelled, flat-shaded — one draw call. */
export function slabGeometry(THREE: Three): T.BufferGeometry {
  const wobble = (x: number, y: number, z: number) => Math.sin(x * 2.1 + y * 1.3) * Math.sin(y * 0.9 + z * 2.7) * Math.sin(z * 1.7 + x * 0.8);
  const all: number[] = [];
  const v = new THREE.Vector3(), core = new THREE.Vector3();
  SLABS.forEach(([x, y, z, w, h, d, turn, lean], index) => {
    const indexed = new THREE.BoxGeometry(w, h, d, 5, Math.max(4, Math.round(h * 1.4)), 4);
    const geometry = indexed.toNonIndexed();
    indexed.dispose();
    const position = geometry.getAttribute('position');
    const bevel = Math.min(0.22, h * 0.12);
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y + h / 2, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, turn, lean)),
      new THREE.Vector3(1, 1, 1),
    );
    for (let i = 0; i < position.count; i += 1) {
      v.fromBufferAttribute(position, i);
      core.set(
        THREE.MathUtils.clamp(v.x, -w / 2 + bevel, w / 2 - bevel),
        THREE.MathUtils.clamp(v.y, -h / 2 + bevel, h / 2 - bevel),
        THREE.MathUtils.clamp(v.z, -d / 2 + bevel, d / 2 - bevel),
      );
      v.sub(core).setLength(bevel).add(core);
      // chips: a function of the position only, so shared corners stay welded
      const chip = wobble(v.x + index * 3.1, v.y, v.z) * 0.14;
      v.x += chip; v.z += chip * 0.7; v.y += chip * 0.25;
      v.applyMatrix4(m);
      all.push(v.x, v.y, v.z);
    }
    geometry.dispose();
  });
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(all, 3));
  merged.computeVertexNormals();
  return merged;
}

export function slabMaterial(THREE: Three, mirror: boolean): T.ShaderMaterial {
  return new THREE.ShaderMaterial({
    defines: mirror ? { MIRROR: '' } : {},
    vertexShader: /* glsl */ `
      varying vec3 vWorld; varying vec3 vNormalW;
      void main(){
        vec4 w=modelMatrix*vec4(position,1.);
        vNormalW=normalize(mat3(modelMatrix)*normal);
        #ifdef MIRROR
          w.x+=sin(w.y*5.3+w.z)*.06*min(1.,-w.y*.5);   // ripple in the wet floor
        #endif
        vWorld=w.xyz; gl_Position=projectionMatrix*viewMatrix*w;
      }`,
    fragmentShader: NOISE + FOG + /* glsl */ `
      varying vec3 vWorld; varying vec3 vNormalW;
      void main(){
        vec3 p=vWorld;
        #ifdef MIRROR
          p.y=-p.y;
        #endif
        vec3 n=normalize(vNormalW), view=normalize(cameraPosition-vWorld);
        float grain=noise(p*5.)*.5+noise(p*vec3(1.6,.22,1.6))*.9+noise(p*.5)*.6;   // pores, rain streaks, stains
        vec3 col=mix(vec3(.022,.026,.038), vec3(.12,.14,.175), smoothstep(.35,1.9,grain));
        float key=max(dot(n,normalize(vec3(.55,.7,.15))),0.);
        col+=vec3(.17,.205,.265)*key*(.3+grain*.55);
        float rim=pow(1.-abs(dot(n,view)),3.5);
        col+=vec3(.55,.64,.80)*rim*smoothstep(-6.,8.,p.x)*.75;
        col+=vec3(.20,.25,.34)*pow(max(dot(reflect(-view,n),normalize(vec3(.55,.5,-.6))),0.),10.)*smoothstep(.45,.8,noise(p*vec3(3.,.5,3.)));
        col*=.55+.45*smoothstep(0.,2.2,p.y);                                        // contact darkening
        float dist=length(cameraPosition-vWorld);
        col=mix(col, fogColor(p), fogAmount(dist)*(1.-smoothstep(3.,14.,p.y)*.35));
        #ifdef MIRROR
          col*=1.05*(1.-smoothstep(0.,9.,p.y)*.55);
        #endif
        gl_FragColor=vec4(col,1.);
      }`,
  });
}

/** Full-screen backdrop: void above, a cold glow of haze behind the right half. */
export function skyMesh(THREE: Three): T.Mesh {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    depthWrite: false, depthTest: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,1.,1.); }',
    fragmentShader: NOISE + /* glsl */ `
      varying vec2 vUv;
      void main(){
        vec3 col=mix(vec3(.027,.023,.047), vec3(.016,.016,.028), smoothstep(.3,1.,vUv.y));
        float glow=exp(-dot((vUv-vec2(.72,.46))*vec2(1.9,1.7),(vUv-vec2(.72,.46))*vec2(1.9,1.7))*2.);
        col+=vec3(.17,.215,.295)*glow;
        col+=vec3(.05,.035,.085)*exp(-pow((vUv.y-.38)*4.,2.))*.6;
        col+=(hash(vec3(gl_FragCoord.xy,1.))-.5)/255.;   // dither, no banding
        gl_FragColor=vec4(col,1.);
      }`,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return mesh;
}

/** Wet floor: a dark film over the mirrored slabs, clearer inside puddles, with streaks of the shafts' light. */
export function floorMesh(THREE: Three, u: Uniforms): T.Mesh {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(90, 70), new THREE.ShaderMaterial({
    transparent: true, uniforms: { uTime: u.uTime },
    vertexShader: WORLD_VERT,
    fragmentShader: NOISE + FOG + /* glsl */ `
      uniform float uTime; varying vec3 vWorld;
      void main(){
        vec3 p=vWorld;
        float puddle=smoothstep(.42,.68,noise(vec3(p.x*.28,0.,p.z*.34))*.75+noise(vec3(p.x*1.1,0.,p.z*1.4))*.25);
        float grain=noise(vec3(p.x*5.,0.,p.z*5.));
        vec3 col=vec3(.022,.026,.038)+grain*.018;
        float streak=noise(vec3(p.x*2.4, uTime*.05, p.z*.12));
        float lit=exp(-pow((p.x-4.6-p.z*.05)/3.8,2.))*smoothstep(8.,-9.,p.z);
        col+=vec3(.34,.42,.55)*lit*smoothstep(.4,.85,streak)*(.4+puddle*.8);
        float f=fogAmount(length(cameraPosition-p));
        col=mix(col,fogColor(p),f);
        gl_FragColor=vec4(col, mix(mix(.74,.3,puddle),1.,f));
      }`,
  }));
  mesh.rotation.x = -Math.PI / 2;
  mesh.renderOrder = 1;
  return mesh;
}

// centre x, centre y, z, width, length, tilt (radians, negative = top leans right), strength
export const SHAFTS: number[][] = [
  [6.6, 5.4, -8.5, 3.6, 20, -0.68, 0.36],
  [9.4, 5.0, -10.5, 2.2, 22, -0.72, 0.28],
  [4.4, 5.8, -11.5, 1.5, 22, -0.64, 0.16],
];

export function shaftGroup(THREE: Three, u: Uniforms): T.Group {
  const group = new THREE.Group();
  const geometry = new THREE.PlaneGeometry(1, 1);
  SHAFTS.forEach(([x, y, z, width, length, tilt, strength], i) => {
    const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime: u.uTime, uStrength: { value: strength }, uSeed: { value: i * 7.3 } },
      vertexShader: WORLD_VERT,
      fragmentShader: NOISE + /* glsl */ `
        uniform float uTime,uStrength,uSeed; varying vec2 vUv; varying vec3 vWorld;
        void main(){
          float edge=pow(max(0.,1.-abs(vUv.x-.5)*2.),1.7);
          float ends=smoothstep(0.,.28,vUv.y)*(1.-smoothstep(.72,1.,vUv.y));
          float n=.62+.38*noise(vec3(vUv.x*7.+uSeed, vUv.y*1.6-uTime*.045, uTime*.03));
          float floorFade=smoothstep(0.,1.6,vWorld.y);
          vec3 col=mix(vec3(.79,.85,.93),vec3(.91,.94,1.),vUv.y);
          gl_FragColor=vec4(col, edge*ends*n*floorFade*uStrength);
        }`,
    }));
    mesh.position.set(x, y, z);
    mesh.scale.set(width, length, 1);
    mesh.rotation.z = tilt;
    mesh.renderOrder = 3;
    group.add(mesh);
  });
  return group;
}

/** Low drifting fog banks. */
export function fogGroup(THREE: Three, u: Uniforms): T.Group {
  const group = new THREE.Group();
  const geometry = new THREE.PlaneGeometry(44, 3.2);
  [[-1, 1.1, -10, 0.55], [2, 0.8, -3, 0.34], [-3, 0.6, 2.5, 0.2]].forEach(([x, y, z, strength], i) => {
    const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uTime: u.uTime, uStrength: { value: strength }, uSeed: { value: i * 11.7 } },
      vertexShader: WORLD_VERT,
      fragmentShader: NOISE + FOG + /* glsl */ `
        uniform float uTime,uStrength,uSeed; varying vec2 vUv; varying vec3 vWorld;
        void main(){
          float n=noise(vec3(vWorld.x*.34-uTime*.07+uSeed, vWorld.y*.9, uTime*.035))*.65+noise(vec3(vWorld.x*.9-uTime*.12, vWorld.y*2., uSeed))*.35;
          float body=smoothstep(0.,.3,vUv.y)*(1.-smoothstep(.3,1.,vUv.y))*(1.-smoothstep(.3,.5,abs(vUv.x-.5)));
          gl_FragColor=vec4(fogColor(vWorld)*1.35, smoothstep(.3,.8,n)*body*uStrength);
        }`,
    }));
    mesh.position.set(x, y, z);
    mesh.renderOrder = 2;
    group.add(mesh);
  });
  return group;
}

/** Floating motes, brighter where they cross a light shaft. */
export function dustPoints(THREE: Three, u: Uniforms, count: number): T.Points {
  let seed = 7;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const position: number[] = [], extra: number[] = [];
  for (let i = 0; i < count; i += 1) {
    position.push((random() - 0.5) * 24, random() * 10, -12 + random() * 19);
    extra.push(random(), random());
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('aSeed', new THREE.Float32BufferAttribute(extra, 2));
  const rays = SHAFTS.map(([x, y, , width, , tilt]) => new THREE.Vector4(x, y, tilt, width * 0.5));
  const points = new THREE.Points(geometry, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: u.uTime, uDpr: u.uDpr, uScale: u.uScale, uRays: { value: rays } },
    vertexShader: /* glsl */ `
      uniform float uTime,uDpr,uScale; uniform vec4 uRays[3]; attribute vec2 aSeed;
      varying float vAlpha; varying float vLit;
      void main(){
        vec3 p=position;
        p.x=mod(p.x-uTime*(.07+aSeed.x*.07)+12.,24.)-12.;
        p.y=mod(p.y-uTime*(.035+aSeed.y*.05),10.);
        p.x+=sin(uTime*.23+aSeed.y*30.)*.25;
        float lit=0.;
        for(int i=0;i<3;i++){
          vec2 d=p.xy-uRays[i].xy; vec2 across=vec2(cos(uRays[i].z), sin(uRays[i].z));
          lit=max(lit, 1.-smoothstep(uRays[i].w*.3, uRays[i].w, abs(dot(d,across))));
        }
        vec4 mv=viewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*mv;
        float depth=max(1.,-mv.z);
        gl_PointSize=clamp((.022+aSeed.x*aSeed.x*.05)*uScale/depth,1.5,16.)*uDpr;
        vLit=lit;
        vAlpha=(.16+aSeed.y*.25+lit*.45)*smoothstep(1.,4.,depth)*smoothstep(0.,.8,p.y)*(1.-smoothstep(8.5,10.,p.y));
      }`,
    fragmentShader: /* glsl */ `
      varying float vAlpha; varying float vLit;
      void main(){
        float r=length(gl_PointCoord-.5)*2.;
        float soft=1.-smoothstep(.25,1.,r);
        gl_FragColor=vec4(mix(vec3(.62,.68,.82),vec3(.93,.95,1.),vLit), soft*vAlpha);
      }`,
  }));
  points.frustumCulled = false;
  points.renderOrder = 4;
  return points;
}
