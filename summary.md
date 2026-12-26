# Magnetic Rope Game — Complete Project Summary

**Last Updated:** December 16, 2026

Guest hub: practice only scores at the result. Room actions wait for valid input, hub dialogs support keyboard dismissal and Daily Tasks shows puzzle fetch failures in place.

---

Private room acceptance, December 25: Two isolated local browsers exercised sign in, invites, turns, touch cancellation, reconnect, turn expiry and rematch. The touch emulator checked vibration requests, not physical feedback. Real Google sign in, separate device networks and physical haptics still need an owner test. Nothing was deployed.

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

## 5. Deployment Status (December 16, 2026)
- Wrangler was authenticated with the Cloudflare account and the latest build was deployed successfully.
- **Worker version:** `a606384f-9c45-4b26-9041-ccb586e2c1de` (revised Quick Chat deploy; previous was `5b53ea46-397f-41ca-a747-1d210cac23a2`).
- **Pages production deployment:** `7426820a-1cf5-4eef-aeb0-c04bf72a545c` (latest and canonical after revised Quick Chat deploy; previous was `f19c96d1-9822-4943-b285-28a79ebde7f9`).
- **Health:** `https://magnetic-rope-ws.ansuyaprasadthapliyal.workers.dev/health` → `200`, `hasRedis: true`, `hasNeonSql: true`.
- **Frontend:** `https://magnetic-rope-game.pages.dev/` → `200 HTML`.
- **Now live:** Input-first WebSocket broadcast, optimistic opponent replay, authoritative READY intro, revised Quick Chat across online multiplayer, and all prior phases.
- **Session persistence:** `AGENTS.md` was added at the project root so new OpenCode sessions automatically read `memory.md` and `summary.md` and preserve handoff context.

---

## 6. Phase 15 QA Result + Emote Fix (December 16, 2026)
- **Scope:** Live 2-device/cross-device QA on deployed Cloudflare production (`pages.dev` + `workers.dev`) only, plus one user-approved LOW-severity bug fix, one approved Pages-only deployment, and one user-approved revised Quick Chat implementation that is now fully deployed.
- **Read-only production checks:** Health `200` with `hasRedis:true, hasNeonSql:true`; frontend `200`; major assets `200` (no 404s observed).
- **User-reported 2-device QA:** Google auth, Quick Match, Private Room, READY/STARTING intro, input-first animation, turn timers, reconnect, rematch, and mobile/desktop layout reported PASS. Detailed console/network evidence/timestamps were not provided.
- **Bug found (LOW, first fix incomplete):** Private Room lobby `QUICK CHAT` emote (`👋`) was not visible on the other device. A web-only receive/display fix was added and deployed, but user re-QA reported Quick Chat is still not working. Follow-up review found likely gaps: REST `/state` 204 fast-path can hide `lastEmote` when snapshot fields are unchanged, REST `/emote` has no proactive relay wake/broadcast, and the emote UI only exists in the Private Room lobby (not active matches).
- **Verification after fix:** `npm.cmd run typecheck` PASS; `npm.cmd test` PASS (physics 10/10, shared 9/9, server 2/2 test files); `npm.cmd run build` PASS.
- **Emote fix deployed:** User explicitly approved deployment. `npx.cmd wrangler pages deploy apps/web/dist --project-name magnetic-rope-game --branch main` succeeded; new production deployment `f19c96d1-9822-4943-b285-28a79ebde7f9`. Canonical Pages URL served new asset `/assets/index-B_sW0GqO.js`, major assets `200`, Worker health still `200` with `hasRedis:true, hasNeonSql:true`.
- **Revised Quick Chat implementation (deployed):** User approved the revised plan after re-QA still failed. REST `/state` now honors `sinceEmote` in Worker + legacy server; Worker REST `/emote` wakes the room DO for live relay broadcast; client dedupes by id, avoids stale replay, and syncs REST keys; shared Quick Chat UI is available in lobby, STARTING, PLAYING, and result screens for Quick Match and Private/Custom Rooms with stable IDs and inline SVG icons.
- **Verification after revised implementation:** `npm.cmd run typecheck` PASS; `npm.cmd test` PASS (physics 10/10, shared 9/9, server 3 tests including new emote-204 test); `npm.cmd run build` PASS (`/assets/index-DFqZSXrf.js`).
- **Revised Quick Chat deployment:** User explicitly approved full deployment. Worker deployed as `a606384f-9c45-4b26-9041-ccb586e2c1de`; Pages deployed as `7426820a-1cf5-4eef-aeb0-c04bf72a545c`. Post-deploy checks: Worker health `200` with `hasRedis:true, hasNeonSql:true`; canonical Pages URL serves `/assets/index-DFqZSXrf.js` after an initial stale edge cache; new assets `200`. Two-device re-QA is still pending.

---

## 7. What More To Do (Next Roadmap)

1. **Re-test deployed revised Quick Chat (Phase 15 follow-up, current next task):** Worker and Pages are live. User needs two-device/cross-device QA on production across Quick Match and Private Room lobby/STARTING/PLAYING/result screens. Do not start later phases until this is confirmed.
2. **Connect Cloudflare Pages Auto-Deploy to GitHub (Optional):** Link `magnetic-rope-game` Pages project in the Cloudflare Dashboard to `ansuyaprasadthapliyal-art/Magnetic-Rope-Game` (`main` branch) so future pushes auto-build without running `wrangler pages deploy` manually.
3. **Retire Old Vercel Project:** After final live confirmation, delete/disconnect the old Vercel deployment to eliminate Vercel bandwidth limits completely.
4. **Android APK Packaging (Optional):** Build the Capacitor Android wrapper (`apps/web/capacitor.config.ts`) for Play Store / APK distribution.

### Completed performance work
- **Direct WebSocket Input-Only Broadcast:** ~~`INPUT_ACCEPTED` / `INPUT_REJECTED` + optimistic deterministic opponent replay~~ **DONE (Dec 15 code, Dec 16 deployed live)**. REST remains authoritative; broadcast is advisory-only, with `finalStateHash` dedupe/correction.
- **Arena Fit & Responsive Reserve Layout (Dec 20, 2026, local only):** New `apps/web/src/renderer/arenaLayout.ts` is the single source of truth for the arena viewport (rope rest bounds + HUD safe insets + uniform scale) shared by rendering and pointer input. `ArenaCanvas.tsx` no longer uses the fixed `WORLD_EXTENT = 320` or the `rect.width < 700` proxy, and caps DPR at 2. `HematitePieceRenderer.ts` draws reserve towers/plaques in screen-space corners at fixed readable sizes for 2-6 players, so they are never clipped or inside the rope, and the snap fly-back target follows the layout. Verified visually at 800x582, 390x844 (2P/6P) and 844x390; `typecheck`, `test` and `build` pass. **Deployed to Pages on Dec 20, 2026** (`3098bfda.magnetic-rope-game.pages.dev`); canonical site serves the new bundle and Worker `/health` is 200. Hardening follow-up (Dec 20): touch-offset cap/clamp, `?arenaDebug=1` overlay, and 67 `@mrg/web` layout tests across 16 device sizes; deployed to Pages as `/assets/index-CA-De5DL.js` (`https://2928a564.magnetic-rope-game.pages.dev`).
- **Glitch fixes: Quick Chat, magnet overlap, per-player skins (Dec 20, 2026, local only):** Relay emotes now always carry ids, are persisted for REST pollers (30s TTL), and use a server-clock-safe stale filter; drag ghosts are cleared on place/turn change, optimistic drops are turn-gated, and per-magnet owners are preserved; `PlayerSlot.skinId` plus a per-seat skin resolver give every player a distinct magnet skin (board, drag, ghost and reserves). `typecheck`, `test` (web 79 tests) and `build` pass. **Deployed Dec 20, 2026:** Worker `7f20b1d6-06c8-4ccc-85b9-10611c00e291`; Pages `a4fa5011.magnetic-rope-game.pages.dev`; canonical site serves `index-Ou2qgmJ3.js`.
- **Game balance: smarter bots, stronger field, arena presets (Dec 20, 2026, local only):** EASY/MEDIUM/HARD now have real behavior profiles (EASY blunders, HARD scores how trapped the opponent is), candidate sampling uses the real rope polygon + tactical rings with a no-stall fallback, and bot rollouts stop early on a snap. Magnetic softening 220 -> 140 and influence radius 80 -> 96. New `matchPresets.ts` suggests arena/magnets per player count (4P = LARGE/8), the setup modal auto-applies it with a capacity line and a "How to win" hint, and reserve towers now show up to 12/18 stones instead of 6/10. `typecheck`, `test` (physics 14, web 90) and `build` pass. **Deployed Dec 20, 2026:** Worker `361d9d4c-3f69-411a-af82-4b5bea807ec5`; Pages `c89b72e0.magnetic-rope-game.pages.dev`; canonical site serves `index-BnmXmetv.js`.
- **Variant magnets mode (Dec 20, 2026, local only):** Each player gets one HEAVY_PULL, one REPULSOR and one MINI_LOW_PULL per match on top of unlimited STANDARD (`PlayerSlot.variantUses`, shared helpers). All four place paths (DO, Worker REST, legacy REST/WS) validate and consume uses; a new `VariantSelector` appears in offline and online matches, and placed special magnets render a dashed colored ring. `typecheck`, `test` (shared 14) and `build` pass. **Deployed Dec 20, 2026:** Worker `023ed58e-267a-48c5-9d11-2eb3d7da33e2`; Pages `931c39dd.magnetic-rope-game.pages.dev`; canonical site serves `index-BOYTT3lA.js`.
- **Bot Web Worker (Dec 20, 2026, local only):** HARD bot search now runs in `apps/web/src/workers/botWorker.ts` (separate 13.46 kB chunk) with a 4s watchdog fallback, so a crowded board cannot freeze the UI. Verified in a live 2P bot match. `typecheck`, `test` and `build` pass. **Not deployed yet.**
- **Online placement & lag fixes (Dec 22, 2026, local only):** A stale `/state` poll can no longer repaint an older turn over a placement (new `stateSync.ts` guard, 6 tests). The optimistic magnet no longer locks input (visual-only, cleared on the next tap, 1.2s expiry), `sendPlaceMagnet` uses a 500ms debounce instead of a hard lock, and the DO now acks the sender with `INPUT_ACCEPTED`/`INPUT_REJECTED` so the lock releases immediately. Rejections only retry over HTTP for transport-level reasons. The tabletop texture is now a cached CSS background instead of a per-frame full-screen blit. `typecheck`, `test` (web 96) and `build` pass (`index-B53D-dfa.js`). **Deployed Dec 22, 2026:** Worker `cd38240e-77dd-4e5e-b437-34c36d84e8f3`; Pages `99da28c5.magnetic-rope-game.pages.dev`; canonical site serves `index-BrFXXXzp.js`.
- **Perf batch 2 (Dec 22, 2026, local only):** Opponent prediction now runs in `physicsWorker.ts` (same worker as bots) via the tested `predictSimulation.ts`, and `ArenaCanvas` caches its size with `ResizeObserver`. `typecheck`, `test` (web 98) and `build` pass (`index-BrFXXXzp.js`). **Deployed Dec 22, 2026 with the Batch 1 release.**
- **Perf Tier 2 (Dec 22, 2026, local only):** Dirty-frame rendering skips canvas paints when nothing moves (measured 0 clears/sec idle vs 61/sec aiming), reserve plaques are cached sprites, and coarse-pointer devices use a cheaper rope draw. `typecheck`, `test` (web 98) and `build` pass (`index-Da4Uzkuy.js`). **Deployed Dec 22, 2026 to Pages (`a4642a74.magnetic-rope-game.pages.dev`).**
- **Perf Tier 3 (Dec 22, 2026, local only):** The online turn countdown now lives inside `ActiveMatchHUD` so App stops re-rendering the whole match every second, and the non-match screens (`TabScreens`, `RankLadderScreen`) are lazy-loaded chunks. Main bundle 437.6 -> 401.8 kB (gzip 130.6 -> 123.1 kB). `typecheck`, `test` (web 98) and `build` pass (`index-D29hf0aB.js`). **Deployed Dec 22, 2026 to Pages (`8c057ec1.magnetic-rope-game.pages.dev`).**
- **Perf Tier 4 (Dec 22, 2026, local only):** REST polling is now adaptive (`pollSchedule.ts`): 450ms on the opponent's turn, 1200ms on mine, 600ms in STARTING, 5s when hidden, with failure backoff. Delta payloads were assessed and deferred (the 204 fast-path already avoids unchanged-state traffic). `typecheck`, `test` (web 102) and `build` pass (`index-DRsWYvBR.js`). **Deployed Dec 22, 2026 to Pages (`acf34ea6.magnetic-rope-game.pages.dev`).**
- **Perf Tier 5 (Dec 22, 2026, local only):** SW bumped to v7 and no longer caches rank media/videos (~46 MB) in the runtime cache (80-entry cap added); `/sw.js` gets no-cache and the manifest 1h; canonical/OG/JSON-LD URLs corrected from the legacy Vercel domain to `magnetic-rope-game.pages.dev`; preconnect added for the Worker origin. `typecheck`, `test` (web 102) and `build` pass. **Deployed Dec 22, 2026 to Pages (`187b5f8d.magnetic-rope-game.pages.dev`).**
