/**
 * The 3D hero on the home page. Everything you may want to tune is here.
 * Files: public/hero/hero.glb first, then public/world/character.glb. No file = the 2D hero stays as it is.
 */
export const HERO3D = {
  sources: ['/hero/hero.glb', '/world/character.glb'],
  /** the character is scaled to this height (m); feet on the floor */
  height: 1.75,
  /** the character's front faces +Z in Blender → three.js is exported that way. If yours faces the other way, change to Math.PI */
  faceOffset: 0,
  /** where the character stands on screen, as a fraction of the screen width (0.5 = middle; 0.22 = pushed to the right). 0 on phones */
  shiftX: 0.2,
  /** camera framing (heights are in metres on the character): at the top of the page, then after scrolling through the hero */
  frame: {
    fov: 30,
    top: { y0: 1.1, y1: 2.0, yaw: -0.1 },     // chest → above the head
    full: { y0: -0.05, y1: 1.95, yaw: 0.14 },   // feet → above the head
  },
  /** how many screens of scrolling the descent takes (the hero gets this much extra length) */
  scrollScreens: 1.35,
  /** idle: a random mix of the clips below, each plays for at least this long (s), then cross-fades into another one */
  idle: { minPlay: 5.5, fade: 0.9 },
  /**
   * Clip names are matched by "contains" (not case-sensitive).
   * idle clips (loop pool): any clip whose name contains one of these.
   * reaction clips: name them tap_head, tap_chest, tap_belly, tap_arm, tap_leg, plus any number of extra tap_* / react_* (picked at random when there is no specific one).
   */
  idleWords: ['idle', 'loop', 'breath', 'stand', 'wait'],
  reactWords: ['tap', 'react', 'click', 'touch'],
  /** the head follows the mouse a little (needs a bone with "head" in its name) */
  lookAt: { yaw: 0.45, pitch: 0.25, speed: 4 },
};
