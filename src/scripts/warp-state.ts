/** How deep the hold-to-warp is, 0 (resting) to 1 (full speed). Written by lucian-warp.ts, read by the space scenes. */
let level = 0;
export const warpLevel = () => level;
export const setWarpLevel = (next: number) => { level = next; };
