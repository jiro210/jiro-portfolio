import type * as Three from 'three';
import { gravityFlare, readGravityWell } from './gravity-well';
import { warpLevel } from './warp-state';

/** Screen-space lens on the starfield only. The interface and native hit areas stay fixed. */
export function createGravityLens(THREE: typeof Three) {
  const buffer = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: true, stencilBuffer: false });
  const uniforms = {
    sky: { value: buffer.texture },
    viewport: { value: new THREE.Vector2() },
    center: { value: new THREE.Vector2() },
    radius: { value: 1 },
    time: { value: 0 },
    pulse: { value: 0 },
    warp: { value: 0 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    premultipliedAlpha: true,
    depthTest: false,
    depthWrite: false,
    vertexShader: 'varying vec2 view; void main(){ view = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: /* glsl */ `
      varying vec2 view;
      uniform sampler2D sky;
      uniform vec2 viewport, center;
      uniform float radius, time, pulse, warp;
      // the black hole's own lens (only near the hole)
      vec4 lensed(vec2 uv){
        vec2 p = (uv * viewport - center) / radius;
        float r = length(p);
        if (r > 3.4) return texture2D(sky, uv);
        float mask = 1.0 - smoothstep(1.08, 3.4, r);
        float twist = mask * (0.57 + 0.09 * sin(time * .6 - r * 2.4) + pulse * .22);
        float s = sin(twist), c = cos(twist);
        vec2 turned = mat2(c, -s, s, c) * p;
        float pull = (.26 + .17 * pulse) * mask / max(.76, r);
        vec2 sampleAt = (center + turned * (1. + pull) * radius) / viewport;
        vec4 col = texture2D(sky, clamp(sampleAt, vec2(.001), vec2(.999)));
        return col * mix(.11, 1., smoothstep(.67, .98, r));
      }
      void main(){
        if (warp < .01) { gl_FragColor = lensed(view); return; }
        // Hold to warp: everything away from the centre is dragged outward in streaks (radial zoom blur, strongest at the rim),
        // the rim goes dark and the middle glows, as if the camera were rushing down a tunnel.
        vec2 q = view - .5;
        float rn = length(q * vec2(viewport.x / viewport.y, 1.)) * 1.15;
        float edge = smoothstep(.12, 1., rn);
        vec4 acc = vec4(0.);
        for (int i = 0; i < 9; i++) {
          float t = float(i) / 8.;
          float k = 1. - warp * (.05 + .30 * edge) * t;
          acc += lensed(clamp(.5 + q * k, vec2(.001), vec2(.999)));
        }
        vec4 col = acc / 9.;
        col.rgb *= 1. - warp * .62 * smoothstep(.30, 1.05, rn);                 // dark rim
        col.rgb += vec3(.38, .55, 1.) * warp * .16 * exp(-rn * rn * 7.) * col.a;   // bright, slightly blue centre
        gl_FragColor = col;
      }`,
  });
  const scene = new THREE.Scene();
  const camera = new THREE.Camera();
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  plane.frustumCulled = false;
  scene.add(plane);

  return {
    resize(renderer: Three.WebGLRenderer, width: number, height: number) {
      uniforms.viewport.value.set(width, height);
      const px = renderer.getPixelRatio();
      buffer.setSize(Math.round(width * px), Math.round(height * px));
    },
    start(renderer: Three.WebGLRenderer, now: number, time: number) {
      const well = readGravityWell(), warp = warpLevel();
      const onHole = !!well.radius && well.y + well.radius * 3.4 >= 0;
      if (!onHole && warp < .02) return false;
      if (onHole) { uniforms.center.value.set(well.x, uniforms.viewport.value.y - well.y); uniforms.radius.value = well.radius; }
      else { uniforms.center.value.set(-1e5, -1e5); uniforms.radius.value = 1; }   // no hole on this page: only the warp tunnel
      uniforms.warp.value = warp;
      uniforms.time.value = time;
      uniforms.pulse.value = gravityFlare(now) + warpLevel() * 1.8;   // warping bends the sky harder
      renderer.setRenderTarget(buffer);
      return true;
    },
    finish(renderer: Three.WebGLRenderer) {
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
    },
    dispose() { plane.geometry.dispose(); material.dispose(); buffer.dispose(); },
  };
}
