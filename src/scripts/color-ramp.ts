/** Blender-like Color Ramp for a cut-out (alpha) texture: the alpha of each pixel goes in, the grey value of the ramp comes out. */
export type RampStop = { pos: number; value: number };
export type Ramp = { mode: 'linear' | 'constant'; stops: RampStop[] };

export const DEFAULT_RAMP: Ramp = { mode: 'linear', stops: [{ pos: 0, value: 0 }, { pos: 1, value: 1 }] };
const sorted = (r: Ramp) => [...r.stops].sort((a, b) => a.pos - b.pos);

/** Output (0..1) for input x (0..1). */
export function sampleRamp(ramp: Ramp, x: number): number {
  const s = sorted(ramp);
  if (!s.length) return x;
  if (x < s[0].pos) return s[0].value;
  let i = 0; while (i + 1 < s.length && s[i + 1].pos <= x) i++;
  const a = s[i], b = s[i + 1];
  if (!b || ramp.mode === 'constant') return a.value;
  return a.value + (b.value - a.value) * ((x - a.pos) / (b.pos - a.pos));
}
export function rampLut(ramp: Ramp): Uint8ClampedArray {
  const lut = new Uint8ClampedArray(256);
  for (let i = 0; i < 256; i++) lut[i] = Math.round(sampleRamp(ramp, i / 255) * 255);
  return lut;
}
/** CSS gradient that looks like the ramp. */
export function rampCss(ramp: Ramp): string {
  const grey = (v: number) => `rgb(${Math.round(v * 255)} ${Math.round(v * 255)} ${Math.round(v * 255)})`;
  const s = sorted(ramp);
  const stops = s.flatMap((p, i) => (ramp.mode === 'constant' ? [`${grey(p.value)} ${p.pos * 100}%`, `${grey(p.value)} ${(s[i + 1]?.pos ?? 1) * 100}%`] : [`${grey(p.value)} ${p.pos * 100}%`]));
  return `linear-gradient(90deg, ${grey(s[0]?.value ?? 0)} 0%, ${stops.join(', ')})`;
}
