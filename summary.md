# Magnetic Rope Game — Complete Project Summary

**Last Updated:** December 15, 2026

---

## 1. Where It Is Live & Repositories

| Component | Platform | URL / Location | Status |
| :--- | :--- | :--- | :--- |
| **Frontend (PWA)** | **Cloudflare Pages** (Unlimited Free Bandwidth) | https://magnetic-rope-game.pages.dev | **LIVE** |
| **Backend API + WebSocket Relay** | **Cloudflare Workers + Durable Objects** (`RoomRelayDO`) | https://magnetic-rope-ws.ansuyaprasadthapliyal.workers.dev | **LIVE** |
| **Primary KV Store** | **Upstash Redis** (HTTP REST `@upstash/redis/cloudflare`) | Managed via Worker secrets | **LIVE (`hasRedis: true`)** |
| **SQL Fallback & User DB** | **Neon Serverless Postgres** (`@neondatabase/serverless`) | Managed via Worker secrets | **LIVE (`hasNeonSql: true`)** |
| **Source Code** | **GitHub (Private Repo)** | `https://github.com/ansuyaprasadthapliyal-art/Magnetic-Rope-Game` (`main`) | **SYNCED** |
| **Legacy Host** | Vercel (`magnetic-rope-game.vercel.app`) | Legacy fallback only | Ready to retire |

---

## 2. What Our Project Is

**Magnetic Rope Game** is a cross-platform, tactile 2.5D tabletop strategy game inspired by physical magnetic rope games (Kluster). Players take turns placing sculpted, glossy hematite magnets inside a flexible braided rope boundary. If magnets attract and snap together during or after a placement, the active player collects all snapped stones back into their reserve. The first player to empty their magnet reserve wins.

### Supported Game Modes
1. **Offline Pass & Play (2–6 Players):** Zero-internet local play on one device with configurable rope sizes (`SMALL`, `MEDIUM`, `LARGE`, `FIGURE8`), table surfaces (`WOOD`, `FELT`, `ICE`), magnet counts, and turn timers.
2. **Solo vs. AI & Daily Challenge:** Play against `EASY`, `MEDIUM`, or `HARD` deterministic AI bots (`botEvaluator.ts`) or complete rotating daily challenges and 7-day login streaks.
3. **Online Quick Match:** Global cross-country matchmaking queue pairing real Google-authenticated players with synced display names, profile avatars, MMR, and turn timers.
4. **Online Private Custom Rooms:** 6-character room codes and shareable `/join/CODE` invite links with host-configurable rope size, magnet count, turn timer, table surface, player cap (2–6), ready-up lobby, and quick emotes.

---

## 3. Monorepo Architecture & How It Works

The project is structured as a TypeScript npm workspaces monorepo:

* **`packages/physics` (`@mrg/physics`):**
  * Pure deterministic **Q16.16 fixed-point physics engine** (`fixedPoint.ts`, `vec2Fp.ts`, `trigLut.ts`, `prng.ts`) shared identically between browser and server/worker.
  * **3-Zone / Dipole Attraction (`dipoleForces.ts`):** Localized $1/d^3$ magnetic pull calibrated against surface static friction (`FELT`, `WOOD`, `ICE`) with anti-vacuum cluster damping (`0.55×` external pull, `1.8×` viscous damping) so distant stones aren't pulled unnaturally across the board.
  * **Verlet Rope & Union-Find Snapping (`verletRope.ts`, `unionFindSnap.ts`):** Closed-loop Verlet cord that flexes on magnet impact, paired with Union-Find cluster detection and hard-body resolution.
* **`packages/shared` (`@mrg/shared`):**
  * Shared TypeScript contracts (`PlayerSlot`, `RoomConfig`, `RoomSnapshotPayload`, `TurnSimulationPayload`, `WsEnvelope`, `PLAYER_COLORS`).
* **`packages/database` (`@mrg/database` & `@mrg/database/worker`):**
  * **`store.ts`:** Node-compatible `RedisStore`, `PostgresKvStore`, and `ResilientStore` (used by `apps/server` and local tests).
  * **`workerStore.ts`:** Edge-native **Cloudflare Workers** drivers using **`UpstashHttpRedisStore`** (`@upstash/redis/cloudflare`) and **`NeonPostgresKvStore`** (`@neondatabase/serverless`) wrapped in **`WorkerResilientStore`** — if Redis ever fails or times out (>2.5s), Neon Postgres SQL automatically handles reads, writes, locks, and matchmaking sorted sets for 30s without downtime.
* **`apps/cf-ws` (`@mrg/cf-ws` — Production Cloudflare Worker):**
  * **Hono REST API + Hibernatable WebSocket Durable Object (`RoomRelayDO`)** in a single `115.95 KiB` (gzipped) Worker bundle (`8 ms` startup time).
  * Serves `/health`, `/v1/auth/*` (Web Crypto HS256 JWT + Google ID token verification), `/v1/me`, `/v1/matchmaking/*`, `/v1/rooms/*`, `/v1/puzzles/daily`, `/ws/:roomId`, and anti-cloning honeypot/Shadow-Decoy + rate-limit guards (`routes/honeypot.ts`).
* **`apps/server` (`@mrg/server`):**
  * Legacy Fastify + Node server (`api/index.ts` for Vercel) retained for local Node development and Vitest API/WS test suites.
* **`apps/web` (`@mrg/web` — React + Vite + HTML5 2.5D Canvas + PWA):**
  * **Sky-Island UI (`HomeHubScreen.tsx`, `SkyIslandBackdrop.tsx`, `HeroRopePreview.tsx`, `GameIcons.tsx`, `BottomNavBar.tsx`):**
    * Painterly sunlit sky-island backdrops (`bg-landscape.webp` for desktop/tablet, `bg-portrait.webp` for mobile portrait) and cut-out mossy stone pedestal (`hero-pedestal.webp`) with green/cream braided rope.
    * Custom multi-layered SVG icons (`GameIcons.tsx`) replacing OS-dependent emojis so every button, badge, currency pill, and nav tab renders identically across Windows, Android, iOS, and macOS.
    * Full progression system (`progression.ts`): Lv. 1–100+ 10-tier Rank Ladder, deterministic 90-day rotating Daily Challenges/Tasks, 7-day login streak, Gold/Diamond economy, and standardized milestone badges.
  * **2.5D Tabletop Canvas & Juice (`ArenaCanvas.tsx`, `HematitePieceRenderer.ts`, `WoodTableRenderer.ts`, `BraidedRopeRenderer.ts`, `JuiceAnimator.ts`, `soundEngine.ts`):**
    * Angled top-down rendering, height-aware drop shadows, thumb-offset aiming on touch (`useInputModality.ts`), 1:1 cursor aiming on desktop, micro-tremor warnings, optimistic drop persistence, snap fly-back animations, Web Audio foley, and haptics.
  * **Opening Preloader & PWA (`OpeningIntro.tsx`, `manifest.webmanifest`, `sw.js`):**
    * Fullscreen `#000000` Pioneer-style SVG stroke-to-fill preloader (`/loader-logo.jpg`, 3s duration) and offline-capable Service Worker.

---

## 4. What We Changed & When (Project Timeline)

### Phase A — Core Engine, Physics, Auth & Initial Deployment (Dec 11 – Dec 13, 2026)
* Built deterministic `@mrg/physics` (Q16.16 fixed-point math, Verlet rope, Union-Find snap resolution, AI bot evaluator) and `@mrg/shared`.
* Built Fastify backend (`@mrg/server`) + Upstash Redis + Neon Postgres (`@mrg/database` with `ResilientStore` SQL fallback).
* Implemented Google OAuth sign-in, profile name setup, global matchmaking, private 6-char rooms, Pioneer-style opening intro, PWA manifest/icons/service worker, and anti-cloning honeypot endpoints.
* Deployed initial WebSocket relay (`RoomRelayDO`) to Cloudflare Workers (`magnetic-rope-ws`) and frontend/API to Vercel.

### Phase B — Sky-Island UI/UX Redesign & Progression System (Dec 14, 2026)
* Redesigned the entire app shell in the **Sky-Island Cream & Emerald** theme (`HomeHubScreen.tsx`, `BottomNavBar.tsx`, `TabScreens.tsx`, `PrivateLobbyScreen.tsx`, `styles.css`).
* Added Lv. 1–100+ Rank Ladder, 90-day deterministic Daily Challenges & Tasks, 7-day streak rewards, Notifications, and Sound/Haptics settings (`progression.ts`).

### Phase C — Private GitHub Repo, Full Cloudflare Migration & Studio Art Overhaul (Dec 14–15, 2026)
* **`f5f0b80` (Dec 14, 20:51 IST):** Created private GitHub repo `Magnetic-Rope-Game` (`ansuyaprasadthapliyal-art`), expanded `.gitignore` (excluding `node_modules/`, `.env*`, `dist/`, `.vercel/`, `.wrangler/`), and pushed initial codebase (118 files).
* **`2333b21` (Dec 14, 21:05 IST):**
  * Added `@mrg/database/worker` (`workerStore.ts`) using `@upstash/redis/cloudflare` + `@neondatabase/serverless` with automatic `WorkerResilientStore` SQL failover.
  * Ported all `/v1/*` routes (`auth`, `matchmaking`, `puzzles`, `rooms`, `honeypot`) into `apps/cf-ws` (`Hono` + Web Crypto JWT + `RoomRelayDO`).
  * Created Cloudflare Pages project `magnetic-rope-game.pages.dev` and uploaded Worker secrets (`GOOGLE_CLIENT_ID`, `JWT_SECRET`, `KV_REST_API_URL`, `KV_REST_API_TOKEN`, `DATABASE_URL`).
  * Verified `/health` returning `{"ok":true,"edge":"cloudflare-workers","hasRedis":true,"hasNeonSql":true}`.
* **`c4a296d` (Dec 14, 22:23 IST):** Fixed `/health` pre-warm fetch in `apps/web/src/App.tsx` to target the Cloudflare Worker instead of `.pages.dev/health` (eliminating a 404).
* **`5e4ef9b` (Dec 14, 22:35 IST):**
  * Generated painterly Sky-Island landscape (`bg-landscape.webp`) & portrait (`bg-portrait.webp`) backdrops and cut out the mossy stone pedestal (`hero-pedestal.webp`) with `sharp`.
  * Built `GameIcons.tsx` (custom 3D-style SVG icons replacing all Windows-incompatible emojis) and tuned `styles.css` for Desktop (`1280×800`) and Mobile (`390×844`) parity.
  * Verified live in browser on `https://magnetic-rope-game.pages.dev` with zero 404s, zero CORS errors, and zero missing-glyph boxes.

---

## 5. What More To Do (Next Roadmap)

1. **Connect Cloudflare Pages Auto-Deploy to GitHub (Optional):** Link `magnetic-rope-game` Pages project in the Cloudflare Dashboard to `ansuyaprasadthapliyal-art/Magnetic-Rope-Game` (`main` branch) so future pushes auto-build without running `wrangler pages deploy` manually.
2. **Retire Old Vercel Project:** Once you've completed a final 2-player live test on `https://magnetic-rope-game.pages.dev`, delete/disconnect the old Vercel deployment to eliminate Vercel bandwidth limits completely.
3. **2-Player Cross-Device & Real Mobile Testing:**
   * Verify **Continue with Google** end-to-end on `https://magnetic-rope-game.pages.dev` from both laptop and mobile.
   * Run a live 2-device **Online Quick Match** and **Private Room** match to measure `RoomRelayDO` WebSocket push latency and verify reconnect/rematch flows.
4. **Direct WebSocket Input-Only Broadcast (Performance Upgrade):** ~~Upgrade `RemoteMatchClient.ts` + `RoomRelayDO` to broadcast compact `~80-byte` placement inputs directly over WebSocket immediately on drop while persisting asynchronously to `/v1/rooms/.../place` for sub-80ms opponent animation start.~~ **DONE (Dec 15, 2026):** `INPUT_ACCEPTED` / `INPUT_REJECTED` frames + optimistic deterministic opponent replay with hash-based dedupe (see `memory.md`). Needs a live 2-device test after the next Cloudflare deploy.
5. **Android APK Packaging (Optional):** Build the Capacitor Android wrapper (`apps/web/capacitor.config.ts`) for Play Store / APK distribution.
