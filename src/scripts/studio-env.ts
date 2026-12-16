/** A procedural HDR photo studio (equirectangular): soft gradient plus three softboxes. No file to download. */
import * as THREE from 'three';

export function studioEnvironment(): THREE.DataTexture {
  const W = 512, H = 256, data = new Uint16Array(W * H * 4);
  const box = (x: number, y: number, z: number, rgb: number[], size: number) => ({ dir: new THREE.Vector3(x, y, z).normalize(), rgb, size });
  const lights = [
    box(3, 4.5, 4, [7, 6.4, 5.8], 0.32),     // warm key
    box(-5, 1.5, 2, [1.1, 1.4, 2], 0.55),    // cool fill
    box(-2, 2.5, -4.5, [3.2, 3.6, 4.8], 0.22), // rim from behind
  ];
  const d = new THREE.Vector3(), one = THREE.DataUtils.toHalfFloat(1);
  for (let j = 0; j < H; j++) {
    const el = ((j + 0.5) / H - 0.5) * Math.PI, up = Math.sin(el);
    for (let i = 0; i < W; i++) {
      const az = ((i + 0.5) / W - 0.5) * Math.PI * 2;
      d.set(Math.cos(el) * Math.cos(az), up, Math.cos(el) * Math.sin(az));
      const base = up > 0 ? 0.16 + 0.34 * up : 0.16 + 0.11 * up;
      const c = [base, base, base * 1.06];
      for (const l of lights) {
        const k = THREE.MathUtils.smoothstep(d.angleTo(l.dir), l.size * 0.55, l.size);
        for (let n = 0; n < 3; n++) c[n] += l.rgb[n] * (1 - k);
      }
      const at = (j * W + i) * 4;
      for (let n = 0; n < 3; n++) data[at + n] = THREE.DataUtils.toHalfFloat(c[n]);
      data[at + 3] = one;
    }
  }
  const t = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = THREE.RepeatWrapping; t.needsUpdate = true;
  return t;
}
