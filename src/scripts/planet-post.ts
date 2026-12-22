import type * as Three from 'three';

/**
 * Post-production for the worlds only (the sky and the black hole keep their own look):
 * the planets render into a buffer, the brightest parts bloom (sun, sunlit limbs, atmospheres),
 * then a filmic curve, a touch of edge colour fringing, a soft vignette and fine grain are applied
 * and the result is laid over the scene. The dark of space stays dark: only light that is really bright blooms.
 */
export function createPlanetPost(THREE: typeof Three) {
  const mk = (s = 1) => new THREE.WebGLRenderTarget(1, 1, { depthBuffer: s === 1, stencilBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  const scene = mk(1), ping = mk(0), pong = mk(0), small = mk(0), tiny = mk(0);
  const quadScene = new THREE.Scene();
  const cam = new THREE.Camera();
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  quad.frustumCulled = false;
  quadScene.add(quad);
  const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
  const bright = new THREE.ShaderMaterial({
    uniforms: { tex: { value: null } }, vertexShader: VS, depthTest: false, depthWrite: false,
    fragmentShader: 'uniform sampler2D tex; varying vec2 vUv; void main(){ vec4 c = texture2D(tex, vUv); float l = max(c.r, max(c.g, c.b)); float k = smoothstep(.62, 1.0, l); gl_FragColor = vec4(c.rgb * k, 1.0); }',
  });
  const blur = new THREE.ShaderMaterial({
    uniforms: { tex: { value: null }, dir: { value: new THREE.Vector2() } }, vertexShader: VS, depthTest: false, depthWrite: false,
    fragmentShader: `uniform sampler2D tex; uniform vec2 dir; varying vec2 vUv;
      void main(){
        vec3 s = texture2D(tex, vUv).rgb * .227027;
        s += (texture2D(tex, vUv + dir * 1.3846).rgb + texture2D(tex, vUv - dir * 1.3846).rgb) * .316216;
        s += (texture2D(tex, vUv + dir * 3.2308).rgb + texture2D(tex, vUv - dir * 3.2308).rgb) * .070270;
        gl_FragColor = vec4(s, 1.0);
      }`,
  });
  const comp = new THREE.ShaderMaterial({
    uniforms: { tex: { value: null }, glowA: { value: null }, glowB: { value: null }, res: { value: new THREE.Vector2(1, 1) }, time: { value: 0 }, bloom: { value: .8 } },
    vertexShader: VS, depthTest: false, depthWrite: false, transparent: true,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    fragmentShader: `uniform sampler2D tex, glowA, glowB; uniform vec2 res; uniform float time, bloom; varying vec2 vUv;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      vec3 film(vec3 x){ return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }   // ACES-style filmic curve
      void main(){
        vec2 q = vUv - .5;
        float edge = dot(q, q);
        vec2 off = q * edge * .006;                      // colour fringing, only toward the corners
        vec4 c = vec4(texture2D(tex, vUv + off).r, texture2D(tex, vUv).g, texture2D(tex, vUv - off).b, texture2D(tex, vUv).a);
        vec3 g = (texture2D(glowA, vUv).rgb * .75 + texture2D(glowB, vUv).rgb * 1.1) * bloom;
        vec3 col = c.rgb / max(c.a, .001);
        float lit = c.a;
        col = film(col * 1.05) ;
        vec3 outc = col * lit + film(g * .9);
        float a = clamp(lit + dot(g, vec3(.33)), 0., 1.);
        outc *= mix(1.0, .82, smoothstep(.12, .42, edge));   // soft vignette
        outc += (h(vUv * res + fract(time)) - .5) * .012 * lit;   // fine grain
        gl_FragColor = vec4(max(outc, vec3(0.)), a);
      }`,
  });
  const pass = (renderer: Three.WebGLRenderer, mat: Three.ShaderMaterial, to: Three.WebGLRenderTarget | null) => {
    quad.material = mat; renderer.setRenderTarget(to); renderer.render(quadScene, cam);
  };
  let w = 1, h = 1;
  return {
    resize(width: number, height: number, px: number) {
      w = Math.max(2, Math.round(width * px)); h = Math.max(2, Math.round(height * px));
      scene.setSize(w, h);
      const qw = Math.max(2, w >> 2), qh = Math.max(2, h >> 2);
      ping.setSize(qw, qh); pong.setSize(qw, qh); small.setSize(Math.max(2, w >> 3), Math.max(2, h >> 3)); tiny.setSize(Math.max(2, w >> 4), Math.max(2, h >> 4));
      comp.uniforms.res.value.set(w, h);
    },
    /** Renders the worlds (via `draw`) into the buffer, blooms and composites them over the current target. */
    run(renderer: Three.WebGLRenderer, time: number, draw: () => void) {
      const prev = renderer.getRenderTarget();
      renderer.setRenderTarget(scene);
      renderer.setClearColor(0x000000, 0);
      renderer.clear();
      draw();
      bright.uniforms.tex.value = scene.texture; pass(renderer, bright, ping);
      blur.uniforms.tex.value = ping.texture; blur.uniforms.dir.value.set(1 / ping.width, 0); pass(renderer, blur, pong);
      blur.uniforms.tex.value = pong.texture; blur.uniforms.dir.value.set(0, 1 / ping.height); pass(renderer, blur, ping);
      // a wider halo from a smaller copy
      bright.uniforms.tex.value = ping.texture; bright.uniforms.tex.value = ping.texture;
      blur.uniforms.tex.value = ping.texture; blur.uniforms.dir.value.set(1 / small.width, 0); pass(renderer, blur, small);
      blur.uniforms.tex.value = small.texture; blur.uniforms.dir.value.set(0, 1 / small.height); pass(renderer, blur, tiny);
      comp.uniforms.tex.value = scene.texture; comp.uniforms.glowA.value = ping.texture; comp.uniforms.glowB.value = tiny.texture; comp.uniforms.time.value = time;
      pass(renderer, comp, prev);
    },
    dispose() { for (const t of [scene, ping, pong, small, tiny]) t.dispose(); bright.dispose(); blur.dispose(); comp.dispose(); quad.geometry.dispose(); },
  };
}
