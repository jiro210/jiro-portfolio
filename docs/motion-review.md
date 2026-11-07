# Motion and visual reference review

## Direction used for the home page

The storyboard sets a full-bleed dark portfolio with a large character on the right in the opening, short mouse-follow and 10-second idle states, a floating work display, a commission scene, a wider character view, and a character-led contact ending. The working site keeps its silver and muted lilac light, restrained labels, editorial serif headline, and bilingual EN/VI copy. The current portfolio data remains empty until the artist publishes real projects; the gallery only shows a clearly marked empty exhibit and the artist's existing Linktree link.

## Supplied reference media

- `gemini_generated_video_83d3e428.mp4` (20 seconds): sampled at the opening, around 00:10, 00:13 and 00:17–00:19. The observed sequence uses a large character to the right of the headline, celestial light and butterflies, a scroll-led move to a wider character view, service content, and a close character view in the ending. It does not establish exact easing values or a working character rig.
- `Ghim trên App Animation Shots.mp4` (6:31): sampled at 00:00, around 01:37, 04:04 and 05:52. The observed moments use a monochrome wireframe face, large type, and floating interface panels. The full clip was not reviewed frame by frame, so no exact timings, complete transition sequence or hover behavior are asserted.
- `skvortsov.design.mp4` (8 seconds): the opening shows a light, centered website panel with a glowing fiber-like image. It has a different palette from Jiro's dark-space storyboard; only its contained composition and luminous focal-point treatment informed this pass.
- `Steal these animations for your next Website . Save this and thank me later.mp4` (9 seconds): the observed clip opens on a talking-head shot with title captions. It does not provide a verifiable website animation sequence in the observed frames, so no motion behavior is attributed to it.

## Motion implemented

| Moment | Current behavior |
| --- | --- |
| Initial reveal | Headline and supporting copy fade and rise in with a restrained stagger (750 ms). |
| Pointer movement | The portrait follows the cursor with a small offset and roll; Three.js particles, orbit lines and the background group ease toward the pointer. This remains a 2D image response, not eye or bone tracking. |
| Idle | After 10 seconds without interaction, the supplied crossed-arm 2D image appears and the future model event requests `idle-cross-arms`. Pointer, scroll, keyboard or touch activity returns it to the active state. |
| Works | Empty project frames float in layered depth. Pointer movement tilts the empty display; no invented artwork is shown. Real published projects replace the empty exhibit automatically. |
| Scroll | Scroll progress drives a slow, wave-like movement in the ambient Three.js stage and a restrained 2D portrait drift. Stage framing changes through the works, service, character and contact scenes. |
| Character turntable | Dragging or using left/right arrow keys changes the yaw state. In 2D it selects among the supplied angle frames; the 3D slot exposes the same state for a later GLB adapter. |
| Contact ending | The stage moves the portrait to the left while the closing invitation sits to the right, with drifting orbit lines behind it. |
| Reduced motion | Continuous scene motion, reveal transforms and transitions are reduced or disabled. Mobile uses lower-pixel-ratio, lower-density rendering and a simpler layout. |

The scene durations, offsets and easing are implementation values chosen to fit the design. They are not presented as measured values from the reference videos. The 3D character, eye gaze, bone motion and a true full-body turntable stay deferred until the artist supplies a web-ready GLB and named animation clips.
