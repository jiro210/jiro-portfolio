# Jiro — 3D Artist Portfolio

A bilingual (English/Vietnamese) portfolio featuring a cinematic, dark-toned aesthetic accented with silver and lilac hues. Three.js is utilized to craft an ethereal, space-like environment. Key interactive features—including a 2D/3D toggle, dynamic cursor states, and a "turntable" model rotation—are designed to enhance the user's engagement with the characters. The current placeholder content will be replaced by the artist’s actual work and exported Blender files.

## Completed Components

The frontend includes:

- A cinematic, interactive 3D homepage, along with sections for the portfolio, services and pricing, an "About" page, a contact page, and a privacy policy.
- A responsive navigation system, language switching, smooth page/section transitions, scroll-triggered animations, a "reduced-motion" mode, and an interactive Three.js space controlled via cursor movement and scrolling.
- A 2D/3D toggle synchronized across the hero section and the full-body character display; user preferences are saved locally.
- A full-body interactive area that allows for model rotation via mouse drag or arrow keys, featuring view controls and character state events (prepared for future GLB file integration).
- Bilingual support: English pages and Vietnamese-language paths (under `/vi/...`) are statically generated, ensuring a stable and reliable language-switching experience post-deployment. - Three core service categories: 3D Modeling, 3D Animation, and Film/Commercial Content Production (TVC).
- Project categorization and filtering system: Currently, categories are displayed as labels rather than functional filters (as there are no actual projects yet).
- Contact form with mandatory field validation; upon submission, it automatically opens the user’s email application with a pre-drafted message. The website does not store contact inquiries.
- Character state/event configuration (from Blender): gaze tracking (following the mouse cursor), an "idle" state triggered after 10 seconds of inactivity, page-scroll progress, current content visibility, and designated animation slots.
- Links to Jiro’s email, Linktree, Messenger, and social media profiles.

## Intended Limitations

- Portfolio projects, images, and videos are currently left blank, pending the artist’s provision of approved work.
- Pricing and project timelines are not pre-defined; the site explicitly states: "Quote after brief."
- The 3D space is currently empty, awaiting the artist’s official GLB file. The placeholder for the 2D illustration requires a file named `src/assets/jiro-character-2d.png`; until this file is provided, the interface will clearly indicate a "pending" status rather than displaying a placeholder character.
- The contact form functions via the visitor’s own email application; the system does not store data or process contact requests in the background. - The PDF display page remains in a "preparing" state because no PDF files have yet been approved for availability.
- During this frontend development phase, the system does not include an admin dashboard, database connectivity, or an AI assistant.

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

