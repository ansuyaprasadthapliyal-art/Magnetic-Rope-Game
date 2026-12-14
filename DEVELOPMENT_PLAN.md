# Magnetic Rope Game — Phased Development Plan

This plan breaks the implementation of **Magnetic Rope Game** into 6 vertical, testable phases aligned with our **Vercel + Upstash Redis + Postgres + Capacitor** stack.

---

## Phase 1: Monorepo Setup & Deterministic Physics Core (`@mrg/physics`)
**Goal:** Build and unit-test the zero-dependency deterministic fixed-point physics engine.
- Initialize `pnpm` + `Turborepo` monorepo (`packages/physics`, `packages/shared`, `packages/database`, `apps/web`, `apps/server`).
- Implement Q32.16 fixed-point math (`fixedPoint.ts`, `vec2Fp.ts`, `trigLut.ts`, `prng.ts`).
- Implement `Magnet`, `Rope` (cyclic Verlet chain), and `SurfaceConfig` (Felt, Wood, Ice).
- Implement pairwise magnetic dipole forces, Coulomb + viscous friction, magnet–rope boundary collisions, and Union-Find snap/cluster detection.
- Implement `runTurnSimulation()` with settle detection & `MAX_SIM_TICKS` safety cap, plus `validatePlacement()` (point-in-rope + overlap check).
- **Exit Criteria:** Deterministic golden-hash unit tests pass (identical output across repeated runs and Node/browser).

## Phase 2: Shared Contracts (`@mrg/shared`) & Offline Pass-and-Play Client (`apps/web`)
**Goal:** Playable 2–6 player Offline Pass-and-Play game in the browser at 60fps.
- Define shared DTOs, `RoomConfig`, `WorldState`, and `TurnAction` types in `@mrg/shared`.
- Build React + PixiJS 60fps renderer (`RopeMesh`, `MagnetSprite`, 60Hz keyframe interpolator).
- Build `LocalMatchEngine` wrapping `@mrg/physics` for zero-internet Pass-and-Play.
- Implement match setup screen (player count, rope size: Small/Medium/Large/Figure-8, magnets per player, surface theme), turn HUD, snap animation, and instant rematch.
- **Exit Criteria:** Two or more players can play a complete offline match on one device with smooth rope deformation and snap resolution.

## Phase 3: Offline AI Bots, Tension Field Preview & UX Polish
**Goal:** Single-player vs. AI bots and tactile drag-and-aim feedback.
- Implement lookahead AI bot evaluator in `@mrg/physics/src/ai/botEvaluator.ts` (samples valid placements, simulates outcomes, picks optimal non-snap / high-tension move).
- Add real-time `evaluateFieldAt()` tension-field visual indicators and haptic warnings during drag-and-aim.
- Add sound effects (magnet hum, snap clack, victory) and slow-motion snap replay playback.
- **Exit Criteria:** Solo player can play against configurable AI bots with live tension warnings and snap replays.

## Phase 4: Database (`@mrg/database`), Auth & Matchmaking REST API
**Goal:** Persistent user profiles, ratings, custom room lookup, and matchmaking queues on Vercel + Neon/Supabase + Upstash Redis.
- Set up local Docker Compose (`postgres:16`, `redis:7-alpine`) for $0 local development.
- Implement SQL schema (`users`, `player_ratings`, `matches`, `match_players`, `match_replays`, `user_cosmetics`) and migrations.
- Implement REST endpoints on Vercel Functions: Guest/OAuth auth, `/v1/me`, `/v1/rooms` (6-char code creation/lookup), `/v1/matchmaking/enqueue|status`, `/v1/puzzles/daily`.
- **Exit Criteria:** API tests pass locally against Docker Postgres/Redis; matchmaking pairs two queued test users into a room token.

## Phase 5: Real-Time WebSocket Multiplayer (Vercel Fluid Compute + Redis Pub/Sub)
**Goal:** Full Online Random Matchmaking and Private Custom Rooms.
- Implement WebSocket handler on Vercel Fluid Compute (`ROOM_AUTH`, `LOBBY_UPDATE_CONFIG`, `LOBBY_READY`, `DRAG_PREVIEW`, `PLACE_MAGNET`, `SEND_EMOTE`, `REQUEST_REMATCH`).
- Implement Redis-backed room state (`room:state:{roomId}`), distributed turn lock, Redis Pub/Sub fan-out, turn timers, 45s disconnect grace period, and `ROOM_SNAPSHOT` reconnects.
- Connect `RemoteMatchClient` in `apps/web` to live WebSockets with interpolated playback.
- **Exit Criteria:** Two separate browser clients can matchmake or join via 6-char room code, see live drag previews, play a full online match, and recover from a mid-match disconnect.

## Phase 6: Capacitor Android Build, Verification & Production Deploy
**Goal:** Ship to Vercel (Web + Backend) and package `.aab` for Google Play Store.
- Configure Capacitor in `apps/web` with native haptics, splash screen, deep links (`https://mrg.app/join/:code`), and Play Store build config.
- Provision Neon/Supabase Postgres and Upstash Redis free tiers via Vercel Marketplace and configure environment variables.
- Run end-to-end verification (offline, online matchmaking, custom rooms, reconnects) and deploy to Vercel Production.
- **Exit Criteria:** Live Vercel URL + Android `.aab` build verified and ready for Play Store submission.
