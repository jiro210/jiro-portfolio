# Hero portrait and Gallery

## Hero 2D

Open the visual editor at `/?edit=1`, choose **Hero character and 2D rig**, then open **Hero · layered 2D rig**. Upload transparent PNG or WebP layers that share the same dimensions and canvas registration:

- **Body** — torso, shoulders and lower body. Let the head overlap the neck slightly.
- **Head** — hair and face. Include the whites of the eyes here. The body and head are required.
- **Pupils (optional)** — pupils or irises only, aligned to the head canvas. Leave enough room in the whites for small translations.
- **Closed eyelids (optional)** — paint them over the eye region on that same canvas. They appear briefly during a blink.

Set the neck pivot as a percentage measured down from the top of the portrait frame. Save to publish. For a single flattened image, upload it through the regular Hero media slot. That slot provides breathing and sway. The layered version adds separate head and pupil movement and optional blinking. A failed required rig image falls back to the regular portrait.

## Gallery

Open **Works & Gallery** in the editor. Add a cover image to a work and select the **Gallery** collection. Its existing storage identifier is `illustration`. The Gallery publishes seven artworks per page. The first is featured when the page has at least three.

The soundtrack in `public/audio/jiro-orbit.mp3` is an original generated ambient loop. Visitors can start or stop it from the navigation.
