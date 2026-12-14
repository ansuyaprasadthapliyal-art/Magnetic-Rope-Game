# Magnetic Rope Game — Complete Project Summary

**Live Website:** https://magnetic-rope-game.vercel.app

---

## 1. What We Built
**Magnetic Rope Game** is a cross-platform, tactile 2.5D tabletop strategy game inspired by physical magnetic rope games (Kluster). Players take turns placing glossy hematite magnets inside a flexible braided rope boundary. If magnets attract and snap together during or after your turn, you collect all snapped stones back into your reserve. The first player to empty their magnet reserve wins.

### Supported Game Modes
1. **Offline Pass & Play (2–6 Players):** Local zero-internet play on a single device with configurable rope sizes (`SMALL`, `MEDIUM`, `LARGE`, `FIGURE8`), table surfaces (`WOOD`, `FELT`, `ICE`), and magnet counts.
2. **Solo vs. AI & Daily Puzzle:** Challenge `EASY`, `MEDIUM`, or `HARD` AI bots using deterministic lookahead search, or solve daily pre-arranged board puzzles.
3. **Online Quick Match:** Global cross-country matchmaking queue pairing real human players with synced profile names, photos, MMR, and 25-second turn timers.
4. **Online Private Custom Rooms:** 6-character room codes and shareable `/join/CODE` invite links with host-configurable rope size, magnet count, turn timer, table surface, player cap (2–6), ready-up lobby, and quick emotes.

---

## 2. Monorepo Architecture
The codebase is organized as an npm workspaces TypeScript monorepo:
- **`packages/physics` (`@mrg/physics`)**: Deterministic Q16.16 fixed-point physics engine shared identically between the browser (offline mode) and the server (authoritative online mode).
- **`packages/shared` (`@mrg/shared`)**: Shared TypeScript contracts (`PlayerSlot`, `RoomConfig`, `RoomSnapshotPayload`, `TurnSimulationPayload`, `WsEnvelope`, color tokens).
- **`packages/database` (`@mrg/database`)**: Storage layer with `RedisStore`, `PostgresKvStore`, `InMemoryStore`, and a `ResilientStore` circuit-breaker.
- **`apps/server` (`@mrg/server`)**: Fastify control-plane & real-time room server, also exposed to Vercel Serverless via root `api/index.ts`.
- **`apps/web` (`@mrg/web`)**: React + Vite + HTML5 2.5D Canvas frontend packaged as an installable Progressive Web App (PWA) and ready for Capacitor Android builds.

---

## 3. How Each Part Works

### A. Deterministic Q16.16 Fixed-Point Physics (`@mrg/physics`)
- **Cross-Device Determinism:** All coordinates, velocities, forces, and trig/square-root math use Q16.16 fixed-point integers (`fixedPoint.ts`, `vec2Fp.ts`) with 53-bit fast paths and `BigInt` fallbacks so simulations produce bit-identical outcomes across devices.
- **Steep Dipole Attraction ($1/d^3$):** `dipoleForces.ts` models localized magnetic attraction (`maxInfluenceRadiusFp: 76px`, `magneticConstantFp: 12400000`) calibrated against each surface's static friction (`FELT`, `WOOD`, `ICE`) so safely spaced stones stay anchored while close placements snap decisively.
- **Anti-Vacuum Cluster Damping:** Already-snapped clusters receive `0.55×` attenuated external pull and `1.8×` viscous damping so a 2-stone snap doesn't pull distant pieces from across the arena.
- **Flexible Rope & Snap Resolution:** `verletRope.ts` simulates a closed-loop Verlet cord that flexes on magnet impact, while `unionFindSnap.ts` groups connected stones with Union-Find and resolves hard-body separation.

### B. 2.5D Tabletop Rendering, Audio & Game-Feel (`apps/web`)
- **Canvas Renderer (`ArenaCanvas.tsx`, `HematitePieceRenderer.ts`, `JuiceAnimator.ts`):**
  - Renders angled top-down (`0.88` Y-scale) oak, felt, and ice tables with directional sunlight shadows.
  - Draws 2.5D sculpted hematite stones (triangle, star, heart, pebble) with height-aware soft shadows, proximity micro-tremors while aiming, optimistic drop persistence (`pendingDropRef`), and fly-back snap collection animations to the active player's reserve stack.
  - `soundEngine.ts` synthesizes Web Audio foley (wood taps, magnetic clacks, chain-snap clatter) and triggers device haptics.

### C. Opening Preloader & Installable PWA
- **Pioneer-Style Opening Intro (`OpeningIntro.tsx`):** Fullscreen `#000000` preloader featuring the white/silver knot emblem (`/loader-logo.jpg`) and a 3-layer SVG stroke-to-fill animation (`svg.out`, `svg.animated` driven by `getTotalLength()` + `strokeDasharray`/`strokeDashoffset`, and `svg.fill`) with a 3-second progression and scale-out transition.
- **Zero-Flash Reloads (`index.html`):** Inline `#000000` root styling and preloaded assets eliminate white or fallback-text flashes on reload.
- **Installable PWA (`manifest.webmanifest`, `sw.js`, `public/icons/`):**
  - Custom black-on-white app icon (`logo.png`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `apple-touch-icon.png`).
  - Custom transparent bottom navigation bar icons (`Play`, `Custom Rooms`, `Daily Puzzle`, `Theme Selection`, `Profile`).
  - Service Worker (`sw.js`) caches the app shell for 100% offline Pass & Play / Solo AI while bypassing live `/v1/*`, `/ws`, and auth routes.

### D. Authentication, Resilient Storage & Multiplayer Sync
- **Google Sign-In & Profile Onboarding (`auth.ts`, `AuthGateModal.tsx`):** Users continue with Google (or choose Skip for Offline-only play), pick a custom display name, and sync their Google profile picture (`avatarUrl`) and stats to **Neon Postgres** and **Upstash Redis**.
- **Dual Transport Multiplayer (`RemoteMatchClient.ts`, `rooms.ts`, `matchmaking.ts`):**
  - Uses WebSockets locally (`ws://localhost`) and **HTTPS polling (`650ms`) + REST endpoints** (`/v1/rooms/id/:roomId/state`, `/ready`, `/config`, `/start`, `/place`, `/drag`, `/emote`, `/rematch`, `/leave`) on Vercel Serverless.
  - Hardened with `no-store` cache headers, `9s` request timeouts, 3-attempt exponential retries on actions, `STALE_TURN` auto-resync, `online`/`visibilitychange` wakeups, and `sessionStorage` auto-reconnect on reload.
- **Automatic Redis-to-Postgres Failover (`ResilientStore` & `PostgresKvStore`):**
  - **Upstash Redis** serves as the fast primary store for rooms, locks, and global matchmaking queues.
  - If Redis ever times out or fails, `ResilientStore` automatically fails over for 30 seconds to **`PostgresKvStore`** (backed by `mrg_kv_store` and `mrg_kv_zset` tables in Neon Postgres) with zero extra hosting cost.

### E. Performance & Deployment (`vercel.json`, `vite.config.ts`)
- Vite bundle splitting separates `react-vendor` and `physics-core` for faster parallel loading.
- Startup `/health` pre-warming wakes serverless connections during the 3-second intro.
- Immutable CDN caching headers on `/assets/*` and `no-cache` on `/sw.js` keep repeat loads fast and updates immediate.
