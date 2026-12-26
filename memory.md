# Project Memory — Magnetic Rope Game

> **Rule:** Read this file before planning, answering, or implementing any phase of the project. Update it whenever key architectural decisions, phase statuses, or user constraints change.

Guest rooms and shares now earn social counters on success, not on button clicks. A guest display name belongs to this device and resets with local progress.

---

Local acceptance, December 25: The app now waits for the player profile before joining a shared room link. Room polling no longer restarts the opening animation. The Worker uses a stable named Durable Object lookup in the pinned runtime. The tension pulse honors the haptics preference. Browser coverage uses dummy identities and a local Worker, not a live provider.

## 1. User Constraints & Hosting Stack
- **Budget Constraint:** User has a **Vercel paid plan** and **Google Play Store developer account** already paid for, and wants **$0 in additional subscriptions**.
- **Deployment Target (Web + Backend):** **Vercel** (Functions with **Fluid Compute** supporting WebSockets + REST API).
- **Database & Cache (Free Tiers via Vercel Marketplace):**
  - **PostgreSQL:** Neon or Supabase (free tier).
  - **Redis:** Upstash Redis (free tier) — used for matchmaking queues, room state storage, distributed turn locks, and Redis Pub/Sub across Vercel Function instances.
- **Mobile Target:** **Android (Google Play Store)** via **Capacitor** wrapping the React + PixiJS web app.
- **Local Dev:** Docker Compose for local PostgreSQL + Redis (`redis:7-alpine`).

---

## 2. Core Architectural Decisions
- **Physics Determinism:** `@mrg/physics` uses **Q32.16 fixed-point arithmetic (`Int32`/`BigInt`)**, 4096-entry trig LUT, canonical entity ID sorting, and seeded Mulberry32 PRNG. Runs identically in browser (Offline Pass-and-Play + drag tension preview) and Node.js backend (Online authoritative simulation).
- **Vercel-Native Multiplayer Adjustment:** Because Vercel Fluid Compute may route players in the same match to different Function instances, authoritative `WorldState` is stored in **Redis** (`room:state:{roomId}`) with short distributed locks on `PLACE_MAGNET`, and `TURN_SIMULATION` events are fanned out via **Redis Pub/Sub**.
- **Design Reference:** See [SYSTEM_DESIGN.md](./SYSTEM_DESIGN.md), [DEVELOPMENT_PLAN.md](./DEVELOPMENT_PLAN.md), and [UI_UX_ANIMATION_SPEC.md](./UI_UX_ANIMATION_SPEC.md).
- **UI/UX & Visual Direction:** Sunlit oak/walnut 2.5D tabletop (`~68°–72°` foreshortened perspective), burnt-orange braided knotted rope with cord tails, glossy multi-shape black hematite stones (Triangle, Star, Heart, Pebble + stacked reserve towers), tactile warm-charcoal/brass/parchment UI (no neon SaaS dark mode), and persistent 5-tab Bottom Nav (`Play`, `Rooms`, `Solo`, `Collection`, `Profile`) that hides during active matches.

---

## 3. Chat & Progress Log
- **2026-12-11 (Session 1):**
  - Created comprehensive [SYSTEM_DESIGN.md](./SYSTEM_DESIGN.md) covering fixed-point physics, architecture, state machines, WS/REST contracts, SQL/Redis schemas, anti-cheat, monorepo blueprint, and expansion roadmap.
  - Confirmed hosting strategy: Vercel Paid Plan (Fluid Compute WS + API) + Upstash Redis (Free) + Neon/Supabase Postgres (Free) + Capacitor Android build.
  - Created `memory.md` and [DEVELOPMENT_PLAN.md](./DEVELOPMENT_PLAN.md) with 6 implementation phases.
  - **2026-12-11 (Session 1 — Phase 1 Complete):**
    - Scaffolded `npm` workspaces monorepo (`package.json`, `tsconfig.base.json`, `packages/physics`).
    - Implemented `@mrg/physics`: Q16.16 fixed-point math (`fixedPoint.ts` with 53-bit fast-path + exact BigInt Newton-Raphson `fpSqrt`), 4096-entry deterministic `trigLut.ts`, `prng.ts`, `rope.ts`, `dipoleForces.ts`, `verletRope.ts`, `unionFindSnap.ts`, `validation.ts`, and `simulation.ts`.
    - Verified 8/8 Vitest tests passing (including bit-identical determinism across independent runs) and clean `tsc` build.
  - **2026-12-11 (Session 1 — Phase 2 Complete):**
    - Created `@mrg/shared` (`packages/shared/src/index.ts`) with `RoomConfig`, `PlayerSlot`, `WsEnvelope`, and WebSocket/match payloads.
    - Scaffolded `apps/web` (Vite + React 19 + TypeScript) with `LocalMatchEngine`, `KeyframeInterpolator` (60fps), `ArenaCanvas` (high-DPI Canvas 2D renderer with spline rope, metallic magnets, drag-and-aim tension ring, snap flash), `SetupScreen`, and `App` HUD/rematch flow.
    - Verified full workspace build (`@mrg/physics`, `@mrg/shared`, `@mrg/web` Vite bundle) and 8/8 Vitest tests passing.
  - **2026-12-11 (Session 1 — Phase 3 Complete):**
    - Implemented lookahead AI bot evaluator (`packages/physics/src/ai/botEvaluator.ts`) with `EASY`, `MEDIUM`, and `HARD` difficulties using fast headless rollouts (`recordKeyframes: false`, `maxTicks: 150`).
    - Added procedural Web Audio SFX (`drop`, `snap`, `victory`) + vibration haptics (`apps/web/src/audio/soundEngine.ts`), magnetic tension pull lines in `ArenaCanvas.tsx`, Human/Bot slot toggles in `SetupScreen.tsx`, and `0.35x` Slow-Mo Snap Replay + Mute toggle in `App.tsx`.
    - Verified 9/9 Vitest tests passing and clean workspace build (`@mrg/physics`, `@mrg/shared`, `@mrg/web`).
  - **2026-12-11 (Session 1 — Phase 4 Complete):**
    - Created `docker-compose.yml` (`postgres:16-alpine`, `redis:7-alpine`) and `.env.example`.
    - Created `@mrg/database` (`packages/database/migrations/001_init.sql`, `keys.ts`, `db.ts`, `store.ts` with `RedisStore` + `InMemoryStore`).
    - Created `@mrg/server` (Fastify REST API): HS256 JWT (`src/auth/jwt.ts`), Guest Auth & `/v1/me`, 6-char Custom Rooms (`POST /v1/rooms`, `GET /v1/rooms/:code`), MMR-window Matchmaking (`POST/DELETE /v1/matchmaking/enqueue`, `GET /v1/matchmaking/status`), and Daily Puzzle (`GET /v1/puzzles/daily`).
    - Verified all 5 workspace packages build cleanly and `@mrg/physics` (9/9) + `@mrg/server` (1/1) tests pass.
  - **2026-12-11 (Session 1 — Phase 5 Complete):**
    - Implemented WebSocket room server (`apps/server/src/ws/roomWs.ts`) with `ROOM_AUTH`, `LOBBY_READY`, `LOBBY_UPDATE_CONFIG`, `LOBBY_START_MATCH`, throttled `DRAG_PREVIEW`, distributed-locked authoritative `PLACE_MAGNET`, `SEND_EMOTE`, `REQUEST_REMATCH`, and 45s disconnect grace period + `ROOM_SNAPSHOT` reconnects over Redis Pub/Sub.
    - Added WebSocket integration test (`apps/server/test/ws.test.ts`) verifying full 2-player custom room flow, drag preview, out-of-turn rejection, authoritative simulation, and disconnect/reconnect recovery.
    - Built `RemoteMatchClient.ts` and `OnlineLobbyScreen.tsx` in `apps/web` and wired Quick Match + 6-char Private Rooms into `App.tsx`.
    - Verified full 5-package build (`npm.cmd run build`) and all tests (`9/9` physics + `2/2` server test suites) passing.
  - **2026-12-11 (Session 1 — Phase 6 Complete):**
    - Configured Vercel deployment (`vercel.json`, `apps/server/api/index.ts`) for unified frontend + Fluid Compute REST/WebSocket routing.
    - Configured Capacitor Android (`apps/web/capacitor.config.ts`, `@capacitor/core`, `@capacitor/cli`, `@capacitor/haptics`) with native haptics fallback in `soundEngine.ts`.
    - Added [DEPLOY.md](./DEPLOY.md) with $0-extra-cost Vercel Marketplace + Google Play `.aab` release steps.
    - Final verification: `npm.cmd run build` (all 5 packages) and `npm.cmd test` (`9/9` physics tests + `2/2` server test suites) passed cleanly.
  - **2026-12-11 (Session 1 — UI/UX & 2.5D Slice 1 Complete):**
    - Created [UI_UX_ANIMATION_SPEC.md](./UI_UX_ANIMATION_SPEC.md) with 7-section 2.5D tabletop, navigation, animation/juice, and audio/haptics spec.
    - Implemented Slice 1: `WoodTableRenderer.ts` (sunlit oak/walnut wood grain), `BraidedRopeRenderer.ts` (burnt-orange braided cord + 6 o'clock knot & cord tails), `HematitePieceRenderer.ts` (Triangle, Star, Heart, Pebble + stacked reserve towers outside the rope), and upgraded `ArenaCanvas.tsx` with `68°` foreshortened 2.5D projection, pickup Z-lift shadows, `+44px` touch thumb-offset, proximity micro-tremors, and snap camera micro-shake.
    - Verified clean `@mrg/shared` + `@mrg/web` Vite build.
    - **2026-12-11 (Session 1 — Snap Fly-Back & Bug Fixes Complete):**
      - Fixed all 6 audited bugs: 3-iteration rigid cluster separation in `unionFindSnap.ts`, deferred turn/counter resolution in `LocalMatchEngine.ts`, uninterrupted `propsRef` 60fps RAF loop in `ArenaCanvas.tsx`, distinct player profile plaques beside physical reserve towers in `HematitePieceRenderer.ts`, and `JuiceAnimator.ts` for weighted drops (`z=26->0`), `440ms` snap-count hold (`+N SNAPPED!`), and staggered 2.5D fly-back arcs returning collected stones to the active player's stack.
      - Verified full 5-package build and all tests (`9/9` physics + `2/2` server suites) passing.
      - **2026-12-11 (Session 1 — Vercel Project & SEO Setup):**
        - Added `robots.txt`, `sitemap.xml`, `404.html`, meta description, canonical link, `FAQPage` & `BreadcrumbList` JSON-LD, and single `<h1>` per page.
        - Created Vercel project `magnetic-rope-game` (`prj_leBHOEuvYkLqq3wWCzn4B2pGkOtK`) in team `SHIVAM` (`team_HPEQxLzOazteDxA6cBdUhIcV`), set encrypted `JWT_SECRET`, and built lean `dist-vercel/` bundle (`26.2 KB` Fluid Compute API/WS + `public/` static assets).
      - **2026-12-11 (Session 1 — Production Live with Upstash Redis & Neon Postgres):**
        - Connected Upstash Redis (Free) and Neon Postgres (Free) to `magnetic-rope-game`; disabled `ssoProtection` (`deploymentProtection: []`).
        - Initialized all 6 Neon PostgreSQL tables (`users`, `player_ratings`, `matches`, `match_players`, `match_replays`, `user_cosmetics`) and indexes.
        - Redeployed to **`https://magnetic-rope-game.vercel.app`** (`dpl_8JBUsxErNMJxsmsh6G3q9UMR893C`); verified `/`, `/health`, `/v1/puzzles/daily`, `/robots.txt`, and `/sitemap.xml` all returning `200 OK` publicly.
      - **2026-12-11 (Session 1 — Mockup Theme & Responsive UI Live):**
        - Implemented full sunlit oak + cream parchment (`#F7F0E4`) + metallic gold `Cinzel` UI matching all 3 mockups: `HomeHubScreen` (Mockup 1), `ActiveMatchHUD` + `YOUR RESERVE: N LEFT` plaques (Mockup 2), `PrivateLobbyScreen` (Mockup 3), 5-tab `BottomNavBar` (mobile bottom bar / desktop `84px` left rail, hidden during matches), `OfflineSetupModal`, and `Solo` / `Collection` / `Profile` tabs.
        - **2026-12-11 (Session 1 — All 6 Turn-Speed & Polish Bugs Fixed & Redeployed):**
          - Fixed `simulation.ts` settle check (`fSq >= staticFrictionThresholdFp^2`, `REQUIRED_QUIET_TICKS = 10`) so clean drops settle in ~0.17s instead of 10s.
          - Tightened `JuiceAnimator.ts` (`240ms` hold, `55ms` stagger, `260ms` fly-back) + `0.75x` slow-mo, added Online snap fly-back + live `1s` countdown timer in `App.tsx`, replaced `🪨`/`🪢` with inline SVGs, and scaled `HeroRopePreview` per `SMALL | MEDIUM | LARGE`.
        - **2026-12-11 (Session 1 — Magnetic Field Radius & Dipole Tuning Live):**
          - Tightened `maxInfluenceRadiusFp` (`280` -> `105`), `magneticConstantFp` (`420000` -> `240000`), and `SOFTENING_FP` (`64` -> `120`) in `presets.ts` / `dipoleForces.ts` (plus `105–110px` tension ring in `ArenaCanvas.tsx`) so only nearby magnets attract/snap and distant stones stay untouched.
        - **2026-12-11 (Session 1 — Google Auth Live):**
          - Saved `GOOGLE_CLIENT_ID` & `GOOGLE_CLIENT_SECRET` in Vercel encrypted env vars (`prj_leBHOEuvYkLqq3wWCzn4B2pGkOtK`).
          - Implemented `POST /v1/auth/google` in `apps/server/src/routes/auth.ts` (verifies Google ID token, upserts user in Neon Postgres `users` + caches in Upstash Redis) and added `GoogleSignInButton.tsx` + `localStorage` session persistence in `apps/web`.
          - Verified 5-package build, `10/10` physics tests, `2/2` server suites, and redeployed live to `https://magnetic-rope-game.vercel.app` (`dpl_BcczynxiKzHR1GD7JRKN7jyiPbmK`).
          - **2026-12-11 (Session 1 — Google-Only Online Auth, Name Setup & 2-Avatar Matchmaking Live):**
            - Enforced `provider === 'GOOGLE'` on `/v1/matchmaking/*` and `/v1/rooms/*`; added `PATCH /v1/me` to save player Display Name to Neon Postgres + Redis.
            - Added `AuthGateModal.tsx` (only "Continue with Google" + "Skip (Offline Pass & Play Only)", plus Display Name setup after Google Sign-In) and `MatchmakingOverlay.tsx` (2 side-by-side profile icons while waiting for an opponent).
          - **2026-12-11 (Session 1 — Pioneer-Style Opening Intro & Manifest Live):**
            - Saved custom Magnetic Rope logo to `apps/web/public/logo.png`, added `manifest.webmanifest` + favicon/apple-touch-icon links in `index.html`.
            - Created `OpeningIntro.tsx` matching `cornrevolution.resn.global`: pitch-black `#000` backdrop, centered `[Logo] + MAGNETIC ROPE` outlined wordmark filling left-to-right `0% -> 100%`, bottom-center `{progress}%` + `Loading your experience.`, and smooth fade-out into the app.
            - Verified `@mrg/web` build, `10/10` physics tests, `2/2` server suites, and redeployed live to `https://magnetic-rope-game.vercel.app` (`dpl_7L6xbhTb4ZfSB7paQ8GJZGhhTAPX`).
      - **Current Status:** Live on `https://magnetic-rope-game.vercel.app` (and locally on `http://localhost:5173/`).

---

## 4. Phase Tracker
| Phase | Name | Status |
| :--- | :--- | :--- |
| **Phase 1** | Monorepo Setup & Deterministic Physics Core (`@mrg/physics`) | `DONE` |
| **Phase 2** | Shared Types (`@mrg/shared`) & Client Renderer + Offline Pass-and-Play | `DONE` |
| **Phase 3** | Offline AI Bots, Tension Preview & Local UX Polish | `DONE` |
| **Phase 4** | Database (`@mrg/database`), Auth & Matchmaking REST API (Vercel) | `DONE` |
| **Phase 5** | Real-Time WebSocket Room Server (Fluid Compute + Redis Pub/Sub) | `DONE` |
| **Phase 6** | Capacitor Android Build, E2E Verification & Production Deploy | `DONE` |


---

## Pioneer-Exact Opening Preloader Plan (`cornrevolution.resn.global`)
- **Reference Inspected:** `C:\Users\story\Desktop\clone\corn website\cornrevolution\loader.76ceb4644b28bd9c30b5.js`
- **Target Component:** `apps/web/src/components/OpeningIntro.tsx` (plus `apps/web/public/logo.png` & `apps/web/public/manifest.webmanifest`, already in place).
- **Visual Lockup:** Fullscreen `#000000` backdrop with centered `.logo-container` (`top: 50%; left: 50%; transform: translate(-50%, -50%)`) containing the user's Magnetic Rope knot-and-magnet icon (`/logo.png`) on the left and vectorized SVG `<path>` outlines for **`MAGNETIC ROPE`** on the right.
- **3-Layer SVG Stack (`.logo-inner`):**
  1. `svg.out`: `stroke: rgba(255, 255, 255, 0.2); fill: none; stroke-width: 1.4px;`
  2. `svg.animated`: `stroke: white; opacity: 0.68; fill: none; stroke-width: 1.4px;` — each `<path>` uses `L = path.getTotalLength()`, `gap = 0.5 * L * (1 - pr)`, `strokeDasharray = "${0.5 * L} ${gap}"`, and `strokeDashoffset = offset` (`offset += 0.5` per frame, `pr += 0.08 * (prTg - pr)`).
  3. `svg.fill`: `fill: white; opacity: 0;` — cross-fades to `opacity: 1` over `1.2s` (`Power3.easeOut`) when `pr >= 0.96`, while `svg.animated` fades to `opacity: 0` over `1.2s`.
- **Progress Footer (`.progress-container`):** Positioned at `bottom: 10vh; left: 50%; transform: translateX(-50%)`, displaying `~~(100 * pr)%` (`p.progress`) and `Loading your experience.` (`p.label`).
- **Exit Transition (`onHideDelayed`):** `.progress-container p` staggers out (`opacity: 0`, `0.7s Quart.easeOut`, `0.06s` stagger in reverse order), while `.logo-inner` scales `1 -> 1.2` (`1.2s Power3.easeIn`) and fades `opacity: 1 -> 0` (`0.6s`, `0.6s` delay) before unmounting into the live oak tabletop.
- **Status:** `DONE` (Implemented in `OpeningIntro.tsx`, `@mrg/web` build passed, deploying to Vercel).

- **Reload FOUC Fix:** Added `#000000` inline root/body background, `<link rel="preload" as="image" href="/logo.png" />`, and visually hidden SEO `<main>` in `apps/web/index.html`, plus `useLayoutEffect` synchronous `strokeDasharray` initialization and `strokeDasharray: '0 9999'` default in `OpeningIntro.tsx`.

---

## Dual-Logo & 100% Workable PWA Plan
- **Black App Logo (`media_1796987207949_658d8846.png`):** Save to `apps/web/public/logo.png` and generate `icon-192.png` (`192x192`), `icon-512.png` (`512x512`), and `apple-touch-icon.png` (`180x180`) for favicon, iOS home screen, and Android/Chrome PWA installability.
- **White/Silver Loading Logo (`media_1796987325578_7d77175b.jpg`):** Save to `apps/web/public/loader-logo.jpg`, preload in `index.html`, and render borderless on `#000000` inside `OpeningIntro.tsx` synced with the 3-layer SVG `MAGNETIC ROPE` reveal.
- **PWA Manifest & Service Worker:**
  - Upgrade `apps/web/public/manifest.webmanifest` with `id`, `scope`, `orientation: "portrait"`, and `192x192` + `512x512` (`any` & `maskable`) icons.
  - Create `apps/web/public/sw.js` (Network-First for navigations with offline `/index.html` fallback for Offline Pass & Play / Solo AI, Cache-First for `/assets/*` & static icons, Network-Only bypass for `/v1/*`, `/ws`, `/health`, and Google OAuth).
  - Register `/sw.js` in `apps/web/src/main.tsx` and add `Cache-Control: no-cache` for `/sw.js` in `vercel.json`.
- **Status:** `DONE` (Dual-logo assets, PWA `manifest.webmanifest`, offline `sw.js`, iOS/Android meta tags, and `vercel.json` headers implemented).

---

## Custom Room & Serverless Realtime Fix Plan
- **Root Cause Identified:**
  1. Vercel Serverless Functions do not support persistent WebSocket upgrades (`/ws`). `RemoteMatchClient.connectWebSocket()` immediately disconnects (`ws.onclose`) on `https://magnetic-rope-game.vercel.app`, so `ROOM_SNAPSHOT` never arrives, `remoteSnap` stays `null`, and `PrivateLobbyScreen` / `LOBBY_READY` / `LOBBY_UPDATE_CONFIG` / `LOBBY_START_MATCH` / `PLACE_MAGNET` never execute.
  2. `POST /v1/rooms` in `apps/server/src/routes/rooms.ts` created `players: []` (empty) instead of adding the host, and `GET /v1/rooms/:code` did not add the joining player to `snapshot.players`.
- **Fix Architecture (Dual Transport: HTTP+Redis on Vercel, WS locally):**
  1. **Backend (`apps/server/src/routes/rooms.ts`):**
     - `POST /v1/rooms`: Add the authenticated host to `initialSnapshot.players` (`isHost: true, ready: true, connected: true`), persist in Upstash Redis, and return `{ roomId, roomCode, wsUrl, roomToken, snapshot }`.
     - `GET /v1/rooms/:code`: Add the joining player (if not already present and room has capacity) to `snapshot.players` in Redis and return `{ roomId, roomCode, wsUrl, roomToken, role, snapshot }`.
     - Add REST endpoints backed by Upstash Redis (`RedisKeys.roomState(roomId)`):
       - `GET /v1/rooms/id/:roomId/state`: Returns `{ snapshot, lastSimulation, dragPreview, lastEmote }` for live polling.
       - `POST /v1/rooms/id/:roomId/ready`: Toggles player `ready` state.
       - `POST /v1/rooms/id/:roomId/config`: Host updates `ropeSize`, `surface`, `magnetsPerPlayer`, `turnTimerSec`, `playerCap` and rebuilds lobby `worldState`.
       - `POST /v1/rooms/id/:roomId/start`: Host starts match (`phase: 'IN_MATCH'`, `currentTurn: 1`, `activePlayerId`, `turnDeadlineMs`).
       - `POST /v1/rooms/id/:roomId/place`: Server-authoritative `validatePlacement` + `simulateTurn` (`@mrg/physics`), resolves snaps/clusters/winner, stores `lastSimulation` in Redis, and returns `{ snapshot, simulation }`.
       - `POST /v1/rooms/id/:roomId/drag`, `/emote`, `/rematch`, `/leave`: Live opponent drag-ghost, quick emotes, rematch, and clean leave.
  2. **Frontend (`apps/web/src/engine/RemoteMatchClient.ts` & `apps/web/src/App.tsx`):**
     - Update `connectRoom(roomInfo, callbacks)` to immediately emit `roomInfo.snapshot` so `PrivateLobbyScreen` opens instantaneously, and use HTTP polling (`GET /v1/rooms/id/:roomId/state` every `500ms`) + REST mutations when running on HTTPS/Vercel (keeping WS when `ws://localhost` is active, with automatic HTTP fallback if WS closes).
     - Track `lastAnimatedTurn` so opponent placements trigger `onSimulation(sim)` and play full physics keyframes smoothly.
- **Status:** `DONE` (REST+Redis room engine in `rooms.ts`, dual HTTP+WS transport in `RemoteMatchClient.ts`, instant snapshot wiring in `App.tsx`).

---

## Magnet Physics Calibration & Realism Plan (Kluster Reference)
- **Real-World Reference:** Based on Kluster / Magnetic Rope Game rules & physics (natural tumbled stones on felt/wood with steep dipole falloff, static friction hold, decisive short-range snap, and subtle proximity twitch before release).
- **Identified Bugs in `@mrg/physics` (`presets.ts`, `dipoleForces.ts`, `unionFindSnap.ts`, `simulation.ts`):**
  1. **Too-Long Range (`1/d^2` + `maxInfluenceRadiusFp = 105` + `k = 240000`):** Stones attract and slide from ~50–80px away, and a snapped pair exerts double force (`2x F`), pulling distant stones across the arena into runaway chain reactions.
  2. **Overly Long Settle Time (`MAX_SIM_TICKS = 600`) & Un-damped Clumps:** Snapped clusters keep full unattenuated pull and slide around without extra cluster friction/damping.
  3. **Aiming Feedback Calibration:** `evaluateMagneticTensionAt` needs to match the exact friction threshold so stones visibly warn/tremor only when genuinely close to snapping.
- **Planned Fixes:**
  1. **Steep Dipole Falloff (`1/d^3` effective curve) in `dipoleForces.ts`:** Keep forces localized (`maxInfluenceRadiusFp: 72`), so stones beyond ~46–50px stay firmly anchored by static friction, while stones inside ~42px accelerate and snap decisively.
  2. **Cluster Damping & Anti-Vacuum Rule in `dipoleForces.ts` / `unionFindSnap.ts`:** Increase effective surface drag/friction on already-snapped clusters (`clusterId !== -1`) so a snapped pair doesn't turn into a vacuum cleaner across the table; only nearby stones within the immediate shockwave/field join the chain reaction.
  3. **Crisp Settle (`MAX_SIM_TICKS = 240` / `4s` cap, stronger `stopVelocityThresholdFp`):** Snaps and slides settle cleanly in `0.4–1.0s` without jitter.
  4. **Updated Unit Tests (`packages/physics`):** Verify safe placements at `>= 52px` stay still, close placements (`<= 38px`) snap cleanly, and far stones (`>= 80px`) are never pulled into a 2-stone snap.
- **Status:** `DONE` (Implemented steep $1/d^3$ dipole falloff, `72px` max influence, cluster damping, `MAX_SIM_TICKS=240`, and 5 custom nav icons).

---

## 3-Phase Production Upgrade Plan (Mobile/Desktop Parity + 3-Zone Canonical Physics + <80ms Free Sync)
- **Phase 1 (Mobile vs. Laptop Platform Architecture):** Capability-based input hook (`useInputModality` via `matchMedia('(pointer: coarse)')`, `(hover: hover)`, `maxTouchPoints`, aspect ratio); Mobile (`+64px` thumb offset, pull-outside-rope cancel, `DPR <= 2.0`, haptics, compact top HUD) vs. Desktop (`0px` 1:1 cursor, hover-aim + click drop, right-click/`Esc` cancel, `Space`/`Enter`/`1-4`/`M` shortcuts, native HiDPI, landscape left/right reserve margins).
- **Phase 2 (Canonical 3-Zone Magnetic Physics in `@mrg/physics`):** Canonical `1000x1000` Q16.16 space, edge-to-edge gap `d_edge = centerDist - rA - rB`, Zone 1 (`d_edge >= R_cutoff`: 0 force with smooth cubic taper), Zone 2 (`|F_net| <= F_static`: tension micro-tremors without sliding, vector superposition), Zone 3 (`|F_net| > F_static`: kinetic friction `mu_k = 0.65 * mu_s` -> crisp snap lock + `0.55x` cluster pull & `1.8x` viscous damping).
- **Phase 3 (Ultra-Fast $0 Real-Time Sync):** Input-only deterministic sync (`~80 bytes`: `{ turnSeq, playerId, xFp, yFp, variantId, stateHash }`), ephemeral 15–20Hz drag ghost streaming (zero Redis/Postgres writes), and free persistent push via Cloudflare Workers + Durable Objects Hibernatable WebSockets (or Supabase Realtime Broadcast / WebRTC DataChannel P2P with Vercel REST `?sinceVersion=N` 304 fallback).
- **Status:** `DONE` (Implemented 3-zone canonical physics, mobile/desktop input & DPR cap, and `204` delta sync + zero-DB drag).

---

## Anti-Cloning, Honeypot & Shadow-Decoy Plan
- **Reality Check on "Remove Inspect Section":** No website can make browser DevTools ("Inspect") 100% empty, because browsers must download HTML/CSS/JS to render pixels. Instead, following the 5-Layer Architecture, we make DevTools/Network useless for cloning and trap automated scrapers:
  1. **Build Hygiene (`apps/web/vite.config.ts`):** Ensure `sourcemap: false`, `esbuild: { drop: ['console', 'debugger'], legalComments: 'none' }` so zero source maps, comments, or debug logs appear in DevTools.
  2. **Strict CORS & Security Headers (`apps/server/src/app.ts`, `vercel.json`):** Replace `cors({ origin: true })` with strict origin allowlist (`https://magnetic-rope-game.vercel.app` + localhost dev), plus `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Content-Security-Policy: frame-ancestors 'self'`.
  3. **Hidden Honeypot + Shadow-Decoy Middleware (`apps/server/src/middleware/honeypot.ts`):**
     - Hidden trap routes (`/v1/internal/all-assets.json`, `/assets/manifest-index.json`) never called by the real app.
     - Any IP/User-Agent hitting a honeypot is flagged in `ResilientStore` (`honeypot:ip:<ip>`, 24h TTL) and automatically switched to **Shadow-Decoy responses** (valid-looking empty/dummy JSON stubs or `403`/`429` tarpit) on `/v1/puzzles/daily`, `/v1/rooms*`, and `/v1/matchmaking*`.
  4. **Per-IP Rate Limiting (`apps/server`):** Sliding-window limit (`60 req/min`) returning `429 Too Many Requests` on scraper bursts.
- **Status:** `DONE` (Implemented `honeypot.ts` traps & Shadow-Decoy mode, strict CORS/CSP, `sourcemap: false`, and Vitest verification).

---

## Sunlit Sky-Island UI/UX Redesign Plan
- **Blueprint:** `UI_REDESIGN_BLUEPRINT.md`
- **Key Rules:** Cream/beige + forest-emerald + gold sky-island design language; **Gold Coins ABOVE, Diamonds BELOW**; starts at **Level 1 (`0 / 200 XP`)** with **10-tier Rank Ladder up to Lv. 100+ (Eternal Legend)**; **90-day (3-month) deterministic Daily Challenges & 7-day Login Streak**; standardized unlockable badges; Sound & Haptic toggles in Settings; keep Game Setup in place; zero active-match chrome overlap; responsive Mobile Portrait (`<768px` bottom nav) vs. Tablet/Laptop (`>=768px` left rail + 2-column landscape layout).
- **Status:** `DONE` (Implemented Sky-Island Cream/Beige UI, Gold-above-Diamond currency, Lv. 1-100+ 10-tier Rank Ladder, 90-day automated Daily Challenges/Tasks, standardized badges, working Notification & Settings modals, and verified build + tests).

---

## Input-First WebSocket Broadcast (Sub-80ms Opponent Animation)
- **Goal:** The opponent starts the snap animation from a compact input frame instead of waiting for the full authoritative `MATCH_UPDATE`.
- **Protocol (`@mrg/shared`):** `PlaceMagnetPayload.preStateHash?` (hash of the sender's pre-turn board), new `PlaceInputAcceptedPayload` (`turn, playerId, xFp, yFp, variantId, preStateHash, serverTs`), new `PlaceInputRejectedPayload`, and `TurnSimulationPayload.finalStateHash?`. New helper `computeSyncStateHash(world)` wraps `computeWorldStateHash` with `turnNumber` normalized to 0 (turnNumber is bookkeeping, not physics, and can be stale client-side).
- **Durable Object (`apps/cf-ws/src/match-do.ts`):** On `PLACE_MAGNET` with a `preStateHash`, after cheap auth/cached-room turn checks, immediately broadcasts `INPUT_ACCEPTED` to peers (excluding sender) with a sequenced frame; then runs the existing locked authoritative simulate/persist path and broadcasts `MATCH_UPDATE` (now carrying `finalStateHash`). If the locked validation fails, broadcasts `INPUT_REJECTED { turn, playerId, reason }` so peers roll back. REST fallback (`/v1/rooms/.../place`) also emits `finalStateHash`.
- **Client (`apps/web/src/engine/RemoteMatchClient.ts`):** Tracks the last authoritative snapshot; on `INPUT_ACCEPTED` from an opponent, if the turn matches and the local board hash equals `preStateHash`, deep-clones the world, runs `placeMagnetAndSimulate`, and fires `onSimulation` immediately. The later authoritative sim is deduped when `finalStateHash` matches the prediction (otherwise it replays as a correction). `INPUT_REJECTED` drops the prediction and re-polls. The sender (`App.tsx`) attaches `computeSyncStateHash(remoteSnap.worldState)` on every drop.
- **Also fixed (pre-existing type errors blocking the workspace):** `clearMatchStartFields()` missing `room` argument in `completeMatchStart` (`packages/shared`), nullable `autoReadyAtMs` comparison, and `setAlarm(null)` -> `deleteAlarm()` in the DO.
- **Status:** `DONE` (typecheck + full build + tests green; deployed with the Phase 11-14 release below).

---

## Phases 11-14: Authoritative READY Intro + Exception Hardening
- **Shared state machine (`packages/shared/src/index.ts`):** `RoomPhase` gains `STARTING`. New helpers `beginMatchStart` (10s deadline, `autoReadyAtMs = deadline - 1s`, bots auto-ready, bumps `matchSeq`), `completeMatchStart` (PLAYING, fresh board, turn 1, players[0] active, fresh timer), `cancelMatchStart` (back to LOBBY), `applyStartReady` (round-id guarded, idempotent, starts when all humans ready or auto-ready is due), `enforceStartDeadline`, `startReadyKey`. Snapshot fields: `startRoundId`, `startDeadlineMs`, `autoReadyAtMs`, `startReady`, `startAutoReady`, `startInitiatedBy`, `matchSeq`, `quickMatch`.
- **Worker (`apps/cf-ws`):** `/start` (host-only, ≥2 players, LOBBY-only) enters STARTING. New `POST /v1/rooms/id/:id/match-ready { ready, startRoundId }` (dedupes per user+round, 409 `START_ROUND_ENDED` for stale rounds). `/state` enforces the deadline on every poll (background-tab safe) and returns `serverNow`. `/leave` during STARTING cancels back to LOBBY for private rooms, or finishes `OPPONENT_FORFEIT` for matchmaking rooms. `/rematch` restarts via STARTING and refuses when the opponent is not connected. Config edits are locked to LOBBY. Quick Match rooms are created directly in STARTING.
- **Durable Object (`match-do.ts` + `start-alarm.ts`):** `POST /internal/rooms/:id/start-alarm` stores a `StartAlarm` and `setAlarm(atMs)`; the `alarm()` handler re-reads state under the room lock, enforces the deadline, persists, clears sim/drag/emote/over keys, and broadcasts `MATCH_UPDATE`. Cancelled on start/finish; the REST poll fast-path remains the fallback.
- **Client (`apps/web`):** New full-screen `MatchStartIntro` (player photos/initials, VS, host crown, online dot, server-clock 10s countdown, READY / READY ✓ / CONFIRMING, auto-ready copy, LEAVE MATCH). READY always uses REST so a relay reconnect cannot lose the tap. `matchSeq` drops delayed frames from an older round. Result screen keeps the previous result until the server confirms the new STARTING round and disables rematch when the opponent has left. `/state` poll feeds `updateServerClock` for skew-proof countdowns.
- **Legacy Node server (`apps/server`):** Mirrors the same flow (`/start`, `/match-ready`, `/rematch`, WS `MATCH_READY`, `start-timer.ts` with a per-room unref'd timer + pub/sub) so local dev and `npm test` exercise the real state machine. Tests updated: start → STARTING, both READY → PLAYING.
- **Tests:** `packages/shared/test/start.test.ts` (9 cases: countdown, partial READY, double tap, stale round, auto-ready, deadline idempotency, solo guard, cancel, cache keys). Full suite 21/21 green.
- **Status:** `DONE` — deployed Worker + Pages, production screenshot/bundle checks clean.

---

## Persistent Memory + Production Release (December 16, 2026)
- **OpenCode persistence:** Created `AGENTS.md` at the project root so every new session automatically loads the handoff files and rules. It instructs the agent to read `memory.md` and `summary.md` first, maintain them after each task, run `typecheck/test/build`, and use Cloudflare (not Vercel) for new work.
- **Cloudflare auth:** Authenticated Wrangler locally with OAuth for `ansuyaprasadthapliyal@gmail.com` (account `3e318a2afa61af3b67b76477f3513bcc`). Token scopes include Workers/Pages write.
- **Worker deploy:** `npm.cmd --workspace @mrg/cf-ws run deploy` succeeded. Version ID `5b53ea46-397f-41ca-a747-1d210cac23a2`; deployed URL unchanged: `https://magnetic-rope-ws.ansuyaprasadthapliyal.workers.dev`. Verified remote Worker bundle contains `INPUT_ACCEPTED`.
- **Pages deploy:** `npx.cmd wrangler pages deploy apps/web/dist --project-name magnetic-rope-game --branch main` succeeded. Production deployment `081d80c3-0ff1-43b0-acee-9b47411f32eb`; canonical and latest deployments both point to it.
- **Live checks:** `GET https://magnetic-rope-ws.ansuyaprasadthapliyal.workers.dev/health` returned `200` with `{"ok":true,"edge":"cloudflare-workers","hasRedis":true,"hasNeonSql":true}`; `https://magnetic-rope-game.pages.dev/` returned `200 HTML`; new preview deployment URL also returned `200`.
- **Status:** Input-first broadcast, authoritative READY intro, and all earlier phases are **LIVE in production**. Remaining work is live 2-device QA, Pages GitHub auto-deploy, retiring old Vercel project, and optional Android packaging.

---

## Phase 15 — Live 2-Device / Cross-Device QA (December 16, 2026)
- **Scope:** Read-only production QA on Cloudflare Pages/Worker only. No deploys, no config/secret changes, no code changes.
- **Production checks (PASS):** `GET https://magnetic-rope-ws.ansuyaprasadthapliyal.workers.dev/health` -> `200` `{"ok":true,"edge":"cloudflare-workers","hasRedis":true,"hasNeonSql":true}`. `GET https://magnetic-rope-game.pages.dev/` -> `200 HTML`. Major referenced assets all returned `200` (icons, loader logo, manifest, JS/CSS bundles). No 404s observed in read-only checks. In-app browser console/network not attached in agent session; user was asked to report console/network errors.
- **User-reported QA result (2-device/cross-device):** User reported "else all was good" across the Phase 15 checklist, except emotes. Detailed per-item console/network evidence/timestamps were not provided (user-reported PASS).
  - Google auth (2 devices/accounts, reload persistence): PASS (user-reported)
  - Quick Match (READY/STARTING intro, server-time countdown, both READY, correct order/turn): PASS (user-reported)
  - Private Room (6-char code / /join/CODE, lobby, config sync, start READY flow): PASS (user-reported)
  - READY/STARTING intro: PASS (user-reported)
  - Input-first animation / latency (fast drop/snap, no double animation/jitter, no visible bad correction): PASS (user-reported)
  - Turn timers (countdown, turn change after valid placement, stale/late old-round frames ignored): PASS (user-reported)
  - Reconnect (reload during active match, correct room/board, no duplicate slot/lost turn): PASS (user-reported)
  - Rematch (result screen, rematch request, new READY/STARTING round, old frames ignored): PASS (user-reported)
  - Emotes / lobby UX: FAIL (user-reported; see bug below)
  - Mobile/desktop layout (no overlap, bottom nav hides in match, no missing glyphs/broken icons): PASS (user-reported)
- **Bug found (not fixed, no approval given):**
  - **Title:** Quick Chat emote (👋) not visible on the other device in Private Room lobby
  - **Severity:** LOW (social/lobby UX; does not block match flow)
  - **Repro (user-reported):** In a Private Room lobby, tap the 💬 `QUICK CHAT` button (sends 👋). Other device/player does not see the emote.
  - **Expected:** Other device shows a visible emote indicator/toast for the sender.
  - **Actual:** Emote is not visible to the other device.
  - **Device/browser/timestamp/console:** Not provided by user (needs capture if fixing). Agent observed from code: lobby button sends `👋` (`apps/web/src/screens/PrivateLobbyScreen.tsx`), client can send `SEND_EMOTE`/REST (`apps/web/src/engine/RemoteMatchClient.ts`), but no web handler/UI renders incoming `EMOTE`/`lastEmote` in `apps/web/src`.
  - **Smallest safe proposed fix (not applied):** Add client receive/display path only — handle incoming `EMOTE` (and/or polled `lastEmote`) in `RemoteMatchClient`, surface via callback/state in `App.tsx`, render a small transient emote toast/badge in `PrivateLobbyScreen` (and optionally active-match HUD). No protocol/server changes expected.
  - **User decision:** User explicitly said "so fix that emote one also" and approved the fix.
- **Fix applied (web-only, minimal):** Added an incoming-emote display path without changing protocol/server/schema—`RemoteClientCallbacks.onEmote?`, relay `EMOTE` handling, REST `lastEmote` handling, stale-emote dedupe/filtering, transient emote state in `App.tsx`, and a small QUICK CHAT toast in `PrivateLobbyScreen.tsx` showing the sender name and emote for ~2.6s. Files changed: `apps/web/src/engine/RemoteMatchClient.ts`, `apps/web/src/App.tsx`, `apps/web/src/screens/PrivateLobbyScreen.tsx`.
- **Verification after fix:** `npm.cmd run typecheck` PASS; `npm.cmd test` PASS (physics 10/10, shared 9/9, server 2/2 test files); `npm.cmd run build` PASS (`@mrg/web` Vite build clean, no errors).
- **Deployment:** User explicitly approved deployment. Ran `npx.cmd wrangler pages deploy apps/web/dist --project-name magnetic-rope-game --branch main` successfully. New Pages production deployment: `f19c96d1-9822-4943-b285-28a79ebde7f9` (`https://f19c96d1.magnetic-rope-game.pages.dev`), replacing prior production `081d80c3-0ff1-43b0-acee-9b47411f32eb`. No Worker redeploy needed (web-only fix).
- **Post-deploy checks:** Canonical `https://magnetic-rope-game.pages.dev/` served the new build asset `/assets/index-B_sW0GqO.js`; new JS/CSS assets returned `200`; Worker `/health` still returned `200` with `hasRedis:true, hasNeonSql:true`.
- **Post-deploy re-QA:** User reported "quick chat is not working" after deployment. The previous web-only fix is therefore incomplete. User asked for a new plan and wants Quick Chat available inside every multiplayer game and custom room, not only the Private Room lobby.
- **Likely causes found during follow-up plan review (now addressed by the revised implementation):**
  1. REST `/state` 204 fast-path returns before reading `lastEmote` when snapshot fields are unchanged. Lobby polling supplies `sincePhase/sinceTurn/...`, so a new emote alone can be hidden by the 204 and never reach the client.
  2. REST `/emote` stores `lastEmote` in Redis but does not proactively wake/broadcast to other clients; relay `EMOTE` broadcast only works when the authenticated relay WebSocket is open (normally during PLAYING).
  3. The emote UI was added only to `PrivateLobbyScreen`, so it is absent during active Quick Match / Private Room matches and other online phases.
- **Revised plan (applied and deployed):** Make Quick Chat a shared online feature: add `sinceEmote` to REST `/state` delta checks in Worker + legacy server and have the client send its last seen emote key; optionally wake relay clients on REST emote; create shared QuickChat UI/overlay used in lobby, STARTING, PLAYING, and result screens for Quick Match and Private Rooms; use stable custom emote IDs/SVG icons instead of OS-dependent emoji; add tests for 204-with-new-emote and lobby/match receive path; then verify typecheck/test/build and ask before any deploy.
- **User approval:** User first said "yes" to the revised Quick Chat plan, then explicitly approved full deployment: "i am approving it fully go and get the shit done make it live on my website".
- **Implementation completed:**
  - REST `/state` in both Worker and legacy server now reads `lastEmote` before the 204 fast-path and requires `sinceEmote` to match before returning 204. Client sends `sinceEmote` and syncs it with the REST emote key on every poll.
  - Worker REST `/emote` now wakes the room Durable Object via internal `/external-emote`; the DO broadcasts `EMOTE` to connected relay sockets. Relay `SEND_EMOTE` frames now include an `id`. REST polling remains the authoritative fallback.
  - `RemoteMatchClient` dedupes relay/REST emotes by id, seeds emotes older than the current client session silently (no stale replay after reload/reconnect), uses server-clock-aware stale filtering, prefers relay when open, and falls back to REST otherwise.
  - Shared Quick Chat is available in Private Room lobby, STARTING/READY intro, active match HUD, and result/rematch screens for online Quick Match and Private/Custom Rooms. It uses stable IDs (`wave`, `thumbs_up`, `fire`, `oops`) with inline SVG icons and maps the old raw `👋` to `wave` for backward compatibility.
  - Files changed: `apps/cf-ws/src/routes/rooms.ts`, `apps/cf-ws/src/match-do.ts`, `apps/server/src/routes/rooms.ts`, `apps/server/test/api.test.ts`, `apps/web/src/engine/RemoteMatchClient.ts`, `apps/web/src/App.tsx`, `apps/web/src/screens/PrivateLobbyScreen.tsx`, `apps/web/src/components/ActiveMatchHUD.tsx`, `apps/web/src/components/MatchStartIntro.tsx`, `apps/web/src/components/MatchResultScreen.tsx`, plus new `apps/web/src/components/quickChat.ts`, `EmoteIcon.tsx`, `QuickChatControl.tsx`, `QuickChatToast.tsx`.
- **Verification after implementation:** `npm.cmd run typecheck` PASS; `npm.cmd test` PASS (physics 10/10, shared 9/9, server 2/2 test files / 3 tests including new emote 204 test); `npm.cmd run build` PASS. New web bundle: `/assets/index-DFqZSXrf.js`.
- **Deployment:** User explicitly approved full deployment. `npm.cmd --workspace @mrg/cf-ws run deploy` succeeded; Worker version `a606384f-9c45-4b26-9041-ccb586e2c1de`. `npx.cmd wrangler pages deploy apps/web/dist --project-name magnetic-rope-game --branch main` succeeded; Pages production deployment `7426820a-1cf5-4eef-aeb0-c04bf72a545c` (`https://7426820a.magnetic-rope-game.pages.dev`), replacing `f19c96d1-9822-4943-b285-28a79ebde7f9`.
- **Post-deploy checks:** Worker `/health` returned `200` with `hasRedis:true, hasNeonSql:true`. The first canonical Pages HTML check hit a stale edge cache with `/assets/index-B_sW0GqO.js`; a no-cache refresh and an immediate repeat both served the new `/assets/index-DFqZSXrf.js`. New JS/CSS assets returned `200`.
- **Next task:** User needs to re-test Quick Chat on two devices across Quick Match and Private Room lobby/STARTING/PLAYING/result screens on production. Do not start Phase 16/17/18 in this session.


---

## Timeout = Deterministic Auto-Drop & Future Sidebar How-To-Play (Done)
- **Rules Chosen by User:**
  1. **No manual Skip button** (prevents accidental misclicks).
  2. **No 2-consecutive-timeout forfeit** and **no hybrid turn-timer speedup** — keep full **25s per turn** and allow comebacks regardless of magnet count.
  3. **Timeout = Deterministic Auto-Drop:** When the 25s turn timer reaches `0`, the server (`MatchDO` alarm + REST `/state` fallback in `@mrg/cf-ws` and `@mrg/server`) deterministically picks a valid spot inside the rope via `pickAutoDropPoint` (`packages/physics/src/validation.ts`) and places 1 of the active player's magnets via `placeMagnetAndSimulate`, broadcasting/persisting `TurnSimulationPayload` and advancing the turn (or ending the match if hand empties).
  4. **Right-Side Pre-Timeout Warning Note:** During the last `5s` of the active player's turn (`0 < timerSec <= 5` and `isMyTurn`), `ActiveMatchHUD.tsx` displays a compact non-blocking warning card on the right side of the match screen: `"Place a magnet now! Otherwise 1 magnet will auto-drop in Ns."`.
- **Verification:** `npm.cmd run typecheck` PASS; `npm.cmd test` PASS (`@mrg/physics` 10/10, `@mrg/shared` 9/9, `@mrg/server` 3/3); `npm.cmd run build` PASS.

---

## Mockup-Exact Player Profile & 60 SVG Achievement Badges (Done)
- **Assets Extracted (`apps/web/public/assets/achievements/`):**
  - Extracted all 60 custom SVG achievement badges (`01-first-win.svg` … `60-magnetic-legend.svg`) from `magnetic-rope-game-achievements-60-svg.zip`.
- **60-Badge Unlock Engine (`apps/web/src/engine/achievements.ts`):**
  - Mapped all 60 SVG badges to real unlock conditions (wins, win rate, zero-snap wins, online wins, level milestones, login streaks, skin unlocks, daily rewards, private rooms, invites) plus `ProfileExtrasState` (`bestStreak`, `musicEnabled`, `publicProfile`, `emailOptIn`, `recentMatch`).
- **Mockup-Exact Profile & Achievements UI (`apps/web/src/screens/TabScreens.tsx`, `styles.css`, `App.tsx`):**
  - Redesigned `ProfileScreen` to match the 2-column cream/parchment mockup (avatar ring + edit badge, rank pill, XP progress bar, Gold/Diamonds pills, Edit/Share Profile buttons, Display Name + Save, 4 colored stat tiles, 5 featured SVG badges with lock state, Settings & Privacy toggles, Play With Friends invite card, Daily Reward Claim banner, Recent Match summary, Google Account status + Sign Out / Delete Account).
  - Upgraded `AchievementsScreen` to display all 60 SVG badges with `All (60) / Unlocked / Locked` filter pills.
- **Verification:** `npm.cmd run typecheck` PASS; `npm.cmd test` PASS (`@mrg/physics` 10/10, `@mrg/shared` 9/9, `@mrg/server` 3/3); `npm.cmd run build` PASS.
- **Future UI Task (Later):** Add a transparent **"How to Play"** item in the left Dosely sidebar (`BottomNavBar.tsx` / `styles.css`).
- **Status:** `DONE` (deployed to Cloudflare Worker + Pages).

---

## Restore Multiplayer Result/Intro CSS & Local Play Turn Timer (Done)
- **Fixes Applied:**
  - Restored missing `.mrg-result-shell` / `.result-*` and `.mrg-start-shell` / `.start-*` CSS rules (and `:root` tokens `--mrg-gold-deep`, `--mrg-safe-*`) into `apps/web/src/styles.css` from commit `2eff715`, fixing the unstyled Match Complete and Match Start Intro screens while preserving the Home Hub and Dosely sidebar.
  - Added turn countdown timer (`localTimerSec`) + 5s right-side warning note + deterministic timeout auto-drop (`pickAutoDropPoint`) to Local Pass & Play in `apps/web/src/App.tsx`, and wired `turnTimerSec` (default 25s, plus 15s/25s/45s/Off selector in `OfflineSetupModal.tsx`) across `quickStartPassAndPlay`, `startBotMatch`, and `OfflineSetupModal`.
- **Verification:** `npm.cmd run typecheck` PASS; `npm.cmd test` PASS (`@mrg/physics` 10/10, `@mrg/shared` 9/9, `@mrg/server` 3/3); `npm.cmd run build` PASS.

---

## Mockup-Exact Player Profile & 60 SVG Achievement Badges (Done)
- **Assets Extracted (`apps/web/public/assets/achievements/`):**
  - Extracted all 60 custom SVG achievement badges (`01-first-win.svg` … `60-magnetic-legend.svg`) from `magnetic-rope-game-achievements-60-svg.zip`.
- **60-Badge Unlock Engine (`apps/web/src/engine/achievements.ts`):**
  - Mapped all 60 SVG badges to real unlock conditions (wins, win rate, zero-snap wins, online wins, level milestones, login streaks, skin unlocks, daily rewards, private rooms, invites) plus `ProfileExtrasState` (`bestStreak`, `musicEnabled`, `publicProfile`, `emailOptIn`, `recentMatch`).
- **Mockup-Exact Profile & Achievements UI (`apps/web/src/screens/TabScreens.tsx`, `styles.css`, `App.tsx`):**
  - Redesigned `ProfileScreen` to match the 2-column cream/parchment mockup (avatar ring + edit badge, rank pill, XP progress bar, Gold/Diamonds pills, Edit/Share Profile buttons, Display Name + Save, 4 colored stat tiles, 5 featured SVG badges with lock state, Settings & Privacy toggles, Play With Friends invite card, Daily Reward Claim banner, Recent Match summary, Google Account status + Sign Out / Delete Account).
  - Upgraded `AchievementsScreen` to display all 60 SVG badges with `All (60) / Unlocked / Locked` filter pills.
- **Verification:** `npm.cmd run typecheck` PASS; `npm.cmd test` PASS (`@mrg/physics` 10/10, `@mrg/shared` 9/9, `@mrg/server` 3/3); `npm.cmd run build` PASS.

---

## DO In-Memory Match State & WebRTC P2P Fast-Path (Done)
- **Phase A (Cut Redis Out of Active Matches):**
  - `apps/cf-ws/src/match-do.ts`: `RoomRelayDO` now stores active `PLAYING` `RoomSnapshotPayload` and `TurnSimulationPayload` in DO memory + `ctx.storage` (`activeRoom`, `activeSim`), eliminating per-turn Redis `GET`/`SET`/`withRoomLock` calls and checking live WebSocket connections directly before Redis heartbeats. Flushes to Redis only on match end / non-`PLAYING` transitions.
  - `apps/cf-ws/src/start-alarm.ts` & `apps/cf-ws/src/routes/rooms.ts`: Added `GET /internal/rooms/:roomId/state` and `POST /internal/rooms/:roomId/invalidate` so HTTP fallback reads live DO state and invalidates DO cache on HTTP `place`/`rematch`/`leave`.
- **Phase B (WebRTC `RTCDataChannel` P2P + Automatic Fallback):**
  - `apps/cf-ws/src/match-do.ts`: Added zero-DB `RTC_OFFER`, `RTC_ANSWER`, `RTC_ICE` forwarding between authenticated room sockets.
  - `apps/web/src/engine/RemoteMatchClient.ts`: For 2-player matches, establishes a WebRTC `RTCDataChannel('mrg-fast')` using free public STUN (`stun.cloudflare.com:3478`, `stun.l.google.com:19302`) with a 3.5s fallback guard to `RoomRelayDO` WebSocket. Sends `DRAG_PREVIEW`, `EMOTE`, and optimistic `INPUT_ACCEPTED` packets directly P2P while keeping `RoomRelayDO` authoritative validation.
- **Verification:** `npm.cmd run typecheck` PASS; `npm.cmd test` PASS (`@mrg/physics` 10/10, `@mrg/shared` 9/9, `@mrg/server` 3/3); `npm.cmd run build` PASS.

---

## Mockup-Exact Player Profile & 60 SVG Achievement Badges (Done)
- **Assets Extracted (`apps/web/public/assets/achievements/`):**
  - Extracted all 60 custom SVG achievement badges (`01-first-win.svg` … `60-magnetic-legend.svg`) from `magnetic-rope-game-achievements-60-svg.zip`.
- **60-Badge Unlock Engine (`apps/web/src/engine/achievements.ts`):**
  - Mapped all 60 SVG badges to real unlock conditions (wins, win rate, zero-snap wins, online wins, level milestones, login streaks, skin unlocks, daily rewards, private rooms, invites) plus `ProfileExtrasState` (`bestStreak`, `musicEnabled`, `publicProfile`, `emailOptIn`, `recentMatch`).
- **Mockup-Exact Profile & Achievements UI (`apps/web/src/screens/TabScreens.tsx`, `styles.css`, `App.tsx`):**
  - Redesigned `ProfileScreen` to match the 2-column cream/parchment mockup (avatar ring + edit badge, rank pill, XP progress bar, Gold/Diamonds pills, Edit/Share Profile buttons, Display Name + Save, 4 colored stat tiles, 5 featured SVG badges with lock state, Settings & Privacy toggles, Play With Friends invite card, Daily Reward Claim banner, Recent Match summary, Google Account status + Sign Out / Delete Account).
  - Upgraded `AchievementsScreen` to display all 60 SVG badges with `All (60) / Unlocked / Locked` filter pills.
- **Verification:** `npm.cmd run typecheck` PASS; `npm.cmd test` PASS (`@mrg/physics` 10/10, `@mrg/shared` 9/9, `@mrg/server` 3/3); `npm.cmd run build` PASS.

---

## iOS Video Autoplay, Orientation Video Selection & Maximized Framing Fix (Done)
- **Fixes Applied:**
  - `apps/web/src/components/LoopHeroVideo.tsx`: Set `muted`, `defaultMuted`, `playsInline` + explicit HTML attributes (`muted`, `playsinline`, `webkit-playsinline`) synchronously on mount, switched to `preload="auto"`, called `play()` on mount/`onCanPlay`, and added a one-time `touchstart`/`pointerdown` listener to recover autoplay on iOS Low Power Mode.
  - `apps/web/src/components/SkyIslandBackdrop.tsx`: Switched from width-only (`min-width: 1024px`) to orientation-aware (`window.innerWidth >= window.innerHeight`) so compact phones in landscape get `hero-loop-desktop.mp4` and portrait phones/tablets get `hero-loop-mobile.mp4`.
  - `apps/web/src/styles.css`: Adjusted `.sky-backdrop-video` `object-position` (`50% 58%`, and `50% 68%` for `@media (orientation: landscape) and (min-aspect-ratio: 19/10)`) so the lower floating island and magnetic rope stay visible in maximized (non-fullscreen) browser windows.
- **Verification:** `npm.cmd run typecheck` PASS; `npm.cmd test` PASS (`@mrg/physics` 10/10, `@mrg/shared` 9/9, `@mrg/server` 3/3); `npm.cmd run build` PASS.

---

## Mockup-Exact Player Profile & 60 SVG Achievement Badges (Done)
- **Assets Extracted (`apps/web/public/assets/achievements/`):**
  - Extracted all 60 custom SVG achievement badges (`01-first-win.svg` … `60-magnetic-legend.svg`) from `magnetic-rope-game-achievements-60-svg.zip`.
- **60-Badge Unlock Engine (`apps/web/src/engine/achievements.ts`):**
  - Mapped all 60 SVG badges to real unlock conditions (wins, win rate, zero-snap wins, online wins, level milestones, login streaks, skin unlocks, daily rewards, private rooms, invites) plus `ProfileExtrasState` (`bestStreak`, `musicEnabled`, `publicProfile`, `emailOptIn`, `recentMatch`).
- **Mockup-Exact Profile & Achievements UI (`apps/web/src/screens/TabScreens.tsx`, `styles.css`, `App.tsx`):**
  - Redesigned `ProfileScreen` to match the 2-column cream/parchment mockup (avatar ring + edit badge, rank pill, XP progress bar, Gold/Diamonds pills, Edit/Share Profile buttons, Display Name + Save, 4 colored stat tiles, 5 featured SVG badges with lock state, Settings & Privacy toggles, Play With Friends invite card, Daily Reward Claim banner, Recent Match summary, Google Account status + Sign Out / Delete Account).
  - Upgraded `AchievementsScreen` to display all 60 SVG badges with `All (60) / Unlocked / Locked` filter pills.
- **Verification:** `npm.cmd run typecheck` PASS; `npm.cmd test` PASS (`@mrg/physics` 10/10, `@mrg/shared` 9/9, `@mrg/server` 3/3); `npm.cmd run build` PASS.

---

## Custom 2.5D Magnet Skins Shop & Renderer Replacement (Done)
- **Assets Sliced (`apps/web/public/assets/magnets/`):**
  - Sliced the 3x2 magnet sprite sheet into 6 `160x160` transparent-background PNGs: `hematite.png` (new default), `gold.png`, `neon.png`, `lava.png`, `ice.png`, `rose.png`.
- **Renderer & Shop:**
  - `apps/web/src/engine/magnetSkins.ts`: Added `MAGNET_SKINS` catalog (`Classic Hematite` free default; `Brushed Royal Gold` 300 Gold; `Neon Electric Cyan` 550 Gold; `Molten Obsidian` 25 Diamonds; `Frosted Ice Crystal` 40 Diamonds; `Rose Quartz & Copper` 60 Diamonds) with `localStorage` persistence.
  - `apps/web/src/renderer/HematitePieceRenderer.ts`: Replaced default procedural magnet rendering with the equipped sprite (`setActiveMagnetSkin`) + player-color / cluster halo ring and procedural fallback while loading.
  - `apps/web/src/screens/TabScreens.tsx` & `apps/web/src/App.tsx`: Added the **Magnet Skins** unlock & equip shop inside `CollectionScreen` (Customize) spending Gold/Diamonds.
- **Verification:** `npm.cmd run typecheck` PASS; `npm.cmd test` PASS (`@mrg/physics` 10/10, `@mrg/shared` 9/9, `@mrg/server` 3/3); `npm.cmd run build` PASS.

---

## Mockup-Exact Player Profile & 60 SVG Achievement Badges (Done)
- **Assets Extracted (`apps/web/public/assets/achievements/`):**
  - Extracted all 60 custom SVG achievement badges (`01-first-win.svg` … `60-magnetic-legend.svg`) from `magnetic-rope-game-achievements-60-svg.zip`.
- **60-Badge Unlock Engine (`apps/web/src/engine/achievements.ts`):**
  - Mapped all 60 SVG badges to real unlock conditions (wins, win rate, zero-snap wins, online wins, level milestones, login streaks, skin unlocks, daily rewards, private rooms, invites) plus `ProfileExtrasState` (`bestStreak`, `musicEnabled`, `publicProfile`, `emailOptIn`, `recentMatch`).
- **Mockup-Exact Profile & Achievements UI (`apps/web/src/screens/TabScreens.tsx`, `styles.css`, `App.tsx`):**
  - Redesigned `ProfileScreen` to match the 2-column cream/parchment mockup (avatar ring + edit badge, rank pill, XP progress bar, Gold/Diamonds pills, Edit/Share Profile buttons, Display Name + Save, 4 colored stat tiles, 5 featured SVG badges with lock state, Settings & Privacy toggles, Play With Friends invite card, Daily Reward Claim banner, Recent Match summary, Google Account status + Sign Out / Delete Account).
  - Upgraded `AchievementsScreen` to display all 60 SVG badges with `All (60) / Unlocked / Locked` filter pills.
- **Verification:** `npm.cmd run typecheck` PASS; `npm.cmd test` PASS (`@mrg/physics` 10/10, `@mrg/shared` 9/9, `@mrg/server` 3/3); `npm.cmd run build` PASS.

---

## Arena Responsiveness & Rope Layout (Implemented December 20, 2026)
- **User demand:** rope arena should fully fit, feel edge-to-edge, and work on every device.
- **Implemented:**
  - New `apps/web/src/renderer/arenaLayout.ts`: single source of truth for the arena viewport (rope rest bounds + HUD safe insets + uniform scale), shared by rendering and pointer hit-testing.
  - `apps/web/src/components/ArenaCanvas.tsx`: removed the fixed `WORLD_EXTENT = 320` and the `rect.width < 700` device proxy; layout now uses the rope rest shape (stable during snaps), supports an off-center world, and caps DPR at 2.
  - `apps/web/src/renderer/HematitePieceRenderer.ts`: reserve towers/plaques moved to screen-space corner anchors (fixed readable pixel sizes, 2-6 players), never clipped and never inside the rope; `getReserveAnchorForPlayer` now returns the layout-aware snap fly-back target.
  - HUD insets adapt on short screens (`height < 520` -> 76/26 instead of 96/32).
- **Hardening follow-up (December 20, 2026):**
  - Touch thumb offset is capped at ~56 CSS px regardless of arena scale and clamped to the arena view (`TOUCH_THUMB_OFFSET_MAX_PX` in `ArenaCanvas.tsx`).
  - `?arenaDebug=1` draws the play-area rect, rope bbox, reserve anchors, and coverage label, and exposes `window.__mrgArenaDebug` (`describeArenaLayout` in `arenaLayout.ts`).
  - `apps/web/test/arenaLayout.test.ts` (67 tests, `vitest` added to `@mrg/web`): 16 device sizes x 4 rope presets x 2-6 players; asserts rope inside the play area, one axis at 100%, reserves on-canvas and outside the rope, world/screen round-trip, determinism, and off-center custom rope centering.
  - Runtime device-matrix check in the real app via fixed-size iframes: 320x568, 360x640, 375x667, 390x844, 412x915, 430x932, 768x1024, 820x1180, 844x390, 932x430, 1024x768, 1280x800, 1366x768, 1440x900, 1920x1080, 2560x1440 - every size reported rope inside, reserve anchors inside, and exactly one axis filled at 100%.
- **Visual verification (in-app browser):** 800x582, 390x844 (2P and 6P), 844x390, plus the debug overlay at 320x568 and 1920x1080. Reserve plaques fully visible and readable, no render errors (only expected local API/Google origin console errors).
- **Verification:** `npm.cmd run typecheck` PASS; `npm.cmd test` PASS (`@mrg/physics` 10/10, `@mrg/shared` 9/9, `@mrg/server` 3/3, `@mrg/web` 67/67); `npm.cmd run build` PASS (hardening bundle `/assets/index-CA-De5DL.js`).
- **Status:** Both the base fit fix and the hardening follow-up are DEPLOYED to Cloudflare Pages on December 20, 2026 (latest deployment `https://2928a564.magnetic-rope-game.pages.dev`, production branch `main`); canonical `https://magnetic-rope-game.pages.dev/` serves the hardening bundle `/assets/index-CA-De5DL.js` (200). Worker unchanged; `/health` 200 with `hasRedis:true, hasNeonSql:true`. GitHub push not done: this workspace is not a git repo and `git` is not installed. Next: real-device QA (open `?arenaDebug=1` to inspect fit on each device).

---

## Glitch Fix Plan: Quick Chat, Magnet Overlap, Per-Player Skins (Proposed December 20, 2026)
- **User reports:** Quick Chat still errors; magnet overlap appears even when it is not a player's turn; each player's magnets should use a different skin.
- **Verified code findings (read-only):**
  - Quick Chat: the legacy relay `EMOTE` payload has no `id`/`ts` (`apps/server/src/ws/roomWs.ts`), so repeating the same emote is deduped forever; the 15s stale filter in `RemoteMatchClient.handleIncomingEmote` can drop valid emotes when the device clock is skewed; the Durable Object silently drops emotes within 800ms (`match-do.ts`); WebRTC sends have no delivery fallback; the Redis emote key TTL is 6s, so backgrounded tabs miss emotes.
  - Magnet overlap: the opponent drag ghost (`remoteDrag`) is never cleared on turn change or simulation; the optimistic pending drop can render alongside the authoritative magnet; `App.tsx` `onSimulation` rewrites `ownerId: sim.placedBy` for every magnet on the board.
  - Skins: `drawHematiteMagnet` uses one global `activeSkinId` (`HematitePieceRenderer.ts`); `PlayerSlot` has no skin field (`packages/shared/src/index.ts`).
- **Proposed plan:** (A) Quick Chat reliability: include `id`/`ts` in every relay payload, server-clock-safe stale filtering, reset dedupe per room, 30s TTL, dual-path send with fallback, remove the silent 800ms drop or surface it; (B) Overlap: clear the drag ghost on turn/simulation/snapshot plus an inactive broadcast, gate the pending drop by turn, dedupe magnets by id, preserve original `ownerId`; (C) Skins: optional `skinId` on `PlayerSlot`, send the equipped skin on create/join/enqueue, renderer takes a per-magnet skin with deterministic per-index fallback, reserves use the player's skin; (D) verification: typecheck/test/build, two-client local repro, then user two-device QA.
- **Status:** DEPLOYED December 20, 2026 (Worker `7f20b1d6-06c8-4ccc-85b9-10611c00e291`; Pages `a4fa5011.magnetic-rope-game.pages.dev`).
- **Implemented:**
  - **Quick Chat:** relay `EMOTE` payloads now always carry `id` + `ts` (legacy WS included); the Durable Object persists relay emotes to Redis with the same id (30s TTL), so relay and REST agree; DO rate limit `800ms -> 300ms`; Redis emote TTL `6s -> 30s` in Worker + legacy; `sendEmote` no longer uses the WebRTC fast-path (it had no delivery fallback) and only uses an authenticated relay; stale filtering moved to `apps/web/src/engine/emoteSync.ts` and never drops an emote when the server clock offset is unknown.
  - **Overlap:** `App.tsx` clears `remoteDrag` on simulation/turn start and expires a lost ghost after 1.2s; `onSimulation` preserves each magnet's real `ownerId`/variant/physics fields and dedupes by id; the pending optimistic drop draws only while `canInteract`; the DO broadcasts an inactive `DRAG_PREVIEW` and deletes the drag key on place and on turn-timeout auto-drop.
  - **Skins:** `PlayerSlot.skinId?` + `sanitizeSkinId` in `@mrg/shared`; Worker and legacy room create/join and matchmaking carry the equipped skin; `apps/web/src/engine/playerSkins.ts` resolves one distinct skin per seat with a 6-skin fallback palette; `drawHematiteMagnet` accepts a per-stone `skinId`; board/drag/ghost/pending/reserves all use the player's skin.
- **Tests added:** `apps/web/test/emoteSync.test.ts` (8), `apps/web/test/playerSkins.test.ts` (4); the web suite is now 79 tests.
- **Verification:** `npm.cmd run typecheck` PASS; `npm.cmd test` PASS (`@mrg/physics` 10/10, `@mrg/shared` 9/9, `@mrg/server` 3/3, `@mrg/web` 79/79); `npm.cmd run build` PASS (`/assets/index-Ou2qgmJ3.js`, CSS `/assets/index-DhjI_iGN.css`). Runtime 4P browser check confirmed four distinct skins and no ghost magnet; console showed only the expected local API/Google-origin errors.
- **Deployment (December 20, 2026):** Worker deployed as version `7f20b1d6-06c8-4ccc-85b9-10611c00e291`; Pages deployed as `https://a4fa5011.magnetic-rope-game.pages.dev` (production `main`). Canonical site serves `index-Ou2qgmJ3.js` + `index-DhjI_iGN.css` (both 200); Worker `/health` 200 with `hasRedis:true, hasNeonSql:true`.
- **Next:** two-device Quick Chat QA on production (emotes in lobby / STARTING / match / result, both directions), plus a check that each player sees distinct magnet skins.

---

## Game Balance, Bot Difficulty & Magnetism Plan (Proposed December 20, 2026)
- **User reports:** EASY/MEDIUM/HARD bots feel the same; HARD should be nearly unbeatable; the magnetic field feels weak / magnets feel few; a small rope with 4 players and 10 magnets feels unplayable and the game is not interesting enough.
- **Verified findings (read-only):**
  - `packages/physics/src/ai/botEvaluator.ts`: difficulty only changes attempts (30/50/75) and simulations (6/10/14) plus a tension weight; HARD rewards high tension next to stones (a self-snap risk) with no opponent modelling; lookahead uses `maxTicks: 150` while the real cap is `MAX_SIM_TICKS = 240`; EASY still fully avoids snaps; candidates are sampled from the preset ellipse instead of the actual rope polygon; the bot can return `null` and stall its turn; no time budget.
  - Magnetism (`packages/physics/src/solver/dipoleForces.ts`, `presets.ts`): `magneticConstantFp = toFp(4200000)`, `maxInfluenceRadiusFp = toFp(80)`, `SOFTENING_FP = toFp(220)`. Force is about 154 at 30 world units edge distance vs static friction WOOD 95 / FELT 165 / ICE 32, tapering to 0 at 80; snapping needs center distance <= 30.5.
  - Arena economy: SMALL fits roughly 78 magnets by circle packing, so 4P x 10 = 40 fits physically, but crowding causes snap chains; reserve towers render at most 6 stones for 3+ players (`HematitePieceRenderer.ts`), so a 10-magnet reserve looks like 6; `DEFAULT_OFFLINE_CONFIG` is MEDIUM with 10 magnets for every player count and there is no guidance.
- **Proposed plan:** (A) Bot overhaul: HARD gets 2-ply trap search (my move -> opponent best response), EASY gets intentional blunder rates, full 240-tick lookahead, polygon-aware sampling, ring-scan fallback so it never stalls, a time budget, and deterministic self-play benchmarks; (B) Magnetism: document the force curve with tests, then tune softening/range and/or add the already-implemented magnet variants as a strategic mode; (C) Arena economy: player-count presets, capacity estimate/warning, full reserve display; (D) fix the exception cases.
- **Status:** DEPLOYED December 20, 2026 - Worker version `361d9d4c-3f69-411a-af82-4b5bea807ec5`; Pages `https://c89b72e0.magnetic-rope-game.pages.dev` (production `main`); canonical site serves `/assets/index-BnmXmetv.js` and `/assets/index-DabK9XuZ.css` (200); Worker `/health` 200 with `hasRedis:true, hasNeonSql:true`.
- **Implemented:**
  - **Bot AI (`packages/physics/src/ai/botEvaluator.ts`):** explicit EASY/MEDIUM/HARD profiles; EASY has a real 40% blunder chance; MEDIUM keeps the tension heuristic; HARD scores "trap pressure" (how many of the opponent's sampled valid spots are already above the friction threshold). Candidates now come from the actual rope polygon plus tactical rings around existing stones, interleaved with random spots; ring-scan fallback (`pickAutoDropPoint`) guarantees the bot never stalls; lookahead caps are 100/160/200 ticks.
  - **Lookahead cost (`packages/physics/src/simulation.ts`):** new `SimOptions.stopOnSnap` so bot rollouts exit as soon as a snap is detected.
  - **Magnetism (`packages/physics/src/solver/dipoleForces.ts`, `presets.ts`):** `SOFTENING_FP` 220 -> 140 and `maxInfluenceRadiusFp` 80 -> 96 for a slightly stronger, longer-reaching field.
  - **Arena economy (`apps/web/src/engine/matchPresets.ts`, new):** player-count suggestions (2P MEDIUM/10, 3P MEDIUM/10, 4P LARGE/8, 5P LARGE/7, 6P LARGE/6) + magnet-capacity estimate. `OfflineSetupModal.tsx` auto-applies the suggestion when the player count changes, shows a capacity/comfort line, and adds a "How to win" hint.
  - **Reserve display (`HematitePieceRenderer.ts`):** shows up to 12 stones (compact) / 18 (full) instead of silently capping at 6/10.
- **Tests:** physics 14 (new: never-stalls, determinism, crowded-board stability, field reach), web 90 (new: 4 `matchPresets` tests).
- **Verification:** `npm.cmd run typecheck` PASS; `npm.cmd test` PASS (`@mrg/physics` 14/14, `@mrg/shared` 9/9, `@mrg/server` 3/3, `@mrg/web` 90/90); `npm.cmd run build` PASS (`/assets/index-BnmXmetv.js`). Setup modal visually checked at 4P (LARGE, 8 magnets, capacity line, rules hint).
- **Follow-ups:** moving bot evaluation into a Web Worker for long late-game boards. Variant magnets are now implemented (next section).
- **Next:** play-test the three bot levels on production (done - deployed), then variant magnets (implemented below).

---

## Complete 41-Rank System (Lv.1 to Lv.200) & Separate Ranking/Achievements (Done)
- **Data & Assets (`apps/web/src/data/ranks.json`, `apps/web/public/assets/ranks/`):**
  - `ranks.json` is the single source of truth for all 41 ranks (`Lv.1 Novice Magnet` … `Lv.200 Magnetic Deity`), with `hasVideo: true` on 18 ranks.
  - Extracted 41 full `1600px` `.webp` badges (`full/`, 26.91 MB), generated 41 `512px` `.webp` thumbnails (`thumb/`, 1.97 MB), and extracted 18 `.mp4` reveal videos (`videos/`, 81.39 MB).
  - `apps/web/src/engine/ranks.ts`: `getCurrentRank`, `getNextRank`, `getRankProgress` (`MAX RANK` at Lv.200), `getRankThumbUrl`, `getRankFullUrl`, `getRankVideoUrl`.
- **Navigation Split (`BottomNavBar.tsx`, `styles.css`):**
  - Desktop/tablet sidebar shows separate `Ranking` (`RANKS`) and `Achievements` (`ACHIEVEMENTS`, `dosely-desktop-only`) items; mobile bottom bar hides `Achievements` (`< 768px`, still reachable via `View All ›` in Profile).
- **UI & Reveal Components:**
  - `apps/web/src/components/RankLadderScreen.tsx`: Mockup-exact 2-column Rank Ladder (emerald hero spotlight card + 3-col scrollable 41-rank grid, auto-scroll to current, uncropped badges, Rank Detail Modal with on-demand `Watch Reveal`).
  - `apps/web/src/components/RankUpRevealModal.tsx`: Plays rank's AI `.mp4` once on demand (releasing buffers on close) with scale-in + glow fallback when `hasVideo === false` or video fails.
  - Added current rank badge + name to Home player card (`HomeHubScreen.tsx`, no leaderboard on Home), Profile (`TabScreens.tsx`), Lobby (`PrivateLobbyScreen.tsx`, with `TODO` for remote levels), and Result screen (`MatchResultScreen.tsx`).
- **Verification:** `npm.cmd run typecheck` PASS; `npm.cmd test` PASS (`@mrg/physics` 10/10, `@mrg/shared` 9/9, `@mrg/server` 3/3, `@mrg/web` 86/86 including `ranks.test.ts`); `npm.cmd run build` PASS.
- **Deploy:** Cloudflare Pages `https://17eee76f.magnetic-rope-game.pages.dev` (`https://magnetic-rope-game.pages.dev`).

---

## Variant Magnets Mode (Implemented December 20, 2026)
- **Goal:** use the already-implemented `HEAVY_PULL`, `REPULSOR` and `MINI_LOW_PULL` physics to add tactical depth.
- **Loadout (`packages/shared/src/index.ts`):** `PlayerSlot.variantUses?` plus `DEFAULT_VARIANT_USES` (one of each special per player per match), `getVariantUses`, `canUseVariant`, `consumeVariant`, `MAGNET_VARIANT_IDS` and `parseMagnetVariantId`. STANDARD stays unlimited.
- **Authoritative validation and consumption:** Durable Object `handlePlace`, Worker REST `/place`, legacy REST `/place` and legacy WS `PLACE_MAGNET` all parse the variant, check the active player's remaining uses, consume one only after a valid placement, and reject with `VARIANT_UNAVAILABLE` otherwise. The snapshot carries `variantUses`, so both devices see the same counts.
- **Client (`apps/web`):** new `VariantSelector.tsx` in both offline and online match views (Standard / Heavy / Repulsor / Mini with counts, disabled when not your turn or out of uses); `ArenaCanvas` uses the selected variant for validation, drag magnet and pending drop radius, forwards it to `onPlaceMagnet`, and draws a dashed variant ring on placed stones; `LocalMatchEngine.submitPlacement` consumes uses; `RemoteMatchClient.sendPlaceMagnet` sends the variant over relay/REST/input-first.
- **Tests:** `packages/shared/test/variants.test.ts` (5 tests). Full suite: physics 14, shared 14, server 3, web 90.
- **Verification:** `npm.cmd run typecheck` PASS; `npm.cmd test` PASS; `npm.cmd run build` PASS (`/assets/index-BOYTT3lA.js`). Browser check: selected Repulsor, placed it (cyan ring, reserve 9/10, HUD 9/10), picker reset to Standard on the next turn.
- **Status:** DEPLOYED December 20, 2026 - Worker `023ed58e-267a-48c5-9d11-2eb3d7da33e2`; Pages `https://931c39dd.magnetic-rope-game.pages.dev`; canonical site serves `/assets/index-BOYTT3lA.js`; Worker `/health` 200.

---

## Bot Web Worker (Implemented December 20, 2026)
- **Problem:** HARD bot search on a crowded late-game board ran on the main thread and could freeze the arena animation for 1-2s+.
- **Implementation:**
  - New `apps/web/src/workers/botWorker.ts`: receives `{ id, world, botPlayerId, difficulty, seed }`, runs `chooseBotPlacement`, posts `{ id, move }`.
  - `apps/web/src/App.tsx`: creates the worker when available, clones the world with `structuredClone`, tracks an in-flight request key, ignores stale replies by request id, and applies the move only if the bot is still the active player. A 4s watchdog invalidates the request and falls back to the synchronous path so a dead worker can never stall a match.
- **Verification:** `npm.cmd run typecheck` PASS; `npm.cmd test` PASS (physics 14, shared 14, server 3, web 90); `npm.cmd run build` PASS - Vite emits the worker as a separate `botWorker-CpuCAfod.js` (13.46 kB) chunk. Browser check: 2P match with Player 2 as BOT - the bot placed through the worker, both reserves went to 9/10, and the turn returned to Player 1.
- **Status:** IMPLEMENTED and VERIFIED LOCALLY. Not deployed.

---

## Lag & Lost-Placement Fix Plan (Proposed December 22, 2026)
- **User reports:** heavy lag; a magnet often needs 2-3 taps or disappears; several in-game bugs.
- **Verified root causes (read-only):**
  - Main-thread physics: offline drops run the full `placeMagnetAndSimulate` in `App.executeOfflinePlacement`; online opponent prediction runs a full simulation in `RemoteMatchClient.maybePredictOpponentPlacement`; the bot Web Worker is built but NOT deployed, so production HARD search still blocks the UI.
  - Rendering: the full-screen tabletop texture is blitted every frame (`ArenaCanvas.tsx` render loop -> `woodTableRenderer.draw`) at DPR up to 2, plus `getBoundingClientRect()` every frame.
  - Placement input locks: `pendingDropRef` blocks new drops for up to 2.5s (`ArenaCanvas.tsx` lines ~685/715/723) and `sendPlaceMagnet` returns early while `placeInFlight` (`RemoteMatchClient.ts:1206`), cleared only by MATCH_UPDATE / relay close / 2.5s fallback.
  - Stale snapshot rollback: `applyPolledState` guards only `matchSeq` (`RemoteMatchClient.ts:963`), which does not change within a match, so a poll started before a placement can repaint the older board after MATCH_UPDATE -> the magnet "disappears".
  - Blind retry: any `ACTION_REJECTED` with a pending place body re-submits the placement over HTTP (`RemoteMatchClient.ts:747-760`), and a late fallback can duplicate a successful relay place.
  - Touch drop uses the release point + 64-unit thumb offset, so a slight lift outside the rope silently cancels.
- **Proposed plan:** (1) placement reliability: visual-only optimistic layer, per-turn debounce instead of a hard lock, monotonic snapshot guard, typed rejections with matching retry, touch aim anchor; (2) lag: deploy the bot worker, move opponent prediction into it, static tabletop layer, ResizeObserver layout, verify with a performance trace; (3) exception fixes and regression tests; (4) typecheck/test/build + 320px/desktop browser repro + two-device QA.
- **Status:** PROPOSED, awaiting approval. No code changed.

---

## Mobile Nav Bar Equal Spacing & Single-Circle Icons (Fixed December 20, 2026)
- **Root Cause:**
  1. `.dosely-snav__items` had `flex: 1` inside `.dosely-snav` (`display: flex`), forcing a 50%/50% split between the `Main Menu` group (3 items) and `Compete` group (2 visible items on mobile), crowding the left 3 tabs (`Home`, `Customize`, `Daily Tasks`).
  2. `.dosely-snav__ico` drew a `36px` white circle with shadow while `.dosely-ico-img` (`38px`) rendered custom SVGs (`style.svg`, `daily-task.svg`, `ranking.svg`, `profile.svg`) that already contain their own white circle + drop shadow, creating a double-circle halo.
- **Changes (`apps/web/src/styles.css`):**
  - Set `.dosely-snav__items { display: contents; }` on mobile (`< 1024px`) and `flex: 1 1 0; min-width: 0;` on `.dosely-snav__item` so all 5 visible tabs share width equally.
  - Extended `.dosely-desktop-only` hide rule to `@media (max-width: 1023px)` so tablet/mobile bottom bars stay 5-tab.
  - Added `.dosely-snav__ico:has(.dosely-ico-img)` to strip the redundant outer circle/shadow and matched `.dosely-ico-img` to `36px` (`34px` at `<= 420px`) with ellipsis-safe labels and aligned `.dosely-snav__count`.
- **Verification:** `npm.cmd run typecheck` PASS; `npm.cmd test` PASS (physics 14, shared 14, server 3, web 90); `npm.cmd run build` PASS. Browser QA at `390x844` (5 evenly spaced tabs, 0 overlap, single-circle icons) and `1440x900` (desktop sidebar intact).
- **Status:** DEPLOYED December 20, 2026 — Cloudflare Pages `https://fa894536.magnetic-rope-game.pages.dev` (`https://magnetic-rope-game.pages.dev`).

---

## Core Gameplay Overhaul — Stronger Magnetic Field, Pure Classic Mode, XLARGE Rope, 2-Ply Minimax Bot (Deployed December 20, 2026)
- **Magnetic Physics (`packages/physics/src/presets.ts`, `solver/dipoleForces.ts`, `solver/unionFindSnap.ts`):**
  - `magneticConstantFp` `4.2M → 12M`, `maxInfluenceRadiusFp` `96 → 132`, `snapGapFp` `2.5 → 3.0`.
  - Lowered static friction thresholds (`FELT 165 → 120`, `WOOD 95 → 70`, `ICE 32 → 24`) and damping slightly (`3.8 / 2.3 / 0.8`), extending single-magnet breakaway distance on FELT from `~29px` to `~46px` edge-to-edge.
  - Raised `CLUSTER_PULL_ATTENUATION_FP` `0.55 → 0.72` and `MAX_ACCEL_FP` `3800 → 4600`; fixed rigid-body separation loop in `unionFindSnap.ts` to separate regardless of polarity.
- **Pure Classic Magnets (`apps/web/src/App.tsx`):**
  - Removed `VariantSelector` (`Standard / Heavy / Repulsor / Mini`) from offline and online match HUDs and locked `selectedVariant="STANDARD"` (backend schema stays backward-compatible).
- **`XLARGE` Arena (`330px`) for 4–6 Players:**
  - Added `XLARGE` to `RopeSize`, `ROPE_PRESETS`, `matchPresets.ts` (`2P: MEDIUM/9`, `3P: LARGE/8`, `4P: XLARGE/8`, `5P: XLARGE/7`, `6P: XLARGE/6`), `OfflineSetupModal.tsx`, `OnlineLobbyScreen.tsx`, and `SetupScreen.tsx`.
- **Bot AI Ladder (`packages/physics/src/ai/botEvaluator.ts`):**
  - `EASY`: `8` sims, `45%` blunder chance.
  - `MEDIUM`: `20` sims + `5×5` grid, `14%` blunder chance, `tensionWeight: 0.45`.
  - `HARD`: `28` full rollouts (`maxTicks: 200`, `stopOnSnap: true`) over `7×7` spatial grid + tactical rings + **2-ply minimax (`minimaxTopK: 10`, `verifyBestReply: true`)** inside `botWorker.ts` (`~1.7s` per move in Node).
- **Near-Miss Tension (`apps/web/src/App.tsx`):**
  - `finalizeOfflineTurn` detects non-snapping shifts `>= 3.5px` and triggers a `CLOSE CALL! Shifted X.Xpx` banner + light haptic.
- **Verification:** `npm.cmd run typecheck` PASS; `npm.cmd test` PASS (`@mrg/physics` 14/14, `@mrg/shared` 14/14, `@mrg/server` 3/3, `@mrg/web` 90/90 including updated `matchPresets.test.ts`); `npm.cmd run build` PASS.
- **Deploy:** Worker `c5718953-d1e6-47cd-a8a6-8281229e1b6d` (`https://magnetic-rope-ws.ansuyaprasadthapliyal.workers.dev`); Pages `https://7da45677.magnetic-rope-game.pages.dev` (`https://magnetic-rope-game.pages.dev`).

---

## Sidebar Desktop/Tablet Fix & Bot Worker Reliability (Deployed December 20, 2026)
- **Desktop/Tablet Sidebar (`apps/web/src/styles.css`):**
  - Reset `.dosely-snav { align-items: stretch; justify-content: flex-start; }` and `.dosely-snav__item { flex: none; width: 100%; }` inside `@media (min-width: 1024px)` so `Main Menu` and `Compete` stack naturally at full width (`214px × 48px`, `14px` group gap).
  - Restored `.dosely-desktop-only` hide rule to `@media (max-width: 767px)` so tablets (`820×1180`) show all 6 evenly spaced tabs while phones (`390×844`) stay a 5-tab bar.
- **Bot Worker Lifecycle (`apps/web/src/App.tsx`) & Tactical Rings (`packages/physics/src/ai/botEvaluator.ts`):**
  - Added `spawnBotWorker` with `worker.onerror`, immediate fallback on `postMessage` error, `useEffect` reset of `botRequestKeyRef` on new match/rematch, worker termination on `5s` watchdog timeout before running a fast `MEDIUM` fallback, and proper dependency array on the bot turn effect.
  - Updated tactical rings for the stronger magnetic field (`76, 92, 108px`) and pre-filtered wildly unstable spots (`> 2.2×` breakaway threshold).
- **Verification:** `npm.cmd run typecheck` PASS; `npm.cmd test` PASS (`@mrg/physics` 14/14, `@mrg/shared` 14/14, `@mrg/server` 3/3, `@mrg/web` 90/90); `npm.cmd run build` PASS. Browser QA PASS at `1440×900` (all 6 items `214×48`, `14px` group gap), `820×1180` (all 6 tabs `102×58`), `390×844` (5 tabs `68.8×55`), and live `HARD` bot turn (`9/10` vs `9/10`, zero game errors).
- **Deploy:** Worker `9ee5fae5-3bba-4b0f-b3bc-ac69759f81ad` (`https://magnetic-rope-ws.ansuyaprasadthapliyal.workers.dev`); Pages `https://42b57b8d.magnetic-rope-game.pages.dev` (`https://magnetic-rope-game.pages.dev`).

---

## 16 Transparent Sticker Emotes (Deployed December 20, 2026)
- **Assets (`apps/web/public/assets/emotes/*.webp`):** Added all 16 transparent `256×256` WebP stickers (`332 KB` total): `wave`, `thumbs_up`, `fire`, `oops`, `close_call`, `snap`, `nervous`, `shocked`, `trap`, `thinking`, `watch_out`, `facepalm`, `lol`, `gg_crown`, `rematch`, `love`.
- **Frontend (`apps/web/src/components/`):**
  - `quickChat.ts`: expanded `QuickEmoteId` and `QUICK_EMOTES` from 4 → 16 (legacy emoji normalization preserved).
  - `EmoteIcon.tsx`: replaced inline SVGs with crisp lazy-loaded `<img>` stickers + drop shadow.
  - `QuickChatControl.tsx`: upgraded popup picker to a responsive `4×4` scrollable sticker grid with tap-outside + Escape close.
  - `QuickChatToast.tsx`: enlarged toast sticker display to `40px` (compact) / `48px` (desktop).
- **Backend:** No changes needed — `match-do.ts` and `roomWs.ts` already relay any `emoteId` string up to 32 chars.
- **Verification:** `npm.cmd --workspace @mrg/web run typecheck` PASS; `npm.cmd --workspace @mrg/web run test` PASS (90/90); `npm.cmd --workspace @mrg/web run build` PASS (16/16 emotes verified in `dist/assets/emotes/`).
- **Deploy:** Cloudflare Pages `https://82b50e24.magnetic-rope-game.pages.dev` (`https://magnetic-rope-game.pages.dev`).

---

## Post-Match / Forfeit Quick Chat Fix (Deployed December 20, 2026)
- **Root Cause:** After winning/losing/forfeiting (`lockFinishedMatch()` closes `relayWs`, and forfeit deletes `room:emote:{roomId}`), `RemoteMatchClient` omitted `sinceEmote` when `lastEmoteSyncKey === ''`, and `apps/cf-ws/src/routes/rooms.ts` treated `sinceEmote === undefined` as unchanged — returning `204` and silently hiding post-match emotes.
- **Fix:**
  - `apps/web/src/engine/RemoteMatchClient.ts`: always send `params.set('sinceEmote', this.lastEmoteSyncKey)`.
  - `apps/cf-ws/src/routes/rooms.ts`: changed `sinceEmote` check to `(sinceEmote === undefined ? emoteSyncKey === '' : sinceEmote === emoteSyncKey)`.
- **Verification:** `@mrg/cf-ws` typecheck PASS; `@mrg/web` typecheck, test (`90/90`), and build PASS.
- **Deploy:** Worker `be1c814b-586e-41fa-abee-64fad26803cb`; Pages `https://4a500ed5.magnetic-rope-game.pages.dev` (`https://magnetic-rope-game.pages.dev`).

---

## Transparent Rank Badge Cache-Bust & Modal Polish (Deployed December 20, 2026)
- Verified all 41/41 `full/` and 41/41 `thumb/` WebP rank badges in `apps/web/public/assets/ranks/` have `alpha=True`.
- **Changes:**
  - `apps/web/src/engine/ranks.ts`: added `?v=t2` cache-busting query to `getRankThumbUrl` and `getRankFullUrl` so browsers/CDN drop any stale non-transparent cached images.
  - Enlarged badges and added subtle drop-shadows on `HomeHubScreen.tsx` (`24px`), `TabScreens.tsx` (`24px`), `PrivateLobbyScreen.tsx` (`24px`), and `MatchResultScreen.tsx` (`26px`).
  - Added dark radial glow aura + pedestal stage (`rank-hero-stage`) to the Rank Detail Modal (`RankLadderScreen.tsx`) and Rank-Up Reveal fallback (`RankUpRevealModal.tsx`).
- **Verification:** `@mrg/web` typecheck, test (`90/90`), and build PASS.
- **Deploy:** Cloudflare Pages `https://ff8850e1.magnetic-rope-game.pages.dev` (`https://magnetic-rope-game.pages.dev`).

---

## Fast Dual-Format 540p Rank Videos & Unlocked-Only Full-Screen Reveals (Deployed December 21, 2026)
- **Assets (`apps/web/public/assets/ranks/videos/`):** Deleted all 18 old heavy MP4s (`81.39 MB`) and replaced with 36 optimized `540×540` files (`18` `.webm` + `18` `.mp4`, **`21.78 MB` combined**, **`~270–980 KB` per downloaded clip**).
- **1-Year Immutable Caching (`apps/web/public/_headers`):** Added `Cache-Control: public, max-age=31536000, immutable` for `/assets/ranks/videos/*`, `/assets/ranks/thumb/*`, and `/assets/ranks/full/*`. Added `?v=w1` cache-busting and `getRankVideoUrls(rank)` in `apps/web/src/engine/ranks.ts`.
- **Rank Reveal UX (`RankLadderScreen.tsx`, `RankUpRevealModal.tsx`, `styles.css`):**
  - Removed both `"Watch Reveal"` buttons (Hero card & Detail Modal) and dropped unused `PlaySvg`.
  - Clicking an **unlocked** rank (`r.level <= playerLevel`) opens `RankUpRevealModal` directly in full screen on a deep blurred/translucent frosted backdrop (`blur(24px) saturate(140%)`).
  - Clicking a **locked** rank opens a badge-only locked preview modal (`Unlock at Lv.X`) with zero video/reveal trigger.
  - Dual `<source>` (WebM VP9 primary → MP4 H.264 fallback), `preload="none"`, instant transparent badge cross-fade until `onPlaying` fires (zero black flash), buffer release on close, and silent idle prefetch for the **current unlocked rank only**.
- **Verification:** `@mrg/web` typecheck, test (`90/90` including updated `ranks.test.ts`), and build PASS. Verified `dist/assets/ranks/videos/` (`webm=18, mp4=18, total=21.78 MB`) and `dist/_headers=True`.
- **Deploy:** Cloudflare Pages `https://1d06797a.magnetic-rope-game.pages.dev` (`https://magnetic-rope-game.pages.dev`, uploaded `_headers`).

---

## Seamless Full-Screen Rank Reveal Portal Fix (Deployed December 21, 2026)
- **Root Causes:**
  1. `RankUpRevealModal` rendered inside `<main>`, so the left `.dosely-side` sidebar remained visible behind it.
  2. Fixed `540px` stage height overflowed shorter laptop viewports, pushing title/`Lv.X`/`Continue` right on top of the video.
  3. `border-radius: 24px` + `box-shadow` on `.rank-reveal-fs-video` stood out as a rounded square box over the lighter blurred backdrop.
- **Changes (`apps/web/src/components/RankUpRevealModal.tsx`, `apps/web/src/styles.css`):**
  - Wrapped modal in `createPortal(..., document.body)` with `z-index: 9999` so it covers 100% of the screen including the sidebar.
  - Replaced blurred backdrop with a matching seamless dark radial gradient (`#051614` + rank glow → `#020607`).
  - Removed `border-radius`/`box-shadow` on `.rank-reveal-fs-video` and applied a soft radial vignette mask (`radial-gradient(ellipse 68% 68% at 50% 50%, #000 54%, transparent 98%)`) so video edges melt invisibly into the background.
  - Switched `.rank-reveal-fs-content` to `height: 100dvh; overflow: hidden;` with `flex-shrink: 0` top/bottom strips and `flex: 1 1 auto; min-height: 0;` video stage so text/buttons can never overlap the video at any screen height.
- **Verification:** `@mrg/web` typecheck, test (`90/90`), and build PASS.
- **Deploy:** Cloudflare Pages `https://92821abc.magnetic-rope-game.pages.dev` (`https://magnetic-rope-game.pages.dev`).

---

## Rank Ladder One-Page Fit & Clean Video Reveal (Deployed December 21, 2026)
- **One-Page Cream Card Fit (`apps/web/src/styles.css`):** On desktop (`>= 861px`), locked `.rank-container` to `calc(100dvh - 36px)` with `overflow: hidden`, made `.rank-shell-card` / `.rank-body-split` / `.rank-hero-panel` / `.rank-hero-stage` flex cleanly inside one laptop screen, and set `.rank-grid-scroll` to `flex: 1; min-height: 0; max-height: none;` so **only the 41-rank grid scrolls**.
- **Clean Video Reveal (`apps/web/src/components/RankUpRevealModal.tsx`, `styles.css`):**
  - Removed duplicate HTML `rank.name`, `Lv.X`, and `Continue` button during video playback because the reveal videos already have title/`Lv.` text baked in.
  - Added a clean top-right translucent `✕` close button (`rank-reveal-x-btn`), kept tap-anywhere/Escape close, and switched backdrop to pure deep black (`#020304`) with a softer vignette mask (`ellipse 62% 62% at 50% 50%, #000 45%, transparent 94%`).
  - Kept HTML title/`Lv.X`/`Continue` only on the badge-only fallback (`!showVideo`).
- **Verification:** `@mrg/web` typecheck, test (`90/90`), and build PASS.
- **Deploy:** Cloudflare Pages `https://e61753fc.magnetic-rope-game.pages.dev` (`https://magnetic-rope-game.pages.dev`).

---

## Locked Rank Toast (No Modal Popup) (Deployed December 21, 2026)
- **Changes (`apps/web/src/components/RankLadderScreen.tsx`):**
  - Removed the `selectedRank` state and green locked-rank popup modal.
  - Tapping a locked rank now shows a sleek top-center floating toast pill (`.hub-toast-pill` via `createPortal(..., document.body)` with `LockSvg`): `Reach Lv.X to unlock <Name> (N levels to go)`, auto-dismissing after 2.4s.
  - Unlocked ranks continue to open the seamless full-screen reveal video directly.
- **Verification:** `@mrg/web` typecheck, test (`90/90`), and build PASS.
- **Deploy:** Cloudflare Pages `https://98490a74.magnetic-rope-game.pages.dev` (`https://magnetic-rope-game.pages.dev`).

---

## Home Tab Transition Glitch Fix (Deployed December 21, 2026)
- **Changes:**
  - `apps/web/src/App.tsx`: added `mainRef` to `<main>` and reset `scrollTop = 0` on every `activeTab` change; kept `<HomeHubScreen />` mounted using `display: contents` / `display: none` so returning to Home is instant (zero unmount/remount or image re-decode).
  - `apps/web/src/screens/HomeHubScreen.tsx`: added `loading="eager" decoding="async"` to the 3 action WebP images (`play-online-btn.webp`, `local-play-card.webp`, `private-room-card.webp`).
  - `apps/web/src/styles.css`: added `backface-visibility: hidden` on `.img-action-btn` and `.img-action-btn img`.
- **Verification:** `@mrg/web` typecheck, test (`90/90`), and build PASS.
- **Deploy:** Cloudflare Pages `https://98a65dda.magnetic-rope-game.pages.dev` (`https://magnetic-rope-game.pages.dev`).

---

## Rounded Profile Internal Scroll & $0 Player Search (Deployed December 21, 2026)
- **Rounded Profile Frame (`apps/web/src/styles.css`):** On desktop (`>= 861px`), locked `.profile-container` to `calc(100dvh - 36px)` with `overflow: hidden`, kept `.profile-card` rounded on all 4 corners, pinned `.profile-hero` at top (`flex-shrink: 0`), and made only `.profile-body-grid` scroll smoothly inside (`overflow-y: auto; scrollbar-width: none;`).
- **Search Player API (Neon Postgres + `pg_trgm` + Redis cache — $0 extra):**
  - `packages/database/migrations/002_player_search_trgm.sql`: enables `pg_trgm` + GIN index on `LOWER(username)`.
  - `apps/cf-ws/src/routes/players.ts` (registered in `index.ts`): `GET /v1/players/search?q=<name>&limit=10` with 20s Upstash Redis caching (`search:players:<norm>:<limit>`), parameterized `ILIKE` query ranked by exact → prefix → MMR, graceful fallback when DB is offline.
- **Search Player UI (`apps/web/src/screens/TabScreens.tsx`):** Added `Search Player` button right below `Play With Friends` with `300ms` debounced search, loading/empty/error states, W/L + MMR rows, and `Invite` button.
- **Verification:** `@mrg/cf-ws` typecheck PASS; `@mrg/web` typecheck, test (`90/90`), and build PASS.
- **Deploy:** Worker `786eb586-de16-405d-a266-14c720bcdffb`; Pages `https://95af5bd0.magnetic-rope-game.pages.dev` (`https://magnetic-rope-game.pages.dev`).

---

## Player Search Profile Images & `RANKED_1V1` Pool Fix (Deployed December 21, 2026)
- **Neon Migration (`packages/database/migrations/003_user_avatar_url.sql`):** Adds `avatar_url TEXT` to `users`.
- **Auth (`apps/cf-ws/src/routes/auth.ts`):** Persists Google `info.picture` into `users.avatar_url` on sign-in/insert.
- **Search API (`apps/cf-ws/src/routes/players.ts`):**
  - Fixed `player_ratings` join from `'global'` → `'RANKED_1V1'` so real MMR/wins/losses show.
  - Selects `u.avatar_url` (with backwards-compatible fallback if migration isn't applied yet, plus Redis `user:profile:<id>` fallback for previously signed-in users).
  - Bumped Redis cache key to `search:players:v2:<norm>:<limit>`.
- **UI (`apps/web/src/screens/TabScreens.tsx`):** Added `34px × 34px` circular avatars (`referrerPolicy="no-referrer"`, emerald ring) with initial-letter fallback on search result rows.
- **Verification:** `@mrg/cf-ws` typecheck PASS; `@mrg/web` typecheck, test (`90/90`), and build PASS.
- **Deploy:** Worker `4533895e-16b1-4f4f-acdf-01b5c12db155`; Pages `https://8516290b.magnetic-rope-game.pages.dev` (`https://magnetic-rope-game.pages.dev`).
- **Next:** Run `ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url TEXT;` in Neon SQL Editor, verify live, and push to GitHub when ready.

---

## Online Placement & Lag Fixes - Batch 1 (Implemented December 22, 2026)
- **User repro:** online multiplayer + private room on laptop Chrome: heavy lag, a magnet needs 2-3 taps, sometimes disappears.
- **Fixed:**
  - Stale snapshot rollback: new `apps/web/src/engine/stateSync.ts` (`checkSnapshotOrder`) rejects an older turn from the same round/phase while still accepting rematches and the final FINISHED snapshot; `RemoteMatchClient.applyPolledState` uses it (6 tests in `apps/web/test/stateSync.test.ts`).
  - Pending magnet is visual-only: `ArenaCanvas.tsx` clears it on the next pointer-down, it no longer blocks new drops, and it expires after 1.2s.
  - `sendPlaceMagnet` uses a 500ms debounce instead of a hard lock; the fallback timer is 1.5s.
  - The DO now sends `INPUT_ACCEPTED`/`INPUT_REJECTED` to the sender too, so `RemoteMatchClient` releases the send lock as soon as the input is accepted (or rejected) instead of waiting for MATCH_UPDATE.
  - `ACTION_REJECTED` no longer blindly re-submits a placement over HTTP: only transport-level reasons (`AUTH_REQUIRED`, `ROOM_STATE_UNAVAILABLE`, `ROOM_BUSY`, `LOCK_TIMEOUT`) retry; game-logic rejections clear the pending attempt.
  - Lag: the tabletop texture moved from a per-frame full-screen blit to a cached CSS background (`WoodTableRenderer.getSurfaceDataUrl`); the canvas now just clears and draws dynamic content.
- **Verification:** `npm.cmd run typecheck` PASS; `npm.cmd test` PASS (physics 14, shared 14, server 3, web 96); `npm.cmd run build` PASS (`/assets/index-B53D-dfa.js`; worker chunk `botWorker-BUold0zN.js`). Browser check at 800x537: wood renders from the static layer, a normal drop was accepted (9/10) and the turn advanced.
- **Done in Batch 2:** moving online opponent prediction into the worker; ResizeObserver layout cache.
- **Status:** DEPLOYED December 22, 2026 - Worker `cd38240e-77dd-4e5e-b437-34c36d84e8f3`; Pages `https://99da28c5.magnetic-rope-game.pages.dev`; canonical site serves `/assets/index-BrFXXXzp.js`; Worker `/health` 200.

---

## Perf Batch 2: Physics Worker + ResizeObserver (Implemented December 22, 2026)
- **Physics worker:** `apps/web/src/workers/botWorker.ts` renamed to `physicsWorker.ts` with typed `BOT` and `PREDICT` requests. New `apps/web/src/engine/predictSimulation.ts` mirrors the authoritative turn simulation (same hash, clusters and keyframes) and is unit-tested (2 tests).
- **Opponent prediction off-thread:** `RemoteMatchClient.maybePredictOpponentPlacement` now posts `PREDICT` to a dedicated worker and applies the predicted animation from the response; the authoritative `MATCH_UPDATE` still dedupes by `finalStateHash`. Without a worker the replay is skipped (the authoritative update still animates).
- **Layout cache:** `ArenaCanvas` caches its size via `ResizeObserver` instead of calling `getBoundingClientRect()` every animation frame.
- **Verification:** `npm.cmd run typecheck` PASS; `npm.cmd test` PASS (physics 14, shared 14, server 3, web 98); `npm.cmd run build` PASS (`/assets/index-BrFXXXzp.js`; worker `/assets/physicsWorker-ypxDGmVA.js`). Live 2P bot match confirmed the worker path (both reserves 9/10, turn returned).
- **Status:** DEPLOYED December 22, 2026 with the Batch 1 release (Worker `cd38240e-77dd-4e5e-b437-34c36d84e8f3`; Pages `https://99da28c5.magnetic-rope-game.pages.dev`).

---

## Perf Tier 2: Dirty-Frame Rendering & Draw Caches (Implemented December 22, 2026)
- **Dirty-frame gate (`apps/web/src/components/ArenaCanvas.tsx`):** the RAF loop now skips painting unless something changed - interpolator/juice active, pointer aiming, opponent ghost easing, snap flashes, shake, pending pulse, rope drawing, canvas resize, or a relevant prop change (world, players, active index, selected variant, canInteract, drawRopeMode, opponent drag). Measured in the live app: **0 canvas clears/sec idle vs 61/sec while aiming**.
- **Reserve plaque cache (`HematitePieceRenderer.ts`):** the static plaque (rounded rect + label + count) is pre-rendered once per unique state at DPR and blitted afterwards.
- **Rope quality option (`BraidedRopeRenderer.ts`):** `simple` mode skips the braid-texture and specular passes on coarse-pointer devices.
- **Verification:** `npm.cmd run typecheck` PASS; `npm.cmd test` PASS (physics 14, shared 14, server 3, web 98); `npm.cmd run build` PASS (`/assets/index-Da4Uzkuy.js`).
- **Status:** DEPLOYED December 22, 2026 to Pages (`https://a4642a74.magnetic-rope-game.pages.dev`); canonical site serves `/assets/index-Da4Uzkuy.js`. Worker unchanged (`cd38240e-77dd-4e5e-b437-34c36d84e8f3`).

---

## Perf Tier 3: React Timer Isolation & Code Splitting (Implemented December 22, 2026)
- `ActiveMatchHUD.tsx` now owns the online turn countdown (`timerDeadlineMs` + `getServerNowMs`), so `App` no longer re-renders the whole match tree every second; the offline countdown keeps the existing `timerSec` path.
- Removed the `onlineTimerSec` state and its 1s interval from `App.tsx`.
- `TabScreens` (Solo/Achievements/Collection/Profile) and `RankLadderScreen` are `React.lazy` chunks behind one `Suspense` boundary. Main bundle 437.6 kB -> 401.8 kB (gzip 130.6 -> 123.1 kB); non-home tabs load on demand.
- **Verification:** `npm.cmd run typecheck` PASS; `npm.cmd --workspace @mrg/web test` PASS (98/98); `npm.cmd run build` PASS (`/assets/index-D29hf0aB.js`; lazy chunks `TabScreens-Ckc77syL.js`, `RankLadderScreen-COXMY7G_.js`). Browser check: the Customize tab lazy-loads and the offline HUD countdown ticks 24 -> 23.
- **Status:** DEPLOYED December 22, 2026 to Pages (`https://8c057ec1.magnetic-rope-game.pages.dev`); canonical site serves `/assets/index-D29hf0aB.js`.

---

## Perf Tier 4: Adaptive REST Polling (Implemented December 22, 2026)
- **New `apps/web/src/engine/pollSchedule.ts`** (`nextPollDelayMs`) with `apps/web/test/pollSchedule.test.ts` (4 tests): hidden tab 5000ms, opponent turn 450ms, my turn 1200ms, STARTING 600ms, lobby/finished 900ms, and failure backoff `650 * (n+1)` capped at 5000ms.
- **`RemoteMatchClient`:** polls are scheduled with `setTimeout` instead of a fixed 650ms interval, rescheduled in the request `finally`, woken immediately on visibility/online events, and stopped on room end. Timers are cleared on disconnect.
- **Delta payloads assessed and deferred:** `/state` already returns 204 when nothing changed, so the full snapshot only ships on real changes; a versioned patch protocol across Worker + legacy server + client is high risk for a small byte win.
- **Verification:** `npm.cmd run typecheck` PASS; `npm.cmd --workspace @mrg/web test` PASS (102/102); `npm.cmd run build` PASS (`/assets/index-DRsWYvBR.js`).
- **Status:** DEPLOYED December 22, 2026 to Pages (`https://acf34ea6.magnetic-rope-game.pages.dev`); canonical site serves `/assets/index-DRsWYvBR.js`.

---

## Perf Tier 5: Asset & Load-Time Audit (Implemented December 22, 2026)
- **Service worker (`apps/web/public/sw.js`):** `CACHE_VERSION` bumped `mrg-pwa-v6` -> `v7`; runtime caching now skips `/assets/ranks/*` and any video (`mp4/webm/mov/m4v`), so the ~46 MB of rank badges/videos plus hero loops are handled by the HTTP cache instead of growing the SW cache without bound; added an 80-entry runtime-cache cap.
- **Headers (`apps/web/public/_headers`):** explicit `no-cache` for `/sw.js` and a 1h cache for the manifest; rank folders keep their immutable 1-year caching.
- **SEO correctness (`apps/web/index.html`):** the canonical link, `og:url` and JSON-LD URLs still pointed at the legacy Vercel domain; they now point at `https://magnetic-rope-game.pages.dev/`.
- **Network hints:** added preconnect + dns-prefetch for the Cloudflare Worker origin (Google Fonts were already preconnected with `display=swap`).
- **Audit results:** the SW precache list is only 8 shell assets (rank media is not precached); every manifest icon exists including `icon-maskable-512.png`; the main bundle is 402.5 kB (123.3 kB gzip) with `TabScreens`/`RankLadderScreen` lazy chunks.
- **Verification:** `npm.cmd run typecheck` PASS; `npm.cmd test` PASS (physics 14, shared 14, server 3, web 102); `npm.cmd run build` PASS (`/assets/index-DRsWYvBR.js`; index.html 5.88 kB).
- **Status:** DEPLOYED December 22, 2026 to Pages (`https://187b5f8d.magnetic-rope-game.pages.dev`). Live checks: canonical `https://magnetic-rope-game.pages.dev/`, Worker preconnect present, `sw.js` is `mrg-pwa-v7` with `Cache-Control: no-cache`, Worker `/health` 200.

---

## Phase A — Authoritative Ranks in Lobby & Player Search (Deployed December 24, 2026)
- **`packages/shared/src/index.ts`:** Added optional `level?: number` to `PlayerSlot`.
- **`apps/cf-ws/src/progression-store.ts`:** Exported `readPlayerLevel(deps, userId)` helper (defaults safely to `1`).
- **`apps/cf-ws/src/routes/rooms.ts` & `matchmaking.ts`:** Populated `level` on room create, join/rejoin, and matchmaking pair.
- **`apps/cf-ws/src/routes/players.ts`:** Attached `level` to each search result (bumped cache key to `search:players:v3:<norm>:<limit>`).
- **`apps/web/src/screens/PrivateLobbyScreen.tsx`:** Removed `TODO` and rendered every player's real rank badge + `Lv.<n> <Rank>` using `p.level`.
- **`apps/web/src/screens/TabScreens.tsx`:** Rendered each searched player's real rank badge + `Lv.<n>` beside their `W/L` and `MMR`.
- **Verification:** `@mrg/shared` build PASS; `@mrg/cf-ws` typecheck PASS; `@mrg/web` typecheck, test (`102/102`), and build PASS (`dist/assets/index-BrRoBJtA.js`).
- **Deploy:** Worker `5093f710-d4e6-4fa0-a5d0-d4fc79931cc5`; Pages `https://6ed77bf4.magnetic-rope-game.pages.dev` (`https://magnetic-rope-game.pages.dev`).

---

## Phase C — Shared `apiConfig` Helper & Dead-Code Cleanup (Deployed December 24, 2026)
- **New `apps/web/src/engine/apiConfig.ts`:** Extracted `CF_WORKER_URL` and `getDefaultApiBase()` from duplicated definitions in `App.tsx` and `TabScreens.tsx`.
- **Removed unused files:** `apps/web/src/components/VariantSelector.tsx`, 5 unreferenced legacy icons (`public/icons/nav-{play,profile,puzzle,rooms,themes}.png`), and legacy `apps/web/public/magnets/` (`stone-0..9.png`; active skins use `/assets/magnets/*.png`).
- **Verification:** `@mrg/web` typecheck, test (`102/102`), and build PASS (`dist/assets/index-BKJneZUg.js`).
- **Deploy:** Cloudflare Pages `https://6a16084d.magnetic-rope-game.pages.dev` (`https://magnetic-rope-game.pages.dev`).

---

## Phase B — Direct Player-to-Player Room Invites (Deployed December 24, 2026)
- **Worker API (`apps/cf-ws/src/routes/invites.ts`, registered in `index.ts`):**
  - `POST /v1/invites`: Google-authenticated sender sends a direct invite (`{ targetUserId, roomCode }`); blocks self-invite, deduplicates same sender+room, stores in Upstash Redis (`invite:inbox:<targetUserId>`, max 10 active, 5-min TTL — **$0** extra).
  - `GET /v1/invites`: returns non-expired pending invites (sender name, avatar, authoritative `level`, `roomCode`).
  - `POST /v1/invites/:id/respond`: `ACCEPT` (removes invite, returns `roomCode`) or `DECLINE`.
- **Frontend:**
  - `apps/web/src/engine/invites.ts`: typed client helpers (`sendRoomInvite`, `fetchPendingInvites`, `respondToInvite`).
  - `apps/web/src/engine/RemoteMatchClient.ts`: added `sessionToken` getter.
  - `apps/web/src/screens/TabScreens.tsx`: `Invite` button on Search Player rows sends a real direct invite (`Sent ✓`), disables self-invite (`You`).
  - `apps/web/src/screens/HomeHubScreen.tsx`: Notification bell badge includes pending invites; modal renders **Room Invites** section with avatar, rank, room code, and **Accept & Join / Decline** buttons.
  - `apps/web/src/App.tsx`: polls `GET /v1/invites` every 12s while signed in on the hub (paused when hidden), creates room + dispatches invite via `handleInvitePlayer`, and handles accept/decline.
- **Verification:** `@mrg/cf-ws` typecheck PASS; `@mrg/web` typecheck, test (`102/102`), and build PASS (`dist/assets/index-w80k7Mvk.js`).
- **Deploy:** Worker `1cae601a-7756-44be-a0f3-c0a7a0e58ab1`; Pages `https://de7930d0.magnetic-rope-game.pages.dev` (`https://magnetic-rope-game.pages.dev`).

---

## Phase E — GitHub Actions CI (Implemented December 24, 2026)
- **New `.github/workflows/ci.yml`:** Runs on every push/PR to `main` (Node 22, npm cache, concurrency cancel-in-progress): `npm ci` → `npm run build` → `npm run typecheck` → `npm test` (`$0` free tier).
- **Local Verification:** Full CI pipeline PASS across all 6 workspaces (`@mrg/physics` 14/14, `@mrg/shared` 14/14, `@mrg/server` 3/3, `@mrg/web` 102/102 = **133/133 tests**).

---

## Phase D (Slice 1) — Split `TabScreens.tsx` into Focused Modules (Pushed December 24, 2026)
- Split the `1,322`-line `apps/web/src/screens/TabScreens.tsx` into 4 dedicated files (`SoloScreen.tsx`, `AchievementsScreen.tsx`, `CollectionScreen.tsx`, `ProfileScreen.tsx`) with `TabScreens.tsx` kept as a 4-line re-export barrel so lazy imports stay unchanged.
- **Verification:** `@mrg/web` typecheck, test (`102/102`), and build PASS (`TabScreens-DpIiQlyM.js`).

---

## Phase F — `HARD` Bot Multi-Reply Minimax & Self-Play Benchmark (Deployed December 24, 2026)
- **`packages/physics/src/ai/botEvaluator.ts`:** Upgraded `HARD` (`primarySims: 30`, `verifyTopReplies: 3`) to simulate the opponent's **top 3 safest-looking replies** instead of only 1, granting a forced-trap bonus when all checked replies snap. Stays strictly deterministic.
- **`packages/physics/test/botBenchmark.test.ts`:** Added seeded headless self-play benchmark verifying `HARD` outperforms `EASY` without stalling.
- **Verification:** `@mrg/physics` build & test PASS (15/15 including `botBenchmark.test.ts`); `@mrg/web` build PASS (`dist/assets/index-Cov-VaXM.js`, `physicsWorker-Bnhoyt3K.js`).

---

## Tension Preview Fix & Anti-Cloning Quick Wins (Deployed December 24, 2026)
- **Tension Preview Bug Fixed (`packages/physics/src/solver/dipoleForces.ts`, `apps/web/src/components/ArenaCanvas.tsx`):**
  - Added `maxPairForceFp` to `evaluateMagneticTensionAt` so equal-and-opposite magnets canceling out in `netForceMagFp` can no longer hide a trap/snap risk.
  - Replaced hardcoded `/ 550` scale with actual `world.surfaceProfile.staticFrictionThresholdFp` (`FELT=120`, `WOOD=70`, `ICE=24`) and hardcoded `110px` cutoff with true `maxInfluenceRadiusFp + radius + m.radius`.
  - Added 3-color live reticle feedback (`SAFE` green `< 60%`, `TENSE` amber `60–99%`, `DANGER` red `>= 100%`) plus compact pill cue during drag.
- **Anti-Cloning Quick Wins (from `Downloads/anti-cloning-architecture-guide.pdf`):**
  - `apps/web/public/_headers`: added `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: SAMEORIGIN`, and `Content-Security-Policy: frame-ancestors 'self';`.
  - `apps/cf-ws/src/routes/honeypot.ts`: extended sliding-window rate limits and shadow-decoy guard to `/v1/players` and `/v1/invites`, plus security headers on protected API responses.
- **Verification:** `@mrg/physics` build PASS; `@mrg/cf-ws` typecheck PASS; `@mrg/web` typecheck, test (`102/102`), and build PASS (`dist/assets/index-DQmvva_V.js`).
- **Deploy:** Worker `932ef8b8-50b7-475c-8a32-0e6ae5270912`; Pages `https://5503a2c1.magnetic-rope-game.pages.dev` (`https://magnetic-rope-game.pages.dev`, uploaded `_headers`).

---

## Phase D (Slice 2) — Modular CSS Architecture (Pushed December 24, 2026)
- Split `apps/web/src/styles.css` (`3,752` lines) into 8 ordered modules under `apps/web/src/styles/`: `01-base-nav.css`, `02-home.css`, `03-match-shared.css`, `04-dosely-sidebar.css`, `05-result-intro.css`, `06-profile.css`, `07-daily-solo.css`, `08-ranks.css`.
- `apps/web/src/styles.css` is now 8 `@import` lines preserving 100% identical cascade order.
- **Verification:** `@mrg/web` typecheck, test (`102/102`), and build PASS — emitted CSS bundle is **byte-for-byte identical** (`dist/assets/index-izdLp8ic.css`, `55.20 kB`, gzip `11.71 kB`).
- **Decision:** Skipped Cloudflare R2 Private Asset Vault to stay 100% card-free / `$0` extra (Cloudflare R2 prompts for a payment method on file).
- **Next:** Phase D Slice 3 (extract hooks from `App.tsx`: `useBotWorker`, `useInvites`, etc.) or final live 2-device QA.

---

## Phase D (Slice 3) — Extract `useRoomInvites` Hook (December 24, 2026)
- **New `apps/web/src/hooks/useRoomInvites.ts`:** Extracted `pendingInvites` state, the 12s visibility-aware polling `useEffect`, and `handleInvitePlayer`, `handleAcceptInvite`, `handleDeclineInvite` callbacks from `apps/web/src/App.tsx` (trimmed `App.tsx` from `2,224` to `2,162` lines, `-62` net lines) with no behavior changes.
- **Verification:** `@mrg/web` typecheck PASS, tests PASS (8 files, `102/102`), and production build PASS (`dist/assets/index-BrSdIV6m.js`, `408.10 kB`, gzip `125.04 kB`).
- **Next:** Optional Phase D Slice 4 (`useBotWorker` / `useOfflineMatch` extraction from `App.tsx`) or final live 2-device QA.

---

## Phase D (Slice 4) — Extract `useBotWorker` Hook (December 24, 2026)
- **New `apps/web/src/hooks/useBotWorker.ts`:** Extracted the dedicated bot Web Worker lifecycle (`spawnBotWorker`, `onmessage`/`onerror` handlers, 5s watchdog timer, stale-request tracking, cleanup on unmount/rematch, and bot turn scheduling `useEffect`) from `apps/web/src/App.tsx` (trimmed `App.tsx` from `2,162` to `2,004` lines, `-158` net lines; `-220` total since Slice 3) with no behavior changes.
- **Verification:** `@mrg/web` typecheck PASS, tests PASS (8 files, `102/102`), and production build PASS (`dist/assets/physicsWorker-BfR-nC5s.js` `16.17 kB` identical, `dist/assets/index-DJj2ZHcj.js` `408.26 kB`, gzip `125.15 kB`).
- **Next:** Final live 2-device QA on `https://magnetic-rope-game.pages.dev`, or deploy latest refactor build to Pages when ready.
- **Deployed (December 24, 2026):** Cloudflare Pages `https://10e0bc8d.magnetic-rope-game.pages.dev` (`https://magnetic-rope-game.pages.dev`, uploaded 5 changed files + `_headers`).
- **Live Smoke QA (PASS):** Verified on `https://magnetic-rope-game.pages.dev`: 0 console errors, 0 failed network requests (50 total, `/health` 200). Home, Ranking (41 ranks), and Profile render cleanly; Local Play vs `MEDIUM` Bot showed live `SAFE` drag tension cue and non-blocking `useBotWorker` turn execution (`9/10` → Bot placed `9/10` → `"Clean drop! Player 1's turn."`).
- **Minor Observation:** Scrolling down on Ranking and switching back to Home briefly kept a scrolled offset until scrolling up.
- **Remaining:** Real 2-device Google-signed-in QA (direct room invites, private room sync, online matchmaking, live emotes).
- **Title Fix (December 24, 2026):** Cleaned `<title>` and `og:title` in `apps/web/index.html` to `Magnetic Rope Game` (removed extra tagline and garbled `â€”` mojibake). Rebuilt & deployed to Cloudflare Pages `https://a223f005.magnetic-rope-game.pages.dev` (`https://magnetic-rope-game.pages.dev`).
- **Home Topbar Layout Fix (December 24, 2026):** Fixed clipped desktop Player Card, cramped Next Rank pill, and overly tall utility pills in `apps/web/src/styles/02-home.css` & `apps/web/src/screens/HomeHubScreen.tsx` (`.desk-topbar` `align-items: center`, removed rigid `height: 60px` on `.pill-card`, Player Card `min-height: 68px` with `18px` inline rank badge, Next Rank `min-height: 58px` with proper vertical padding, Diamonds/Gold `46px` pills, Bell/Settings `46×46` circles with `26px` icons and `.desk-topbar .desk-bell` specificity). Verified `@mrg/web` typecheck, tests (`102/102`), build (`dist/assets/index-TnlakLJl.css`, `dist/assets/index-DyU5MuLo.js`), deployed to `https://c880365d.magnetic-rope-game.pages.dev` (`https://magnetic-rope-game.pages.dev`).
- **Bell & Settings Circle Icons (December 24, 2026):** Replaced `notification.svg` and `setting-rounded.svg` with full-bleed `notification-circle.png` and `setting-circle.png` in `apps/web/public/icons/`; made desktop `.desk-bell`/`.hub-gear` and mobile `.hub-mobile .hub-gear` transparent borderless circle wrappers with `.circle-icon-img` (`100%` contain, zero double borders). Verified `@mrg/web` typecheck, tests (`102/102`), build (`dist/assets/index-B880u4QT.css`, `dist/assets/index-D4mlzVm-.js`), deployed to `https://11581d7d.magnetic-rope-game.pages.dev` (`https://magnetic-rope-game.pages.dev`).
- **PR #1 Batch 1 — All 5 P1 Fixes (December 24, 2026):** Fixed all 5 P1 findings from `shiwng`'s PR #1 (`GAME_REVIEW.md`):
  1. Mobile invite bell added to `HomeHubScreen.tsx` mobile topbar (`notification-circle.png`, shared `unreadCount` badge, `aria-label="Notifications"`) with borderless circular styling in `02-home.css` (`44×44`, `38×38` on `<= 430px`).
  2. Real online/guest/offline status in `BottomNavBar.tsx` (uses `navigator.onLine` + `isAuthenticated` prop from `App.tsx`: `Online · Live`, `Guest · Local`, or `Offline`).
  3. Profile settings switches in `ProfileScreen.tsx`: renamed `Notifications` → `Haptics` (matching `hapticsEnabled`), added `aria-label` to every switch, marked `Music` as `(Soon)`.
  4. Renamed `Delete Account` → `Reset Local Progress` with clear inline confirmation (`"Clears local device data & signs out (remote account is kept)."`).
  5. Desktop `Local Play` now opens `onOpenOfflineSetup` (2–6P setup modal), matching mobile.
  - **Verification & Deploy:** `@mrg/web` typecheck, tests (`102/102`), build (`dist/assets/index-DCPBO9uN.js`, `TabScreens-DekxjNxy.js`, `index-Bob9xg_C.css`) PASS. Deployed to `https://5b8901fb.magnetic-rope-game.pages.dev` (`https://magnetic-rope-game.pages.dev`).
  - **Next:** PR #1 Batch 2 (P2 reliability fixes: cancel rope draw cleanly, unified Restart/Rematch reset, reset `variantUses` on rematch, SW offline shell).

---

## PR #1 Batch 2 — All 4 P2 Reliability Fixes (December 24, 2026)
1. **Cancel Custom Rope Draw (`apps/web/src/components/ArenaCanvas.tsx`):** Added `cancelRopeDraw()` called from `cancelPointerAim()`, `Escape` (even when `isDrawingRopeRef.current` is active), `onPointerCancel`, and `onLostPointerCapture` so interrupted strokes are never submitted.
2. **Unified Restart / Rematch Reset (`apps/web/src/App.tsx`, `apps/web/src/hooks/useBotWorker.ts`):** Extracted `resetOfflineMatch(label)` clearing `interpolatorRef`, `juiceRef`, `pendingOfflineOutcomeRef`, `lastSnapKeyframes`, and incrementing `offlineResetSeq` so `useBotWorker` immediately cancels any in-flight worker request and watchdog timer. Reused for both **RESTART MATCH** and **INSTANT REMATCH**.
3. **Reset `variantUses` on Rematch (`apps/web/src/engine/LocalMatchEngine.ts`):** Clears `variantUses: undefined` on each player slot inside `resetRematch()`.
4. **Dedicated Service Worker Shell Cache (`apps/web/public/sw.js`):** Split `mrg-shell-v8` (app shell + hashed `/assets/*.{js,css}`) from bounded `mrg-runtime-v8` (`MAX_RUNTIME_ENTRIES = 80`) so optional assets can never evict critical offline bundles.
- **Verification & Deploy:** `@mrg/web` typecheck, tests (`102/102`), build (`dist/assets/index-g0GsopEo.js`, `physicsWorker-BfR-nC5s.js`) PASS. Deployed to `https://d294374c.magnetic-rope-game.pages.dev` (`https://magnetic-rope-game.pages.dev`).
- **Next:** PR #1 Batch 3 (P3 polish: `Draw Rope Shape` positioning, first-turn hint + color-blind tension shapes, keyboard accessibility / `prefers-reduced-motion`) or live 2-device staging QA.

---

## PR #1 Batch 3 — P3 Polish & Accessibility Fixes (December 25, 2026)
1. **Color-Blind Tension Shapes (`apps/web/src/components/ArenaCanvas.tsx`):** Paired drag reticle cues with distinct shapes (`● SAFE`, `▲ TENSE`, `✕ DANGER`) and widened the cue pill (`52 / 58 / 64px`).
2. **Repositioned `Draw Rope Shape` (`apps/web/src/App.tsx`):** Moved button from `bottom: 96px` down to `bottom: max(36px, env(safe-area-inset-bottom, 36px))` so it clears the rope interior on desktop.
3. **Clearer Daily Challenge Button (`apps/web/src/screens/HomeHubScreen.tsx`):** Shows `Claimed` (disabled), `Claim` (when ready), or `In Progress` (subtle muted style when incomplete).
4. **Live-Region Announcements (`apps/web/src/components/ActiveMatchHUD.tsx`):** Added `role="status" aria-live="polite" aria-atomic="true"` to the match status banner pill.
5. **Reduced Motion (`apps/web/src/styles/01-base-nav.css`):** Added `@media (prefers-reduced-motion: reduce)` rule dampening decorative CSS animations/transitions.
- **Verification & Deploy:** `@mrg/web` typecheck, tests (`102/102`), build (`dist/assets/index-CkwDCHsT.js`, `index-DSMvuTgI.css`) PASS. Deployed to `https://be22c0f1.magnetic-rope-game.pages.dev` (`https://magnetic-rope-game.pages.dev`).
- **Next:** Live 2-device Google-signed-in QA (direct invites, private room sync, reconnect mid-turn, matchmaking cancel, emotes) & merge PR #1 on GitHub if desired.

---

## About Us Modal in Settings (December 26, 2026)
- Added `apps/web/public/assets/team/shivam-thapliyal.jpg` (cap photo) and `apps/web/public/assets/team/nibedan-pati.jpg` (red shirt photo).
- Created `apps/web/src/components/AboutUsModal.tsx` (`AboutUsContent`) with circular avatars (`border-radius: 50%; object-fit: cover; object-position: center 20%;`):
  - **Shivam Thapliyal — Creator & Sole Developer:** Featured card with 6-section resume breakdown covering Frontend & UI/UX, Physics Engine & AI Bots, Backend & Real-Time Multiplayer, Database/Caching/Security, Progression & Game Polish, and Architecture & Delivery.
  - **Nibedan Pati — Publisher & Promotion:** Compact card explicitly noting Google Play Store publishing and app promotion only.
- Wired **About Us** button into Settings inside `apps/web/src/screens/HomeHubScreen.tsx` using `<HubDialog label="About Us">` and styled in `apps/web/src/styles/02-home.css`.
- **Verification & Deploy:** `@mrg/web` typecheck, tests (`108/108`), build (`dist/assets/index-CduV73Ny.js`, `index-DlCmoYp5.css`) PASS. Deployed to `https://171995e1.magnetic-rope-game.pages.dev` (`https://magnetic-rope-game.pages.dev`).

---

## 8-Digit Random Numeric Player UID, Search v4 & 40-Friend System (December 26, 2026)
- **Migration (`packages/database/migrations/004_friends_and_uid.sql`):** Idempotent migration adding `users.player_uid BIGINT UNIQUE` (backfills existing users with random 8-digit UIDs `10000000–99999999`) and canonical `friendships` table (`CHECK (user_id < friend_id)`, statuses `PENDING`/`ACCEPTED`/`BLOCKED`). **Run once in Neon SQL Editor to activate UIDs & friends storage.**
- **Backend (`apps/cf-ws/src/`):**
  - `player-uid.ts`: `generateRandomPlayerUid()`, `ensureUserPlayerUid()`, `canonicalPair()`, `parseProgressionLevelXp()`.
  - `routes/auth.ts`: assigns/returns `playerUid` on Google sign-in and lazily backfills on `GET /v1/me`.
  - `routes/players.ts`: upgraded to **single JOIN query** (`users` + `player_ratings` + `player_progression`), fixing N+1 timeouts and returning real `playerUid`, `level`, `xp`, `mmr`, `wins`, `losses`, plus caller's live `friendshipStatus` (`search:players:v4:`). Supports both username and numeric UID search.
  - `routes/friends.ts` (registered in `index.ts`): `GET /v1/friends`, `POST /v1/friends/request` (supports `targetUserId` or 8-digit `targetUid`, auto-accepts reciprocal pending requests), `POST /v1/friends/:friendId/respond`, `DELETE /v1/friends/:friendId`, `POST /v1/friends/:friendId/block`, enforcing **40-friend cap** on both sides and max 20 outgoing pending requests.
- **Frontend (`apps/web/src/`):**
  - `engine/RemoteMatchClient.ts`: added `playerUid?: string | null` to `AuthUserProfile`.
  - `engine/friends.ts`: typed API client + human-readable error helper.
  - `screens/FriendsPanel.tsx`: `Search` / `Friends (N/40)` / `Requests` tabs showing real `Lv.X (xp/xpMax XP)`, rank badge, `#UID`, W/L, MMR, `+ Add`/`Accept`/`Decline`/`Remove`/`Invite`.
  - `screens/ProfileScreen.tsx` & `App.tsx`: copyable `UID: 48291037` pill under player name and wired `FriendsPanel` with `sessionToken`.
- **Verification:** `@mrg/cf-ws` typecheck PASS; `@mrg/web` typecheck, tests (`108/108`), and build PASS.

---

## Owner UID `13551421`, DPDP Privacy, Photo Upload & Top 100 Leaderboard (December 26, 2026)
- **Owner UID Reserved (`apps/cf-ws/src/player-uid.ts`):** Permanently pinned verified owner UUID (`9707b4ba-eb55-4dd4-8644-c39a586e1708`) to **`13551421`** and added it to `RESERVED_UIDS` so random generators can never assign it to anyone else. Verified live (`?q=13551421` → `Shivam Thapliyal`).
- **Security & DPDP Act 2023 Readiness (`apps/cf-ws/src/routes/auth.ts`, `apps/web/src/components/PrivacyPolicyModal.tsx`):**
  - Identity strictly bound to UUID + Google `sub`; blocked pure 8-digit UID strings as display names; stripped control chars; `sitemap.xml` stays purely static public URLs.
  - Added `PATCH /v1/me/avatar` (strict MIME whitelist `image/webp|jpeg|png` or Google avatar URL, `<= 42 KB`, zero SVG/XSS).
  - Added `GET /v1/me/export` (DPDP data portability JSON download) and real `DELETE /v1/me` (DPDP §12 right to erasure: wipes `player_progression`, `users` cascading related tables, and Redis keys).
  - Added `PrivacyPolicyModal` linked from Profile + `Export My Data (JSON)` link.
- **Top 100 Global Leaderboard (`apps/cf-ws/src/routes/leaderboard.ts`, `apps/web/src/components/LeaderboardPanel.tsx`):**
  - Single SQL query sorted by `level DESC, xp DESC, mmr DESC`, 30s Redis cache (`leaderboard:top100:v1`), searchable by username or 8-digit UID, pinned **`Your Global Rank: #N`** footer.
  - Added `41 Ranks` / `Top 100 Leaderboard` toggle in `RankLadderScreen.tsx`.
- **Profile UX Fixes (`apps/web/src/screens/ProfileScreen.tsx`):**
  - Wired avatar pencil button to client-side `128×128` WebP/JPEG compressor + `PATCH /v1/me/avatar`.
  - Fixed Display Name input overflow (`flex: 1 1 0; minWidth: 0; maxWidth: 100%; boxSizing: border-box;`).
- **Verification & Deploy:**
  - Worker `magnetic-rope-ws`: `179c30bf-2a0a-4ad9-a871-7bee4f3e6ea3` (verified `?q=13551421` & `/v1/leaderboard`).
  - Pages `magnetic-rope-game`: `https://e05ba697.magnetic-rope-game.pages.dev` (`https://magnetic-rope-game.pages.dev`, `108/108` tests PASS).

---

## Performance Optimization — WebP Compression & Hidden Hero Video Pause (December 26, 2026)
- **-4.09 MB (-95.4%) asset reduction with zero removed features:**
  - `daily-puzzle-preview.png` (`1,773.9 KB`) → `.webp` (`42.3 KB`)
  - `ai-bot-avatar.png` (`1,030.3 KB`) → `.webp` (`8.9 KB`)
  - `team/shivam-thapliyal.jpg` (`33.4 KB`) → `.webp` (`8.9 KB`)
  - `team/nibedan-pati.jpg` (`118.5 KB`) → `.webp` (`7.3 KB`)
  - `arena-hybrid.webp` (`662.2 KB`) → `85.6 KB`
  - `arena-mobile.webp` (`670.9 KB`) → `45.7 KB`
- **Pause Home Hero Video on Other Tabs:** Added `paused?: boolean` to `LoopHeroVideo.tsx` and `SkyIslandBackdrop.tsx`, passed `paused={activeTab !== 'PLAY'}` from `App.tsx` so GPU/CPU video decoding drops to 0% on Profile, Ranking, Daily Tasks, Achievements, and Customize.
- **Verification & Deploy:** `@mrg/web` typecheck, tests (`108/108`), build PASS. Deployed to `https://784479e9.magnetic-rope-game.pages.dev` (`https://magnetic-rope-game.pages.dev`).

---

## Lakhs & Crores Economy Overhaul + Search/Chunk Speed Pack (December 26, 2026)
- **Economy Rebalance (`packages/shared/src/progression.ts`):**
  - Fresh players start at `Lv. 1`, **`0 XP`**, `50,000 Gold`, `500 Diamonds` (`PROGRESSION_MAX_CURRENCY = 2B`).
  - Match Win: **`+120 XP / +25,000 Gold / +250 Diamonds`**; Match Loss: **`+35 XP / +5,000 Gold / +0 Diamonds`**.
  - Daily Challenge: **`+300 XP / +1,00,000 Gold / +2,500 Diamonds`**; Daily Tasks: `30K–1.5L Gold` & `500–2,000 Diamonds`; 7-Day Login: `25K → 5L Gold` & `0 → 5,000 Diamonds`.
- **42 Magnet Skins Re-priced (`apps/web/src/engine/magnetSkins.ts`, `apps/web/src/screens/CollectionScreen.tsx`):**
  - Added `formatCompactCurrency()` (`15K`, `2.5L`, `50L`, `1 Cr`, `5 Cr`).
  - Tiers range from `2.5L–5L Gold` (Core/Entry) up to **`1 Cr–5 Cr Gold` & `1.5L–5L Diamonds`** (Mythic Endgame).
- **Speed Pack (`apps/cf-ws/src/routes/players.ts`, `apps/web/src/App.tsx`):**
  - Added 15s in-Worker RAM cache (`searchMemCache`) for repeat player searches.
  - Added idle prefetch (`1.8s` after load) for `RankLadderScreen` and `TabScreens` chunks so the first tap on Ranking / Profile opens instantaneously.
- **Verification & Deploy:** `@mrg/shared` build, `@mrg/cf-ws` typecheck & deploy (`657efa39-d83e-490c-9828-0c9738b6729b`), `@mrg/web` typecheck, tests (`108/108`), build & Pages deploy (`https://f806909c.magnetic-rope-game.pages.dev`).

---

## Live Load Test & Rate-Limit Protection (December 26, 2026)
- **Live Concurrency Load Test (`10 → 25 → 50` concurrent, `340` total requests):**
  - `health`: `170/170 OK`, `0` 5xx/errors (`c=25 p50=308ms`, `c=50 p50=466ms`).
  - `leaderboard`: `170/170 OK`, `0` 5xx/errors (`c=25 p50=349ms`, `c=50 p50=1157ms`, zero crashes).
- **Rate Limits Extended (`apps/cf-ws/src/routes/honeypot.ts`):** Added `/v1/friends`, `/v1/leaderboard`, and `/v1/progression` to the 60 req/min sliding-window guard + shadow-decoy protection to protect free-tier quotas from abuse.
- **Deployed:** Worker `d20cee1a-589b-4f42-a9c4-984ffb14cb6f`.

---

## Worker Request-Saving Optimizations (December 26, 2026)
- **Invite Polling (`apps/web/src/hooks/useRoomInvites.ts`, `App.tsx`):** Slowed from `12s` → **`60s`** and restricted to `activeTab === 'PLAY'` + visible tab (cuts idle Worker requests by **~85–95%**).
- **Progression Sync Dedupe (`apps/web/src/App.tsx`):** Skips `POST /v1/progression/sync` on reload when `(userId, level, xp, gamesPlayed, gamesWon)` matches `mrg_last_prog_sync_v1`.
- **Leaderboard 60s Freshness (`apps/web/src/components/LeaderboardPanel.tsx`):** Skips background refetch when cached `mrg_lb_cache_v1` is `< 60s` old.
- **Static Assets Note:** All images, videos, badges, emotes, JS, and CSS are served by Cloudflare Pages (unlimited `$0` forever — `0` Worker requests).
- **Verification & Deploy:** `@mrg/web` typecheck, tests (`108/108`), build PASS. Deployed to `https://52a2d7a0.magnetic-rope-game.pages.dev` (`https://magnetic-rope-game.pages.dev`).

---

PR 1 follow-up: regression coverage and remaining review fixes

Base: `18a850a25619cb18d72d6d846268062371601636`. The three maintainer batches already addressed most of the review. Remaining work:

| Review item | Result |
|---|---|
| Mobile invites | Kept existing mobile notification opener; checked on all four viewports. Real signed-in accept/decline remains staging QA. |
| Guest status | Sidebar requires a successful health response and signed-in session for Live; guest CTA no longer displays an unconditional Online badge. |
| Settings | Kept Haptics and accessible labels. Disabled unimplemented Music and Public Profile switches while retaining stored preferences. |
| Local progress reset | Removes only the game's progression, extras and skins on explicit confirmation; existing logout removes the session. No remote deletion. |
| Local setup | Preserved the owner's identical setup flow; checked 2-player and 6-player starts. |
| Rope draw | Preserved pointer cancel and Escape; regression checks interrupt a stroke and confirm it is not submitted. |
| Restart and bot | Reset timer, draw and canvas transient state; terminate stale workers on pause/reset/exit. Tested restart while bot request is pending and watchdog fallback. |
| Variants | Preserved per-match variant reset; added a unit test. |
| Offline | Build emits a versioned shell list with all compiled chunks and required static assets; optional files have their own bounded versioned cache. Tested install and offline reload. |
| HUD | Preserved the relocated draw control, artwork and layout; tested 1366x768, 390x844, 320x640 and 844x390 with 6 players. |
| Tutorial/reward | First turn explains snap penalty; preserved tension shapes and reward progress copy. |
| Accessibility | Focusable keyboard aim (arrows, Shift fine movement, Enter, Escape), placement announcements, reduced-motion startup and rank reveal. |
| Browser regression | Added a repeatable production-browser smoke suite with isolated guest data, no external requests, and a stalled worker test double. |

Browser test: `npm run build`, `npx playwright install chromium`, then `npm --workspace @mrg/web run test:browser`. A local Chromium binary can be supplied with `MRG_TEST_CHROMIUM`. The runner starts and stops its own localhost preview. No account credentials or live services are needed. Real two-device multiplayer, physical touch/haptics and signed-in invitation acceptance remain staging checks, not completed tests.


---

## Kid-Friendly Instant Play, 20 Preset Avatars & Country Flags (December 26, 2026)
- **Removed forced Google Sign-In:** New players (including small kids) now tap **Play Online** and set up their **Display Name**, **Avatar**, and **Country** in one simple modal (`AuthGateModal.tsx`), creating a persistent Neon account via `POST /v1/auth/guest` with an 8-digit UID, XP sync, friends, invites, and online matchmaking. Existing Google accounts (including owner `Shivam Thapliyal #13551421`) stay completely intact.
- **20 Preset Avatars + Custom Photo Upload:** Converted all 20 avatars from `EBOOK/assets/avatars` to WebP (`apps/web/public/assets/avatars/avatar-01.webp..avatar-20.webp`, `150 KB` total) and built `AvatarPickerModal.tsx` (4×5 grid + Upload Photo compressed to `128×128` WebP).
- **Country Flags:** Added `country` column (`VARCHAR(2)`) in `player-uid.ts`, updated Worker routes (`auth`, `leaderboard`, `players`, `friends`, `invites`, `progression`, `matchmaking`, `rooms`), bumped caches (`leaderboard:top100:v5`, `search:players:v11`, `mrg_lb_cache_v2`), added Country dropdowns to Welcome Setup, Settings (`HomeHubScreen.tsx`), and Profile (`ProfileScreen.tsx`), and rendered flags in front of names on Leaderboard, Friends, Search, and Profile.
- **Verification & Deploy:** `@mrg/cf-ws` typecheck & deploy (`ab7d4876-175e-4435-a8b9-9ad927796dd6`), `@mrg/web` typecheck, tests (`10/10` files, `108/108` tests), build & Pages deploy (`https://d88e98c9.magnetic-rope-game.pages.dev`).


---

## Crisp Flag Images, 195+ Countries Picker & Level-Scaled Daily Tasks (December 27, 2026)
- **Fixed Windows `IN` Emoji Fallback:** Added `CountryFlag.tsx` rendering rounded PNG flags from `flagcdn.com` with 2× Retina `srcSet` (0 Worker requests) and graceful pill fallback for `GL` / offline. Replaced Unicode flag emojis in `LeaderboardPanel.tsx`, `FriendsPanel.tsx`, `ProfileScreen.tsx`, `HomeHubScreen.tsx`, and `AuthGateModal.tsx`.
- **195+ ISO Countries + Searchable Picker:** Expanded `apps/web/src/engine/countries.ts` to the full ISO 3166-1 country list and built `CountryPickerModal.tsx` with instant search and popular countries pinned at the top.
- **Level-Scaled Daily Tasks (`packages/shared/src/progression.ts`, `SoloScreen.tsx`):**
  - Added 4 tiers: **Rookie** (Lv. 1–4), **Challenger** (Lv. 5–14), **Master** (Lv. 15–34), **Legend** (Lv. 35+) with harder targets and scaled rewards (up to `10L Gold` / `15K Diamonds` / `+600 XP`).
  - Guaranteed **3 distinct task metrics** per day (no duplicate `Win 1` + `Win 2`).
  - Raised `sanitizeTask` `rewardGold` cap from `100_000` → `2_000_000`.
  - Added tier badge + compact currency formatting (`1.2L`, `50K`, `1.5K`) on Daily Tasks & 7-Day Streak chips.
- **Verification & Deploy:** `@mrg/shared` build, `@mrg/web` typecheck, tests (`10/10` files, `108/108` tests), build & Pages deploy.


---

## Google Play Store Privacy Policy & Data Deletion Page (December 27, 2026)
- **Public Privacy Policy URL:** Created standalone `apps/web/public/privacy.html` live at `https://magnetic-rope-game.pages.dev/privacy.html` for Google Play Console submission (Data Safety, Families/Children's Privacy, DPDP Act 2023, HTTPS/WSS encryption, third-party processors Cloudflare/Neon/Upstash/FlagCDN, in-app JSON export & permanent account deletion instructions).
- **Updated In-App Modal (`PrivacyPolicyModal.tsx`):** Updated to reflect no forced Google Sign-In, country flag, 20 preset avatars / optional compressed photo, children's safety, and linked directly to `/privacy.html`.
- **Verification & Deploy:** `@mrg/web` typecheck & build PASS. Deployed to Cloudflare Pages.


---

## Account Recovery Codes, Screen Wake Lock & Legacy Cleanup (December 27, 2026)
- **No-Email Account Recovery Codes (`MRG-XXXX-XXXX`):**
  - Added `users.recovery_code` unique column + `generateRecoveryCode()` in `apps/cf-ws/src/player-uid.ts`.
  - Added `GET /v1/me/recovery-code` and `POST /v1/auth/recover` (rate-limited via `honeypot.ts`) in `apps/cf-ws/src/routes/auth.ts`, issuing a fresh 1-year session for the exact existing account (UID, XP, coins, skins, friends, avatar, country).
  - Wired **Get Backup Recovery Code** in `ProfileScreen.tsx` and **Have a Recovery Code? Restore Account** in `AuthGateModal.tsx`.
- **Screen Wake Lock (`apps/web/src/hooks/useWakeLock.ts`):** Keeps mobile/tablet screens awake during active Offline & Online matches.
- **Cleanup & SEO:** Deleted unused `GoogleSignInButton.tsx`; updated `apps/web/public/sitemap.xml` to Cloudflare Pages canonical URLs including `/privacy.html`; fixed leaderboard cache invalidation key on account delete (`leaderboard:top100:v5`).
- **Verification & Deploy:** `@mrg/cf-ws` typecheck & deploy, `@mrg/web` typecheck, tests (`10/10` files, `108/108` tests), build & Pages deploy.
