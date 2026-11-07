# Character integration handoff

The portfolio has a model-independent Three.js atmosphere, a shared 2D / 3D mode switch, a portrait slot for an approved 2D illustration, and a final full-body interaction area. No stand-in 3D character or sample project is rendered. Add the artist's Blender export when it is ready. The 2D asset is expected at `src/assets/jiro-character-2d.png`; if it is absent, the interface displays an explicit pending state rather than a substitute character.

## Scene contract

The runtime creates these named objects for an eventual loader/controller:

| Object / event | Purpose |
| --- | --- |
| `characterScene` | Top-level transform group for cursor and scroll response. |
| `characterCamera` | Perspective camera used for the hero stage. |
| `characterAnchor` | Model placement point, currently at normalized screen position `x: 0.72`, `y: 0.50`. |
| `jiro:character-state` | Bubbled DOM event carrying only the approved character state below. |
| `jiro:character-mode-change` | Document event with `{ mode: '2d' | '3d' }`; the two switches stay synchronized. |

The runtime exports `subscribeCharacterState()` and `characterSceneContract` from `src/scripts/character-runtime.ts`. It keeps page state separate from model loading and animation control.

```ts
type CharacterState = {
  mode: '2d' | '3d';
  lookAt: { x: number; y: number }; // normalized -1..1, smoothed by the model adapter
  idle: boolean;
  animation: 'idle' | 'idle-cross-arms' | 'resting-full-body' | 'scroll-full-body' | 'look-at-cursor';
  scrollProgress: number;            // 0..1 across the page
  section: string;                   // hero, works, services, about, contact, etc.
  visibility: number;                // suggested opacity, 0..1
  turntableYaw: number;               // radians, clamped to -π..π
  dragging: boolean;
};
```

The final turntable region accepts pointer drag and left/right arrow keys. It currently updates the yaw readout and event state; a supplied model adapter should apply the yaw to the character root and independently smooth head/eye aim toward `lookAt`. The 2D portrait follows cursor position with only a restrained plane offset, so it does not imply rigged eye or head motion.

## Export preparation

1. Keep a safe copy of the Blender source and export a separate `.glb` for the website.
2. Export the skinned mesh, armature, UVs and only the materials/textures needed by the character. Prefer a single GLB with packed image textures; keep source `.blend` and working textures outside the public site.
3. Use Principled BSDF with standard PBR inputs. Bake complex shader-node output (including procedural Math, ColorRamp, layered or generated textures) into image textures before export. glTF does not reproduce arbitrary Blender node graphs.
4. Keep the current rig and its animation transforms intact. If the character is about 282 times larger than the expected viewer scale, fit the exported model inside a parent group in Three.js rather than scaling the rig bones in Blender. Verify the feet, origin and facing direction against the camera before tuning the wrapper scale.
5. Keep a front-facing pose suitable for the initial camera and confirm that a full-body frame remains legible on narrow screens.
6. Test the export in a clean Blender file and a standalone glTF viewer before placing it in `public/models/`.

## Animation actions

Use one clearly named action per independently selectable state and avoid overlapping actions that all control the same bones. Recommended slot-to-clip mapping:

| Web slot | Blender action / behavior |
| --- | --- |
| `idle` | `Jiro_Idle` — subtle breathing/weight shift; use as the default loop. |
| `look-at-cursor` | Procedural head/eye aim driven by `lookAt.x/y`, optionally blended with a small neck follow. Do not bake cursor motion into a fixed loop. |
| `idle-cross-arms` | `Jiro_Idle_CrossArms` — enter after the web idle timer reaches 10 seconds. |
| `resting-full-body` | `Jiro_Rest` — relaxed full-body pose while the visitor is in the final turntable section. |
| `scroll-full-body` | `Jiro_Scroll_FullBody` or a camera/model transition chosen to reveal the full body as the user scrolls. |

The web currently emits the state/slot, but no GLB animation is loaded or played yet. The eventual adapter should fade clips instead of hard-cutting, clamp head/neck angles, add smoothing, and return from the idle pose as soon as pointer, keyboard, touch or scroll activity resumes.

## Performance and fallback

- Add the model through `GLTFLoader` only after the user supplies the approved export; do not load it on other pages.
- Keep a poster or gradient fallback for failed WebGL/model loading. Never block project links or contact on a model download.
- Compress geometry and textures before release; choose texture size based on the actual character close-up and mobile GPU memory.
- The stage already caps device pixel ratio, reduces particles on mobile, pauses when the tab is hidden, and honors `prefers-reduced-motion`.
- Check the model at desktop, tablet and phone aspect ratios and with WebGL disabled before publishing.

## Current implementation boundary

The state contract, scene/camera/anchor names, scroll section signals and idle timer are implemented. Model upload UI, GLB loading, rig-specific bone mapping, animation playback and an admin dashboard need the real `.glb` and its clip/bone names before they can be completed safely.
