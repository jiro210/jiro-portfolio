/**
 * Post-process stack for the model viewer, styled after Unreal Engine 5's defaults:
 * filmic tone mapping, bloom, vignette, chromatic aberration, film grain and screen-space ambient occlusion.
 * "Lumen-style" in the UI means soft bounce light + AO + soft shadows. It is an approximation, not real Lumen.
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

export type ToneName = 'aces' | 'agx' | 'neutral' | 'none';
export type Look = {
  on: boolean; tone: ToneName; exposure: number; bloom: number; vignette: number; aberration: number; grain: number; ao: boolean; lumen: boolean; rt?: boolean;
  /** Ray traced looks: how many samples to accumulate and how many times light bounces. */
  samples?: number; bounces?: number;
};
export const LOOK_OFF: Look = { on: false, tone: 'aces', exposure: 1, bloom: 0, vignette: 0, aberration: 0, grain: 0, ao: false, lumen: false };
/** Presets shown in the "Render" panel. */
export const LOOKS: Record<string, Look> = {
  off: LOOK_OFF,
  cinematic: { on: true, tone: 'aces', exposure: 1, bloom: 0.35, vignette: 0.35, aberration: 0.15, grain: 0.03, ao: true, lumen: false },
  lumen: { on: true, tone: 'aces', exposure: 0.95, bloom: 0.15, vignette: 0.3, aberration: 0.1, grain: 0.02, ao: true, lumen: true },
  pathtrace: { on: false, tone: 'aces', exposure: 1, bloom: 0, vignette: 0, aberration: 0, grain: 0, ao: false, lumen: false, rt: true },
  cycles: { on: false, tone: 'agx', exposure: 1, bloom: 0, vignette: 0, aberration: 0, grain: 0, ao: false, lumen: false, rt: true, samples: 1024, bounces: 12 },
};

const TONE: Record<ToneName, THREE.ToneMapping> = {
  aces: THREE.ACESFilmicToneMapping, agx: THREE.AgXToneMapping, neutral: THREE.NeutralToneMapping, none: THREE.NoToneMapping,
};

const FinishShader = {
  uniforms: { tDiffuse: { value: null as THREE.Texture | null }, vignette: { value: 0 }, aberration: { value: 0 }, grain: { value: 0 }, time: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float vignette; uniform float aberration; uniform float grain; uniform float time; varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){
      vec2 c = vUv - 0.5; float d = dot(c, c);
      vec2 off = c * d * aberration * 0.06;
      vec4 col = vec4(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b, 1.0);
      col.rgb *= 1.0 - vignette * smoothstep(0.12, 0.55, d * 1.6);
      col.rgb += (hash(vUv * 900.0 + time) - 0.5) * grain;
      gl_FragColor = col;
    }`,
};

export class ViewerPost {
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private ao: GTAOPass;
  private finish: ShaderPass;
  private output: OutputPass;
  active = false;
  private look: Look = LOOK_OFF;

  constructor(private renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, host: HTMLElement) {
    const w = Math.max(1, host.clientWidth), h = Math.max(1, host.clientHeight);
    this.composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));   // without MSAA the edges turn jagged
    this.composer.addPass(new RenderPass(scene, camera));
    this.ao = new GTAOPass(scene, camera, w, h); this.ao.enabled = false;
    this.composer.addPass(this.ao);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0, 0.4, 1.1);
    this.composer.addPass(this.bloom);
    this.output = new OutputPass();
    this.composer.addPass(this.output);
    this.finish = new ShaderPass(FinishShader);
    this.composer.addPass(this.finish);
    this.composer.setSize(w, h);
  }

  apply(look: Look, size = 1) {
    this.look = look; this.active = look.on;
    this.renderer.toneMapping = TONE[look.tone];
    this.renderer.toneMappingExposure = look.exposure;
    this.bloom.strength = look.bloom; this.bloom.enabled = look.bloom > 0.001;
    this.ao.enabled = look.ao;
    if (look.ao) this.ao.updateGtaoMaterial({ radius: size * 0.07, distanceExponent: 1.4, thickness: size * 0.2, scale: 1.25, samples: 16 });
    const u = this.finish.uniforms;
    u.vignette.value = look.vignette; u.aberration.value = look.aberration; u.grain.value = look.grain;
  }

  render() {
    this.finish.uniforms.time.value = (performance.now() % 1000) / 1000;
    this.renderer.toneMapping = TONE[this.look.tone]; // OutputPass reads it from the renderer
    this.renderer.toneMappingExposure = this.look.exposure;
    this.composer.render();
  }

  resize(w: number, h: number) { this.composer.setSize(w, h); }
  dispose() { this.composer.dispose(); this.ao.dispose(); this.bloom.dispose(); }
}
