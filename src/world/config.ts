/** Model của nhân vật ở trang chủ. Nội dung truyện /world chỉnh trong /admin/story. */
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
};
