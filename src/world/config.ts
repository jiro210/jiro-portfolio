/** Everything you may want to tweak in the 3D world lives here. Assets go in public/world/ (see docs/world-assets.md). */
export type L10n = { vi: string; en: string };
export type HotspotDef = {
  label: L10n;
  href: string;
  /** only used by the stand-in room (when there is no room.glb); in your own room put an empty named HS_<id> instead */
  at: [number, number, number];
};

export const WORLD = {
  room: { src: '/world/room.glb' },
  /** the hall: walk away from the camera (W), paintings on both walls, only paintings, and a door at the far end that opens into the wide room (which has the desk phone = contact and, on the right, the door out to the main site) */
  corridor: { src: '/world/corridor.glb' },
  /** the top button, and the door on the right of the room, lead here (Vietnamese visitors get /vi/ automatically) */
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
    fov: 38,
    eye: 1.45,            // camera height (eye level)
    distance: 3.2,        // metres between camera and character
    follow: 0.4,          // 0 = camera stays in the middle of the hall, 1 = follows the character sideways
    damping: 4.2,
    sway: 0.12,           // gentle sideways drift with the mouse
    zoomMoving: 0.25,     // pulls back a little while walking
    zoomNear: 0.5,        // pushes in near something interactive
    lookAhead: 1.6,       // looks this far (m) ahead of the character, down the hall
    margin: 1.9,          // how far (m) behind the start of the walkable area the camera may go
    corridor: {},
    room: { distance: 3.7, eye: 1.45, fov: 36, margin: 3.0, follow: 1, lookAhead: 0.35 },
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
    contact: { label: { vi: 'Liên hệ (điện thoại)', en: 'Contact (phone)' }, href: '/contact', at: [4.0, 1.0, -2.0] },
  } satisfies Record<string, HotspotDef>,
  /**
   * The story in the room: collect four memories, the broken mirror heals and shows your character, then the desk phone rings.
   * ✏️ These lines are neutral stand-ins. Replace them with your own words (keep each one to 1-3 short sentences).
   */
  story: {
    memories: [
      { title: { vi: 'Nét vẽ đầu tiên', en: 'The first line' },  text: { vi: 'Mọi nhân vật đều bắt đầu từ một nét vẽ rất nhỏ.', en: 'Every character begins with one very small line.' } },
      { title: { vi: 'Cây bút', en: 'The pen' },                 text: { vi: 'Có những đêm chỉ còn tiếng bút và một ngọn đèn.', en: 'Some nights there is only the sound of a pen and one lamp.' } },
      { title: { vi: 'Giai điệu', en: 'A melody' },              text: { vi: 'Có thứ không nhìn thấy được, nhưng nghe thấy được.', en: 'Some things cannot be seen, but they can be heard.' } },
      { title: { vi: 'Tấm ảnh cũ', en: 'An old photo' },          text: { vi: 'Nhìn lại để biết mình đã đi được bao xa.', en: 'Look back to see how far you have come.' } },
    ],
    mirror: { title: { vi: 'Tấm gương lành lại', en: 'The mirror mends' }, text: { vi: 'Mảnh cuối cùng: người đứng trong gương chính là người kể câu chuyện này.', en: 'The last piece: the one in the mirror is the one telling this story.' } },
    phone: { title: { vi: 'Có cuộc gọi', en: 'A call' }, text: { vi: 'Câu chuyện còn dài, và nó cần một người cùng viết tiếp.', en: 'The story is not over, and it needs someone to write the next part with.' }, go: { vi: 'Nói chuyện với Jiro →', en: 'Talk to Jiro →' } },
    labels: { mirrorLocked: { vi: 'Tấm gương vỡ', en: 'A broken mirror' }, mirrorMissing: { vi: 'Còn thiếu {n} mảnh ký ức', en: '{n} memories still missing' }, ring: { vi: 'Có cuộc gọi', en: 'Incoming call' }, counter: { vi: 'Mảnh ký ức', en: 'Memories' } },
  },
  /** how close (metres, on the floor) you must be for an interaction */
  interactRange: 2.0,
  /**
   * Paintings along the hall, from the start to the far end, alternating left and right wall. src = image in public/world/art/ (leave '' for a stand-in picture).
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
