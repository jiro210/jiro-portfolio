/**
 * The set is authored in the pixel coordinates of the art reference (1344×756): give a block its outline on that picture and
 * its distance, and it lands exactly there. The camera is level (verticals stay vertical) with the horizon shifted down.
 */
export const REF = { w: 1344, h: 756, f: 900, cx: 672, horizon: 522, eye: 1.8 };

export type Block = {
  x: [number, number];      // left / right edge on the reference picture
  y: [number, number];      // top / bottom edge
  d: number;                // distance of the front face
  t: number;                // thickness towards the back
  slant?: [number, number]; // [right top, right bottom] when the right side differs from the left
  chips: number;            // number of chisel cuts
  rough: number;            // surface displacement, world units
  seed: number;
  bump: number;             // strength of the broken-stone relief
  gloss: number;            // wet highlights
  shade: number;            // brightness (foreground masses stay near black)
  cut: number;              // depth of the chisel cuts
};

const b = (x0: number, x1: number, y0: number, y1: number, d: number, t: number, extra: Partial<Block> = {}): Block =>
  ({ x: [x0, x1], y: [y0, y1], d, t, chips: 5, rough: 0.012, seed: Math.round(x0 + y0 * 7 + d * 131), bump: 0.3, gloss: 0.55, shade: 1, cut: 0.35, ...extra });

const rock = { rough: 0.045, bump: 1, gloss: 1.25, cut: 1 };
const dark = { bump: 0.45, gloss: 0.4, shade: 0.42 };

export const BLOCKS: Block[] = [
  // foreground rock, left: overhang, column under it, inner shadow slab
  b(-330, 456, -140, 232, 7.0, 1.9, { ...rock, slant: [-150, 308], chips: 30 }),
  b(-330, 330, 236, 900, 7.5, 1.6, { ...rock, chips: 18, gloss: 0.72, shade: 0.8 }),
  b(-330, 222, 282, 900, 6.8, 0.8, { ...rock, chips: 14, shade: 0.62, gloss: 0.6 }),
  b(340, 418, -160, 22, 7.4, 0.8, { ...rock, chips: 8 }),

  // second pillar, stepped
  b(452, 604, -420, 262, 22, 3.2, dark),
  b(446, 580, 250, 286, 22.3, 2.6, dark),
  b(436, 594, 276, 458, 22.1, 3.2, dark),
  b(372, 578, 450, 514, 21.8, 3.4, dark),
  b(386, 572, 506, 620, 22, 3.0, dark),

  // central tower: a peaked cap, a broad shaft with a proud left rib, a flared foot
  b(674, 766, 56, 130, 41.6, 3.5, { slant: [56, 130], chips: 0, cut: 0 }),
  b(760, 826, 60, 130, 41.6, 3.5, { slant: [100, 130], chips: 0 }),
  b(673, 826, 104, 530, 41, 5, { shade: 0.7 }),
  b(673, 721, 192, 304, 40.2, 1, { shade: 1.9, gloss: 1, chips: 2, bump: 0.8 }),
  b(673, 720, 112, 188, 40.4, 1, { shade: 1.3, chips: 1 }),
  b(681, 706, 300, 530, 40.4, 1, { shade: 1.2 }),
  b(766, 832, 190, 530, 40.7, 1.5, { shade: 0.8 }),
  b(682, 836, 524, 590, 40.6, 5.2),

  // far towers, swallowed by the haze
  b(864, 972, 188, 590, 56, 5),
  b(884, 950, 176, 196, 57, 4),
  b(978, 1048, 318, 590, 58, 5),
  b(986, 1008, 330, 556, 57, 1, { shade: 2.4 }),
  b(1096, 1162, 340, 590, 60, 4),
  b(612, 662, 300, 590, 72, 4, { shade: 1.6 }),
  b(842, 872, 372, 590, 80, 3),

  // right edge, leaning in towards the floor
  b(1160, 1560, -320, 330, 14, 3.5, { ...dark, bump: 0.7, slant: [-320, 330], chips: 3, cut: 0.4, rough: 0.02 }),
  b(1190, 1560, 320, 560, 14.1, 3.4, { ...dark, bump: 0.7, chips: 3, cut: 0.4 }),
  b(1224, 1560, 540, 700, 14, 3.5, { ...dark, bump: 0.7 }),
  b(1150, 1210, 84, 190, 14.3, 2.4, { ...dark, bump: 0.7 }),

  // low steps on the floor
  b(826, 1200, 572, 592, 37, 5, dark),
  b(880, 1150, 560, 575, 40, 3, dark),
  b(392, 690, 580, 598, 25, 3, dark),

  // beyond the frame, for very wide screens and the camera's drift
  b(-520, -300, 60, 640, 22, 4, dark),
  b(-180, 120, 120, 620, 44, 5),
  b(1420, 1560, 180, 600, 40, 4),
  b(1640, 1900, -100, 640, 26, 5, dark),
];
