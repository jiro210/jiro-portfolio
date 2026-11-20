# Jiro — 3D Artist Portfolio

A bilingual English/Vietnamese Astro portfolio with a dark, silver-lilac cinematic art direction. Three.js supplies a lightweight celestial stage; a shared 2D / 3D character switch, pointer state and final turntable interaction prepare the character experience. Real artwork and the artist's approved Blender export are intentionally not replaced with sample media.

## Current delivery

The public frontend includes:

- Cinematic landing page, selected-work index, project detail route, services, quote policy, about, contact, PDF portfolio state and privacy pages.
- Responsive navigation, language switch, page/section transitions, scroll reveals, reduced-motion handling and Three.js pointer/scroll atmosphere.
- Synchronized 2D / 3D mode controls in the hero and final full-body section; the selected mode persists locally.
- A final full-body interaction area with drag and arrow-key turntable input, an angle readout and character-state events for the future GLB adapter.
- English pages and statically generated Vietnamese routes at /vi/... so the language switch works after deployment too.
- Three service groups: 3D Modeling, 3D Animation and Cinematic / Commercial.
- Category taxonomy and project filtering support. Until real projects are added, categories are presented as labels rather than dead filter controls.
- A contact brief that validates its required fields and opens the visitor's email app with a prefilled message. The website does not save enquiries.
- A state/event contract for the later Blender character: mouse look target, 10-second idle, scroll progress, active section and animation slot.
- Existing Jiro email, Linktree, Messenger and social links.

## Intentional boundaries

- Portfolio projects and image/video assets are empty until the artist supplies approved work.
- Prices and turnaround times are not invented. Public wording says “Báo giá theo brief” / “Quote after brief.”
- The 3D stage remains model-free until the artist supplies the real GLB. The 2D illustration slot expects `src/assets/jiro-character-2d.png`; until that image is available, the interface clearly labels the slot as pending instead of showing a fake character.
- The contact form hands off through the visitor's mail app; it does not store data or send an inquiry in the background.
- The PDF page remains a preparation state because no approved PDF was provided.
- There is no admin dashboard, database connection or AI assistant in this frontend phase.

## Run locally

Requirements: Node.js 22.12 or newer. Use npm if installed, or pnpm.

    npm install
    npm run dev

Then open the local URL Astro prints. Available commands:

    npm run check
    npm run build
    npm run preview

The frontend does not currently need environment values. The example environment file is retained for later backend phases; never expose server secrets through public variables.

## Source map

    src/
    ├── components/CharacterStage.astro   # Three.js atmosphere, future model anchor and optional 2D image slot
    ├── components/CharacterModeSwitch.astro # synchronized 2D / 3D controls
    ├── data/catalog.ts                   # approved project taxonomy and three service records
    ├── layouts/BaseLayout.astro          # shared metadata, EN/VI navigation and social footer
    ├── pages/                            # public routes
    ├── scripts/
    │   ├── ambient-scene.ts              # optimized procedural atmosphere; no model mesh
    │   ├── character-runtime.ts          # mode, idle, pointer, scroll and turntable event contract
    │   ├── contact-form.ts               # validation and email-app handoff
    │   └── site-motion.ts                # section reveals and responsive menu
    └── styles/global.css                 # dark cinematic design tokens and responsive system

    docs/
    ├── character-integration.md          # future GLB/rigger/animation handoff
    ├── motion-review.md                  # reviewed stills, video access limits and timing
    └── phase-1/blueprint.md              # product and technical planning baseline

## Adding projects

1. Add only artist-approved project content and assets in the future content adapter.
2. Keep category values aligned with the portfolio taxonomy in src/data/catalog.ts.
3. Provide a meaningful title, summary, category, alt text and approved image/video cover.
4. Mark only artist-approved homepage pieces as featured.
5. Never use the atmospheric stage or category labels as a substitute for actual artwork.

## Adding the Blender character later

Use docs/character-integration.md. The scene is named characterScene, the camera characterCamera, and the model anchor characterAnchor. The web state contract emits mode, cursor target, idle, turntable yaw, scroll progress and animation slot; rig-specific bone names and final clip names must be mapped after the approved GLB is available.

## Deployment and future services

This public frontend can be built as static output with Astro. A production enquiry database, owner-only admin, uploads, AI tools and notification workflows still require a backend phase. Keep service-role and AI keys on the server only. No backend/API secret is currently required by the site.
## Earth imagery

The visible face of Earth uses the reference image supplied by Jiro, projected onto the globe. The portions outside that projection use a 2048 × 1024 WebP of the [Blue Marble Next Generation dataset](https://svs.gsfc.nasa.gov/3487/) from NASA Goddard Space Flight Center Scientific Visualization Studio, Reto Stöckli and NASA Earth Observatory.

Jupiter uses the [Cassini cylindrical map PIA07782](https://www.jpl.nasa.gov/images/pia07782-cassinis-best-maps-of-jupiter-cylindrical-map/) from NASA/JPL/Space Science Institute, resized to 2048 × 1024 and encoded as WebP.
