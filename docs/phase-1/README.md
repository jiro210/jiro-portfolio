# Phase 1 — Product and Design Blueprint

This phase defines the product before implementation. The `sources/` directory remains read-only.

## Documents

- [Product requirements, flows, wireframes, design system, architecture, and delivery plan](./blueprint.md)

## Phase 1 decisions

- Product shape: a single artist's portfolio and lead-generation platform, with an optional AI assistant.
- Frontend recommendation: Astro + React islands + Tailwind CSS, deployed as a Cloudflare Worker when server rendering is needed.
- Data/auth/API: Supabase Postgres, Auth, Storage, RLS, and narrowly scoped Edge Functions.
- 3D: selectively loaded GLB/GLTF through Three.js / React Three Fiber, with a poster-image fallback.
- AI: server-side provider adapter and allow-listed database tools; no browser-side secrets and no autonomous final quotes.
- Delivery: establish the public portfolio and manual quote form first; add admin and AI only after their data and pricing rules are explicit.

## Phase gate

Phase 1 is complete when the artist approves the name/identity direction, real portfolio content and pricing policy are available, and the chosen host/data stack is accepted. Phase 2 should then implement the public portfolio using this blueprint.
