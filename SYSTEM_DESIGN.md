# Magnetic Rope Game — System Design Document (SDD)

**Version:** 1.0.0  
**Status:** Implementation-Ready Architecture  
**Scope:** Cross-Platform Client, Deterministic Shared Physics Core, Real-Time Multiplayer Backend, Data Layer, & Expansion Roadmap

---

## Executive Summary & Architectural Philosophy

**Magnetic Rope Game** is a turn-based, physics-driven casual strategy game where players place magnets inside a flexible closed rope boundary. If magnets attract and snap together during or after a placement, the active player collects all clustered magnets. The first player to empty their magnet pool wins.

The central engineering challenge is **physics parity and determinism across heterogeneous devices and network conditions**:
1. **Single Shared Physics Core (`@mrg/physics`)**: A zero-dependency, deterministic headless simulation module runs **locally** on the client for Offline Pass-and-Play (and AI bot lookahead / tension-field previews) and **authoritatively** on the game server for Online modes.
2. **Server-Authoritative Online Simulation**: Online clients never decide physics outcomes. Clients send placement intent; the server validates, runs the deterministic simulation to equilibrium, and streams compact physics keyframes to all connected players for smooth 60fps interpolated playback.
3. **Stateless Control Plane + Stateful Room Plane**: Authentication, profiles, matchmaking tickets, and room discovery scale horizontally as stateless REST services, while active matches run on sticky/sharded stateful WebSocket room servers coordinated via Redis.

---

## 1. Game Loop & Core Physics Architecture

### 1.1 Solving Cross-Device Floating-Point Determinism

Standard IEEE-754 floating-point arithmetic is **not** bit-for-bit deterministic across CPU architectures (x86_64 vs. ARM64), compilers, or JavaScript engines due to:
- Differences in transcendental functions (`sin`, `cos`, `sqrt`, `atan2`).
- Fused Multiply-Add (FMA) instruction availability.
- Non-associativity of floating-point addition when entity iteration order varies.

**Solution: Fixed-Point Arithmetic (`Q32.16` / `Int32`/`BigInt`) + Canonical Ordering**

We implement `@mrg/physics` using **deterministic fixed-point math** (16 fractional bits, `SCALE = 65536`, stored in `Int32` for coordinates/velocities and `BigInt` for intermediate products/square-roots) combined with strict simulation invariants:

1. **Fixed Timestep (`dt`)**: Simulation advances in discrete ticks at `60 Hz` (`dt = 1 / 60 s`, represented in fixed-point as `1092`). Rendering is decoupled and interpolates between tick `N` and tick `N+1`.
2. **Deterministic Math Primitives**:
   - `fpMul(a, b)`: `(BigInt(a) * BigInt(b)) >> 16n`
   - `fpDiv(a, b)`: `(BigInt(a) << 16n) / BigInt(b)`
   - `fpSqrt(x)`: Integer Newton-Raphson / binary digit-by-digit square root (zero platform variance).
   - `fpSin` / `fpCos`: Precomputed 4096-entry lookup table with linear interpolation in fixed-point.
3. **Canonical Iteration Order**: Magnets and rope vertices are stored in arrays sorted by ascending `entityId` (`uint16`). Pairwise force accumulation loops `i` from `0..n-1` and `j` from `i+1..n-1` deterministically.
4. **Deterministic PRNG**: Any tie-breaker or AI noise uses Mulberry32 seeded by `matchSeed` + `turnNumber`.

**Trade-off Justification:**
- *Why Fixed-Point TS/WASM over Native C++ (Box2D/Chipmunk)?* Standard Box2D uses IEEE-754 floats and is non-deterministic across ARM/x86. Writing a purpose-built ~1,200-line fixed-point 2D magnetic + verlet-rope engine in TypeScript (or Rust compiled to WASM + native) eliminates C++ FFI overhead, guarantees 100% bit-identical results between browser, iOS, Android, and Node.js servers, and is tailored specifically to magnetic dipole physics rather than general rigid-body stacking.

---

### 1.2 Physics Models

#### A. Magnetic Dipole Attraction & Repulsion
Each magnet $i$ has position $\mathbf{p}_i$, velocity $\mathbf{v}_i$, mass $m_i$, radius $r_i$, dipole strength $\mu_i$, and polarity $s_i \in \{+1, -1\}$ (default $+1$ for standard attractive mode, or mixed for Repulsor variants).

For a pair of magnets $(i, j)$ with displacement $\mathbf{d} = \mathbf{p}_j - \mathbf{p}_i$ and distance $d = \|\mathbf{d}\|$:
- **Clamped Distance**: $d_{\text{eff}} = \max(d, r_i + r_j)$ to prevent singularity ($1/d^3 \to \infty$) on overlap.
- **Force Magnitude** (2D dipole approximation, inverse-cube / inverse-square falloff tuned for tabletop feel):
  $$F_{ij} = \frac{k_{\text{mag}} \cdot \mu_i \cdot \mu_j \cdot (-s_i \cdot s_j)}{d_{\text{eff}}^3 + \epsilon_{\text{soft}}}$$
  *(Note: Same-sign attraction in standard mode uses an attraction factor where opposite poles attract; in standard Magnetic Rope Game, magnets are oriented vertically so all placed magnets attract each other's opposite pole when flipped, or we model standard tabletop attraction where `polaritySign = +1` attracts `+1` unless explicitly a `REPULSOR` variant.)*
- **Cutoff Radius**: Forces below $F_{\min}$ beyond `MAX_INFLUENCE_RADIUS` are zeroed for $O(N^2)$ performance (with $N \le 32$, $N^2 \le 1024$ pairs/tick, taking $< 0.05\text{ ms}$ per tick).

#### B. Surface Friction & Momentum Damping
Tabletop felt/wood/ice is modeled via **Coulomb kinetic friction** + **viscous linear damping**:
- Viscous damping per tick: $\mathbf{v}_i \leftarrow \mathbf{v}_i \cdot (1 - \gamma_{\text{surface}} \cdot \Delta t)$
- Coulomb static/kinetic threshold: If $\|\mathbf{v}_i\| < v_{\text{stop\_friction}}$ and net external force $\|\mathbf{F}_i\| < \mu_s \cdot m_i \cdot g$, velocity snaps to $\mathbf{0}$ (prevents infinite micro-creeping).

#### C. Flexible Rope Boundary Deformation
The closed rope is modeled as a **cyclic Verlet-integrated chain** of $M$ nodes ($M = 48$ to $96$ depending on arena size) with:
- **Segment Distance Constraints**: Adjacent nodes $(k, k+1 \bmod M)$ maintain rest length $L_0$ via 4–6 Gauss-Seidel relaxation iterations per tick.
- **Bending / Area Preservation Stiffness**: Soft radial spring pulling nodes gently toward their rest shape (circle, oval, or figure-8) so the rope behaves like a taut nylon/braided cord on a table rather than collapsing into a rag.
- **Magnet–Rope Collision**: Each magnet is tested against every rope segment $(k, k+1)$. If distance $< r_{\text{magnet}} + r_{\text{rope}}$, an impulse pushes the magnet inward and transfers proportional momentum to the two rope nodes (causing visible, realistic rope bulging when magnets press against the boundary).

#### D. Snap / Cluster Detection & Chain-Reaction Resolution
- **Snap Condition**: Two magnets $(i, j)$ snap together when:
  $$\|\mathbf{p}_i - \mathbf{p}_j\| \le (r_i + r_j) + \delta_{\text{snap}}$$
  *(where $\delta_{\text{snap}}$ is a small magnetic capture tolerance, e.g., $2\text{ px}$ in world units).*
- **Union-Find (Disjoint Set) Clustering**: Every tick after position integration, we run Union-Find over all active magnets satisfying the snap condition.
- **Chain-Reaction Behavior**: When two magnets snap, they **do not immediately vanish** mid-simulation. Instead, they lock into a rigid/merged cluster (or high-attraction clump) that continues sliding and pulling nearby magnets until the **entire board reaches equilibrium** (or max settle timeout). Once settled, all magnets belonging to any cluster of size $\ge 2$ are collected by the active player!
  - *Why?* This enables dramatic chain reactions (A snaps to B, momentum carries AB into C, active player picks up all 3) and powers slow-motion snap replays.

---

### 1.3 Physics Simulation Loop & Settle-Detection Algorithm

```typescript
// Deterministic Fixed-Point Physics Step & Settle Loop (Pseudocode)
const FIXED_DT_FP = 1092;           // 1/60s in Q16.16
const MAX_SIM_TICKS = 600;          // 10.0 seconds hard cap
const SETTLE_VEL_SQ_FP = 4;         // (v < ~0.03 px/tick)^2
const SETTLE_FORCE_SQ_FP = 16;      // Net force below static friction threshold
const REQUIRED_QUIET_TICKS = 15;    // 0.25s continuous stillness

interface SimResult {
  settledReason: 'EQUILIBRIUM' | 'TIMEOUT_FORCED';
  totalTicks: number;
  keyframes: PhysicsKeyframe[];     // Sampled every N ticks or on snap events
  snappedClusters: number[][];      // Groups of magnetIds with length >= 2
  finalState: WorldState;
}

function runTurnSimulation(world: WorldState): SimResult {
  let quietTicks = 0;
  let totalTicks = 0;
  const keyframes: PhysicsKeyframe[] = [];

  while (totalTicks < MAX_SIM_TICKS) {
    totalTicks++;

    // 1. Compute pairwise magnetic forces (canonical ID order)
    zeroForces(world.magnets);
    for (let i = 0; i < world.magnets.length; i++) {
      for (let j = i + 1; j < world.magnets.length; j++) {
        accumulateDipoleForce(world.magnets[i], world.magnets[j]);
      }
    }

    // 2. Integrate magnet velocities & positions + apply surface friction
    let allQuiet = true;
    for (const m of world.magnets) {
      applyCoulombAndViscousFriction(m, world.surfaceConfig, FIXED_DT_FP);
      integrateSemiImplicitEuler(m, FIXED_DT_FP);

      const vSq = fpVecLenSq(m.vx, m.vy);
      const fSq = fpVecLenSq(m.fx, m.fy);
      if (vSq > SETTLE_VEL_SQ_FP || fSq > SETTLE_FORCE_SQ_FP) {
        allQuiet = false;
      }
    }

    // 3. Solve rope Verlet integration & Magnet-Rope boundary collisions
    stepRopeVerlet(world.rope, FIXED_DT_FP);
    for (let iter = 0; iter < 5; iter++) {
      solveRopeDistanceConstraints(world.rope);
      solveMagnetRopeCollisions(world.magnets, world.rope);
    }

    // 4. Detect new snaps via Union-Find & merge/bind colliding magnets
    const newSnaps = detectAndBindSnaps(world.magnets, world.snapThresholdFp);
    if (newSnaps.length > 0) {
      allQuiet = false; // Reset quiet counter on any snap impulse
      keyframes.push(captureKeyframe(world, totalTicks, { snapEvents: newSnaps }));
    } else if (totalTicks % 2 === 0) {
      // 30Hz keyframe sampling for smooth 60Hz client interpolation
      keyframes.push(captureKeyframe(world, totalTicks));
    }

    // 5. Check equilibrium
    if (allQuiet && isRopeQuiet(world.rope)) {
      quietTicks++;
      if (quietTicks >= REQUIRED_QUIET_TICKS) {
        break;
      }
    } else {
      quietTicks = 0;
    }
  }

  // 6. Timeout safety: force zero velocities if oscillating indefinitely
  const settledReason = totalTicks >= MAX_SIM_TICKS ? 'TIMEOUT_FORCED' : 'EQUILIBRIUM';
  if (settledReason === 'TIMEOUT_FORCED') {
    zeroAllVelocities(world);
  }

  // 7. Resolve final clusters of size >= 2
  const clusters = findConnectedClusters(world.magnets);
  const snappedClusters = clusters.filter(c => c.length >= 2);

  return {
    settledReason,
    totalTicks,
    keyframes,
    snappedClusters,
    finalState: world,
  };
}
```

### 1.4 Client Offline vs. Online Execution Parity
- **Offline Pass-and-Play**: Client instantiates `LocalMatchEngine` which embeds `@mrg/physics` directly. Zero network calls.
- **Online Multiplayer**: Game Server instantiates `AuthoritativeRoomEngine` which embeds the exact same `@mrg/physics` package. Clients run `@mrg/physics` **only** for read-only drag-preview tension-field visualization (optional haptic/visual warning) and interpolate the server's `PhysicsKeyframe[]` stream at 60fps.

---

## 2. High-Level System Architecture

### 2.1 System Architecture Diagram

```mermaid
flowchart TB
    subgraph Clients["Cross-Platform Clients (Web / iOS / Android)"]
        C_UI["Renderer & Input (60fps Interpolated)"]
        C_PHY["Shared @mrg/physics (Offline Mode & Tension Preview)"]
    end

    subgraph Edge["Edge & Ingress"]
        LB["API Gateway / Load Balancer (TLS, Rate Limit, Geo-Routing)"]
    end

    subgraph ControlPlane["Stateless Control Plane (Horizontally Scalable)"]
        API["Auth, Profile, Friends & Custom Room REST API"]
        MM["Matchmaking Worker Service (MMR/ELO Pairing)"]
    end

    subgraph GamePlane["Stateful Real-Time Plane (Sticky / Sharded by Region)"]
        WS1["Game Room Server Pod 1 (WebSockets + @mrg/physics)"]
        WS2["Game Room Server Pod N (WebSockets + @mrg/physics)"]
    end

    subgraph DataLayer["Data & Messaging Layer"]
        REDIS[("Redis Cluster (Queues, Room State, Pub/Sub, Locks)")]
        PG[("PostgreSQL (Users, Ratings, Matches, Replays, Cosmetics)")]
    end

    C_UI <-->|"HTTPS REST"| LB
    C_UI <-->|"WSS (Sticky Session / Room Token)"| LB
    C_UI --- C_PHY

    LB --> API
    LB -->|"Route by roomServerId"| WS1
    LB -->|"Route by roomServerId"| WS2

    API <--> PG
    API <--> REDIS
    MM <--> REDIS
    MM -->|"Assign Room"| WS1
    MM -->|"Assign Room"| WS2

    WS1 <--> REDIS
    WS2 <--> REDIS
    WS1 -->|"Async Persist Match & Replay"| PG
    WS2 -->|"Async Persist Match & Replay"| PG
```

### 2.2 Component Responsibilities & Scaling Strategy
- **API Gateway / Load Balancer**: Terminates TLS, enforces per-IP/user rate limits, and routes WebSocket upgrades (`wss://game.mrg.io/ws?roomId=...&token=...`) to the exact Game Room Server pod hosting `roomId` using a signed JWT or consistent routing header (`X-Room-Host`).
- **Stateless REST API**: Handles OAuth/Guest auth, player profiles, MMR/leaderboard reads, custom room creation (allocates a room on the least-loaded Game Server via Redis registry), and replay downloads. Scales via standard Kubernetes HPA on CPU/RPS.
- **Matchmaking Service**: Background worker polling Redis sorted sets (`mm:queue:{region}:{ropeSize}`). Runs a tick every `1s` to pair players by expanding MMR windows, reserves a room on a healthy Game Server pod, and publishes `MATCH_FOUND` over Redis Pub/Sub (or SSE/WebSocket notification).
- **Stateful Game Room Servers**: Each pod holds 500–2,000 active rooms in memory (lightweight JS objects + `@mrg/physics`). Pods register heartbeats and current room load in Redis (`server:nodes:{podId}`) every `5s`. Graceful shutdown drains active matches before terminating.
- **Redis**: Holds ephemeral state—matchmaking queues, 6-char room code index, active room metadata, reconnect tokens, and Pub/Sub for cross-pod notifications.
- **PostgreSQL**: Source of truth for user accounts, ELO ratings, match history, deterministic replay logs, cosmetics, and daily puzzles.

---

## 3. Game Modes & State Machines

### 3.1 Offline Pass-and-Play (plus Optional AI Bots)

- **State Flow**: `SETUP_CONFIG` $\to$ `LOCAL_TURN_IDLE` $\to$ `LOCAL_DRAG_AIM` $\to$ `LOCAL_SIMULATING` $\to$ `LOCAL_TURN_RESOLVE` $\to$ (`LOCAL_TURN_IDLE` | `LOCAL_MATCH_OVER`).
- **Features**:
  - 2–6 players on one device (human or AI bot slots).
  - Zero network dependency; all state in local memory + `localStorage`/SQLite for instant rematch or resume-on-app-background.
  - **AI Bot Heuristic**: Samples $K$ candidate points inside the rope boundary (e.g., 24–40 points using Voronoi/grid sampling), runs headless `@mrg/physics` `runTurnSimulation` on a cloned `WorldState` for each candidate, and scores outcomes (preferring 0 snapped magnets + maximizing magnetic tension/trap difficulty for the next player).

### 3.2 Online Random Matchmaking (Quick Match & Ranked)

- **Pools**: Segmented by `region` (`us-east`, `eu-west`, `ap-south`, etc.), `mode` (`QUICK_MATCH` | `RANKED`), and `ropeSize` (`SMALL` | `MEDIUM` | `LARGE`).
- **MMR/ELO Pairing**:
  - Initial search window: $\pm 75\text{ MMR}$.
  - Expands by $+50\text{ MMR}$ every `5s` up to $\pm 400\text{ MMR}$.
  - **Queue Timeout (`45s`)**: Prompts user to expand region/rope-size or offers an optional AI practice match (in Quick Match only; Ranked never matches bots).
- **Turn Timer**: Strict `25s` per turn (`3s` grace buffer for network RTT).

### 3.3 Online Private Custom Rooms

- **Room Codes & Deep Links**:
  - 6-character unambiguous alphanumeric code (e.g., `K7M9P2`, excluding `0/O`, `1/I/L`).
  - Shareable deep link: `https://mrg.app/join/K7M9P2` (universal link / app link).
- **Host Controls**:
  - `ropeSize`: Small / Medium / Large / Figure-8 / Shrinking.
  - `magnetsPerPlayer`: 4–20.
  - `turnTimerSec`: 15s / 25s / 45s / Unlimited.
  - `surfaceFriction`: Felt / Wood / Ice.
  - `playerCap`: 2–6.
  - `allowSpectators`: boolean.
- **Lobby Lifecycle**: `LOBBY_WAITING` (ready-up toggle, host can kick/transfer host) $\to$ `STARTING_COUNTDOWN (3s)` $\to$ `IN_MATCH` $\to$ `POST_MATCH_SUMMARY` (instant `REMATCH_VOTE` resets lobby with same rules).
- **Spectators**: Receive all `PHYSICS_FRAMES`, `SNAP_RESOLVED`, and `CHAT_EMOTE` broadcasts, but cannot emit turn actions.

### 3.4 Match & Turn Sequence Diagram

```mermaid
sequenceDiagram
    autonumber
    actor P1 as Player 1 (Active)
    participant GS as Game Room Server (@mrg/physics)
    actor P2 as Player 2 / Spectators

    Note over GS: Turn starts: turnNumber = 1, activePlayer = P1
    GS-->>P1: TURN_START {turn: 1, activeId: P1, deadlineMs}
    GS-->>P2: TURN_START {turn: 1, activeId: P1, deadlineMs}

    loop Live Dragging (Throttled 15-20Hz)
        P1->>GS: DRAG_PREVIEW {x, y, magnetVariant}
        GS-->>P2: OPPONENT_DRAG_PREVIEW {x, y, isValid}
    end

    P1->>GS: PLACE_MAGNET {turn: 1, x, y, clientSeq}
    GS->>GS: Validate turn, boundary SDF, overlap, rate limit
    alt Invalid Placement
        GS-->>P1: ACTION_REJECTED {reason: "OUT_OF_BOUNDS"}
    else Valid Placement
        GS->>GS: Run deterministic @mrg/physics to equilibrium
        GS-->>P1: TURN_SIMULATION {keyframes[], snappedClusters[], nextState}
        GS-->>P2: TURN_SIMULATION {keyframes[], snappedClusters[], nextState}
        Note over P1,P2: Clients play back 60fps interpolated frames
        alt Win Condition Met (P1 remaining == 0)
            GS-->>P1: MATCH_OVER {winnerId: P1, ratingsDelta, replayId}
            GS-->>P2: MATCH_OVER {winnerId: P1, ratingsDelta, replayId}
        else Continue Match
            GS->>GS: Advance turn to P2
            GS-->>P1: TURN_START {turn: 2, activeId: P2, deadlineMs}
            GS-->>P2: TURN_START {turn: 2, activeId: P2, deadlineMs}
        end
    end
```

---

## 4. Real-Time Communication Protocol

### 4.1 REST API Contract (Control Plane)

| Method | Endpoint | Purpose | Auth |
| :--- | :--- | :--- | :--- |
| `POST` | `/v1/auth/guest` | Issue guest JWT + refresh token | Public |
| `POST` | `/v1/auth/oauth` | Exchange Apple/Google/Discord token for JWT | Public |
| `GET` | `/v1/me` | Fetch profile, MMR, cosmetics, active room (if any) | Bearer JWT |
| `POST` | `/v1/matchmaking/enqueue` | Join public queue `{region, mode, ropeSize}` | Bearer JWT |
| `DELETE` | `/v1/matchmaking/enqueue` | Leave public queue | Bearer JWT |
| `GET` | `/v1/matchmaking/status` | Poll ticket status / assigned `wsUrl` + `roomToken` | Bearer JWT |
| `POST` | `/v1/rooms` | Create private custom room with initial rules | Bearer JWT |
| `GET` | `/v1/rooms/:code` | Resolve 6-char code to `roomId`, `wsUrl`, and metadata | Bearer JWT |
| `GET` | `/v1/matches/:matchId/replay` | Fetch deterministic replay JSON (seed + input log) | Bearer JWT |
| `GET` | `/v1/puzzles/daily` | Fetch today's Solo Daily Puzzle seed & board | Bearer JWT |

### 4.2 WebSocket Event Payloads (Real-Time Plane)

All WebSocket messages use a standard envelope:
```typescript
interface WsEnvelope<T = unknown> {
  type: string;
  ts: number;       // Server or client epoch ms
  seq?: number;     // Monotonic sequence number for idempotency
  payload: T;
}
```

#### Client $\to$ Server Events
- **`ROOM_AUTH`**: `{ roomToken: string, reconnectToken?: string }`
- **`LOBBY_UPDATE_CONFIG`** *(Host only)*: `{ ropeSize: 'SMALL'|'MEDIUM'|'LARGE'|'FIGURE8', magnetsPerPlayer: number, turnTimerSec: number, surface: 'FELT'|'WOOD'|'ICE', playerCap: number, allowSpectators: boolean }`
- **`LOBBY_READY`**: `{ ready: boolean }`
- **`LOBBY_START_MATCH`** *(Host only)*: `{}`
- **`DRAG_PREVIEW`** *(Throttled max 20Hz)*: `{ turn: number, xFp: number, yFp: number, active: boolean }`
- **`PLACE_MAGNET`**: `{ turn: number, xFp: number, yFp: number, variantId: string }`
- **`SEND_EMOTE`**: `{ emoteId: string }`
- **`REQUEST_REMATCH`**: `{}`

#### Server $\to$ Client Events
- **`ROOM_SNAPSHOT`** *(Sent on join & reconnect)*:
  ```typescript
  {
    roomId: string;
    roomCode?: string;
    phase: 'LOBBY' | 'PLAYING' | 'FINISHED';
    config: RoomConfig;
    players: Array<{ id: string; name: string; mmr: number; remainingMagnets: number; connected: boolean; ready: boolean; isHost: boolean }>;
    spectatorCount: number;
    currentTurn: number;
    activePlayerId: string | null;
    turnDeadlineMs: number | null;
    worldState: WorldState; // Exact fixed-point positions of all placed magnets & rope vertices
  }
  ```
- **`OPPONENT_DRAG_PREVIEW`**: `{ playerId: string, xFp: number, yFp: number, active: boolean, isValid: boolean }`
- **`TURN_START`**: `{ turn: number, activePlayerId: string, turnDeadlineMs: number }`
- **`TURN_SIMULATION`**:
  ```typescript
  {
    turn: number;
    placedBy: string;
    placement: { xFp: number; yFp: number; variantId: string };
    settledReason: 'EQUILIBRIUM' | 'TIMEOUT_FORCED';
    totalTicks: number;
    keyframes: Array<{
      tick: number;
      magnets: Array<[id: number, xFp: number, yFp: number]>;
      rope: Array<[xFp: number, yFp: number]>; // Downsampled or delta-encoded
      snapEvents?: number[][];
    }>;
    snappedClusters: number[][];
    pickedUpCount: number;
    updatedPlayerCounts: Record<string, number>;
  }
  ```
- **`TURN_TIMEOUT`**: `{ turn: number, timedOutPlayerId: string, penalty: 'SKIP_PLUS_ONE' | 'FORFEIT' }`
- **`PLAYER_CONNECTION_STATUS`**: `{ playerId: string, status: 'DISCONNECTED' | 'RECONNECTED', graceDeadlineMs?: number }`
- **`MATCH_OVER`**: `{ winnerId: string, reason: 'EMPTY_HAND' | 'OPPONENT_FORFEIT', mmrChanges: Record<string, number>, matchId: string }`

---

## 5. Database & Caching Schema

### 5.1 PostgreSQL Schema (Persistent Data)

```sql
-- Users & Identity
CREATE TABLE users (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    username        VARCHAR(32) UNIQUE NOT NULL,
    auth_provider   VARCHAR(16) NOT NULL, -- 'GUEST', 'APPLE', 'GOOGLE', 'DISCORD'
    provider_sub    VARCHAR(128),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_seen_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (auth_provider, provider_sub)
);

-- Skill Ratings (per mode/pool)
CREATE TABLE player_ratings (
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    pool_key        VARCHAR(32) NOT NULL, -- e.g. 'RANKED_1V1', 'QUICK_FFA'
    mmr             INT NOT NULL DEFAULT 1000,
    rd              INT NOT NULL DEFAULT 350, -- Glicko-2 rating deviation
    wins            INT NOT NULL DEFAULT 0,
    losses          INT NOT NULL DEFAULT 0,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, pool_key)
);

-- Match History
CREATE TABLE matches (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    mode            VARCHAR(24) NOT NULL, -- 'RANKED', 'QUICK_MATCH', 'CUSTOM'
    rope_size       VARCHAR(16) NOT NULL,
    surface_theme   VARCHAR(16) NOT NULL,
    winner_id       UUID REFERENCES users(id),
    total_turns     INT NOT NULL,
    duration_sec    INT NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE match_players (
    match_id        UUID NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    seat_index      SMALLINT NOT NULL,
    mmr_before      INT,
    mmr_after       INT,
    placement_rank  SMALLINT NOT NULL, -- 1 = winner
    PRIMARY KEY (match_id, user_id)
);

-- Deterministic Replays (Compact: seed + config + player inputs only)
CREATE TABLE match_replays (
    match_id        UUID PRIMARY KEY REFERENCES matches(id) ON DELETE CASCADE,
    physics_version VARCHAR(16) NOT NULL,
    match_seed      BIGINT NOT NULL,
    config_json     JSONB NOT NULL,
    inputs_json     JSONB NOT NULL, -- Array of {turn, playerId, actionType, xFp, yFp, variantId}
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Cosmetics & Progression
CREATE TABLE user_cosmetics (
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    item_id         VARCHAR(64) NOT NULL,
    item_type       VARCHAR(16) NOT NULL, -- 'ROPE_SKIN', 'MAGNET_STYLE', 'BOARD_MAT'
    equipped        BOOLEAN NOT NULL DEFAULT FALSE,
    acquired_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, item_id)
);

CREATE INDEX idx_matches_created_at ON matches (created_at DESC);
CREATE INDEX idx_ratings_leaderboard ON player_ratings (pool_key, mmr DESC);
```

### 5.2 Redis Key Structures (Ephemeral State & Coordination)

| Key Pattern | Redis Type | TTL | Purpose |
| :--- | :--- | :--- | :--- |
| `mm:queue:{region}:{mode}:{rope}` | `ZSET` | None | Member: `userId`, Score: `mmr` (or join timestamp for Quick Match) |
| `mm:ticket:{userId}` | `HASH` | `120s` | `{ status, region, mmr, enqueuedAt, roomId, wsUrl, roomToken }` |
| `room:code:{CODE6}` | `STRING` | `2h` | Maps 6-char custom room code $\to$ `roomId` |
| `room:meta:{roomId}` | `HASH` | `2h` | `{ podId, wsUrl, mode, status, playerCount, maxPlayers }` |
| `server:nodes:{podId}` | `HASH` | `15s` | Heartbeat from Game Server `{ wsUrl, region, activeRooms, cpuLoad }` |
| `user:active_room:{userId}` | `STRING` | `1h` | Current `roomId` for reconnect routing |
| `pub:mm:{userId}` | `PUB/SUB` | N/A | Instant `MATCH_FOUND` push to waiting client |

---

## 6. Edge Cases, Anti-Cheat & Reliability

1. **Turn-Timer Stalling**:
   - Server sets `turnDeadlineMs = now + turnTimerSec * 1000` and schedules an in-memory timer with a `+1500ms` network grace buffer.
   - If no valid `PLACE_MAGNET` arrives before deadline, the server auto-resolves the turn: **Ranked/Quick Match** skips the turn and adds $+1$ penalty magnet (2 consecutive timeouts = automatic forfeit). **Custom Rooms** can configure `SKIP` or `AI_AUTO_PLACE`.
2. **Mid-Match Disconnects & Grace-Period Reconnection**:
   - On WebSocket close, the player's seat enters `DISCONNECTED` with a `45s` grace timer (`graceDeadlineMs`), broadcast to other players.
   - If the player reconnects via `ROOM_AUTH` with their `reconnectToken` before `graceDeadlineMs`, the server sends a full `ROOM_SNAPSHOT` and cancels the forfeit timer.
   - If the grace period expires, the player forfeits (in 1v1, opponent wins; in 3–6 player FFA, their remaining magnets are removed and the match continues).
3. **Server-Side Boundary & Magnet Validation (Anti-Cheat)**:
   - Clients never dictate outcomes. On `PLACE_MAGNET`, the server checks:
     - `activePlayerId === socket.userId` and `turn === currentTurn`.
     - Coordinates `(xFp, yFp)` are finite integers within world bounds.
     - **Point-in-Rope-Polygon Check** (winding number / ray-casting against the current deformed rope vertices) AND minimum clearance `dist(p, ropeSegment) >= magnet.radius + rope.radius`.
     - **No-Overlap Check**: `dist(p, existingMagnet) >= magnet.radius + existingMagnet.radius` (prevents spawning a magnet directly on top of another to exploit snap logic).
   - `DRAG_PREVIEW` is rate-limited to 20 messages/sec; excess messages are dropped silently.
4. **Physics Settling Timeouts**:
   - If magnets enter a perpetual orbital oscillation or rope-bounce loop, `MAX_SIM_TICKS = 600` (10s) terminates the loop, zeroes velocities (`TIMEOUT_FORCED`), and resolves any clusters currently within snap distance.
5. **Versioned Physics Determinism**:
   - Every replay stores `physics_version` (e.g., `"1.0.0"`). Balance patches to `@mrg/physics` bump the minor/patch version so historical replays remain verifiable.

---

## 7. Recommended Tech Stack & Monorepo Folder Blueprint

### 7.1 Recommended Tech Stack

| Layer | Choice | Justification |
| :--- | :--- | :--- |
| **Shared Physics Core** | **TypeScript (`@mrg/physics`)** with `Int32` / `BigInt` Fixed-Point | Zero FFI overhead; runs identically in Browser, React Native/Capacitor/Flutter-WebView or Node.js; single codebase for client preview + server authority. *(Alternative: Rust compiled to WASM for web/Node + UniFFI for Flutter/iOS/Android if native mobile rendering is preferred.)* |
| **Client App** | **React + TypeScript + PixiJS (WebGL/Canvas)** wrapped in **Capacitor** (iOS/Android) | 60fps hardware-accelerated 2D rendering for rope deformation & magnetic field shaders; instant web play via invite links; native haptics/push via Capacitor. |
| **Game Room Servers** | **Node.js (v22+) + `uWebSockets.js` (or `ws`)** | Low-latency WebSocket handling, native in-process execution of `@mrg/physics` without serialization boundaries. |
| **REST Control Plane** | **Fastify (TypeScript)** | High throughput, schema-validated JSON endpoints, shares types with `@mrg/shared`. |
| **Database & Cache** | **PostgreSQL 16 + Redis 7** | ACID persistence for ratings/replays + sub-millisecond queues, locks, and pub/sub. |

### 7.2 Monorepo Folder Blueprint (Turborepo / pnpm Workspaces)

```text
magnetic-rope-game/
├── package.json
├── turbo.json
├── packages/
│   ├── physics/                    # @mrg/physics — Zero-dep deterministic fixed-point engine
│   │   ├── src/
│   │   │   ├── math/               # fixedPoint.ts, trigLut.ts, prng.ts, vec2Fp.ts
│   │   │   ├── entities/           # magnet.ts, rope.ts, surface.ts
│   │   │   ├── solver/             # dipoleForces.ts, verletRope.ts, unionFindSnap.ts
│   │   │   ├── simulation.ts       # runTurnSimulation() & settle detection
│   │   │   ├── validation.ts       # pointInRope(), overlapCheck()
│   │   │   └── ai/                 # botEvaluator.ts (lookahead heuristic)
│   │   └── test/                   # Cross-platform determinism & golden-hash tests
│   ├── shared/                     # @mrg/shared — WS/REST DTOs, RoomConfig, ErrorCodes
│   └── database/                   # Prisma/Drizzle schema, SQL migrations, Redis key helpers
├── apps/
│   ├── client/                     # React + PixiJS 60fps renderer + Offline mode + Capacitor
│   │   ├── src/
│   │   │   ├── engine/             # LocalMatchEngine.ts, RemoteMatchClient.ts, Interpolator.ts
│   │   │   ├── renderer/           # RopeMesh.ts, MagnetSprite.ts, TensionFieldOverlay.ts
│   │   │   ├── audio_haptics/      # Snap SFX, magnetic hum, Capacitor haptics
│   │   │   └── ui/                 # Lobby, Matchmaking, CustomRoom, ReplayViewer
│   ├── api-server/                 # Stateless Fastify REST API (Auth, Rooms, Replays, Puzzles)
│   ├── matchmaker/                 # Redis-backed MMR/ELO matchmaking worker
│   └── game-server/                # Stateful WebSocket Room Server pods
│       └── src/
│           ├── RoomManager.ts      # Pod lifecycle, Redis heartbeat, graceful drain
│           ├── GameRoom.ts         # State machine, turn timers, reconnect grace, anti-cheat
│           └── BotRunner.ts        # Optional server-side bot execution
└── infra/
    ├── docker/                     # Dockerfiles for api, matchmaker, game-server
    └── k8s/                        # Helm charts, HPA, sticky WS ingress config
```

---

## 8. Modular Roadmap for Suggested Expansion Features

Because `@mrg/physics` and `GameRoom` are data-driven and decoupled from rendering, future features plug in cleanly without rewriting the core engine:

| Feature | Architectural Extension Point |
| :--- | :--- |
| **Rope Nudge / Pull Move** | Extend `TurnAction` union from `{ type: 'PLACE_MAGNET' }` to include `{ type: 'NUDGE_ROPE', nodeIndex, deltaXFp, deltaYFp }`. Server validates nudge magnitude $\le \text{MAX\_NUDGE}$, applies impulse to the Verlet rope nodes, and runs the exact same `runTurnSimulation()`. |
| **Special Magnet Variants** | Add a `MagnetProfileRegistry` in `@mrg/physics` keyed by `variantId` (`STANDARD`, `HEAVY_PULL`, `REPULSOR` with `polarity = -1`, `MINI_LOW_PULL`). Force & collision loops already read `m.radius`, `m.dipoleStrength`, and `m.polarity` per entity. |
| **Surface Friction Themes** | Parameterize `WorldConfig.surface` (`FELT`, `WOOD`, `ICE`) into `{ viscousDampingFp, coulombFrictionFp }`. Already consumed by `applyCoulombAndViscousFriction()`. |
| **Shrinking Rope Mode** | Add an `onTurnComplete` hook in `simulation.ts` that scales `rope.restSegmentLengthFp` down by `shrinkFactor` every $N$ rounds, naturally tightening the arena via Verlet constraints. |
| **Solo Daily Puzzle Mode** | Stored as a `WorldState` snapshot + `parMoves` in PostgreSQL (`daily_puzzles` table), served via `/v1/puzzles/daily`, and played offline using `LocalMatchEngine` with score verification on completion. |
| **Tension Field Visuals & Haptics** | During `DRAG_PREVIEW`, the client calls a read-only `@mrg/physics` helper `evaluateFieldAt(world, xFp, yFp)` at 60fps to render magnetic field lines and trigger haptic pulses when approaching snap threshold. |
| **Slow-Motion Snap Replays** | Because `match_replays` stores `{ matchSeed, config, inputs[] }`, any client can deterministically reconstruct the entire match locally and play back `keyframes` around `snapEvents` at `0.25x` time-dilation. |
| **Cosmetics, Friends & Tournaments** | Purely Control-Plane + Client-Renderer concerns: `user_cosmetics` maps `item_id` to client PixiJS textures/shaders; Tournament brackets sit in `api-server` and spawn standard `CUSTOM` rooms via `RoomManager`. |
