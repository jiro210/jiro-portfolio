/** Everything you may want to tweak in the 3D world lives here. Assets go in public/world/ (see docs/world-assets.md). */
export type L10n = { vi: string; en: string };
export type HotspotDef = {
  label: L10n;
  href: string;
  /** only used by the stand-in room (when there is no room.glb); in your own room put an empty named HS_<id> instead */
  at: [number, number, number];
};

export const WORLD = {
  /** Optional video shown first (the loading video). Leave '' to go straight into the room. */
  introVideo: '' as string,
  room: { src: '/world/room.glb' },
  character: {
    src: '/world/character.glb',
    height: 1.7,          // metres: the model is scaled to this height
    faceOffset: 0,        // radians: turn the model if it does not face +Z in its file
  },
  /** names of the animation clips, tried in this order (case-insensitive, partial match) */
  anim: {
    idle: ['idle', 'stand'],
    walk: ['walk'],
    run: ['run'],
    interact: ['interact', 'pickup', 'pick', 'grab', 'use'],
  },
  move: { walk: 1.7, run: 3.1, turn: 11, radius: 0.32 },
  camera: {
    fov: 38,
    eye: 1.55,            // camera height: eye level
    distance: 5.4,        // metres behind the character
    follow: 0.9,          // 0 = fixed camera, 1 = locked on the character (sideways)
    damping: 3.2,
    sway: 0.18,           // gentle sideways drift with the mouse
    zoomMoving: 0.35,     // pulls back a little while walking
    zoomNear: 0.9,        // pushes in near an interactive spot
    lookAhead: 0.5,
  },
  light: {
    exposure: 1.0,
    bloom: 0.38,          // 0 to turn off
    lampColor: 0xffc27a,
    lampIntensity: 26,
    /** multiply the lights that come from your .glb (Blender exports them in physical units, often far too bright or dark) */
    glbLightGain: 1,
  },
  hotspots: {
    works:   { label: { vi: 'Tác phẩm', en: 'Works' },       href: '/#selected-work', at: [0.3, 1.6, -2.5] },
    models:  { label: { vi: 'Mô hình 3D', en: '3D models' },  href: '/models',          at: [-4.7, 1.5, -2.2] },
    gallery: { label: { vi: 'Thư viện', en: 'Gallery' },      href: '/gallery',         at: [-2.3, 1.6, -2.5] },
    about:   { label: { vi: 'Về tôi', en: 'About me' },       href: '/hire',            at: [2.6, 1.1, -2.0] },
    contact: { label: { vi: 'Liên hệ', en: 'Contact' },       href: '/contact',         at: [4.9, 1.3, -2.5] },
  } satisfies Record<string, HotspotDef>,
  /** how close (metres, on the floor) you must be for an interaction */
  interactRange: 2.0,
};
export type HotspotId = keyof typeof WORLD.hotspots;
