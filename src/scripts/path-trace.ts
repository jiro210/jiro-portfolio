/**
 * Progressive ray tracing of the viewer scene (real soft shadows, bounce light, emission and glass),
 * using three-gpu-pathtracer. Loaded only when a PC visitor picks the "Ray traced" preset.
 */
import * as THREE from 'three';
import { WebGLPathTracer } from 'three-gpu-pathtracer';

export const RT_SAMPLES = 300;

export function createPathTracer(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, bounces = 5) {
  const tracer = new WebGLPathTracer(renderer);
  tracer.bounces = bounces;
  tracer.filterGlossyFactor = 0.5;   // tames fireflies from the small softboxes
  tracer.tiles.set(2, 2);            // keeps the page responsive while it refines
  tracer.textureSize.set(2048, 2048);
  tracer.renderScale = Math.min(1, 1.25 / renderer.getPixelRatio());
  tracer.minSamples = 3;
  tracer.renderDelay = 150;
  tracer.fadeDuration = 250;
  tracer.setScene(scene, camera);
  return tracer;
}
export type PathTracer = ReturnType<typeof createPathTracer>;
