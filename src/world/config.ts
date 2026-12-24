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
  corridor: { src: '/world/corridor.glb' },
  /** the button at the top that jumps straight to the main website */
  skipHref: '/',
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
  /** Close third-person, like a game lobby: the camera stays near the character. Each scene may override any value. */
  camera: {
    fov: 34,
    eye: 1.4,             // camera height (eye level)
    distance: 3.1,        // metres between camera and character
    follow: 1,            // 0 = fixed camera, 1 = locked on the character (sideways)
    damping: 4.2,
    sway: 0.12,           // gentle sideways drift with the mouse
    zoomMoving: 0.25,     // pulls back a little while walking
    zoomNear: 0.5,        // pushes in near something interactive
    lookAhead: 0.35,
    margin: 0.4,          // keeps the camera this far (m) inside the ends of the walkable area
    corridor: { distance: 2.9, eye: 1.4, fov: 33, margin: 0.6, lookAhead: 1.0 },
    room: { distance: 3.7, eye: 1.45, fov: 36, margin: 3.0 },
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
  /**
   * Paintings along the corridor, left to right. src = image in public/world/art/ (leave '' for a stand-in picture).
   * With your own corridor.glb, name empties PT_1, PT_2… in the same order.
   */
  paintings: [
    { src: '', title: { vi: 'Tác phẩm 1', en: 'Artwork 1' }, caption: { vi: '', en: '' } },
    { src: '', title: { vi: 'Tác phẩm 2', en: 'Artwork 2' }, caption: { vi: '', en: '' } },
    { src: '', title: { vi: 'Tác phẩm 3', en: 'Artwork 3' }, caption: { vi: '', en: '' } },
    { src: '', title: { vi: 'Tác phẩm 4', en: 'Artwork 4' }, caption: { vi: '', en: '' } },
    { src: '', title: { vi: 'Tác phẩm 5', en: 'Artwork 5' }, caption: { vi: '', en: '' } },
  ] as { src: string; title: L10n; caption: L10n }[],
};
export type HotspotId = keyof typeof WORLD.hotspots;
