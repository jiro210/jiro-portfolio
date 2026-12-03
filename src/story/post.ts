import * as THREE from 'three';

/** One full-screen pass: radial blur + RGB split + digital noise + bloom-ish glow + vignette + ACES tone map. */
export class Post {
  rt: THREE.WebGLRenderTarget;
  private quad: THREE.Mesh;
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private scene = new THREE.Scene();
  u = {
    tDiffuse: { value: null as THREE.Texture | null }, uTime: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) },
    uCenter: { value: new THREE.Vector2(.5, .5) }, uBlur: { value: 0 }, uRGB: { value: 0 }, uNoise: { value: .04 },
    uGlitch: { value: 0 }, uFlash: { value: 0 }, uVig: { value: .55 }, uExpose: { value: 1 }, uDark: { value: 0 }, uBloom: { value: .35 }, uWarp: { value: new THREE.Vector3(.5, .5, 0) }, uAspect: { value: 1 }, uGrain: { value: 1 },
  };

  constructor(w: number, h: number) {
    this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: true });
    const mat = new THREE.ShaderMaterial({
      uniforms: this.u, depthTest: false, depthWrite: false,
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }',
      fragmentShader: /* glsl */`
        precision highp float; varying vec2 vUv;
        uniform sampler2D tDiffuse; uniform vec2 uRes, uCenter; uniform float uTime,uBlur,uRGB,uNoise,uGlitch,uFlash,uVig,uExpose,uDark,uBloom,uAspect,uGrain; uniform vec3 uWarp;
        float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
        vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
        void main(){
          vec2 uv=vUv; vec2 d=uv-uCenter;
          // cursor space-warp (lagged ~1 s): a soft bulge + swirl that smears the image under the lagged pointer
          { vec2 w=(uv-uWarp.xy)*vec2(uAspect,1.); float r2=dot(w,w); float k=exp(-r2*26.)*uWarp.z;
            uv-= (uv-uWarp.xy)*k*.35; uv+=vec2(-w.y,w.x)*k*.05/vec2(uAspect,1.); }
          d=uv-uCenter;
          // horizontal glitch bands
          float band=floor(uv.y*28.+uTime*9.); float g=step(.86,hash(vec2(band,floor(uTime*12.))))*uGlitch;
          uv.x+=g*(hash(vec2(band,1.))-.5)*.09;
          vec3 col=vec3(0.); const int N=10;
          for(int i=0;i<N;i++){
            float t=float(i)/float(N-1);
            vec2 su=uv-d*uBlur*t;
            vec2 ca=normalize(d+1e-5)*uRGB*(.35+t);
            col+=vec3(texture2D(tDiffuse,su+ca).r,texture2D(tDiffuse,su).g,texture2D(tDiffuse,su-ca).b);
          }
          col/=float(N);
          // cheap glow: wide taps of the bright part
          vec3 glow=vec3(0.);
          for(int i=0;i<8;i++){ float a=float(i)*.785398; vec2 o=vec2(cos(a),sin(a))*(.012+.02*float(i%2))*vec2(uRes.y/uRes.x,1.);
            glow+=max(texture2D(tDiffuse,uv+o).rgb-1.,0.)+max(texture2D(tDiffuse,uv+o*2.6).rgb-1.,0.); }
          col+=glow*(uBloom/8.);
          col+=(hash(uv*uRes+fract(uTime)*91.)-.5)*uNoise*(1.+g*3.)*uGrain;
          col*=1.-uVig*dot(d,d)*1.6;
          col=col*uExpose+uFlash*(.05+.95*exp(-dot(d,d)*14.));
          col=aces(col);
          col*=1.-uDark;
          gl_FragColor=vec4(pow(col,vec3(1./2.2)),1.);
        }`,
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }
  resize(w: number, h: number) { this.rt.setSize(w, h); this.u.uRes.value.set(w, h); }
  draw(r: THREE.WebGLRenderer) { this.u.tDiffuse.value = this.rt.texture; r.setRenderTarget(null); r.render(this.scene, this.cam); }
}
