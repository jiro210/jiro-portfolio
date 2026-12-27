/** Phần chỉnh được mà không cần đụng mã truyện. Xem docs/world-assets.md. */
export type L10n = { vi: string; en: string };

export const WORLD = {
  /** dùng bởi nhân vật ở trang chủ (hero 3D) qua src/world/character.ts */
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
  /**
   * Ba khung tranh dọc hành lang của /world, từ gần tới xa (trái, phải, trái).
   * src = ảnh trong public/world/art/ (để '' thì hiện khung trống).
   */
  paintings: [
    { src: '', title: { vi: 'Tác phẩm 1', en: 'Artwork 1' }, caption: { vi: '', en: '' } },
    { src: '', title: { vi: 'Tác phẩm 2', en: 'Artwork 2' }, caption: { vi: '', en: '' } },
    { src: '', title: { vi: 'Tác phẩm 3', en: 'Artwork 3' }, caption: { vi: '', en: '' } },
  ] as { src: string; title: L10n; caption: L10n }[],
};
