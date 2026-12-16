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
      uniform float radius, time, pulse;
      void main(){
        vec2 p = (view * viewport - center) / radius;
        float r = length(p);
        if (r > 3.4) {
          gl_FragColor = texture2D(sky, view);
          return;
        }
        float mask = 1.0 - smoothstep(1.08, 3.4, r);
        float twist = mask * (0.57 + 0.09 * sin(time * .6 - r * 2.4) + pulse * .22);
        float s = sin(twist), c = cos(twist);
        vec2 turned = mat2(c, -s, s, c) * p;
        float pull = (.26 + .17 * pulse) * mask / max(.76, r);
        vec2 sampleAt = (center + turned * (1. + pull) * radius) / viewport;
        vec4 col = texture2D(sky, clamp(sampleAt, vec2(.001), vec2(.999)));
        col *= mix(.11, 1., smoothstep(.67, .98, r));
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
      const well = readGravityWell();
      if (!well.radius || well.y + well.radius * 3.4 < 0) return false;
      uniforms.center.value.set(well.x, uniforms.viewport.value.y - well.y);
      uniforms.radius.value = well.radius;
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
