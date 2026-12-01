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
  // legs
  if (pose !== 'bust') {
    rim(g, () => { g.beginPath(); g.moveTo(cx - 120, 760); g.quadraticCurveTo(cx - 150, 1100, cx - 105, 1380); g.lineTo(cx - 40, 1380); g.quadraticCurveTo(cx - 40, 1100, cx - 8, 800); g.closePath(); }, fill, glow);
    rim(g, () => { g.beginPath(); g.moveTo(cx + 120, 760); g.quadraticCurveTo(cx + 150, 1100, cx + 105, 1380); g.lineTo(cx + 40, 1380); g.quadraticCurveTo(cx + 40, 1100, cx + 8, 800); g.closePath(); }, fill, glow);
  }
  // torso (hourglass)
  rim(g, () => { g.beginPath(); g.moveTo(cx - 135, 300); g.quadraticCurveTo(cx - 150, 450, cx - 92, 560); g.quadraticCurveTo(cx - 128, 680, cx - 135, 790); g.lineTo(cx + 135, 790); g.quadraticCurveTo(cx + 128, 680, cx + 92, 560); g.quadraticCurveTo(cx + 150, 450, cx + 135, 300); g.closePath(); }, fill, glow);
  // arms
  const arm = (s: 1 | -1) => rim(g, () => {
    g.beginPath();
    if (pose === 'arms') { g.moveTo(cx + s * 120, 310); g.lineTo(cx + s * 300, 330); g.lineTo(cx + s * 316, 372); g.lineTo(cx + s * 120, 400); }
    else if (pose === 'bust') { g.moveTo(cx + s * 130, 320); g.quadraticCurveTo(cx + s * 170, 500, cx + s * 40, 560); g.lineTo(cx + s * 10, 520); g.quadraticCurveTo(cx + s * 100, 470, cx + s * 98, 330); }
    else { g.moveTo(cx + s * 128, 320); g.quadraticCurveTo(cx + s * 190, 560, cx + s * 150, 800); g.lineTo(cx + s * 112, 800); g.quadraticCurveTo(cx + s * 140, 560, cx + s * 100, 330); }
    g.closePath();
  }, fill, glow);
  arm(1); arm(-1);
  // neck
  rim(g, () => { g.beginPath(); g.rect(cx - 30, 262, 60, 60); }, fill, glow);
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
