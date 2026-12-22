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
    rimGain: { value: 0 },
    pointer: { value: new THREE.Vector2(.5, .5) },
  };
  // the rim light follows the cursor (eased), fading in once the pointer has moved
  const target = { x: .5, y: .5, seen: 0 };
  addEventListener('pointermove', (e) => { target.x = e.clientX / innerWidth; target.y = 1 - e.clientY / innerHeight; target.seen = 1; }, { passive: true });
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
      uniform float radius, time, pulse, warp, rimGain;
      uniform vec2 pointer;
      // the black hole's own lens (only near the hole)
      vec4 lensed(vec2 uv){
        vec2 p = (uv * viewport - center) / radius;
        float r = length(p);
        if (r > 3.4) return texture2D(sky, uv);
        float mask = 1.0 - smoothstep(1.08, 3.4, r);
        float twist = mask * (0.30 + 0.06 * sin(time * .6 - r * 2.4) + pulse * .16);   // frame dragging
        float s = sin(twist), c = cos(twist);
        vec2 turned = mat2(c, -s, s, c) * p;
        // point-mass deflection: bends hardest near the horizon (alpha ~ 1/r), so the sky wraps into an Einstein ring
        float defl = (.34 + .20 * pulse) * mask / max(.8, r);
        vec2 dir = turned / max(r, 1e-3);
        vec2 sampleAt = (center + (turned * (1. + defl) ) * radius) / viewport;
        vec4 col = texture2D(sky, clamp(sampleAt, vec2(.001), vec2(.999)));
        // second, mirrored image of the sky just outside the ring (the far side seen around the hole)
        vec2 ghost = (center + (-dir * (1.3 + .5 / max(r, 1.))) * radius) / viewport;
        float gm = exp(-pow((r - 1.22) / .16, 2.));
        col.rgb += texture2D(sky, clamp(ghost, vec2(.001), vec2(.999))).rgb * gm * .35;
        // cursor-following rim light on the ring (Doppler-like), tinted violet-white
        vec2 pm = (pointer * viewport - center) / radius;
        float facing = dot(dir, pm / (length(pm) + 1e-3));
        float rim = exp(-pow((r - 1.1) / .09, 2.)) * pow(.5 + .5 * facing, 3.) * rimGain;
        col.rgb += vec3(.85, .6, 1.) * rim * .7;
        col.a = max(col.a, rim * .6);
        return col * mix(.11, 1., smoothstep(.67, .98, r));
      }
      void main(){
        if (warp < .01) { gl_FragColor = lensed(view); return; }
        // Hold to warp: everything away from the centre is dragged outward in streaks (radial zoom blur, strongest at the rim),
        // the rim goes dark and the middle glows, as if the camera were rushing down a tunnel.
        vec2 q = view - .5;
        float sw = warp * (.55 + .5 * length(q));              // the whole sky twists into the tunnel
        float cs = cos(sw * length(q) * 2.2), sn = sin(sw * length(q) * 2.2);
        q = mat2(cs, -sn, sn, cs) * q;
        float rn = length(q * vec2(viewport.x / viewport.y, 1.)) * 1.15;
        float edge = smoothstep(.12, 1., rn);
        vec4 acc = vec4(0.);
        for (int i = 0; i < 9; i++) {
          float t = float(i) / 8.;
          float k = 1. - warp * (.10 + .62 * edge) * t;
          acc += lensed(clamp(.5 + q * k, vec2(.001), vec2(.999)));
        }
        vec4 col = acc / 9.;
        col.rgb *= 1. - warp * .75 * smoothstep(.26, 1.0, rn);                 // dark rim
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
      uniforms.pointer.value.x += (target.x - uniforms.pointer.value.x) * .12;
      uniforms.pointer.value.y += (target.y - uniforms.pointer.value.y) * .12;
      uniforms.rimGain.value += (target.seen - uniforms.rimGain.value) * .05;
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
