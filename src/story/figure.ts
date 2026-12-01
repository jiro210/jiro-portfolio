import * as THREE from 'three';
import { ASSETS } from './config';

/**
 * PLACEHOLDER character. No GLB / render exists yet, so a dark silhouette with a cyan rim light is drawn on a canvas.
 * When ASSETS.bustImage / fullBodyImage are filled in, those pictures replace the silhouette (head is then part of the picture).
 * Poses: 'stand', 'arms' (pushing the doors), 'bust' (arms crossed, final page).
 */
type Pose = 'stand' | 'arms' | 'bust';

function canvas(w: number, h: number) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')!] as const; }

function rim(g: CanvasRenderingContext2D, draw: () => void, fill = '#0b0d14', glow = '#6fe7ff') {
  g.save(); g.shadowColor = glow; g.shadowBlur = 16; g.fillStyle = fill; g.strokeStyle = 'rgba(140,230,255,.55)'; g.lineWidth = 2.2; draw(); g.fill(); g.stroke(); g.restore();
}

export function bodyCanvas(pose: Pose, black = false): HTMLCanvasElement {
  const W = 640, H = 1400; const [c, g] = canvas(W, H);
  const fill = black ? '#020204' : '#0b0d14', glow = black ? '#bfe9ff' : '#6fe7ff';
  const cx = W / 2;
  // legs: two long tapering shapes with a small gap
  if (pose !== 'bust') {
    for (const s of [-1, 1]) rim(g, () => {
      g.beginPath(); g.moveTo(cx + s * 6, 800);
      g.bezierCurveTo(cx + s * 140, 800, cx + s * 150, 1000, cx + s * 112, 1180);
      g.bezierCurveTo(cx + s * 100, 1260, cx + s * 96, 1320, cx + s * 100, 1372);
      g.lineTo(cx + s * 34, 1372);
      g.bezierCurveTo(cx + s * 38, 1300, cx + s * 30, 1200, cx + s * 22, 1100);
      g.bezierCurveTo(cx + s * 18, 980, cx + s * 8, 900, cx + s * 6, 800); g.closePath();
    }, fill, glow);
  }
  // torso: sloped shoulders, narrow waist, rounded hips (one smooth path)
  rim(g, () => {
    g.beginPath(); g.moveTo(cx - 34, 258);
    g.bezierCurveTo(cx - 80, 280, cx - 150, 290, cx - 168, 330);   // left shoulder
    g.bezierCurveTo(cx - 150, 430, cx - 112, 500, cx - 98, 560);    // ribs to waist
    g.bezierCurveTo(cx - 92, 620, cx - 150, 700, cx - 142, 800);    // hip
    g.lineTo(cx + 142, 800);
    g.bezierCurveTo(cx + 150, 700, cx + 92, 620, cx + 98, 560);
    g.bezierCurveTo(cx + 112, 500, cx + 150, 430, cx + 168, 330);
    g.bezierCurveTo(cx + 150, 290, cx + 80, 280, cx + 34, 258); g.closePath();
  }, fill, glow);
  // arms
  for (const s of [-1, 1] as const) rim(g, () => {
    g.beginPath();
    if (pose === 'arms') { g.moveTo(cx + s * 150, 318); g.bezierCurveTo(cx + s * 230, 312, cx + s * 290, 322, cx + s * 322, 340); g.lineTo(cx + s * 318, 380); g.bezierCurveTo(cx + s * 270, 372, cx + s * 210, 392, cx + s * 150, 420); }
    else if (pose === 'bust') { g.moveTo(cx + s * 150, 330); g.bezierCurveTo(cx + s * 196, 470, cx + s * 120, 570, cx + s * 30, 560); g.lineTo(cx + s * 14, 520); g.bezierCurveTo(cx + s * 90, 510, cx + s * 120, 440, cx + s * 110, 340); }
    else { g.moveTo(cx + s * 150, 322); g.bezierCurveTo(cx + s * 206, 500, cx + s * 196, 700, cx + s * 168, 820); g.lineTo(cx + s * 134, 816); g.bezierCurveTo(cx + s * 150, 690, cx + s * 150, 520, cx + s * 112, 340); }
    g.closePath();
  }, fill, glow);
  // neck
  rim(g, () => { g.beginPath(); g.moveTo(cx - 24, 250); g.lineTo(cx - 20, 300); g.lineTo(cx + 20, 300); g.lineTo(cx + 24, 250); g.closePath(); }, fill, glow);
  return c;
}

export function headCanvas(black = false, down = false): HTMLCanvasElement {
  const S = 360; const [c, g] = canvas(S, S);
  const fill = black ? '#020204' : '#0b0d14', glow = black ? '#bfe9ff' : '#6fe7ff';
  const cx = S / 2, cy = S / 2 + (down ? 14 : 0);
  rim(g, () => { g.beginPath(); g.ellipse(cx, cy + 10, 78, 98, 0, 0, Math.PI * 2); }, fill, glow);
  // short bob hair
  rim(g, () => { g.beginPath(); g.moveTo(cx - 96, cy + 40); g.quadraticCurveTo(cx - 118, cy - 110, cx, cy - 118); g.quadraticCurveTo(cx + 118, cy - 110, cx + 96, cy + 40); g.quadraticCurveTo(cx + 70, cy - 40, cx, cy - 48); g.quadraticCurveTo(cx - 70, cy - 40, cx - 96, cy + 40); g.closePath(); }, fill, glow);
  if (!black) { g.save(); g.strokeStyle = 'rgba(180,240,255,.5)'; g.lineWidth = 2.2; g.beginPath(); g.arc(cx - 32, cy + 8, 26, 0, 7); g.moveTo(cx + 58, cy + 8); g.arc(cx + 32, cy + 8, 26, 0, 7); g.moveTo(cx - 6, cy + 6); g.lineTo(cx + 6, cy + 6); g.stroke(); g.restore(); }
  return c;
}

/** Small caption drawn into the placeholder so nobody mistakes it for the finished character. */
export function labelCanvas(text: string): HTMLCanvasElement {
  const [c, g] = canvas(512, 64);
  g.font = '500 22px ui-monospace, Menlo, monospace'; g.fillStyle = 'rgba(160,230,255,.7)'; g.textAlign = 'center'; g.fillText(text, 256, 40);
  return c;
}

export const usingRealImages = () => !!(ASSETS.bustImage || ASSETS.fullBodyImage);

export function tex(c: HTMLCanvasElement | HTMLImageElement) {
  const t = new THREE.CanvasTexture(c as HTMLCanvasElement); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
export async function loadImageTexture(url: string) {
  const t = await new THREE.TextureLoader().loadAsync(url); t.colorSpace = THREE.SRGBColorSpace; return t;
}
