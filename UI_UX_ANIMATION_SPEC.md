# Magnetic Rope Game — UI/UX Architecture, Realistic Animation & 2.5D Tabletop Spec

**Version:** 1.0.0  
**Status:** Implementation-Ready Frontend & Animation Blueprint  
**Integrates With:** [SYSTEM_DESIGN.md](./SYSTEM_DESIGN.md) & [DEVELOPMENT_PLAN.md](./DEVELOPMENT_PLAN.md)

---

## 1. Art Direction & Anti-'Vibe-Coded' Design System

### 1.1 Aesthetic Vision: Tactile Sunlit Tabletop Craftsmanship
Inspired by *Clubhouse Games: 51 Worldwide Classics* and Apple Arcade tabletop titles, **Magnetic Rope Game** must feel like a real physical object resting on a sunlit oak dining table—not a web dashboard or neon sci-fi app.

- **Tabletop Environment:** Warm natural oak/walnut wood grain lit by soft directional sunlight from the upper-right (`azimuth: 38°`, `elevation: 52°`), casting soft contact shadows toward the lower-left and warm shallow depth-of-field ambiance at the table edges.
- **Rope Arena:** A tactile, braided burnt-orange nylon/paracord loop tied in a physical overhand/figure-eight knot at the bottom (`6 o'clock`), complete with two short frayed/sealed cord tails that subtly shift when the loop flexes.
- **Magnet Pieces:** Glossy, sculpted black hematite stones in distinct geometric silhouettes (**Triangle**, **5-Point Star**, **Heart**, **Smooth Oval Pebble**, plus **Cube/Cylinder Reserve Towers** stacked neatly outside the rope). Every piece shows specular rim highlights, bevel thickness, and height-aware drop shadows.
- **Camera Perspective:** Angled top-down tabletop perspective (**~68°–72° pitch**), preserving 1:1 placement accuracy in world space while foreshortening the Y-axis (`yScale ≈ 0.88`) so piece thickness, stacked reserve height, and shadow separation read unmistakably as physical 2.5D objects.

### 1.2 Design Tokens

| Token Category | Token Name | Value | Usage |
| :--- | :--- | :--- | :--- |
| **Tabletop Wood** | `--wood-oak-light` | `#9C6635` | Sunlit center-right wood highlight |
| | `--wood-oak-mid` | `#744723` | Primary tabletop grain base |
| | `--wood-walnut-dark` | `#3B2110` | Vignetted outer table edges |
| **Braided Cord** | `--rope-orange-lit` | `#F46F27` | Sunlit top strand of braided rope |
| | `--rope-orange-core` | `#D94E14` | Primary burnt-orange cord body |
| | `--rope-orange-shadow` | `#7A2406` | Underside / knot crease shading |
| **Hematite Stone** | `--hematite-spec` | `#CBD5E1` | Crisp directional specular glint |
| | `--hematite-body` | `#1C2026` | Glossy dark metallic-stone core |
| | `--hematite-rim` | `#090B0E` | Bevel edge & underside occlusion |
| **Tactile UI Chrome** | `--ui-charcoal` | `#1D1B1A` | Warm matte charcoal drawers/nav |
| | `--ui-charcoal-elevated` | `#2A2623` | Pressed/elevated tactile buttons |
| | `--ui-parchment` | `#F4EFE6` | Primary text & linen card surfaces |
| | `--ui-muted-sand` | `#B5ABA0` | Secondary labels & subtitles |
| | `--ui-brass` | `#C89B54` | Active borders, rank badges, dividers |
| | `--ui-danger-ember` | `#E0523C` | Invalid placement / snap warning |
| | `--ui-safe-moss` | `#4D9E6D` | Valid placement / ready state |

### 1.3 Typography & Elevation Rules
- **Display / Headings:** Geometric rounded serif or warm humanist display (`Fraunces` / `Outfit` Bold) with tight tracking (`-0.02em`).
- **UI & Counters:** Tabular numerals (`Plus Jakarta Sans` / `Inter` with `font-variant-numeric: tabular-nums`) so magnet counters never jitter.
- **Tactile Surface Elevation:** Buttons use a physical `2px` bottom lip (`box-shadow: 0 3px 0 #0F0D0C, 0 8px 18px rgba(0,0,0,0.45)`) that compresses (`translateY(2px)`) on press—never flat CSS boxes.

### 1.4 Explicit Visual Anti-Patterns (Strictly Forbidden)
1. **NO** generic dark-mode SaaS purple/cyan neon gradients (`#0b101b` + `#38bdf8` glow) or stock dashboard cards.
2. **NO** flat 2D colored circles for magnets; every stone must render multi-shape silhouette, bevel thickness, specular highlight, and Z-height shadow.
3. **NO** jarring full-screen reloads between menus and matches; the sunlit wooden table remains continuously rendered behind menus, smoothly pushing the camera in when a match starts.
4. **NO** cluttered in-game chrome; the bottom navigation bar **must hide** during gameplay so **85%+ of the viewport** belongs to the table, rope, and magnets.

---

## 2. App Navigation & Complete Screen Architecture

### 2.1 Navigation Structure
- **Outside Active Matches:**
  - **Mobile Portrait:** Persistent **Bottom Navigation Bar** (`64px` + safe-area inset, warm matte charcoal `#1D1B1A` with brass top hairline) containing 5 tabs: **Play**, **Rooms**, **Solo**, **Collection**, **Profile**.
  - **Desktop / Wide Tablet (`>= 900px`):** Adapts cleanly to a minimal left **Navigation Rail** (`76px` wide).
  - **Top Utility Header:** Left: `Player Avatar & Rank Pill`; Right: `Rules / Interactive Guide (?)`, `Audio/Haptics Quick Toggle`, and `Settings Gear`.
- **Inside Active Matches:**
  - **Zero Bottom Nav Bar**, **Zero Sidebars**.
  - **Top Minimal HUD:** Compact Player Avatars + Remaining Magnet Counters + Active Turn Highlight + Subtle Circular Turn Timer Arc.
  - **Table Edges:** Physical stacked reserve magnet towers outside the rope matching each player's remaining count.
  - **Corner Controls:** Top-left `Pause / Menu` icon; Bottom-right `Quick Emote` trigger (Online modes only).

```mermaid
flowchart TB
    SPLASH["Splash & Asset Preload"] --> HUB["Live Tabletop Home Hub (Bottom Nav Visible)"]

    subgraph Tabs["5-Tab Navigation (Hidden During Active Match)"]
        T_PLAY["Play Tab (Quick Switch: Offline / Quick Match / Custom)"]
        T_ROOMS["Rooms Tab (Create, 6-Char Code, Invite Link, Friends)"]
        T_SOLO["Solo Tab (Daily Puzzle & AI Bot Tiers)"]
        T_COLL["Collection Tab (Magnet Sets, Rope Cords, Wood Surfaces)"]
        T_PROF["Profile Tab (Stats, MMR Rank, Snap Replays, Leaderboard)"]
    end

    HUB --- Tabs

    T_PLAY -->|"Offline Setup Sheet"| MATCH_ACT["Active Match Arena (Bottom Nav HIDDEN)"]
    T_PLAY -->|"Matchmaking Queue"| MATCH_ACT
    T_ROOMS -->|"Custom Room Lobby"| MATCH_ACT
    T_SOLO -->|"Daily / AI Setup"| MATCH_ACT

    MATCH_ACT -->|"Top-Left Icon"| PAUSE["Pause / Rules Drawer"]
    MATCH_ACT -->|"Empty Pool / Forfeit"| VICTORY["Post-Match Victory & Instant Rematch"]
    VICTORY -->|"Rematch"| MATCH_ACT
    VICTORY -->|"Home"| HUB
```

---

## 3. End-to-End Menu Flows & Screen State Matrix

1. **Splash $\to$ Live Tabletop Home Hub:** App opens directly onto the sunlit oak table with a gently breathing idle rope and demo stones; bottom nav slides up via spring drawer.
2. **Offline Pass-and-Play Setup:** Bottom sheet over live table (2–6 players, names, Human/Bot toggles, Rope Size: Small/Medium/Large/Figure-8, Surface Theme). Tapping **Start** dismisses the sheet, pushes the camera into the arena, and drops reserve towers onto the table edges.
3. **Online Quick Match:** Tapping **Find Match** opens a compact Searching pill over the live table (`Searching... 00:08 · ±125 MMR`). On `MATCH_FOUND`, camera pushes in and opponent's reserve stack drops in across the table. Timeout (`45s`) offers *Retry* or *Practice vs. Bot*.
4. **Private Custom Room (Create / Join / Lobby):**
   - *Create:* Generates 6-char code + one-tap Share Invite Link (`https://mrg.app/join/K7M9P2`).
   - *Lobby:* Host adjusts Rope Size, Magnets/Player, Turn Timer, Surface, Spectators; players toggle Ready.
5. **Active Match HUD $\to$ Pause/Rules $\to$ Victory & Rematch:**
   - Reconnect overlay (`Reconnecting... 42s grace`) appears non-destructively if socket drops, hydrating immediately from `ROOM_SNAPSHOT`.
   - Victory triggers slow-motion final settle + winner banner with **Instant Rematch** or **Back to Table**.

| Screen / Overlay | Primary State | Loading / Pending State | Error / Edge State |
| :--- | :--- | :--- | :--- |
| **Play Tab** | Mode cards over live table | Preloading sprite atlas | Fallback to Offline-only banner if offline |
| **Quick Match** | Mode & Rope selector | Expanding MMR search timer | `45s` timeout $\to$ Retry or Bot Practice |
| **Custom Lobby** | 6-char code, player list, Ready | Syncing host config patch | `ROOM_FULL` / `ROOM_EXPIRED` toast |
| **Active Match** | 85%+ arena, top HUD, reserve stacks | `Simulating...` / `Opponent thinking` | `45s` Reconnect Grace overlay |
| **Post-Match** | Winner callout, stats, Rematch | Waiting for rematch vote | Opponent left $\to$ Return to Hub |

---

## 4. Realistic Tabletop Rendering Strategy

### 4.1 Recommended Architecture: **2.5D PBR-Baked Multi-Shape Sprites + Dynamic Shadow & Perspective Canvas**

**Why 2.5D PBR-Baked Canvas/PixiJS over Full Real-Time 3D (Three.js)?**
- **Locked 60fps on Mid-Range Mobile:** Pre-baking physically-based (PBR) lighting, bevels, and specular hematite reflections into crisp high-DPI (`2x`/`3x`) sprite atlases (or procedural offscreen canvases) avoids expensive real-time 3D shadow-map passes and WebGL shader compilation stutter inside Android Capacitor WebViews.
- **Zero Coordinate Ambiguity:** Physics runs in exact 2D Q16.16 fixed-point (`@mrg/physics`). A 2.5D projection (`screenY = worldY * 0.88 - zHeight`) preserves pixel-accurate placement while delivering unmistakable 3D depth, magnet thickness, and Z-lift shadows.

### 4.2 Visual Layer Stack (Back-to-Front Painter's Order)
1. **Sunlit Wood Surface Layer:** Procedural/tiled oak & walnut grain with warm directional sunlight gradient (`38°` upper-right) and subtle outer vignette.
2. **Contact & Cast Shadow Layer:** Drawn *before* rope and stones. Shadow offset scales linearly with `zHeight`:
   - `shadowOffsetX = -4 - zHeight * 0.55`
   - `shadowOffsetY = +5 + zHeight * 0.70`
   - `shadowBlur = 4 + zHeight * 0.45`, `shadowAlpha = max(0.14, 0.48 - zHeight * 0.01)`
3. **Knotted Braided Rope Layer:**
   - Closed-loop spline rendered in 3 passes: (a) soft contact shadow, (b) burnt-orange braided cord body with alternating diagonal weave highlights, (c) physical **bottom knot** (`6 o'clock`) + two short cord tails oriented along the tangent of the bottom rope segment.
4. **Reserve Stack Towers (Outside Rope):**
   - Rendered neatly along top-left / top-right (or top/bottom) edges of the table. Each remaining magnet in a player's pool renders as a stacked physical piece with vertical Z-offset (`3.5px` per stone) so players *see* their pile shrink and grow.
5. **Active Magnets (Sorted by `screenY` for correct 2.5D overlap):**
   - 4 distinct sculpted hematite shapes (**Triangle**, **5-Point Star**, **Heart**, **Oval Pebble**) assigned deterministically by `magnet.id % 4` (or selected skin pack), each with extruded `5px` side bevel, obsidian core, and crisp upper-right specular highlight.

---

## 5. Physics-Driven Animation & Game-Feel ('Juice') Spec

| Interaction / Event | Exact Parameters & Timing Choreography |
| :--- | :--- |
| **Menu $\to$ Match Transition** | Camera zooms `scale: 0.92 -> 1.0` (`420ms`, `cubic-bezier(0.22, 1, 0.36, 1)`); rope uncoils with spring stiffness `k=180, d=18`; reserve towers drop in staggered (`35ms` apart) from `z=40 -> 0`. |
| **Pickup & Drag-and-Aim** | Touch/mouse down lifts magnet: `zHeight` springs `0 -> 28px` (`k=320, d=22`). On touchscreens, piece renders **`+44px` above thumb** so the player sees the exact drop point. |
| **Proximity Micro-Tremor** | When dragged magnet enters `evaluateMagneticTensionAt() > 140`, threatened board stones within `120px` vibrate with high-frequency damped jitter (`±1.2px` at `28Hz`) and subtle rotational wobble (`±3°`). |
| **Drop & Settle** | Pointer release drops `zHeight: 28 -> 0` over `110ms` (`ease-in` gravity `9.8`), followed by a `2px` micro-bounce and `±4°` damped rotational settle. |
| **Magnetic Snap & Chain** | When `snapEvents` fire: sharp acceleration burst, `18°` dipole-alignment snap rotation, golden/white spark ring (`180ms`), and `2.5px` camera micro-shake. On **3+ piece chain snaps**, playback automatically dilates to **`0.35x` slow-motion** for `700ms`, then clustered stones arc (`zHeight` parabola to `48px`) back to the active player's reserve tower! |
| **Rope Verlet Deformation** | Fast-sliding or clustered magnets colliding with the cord transfer impulse into Verlet nodes, rippling along neighboring segments (`5` constraint iterations/tick) and subtly wagging the bottom knot tails. |

---

## 6. Audio & Haptic Feedback Matrix

| Gameplay Event | Foley Sound Layer (Web Audio / Samples) | Haptic Pulse (`@capacitor/haptics` / Web) |
| :--- | :--- | :--- |
| **UI Button Press** | Warm wooden tap (`180Hz -> 90Hz`, `25ms`) | `ImpactStyle.Light` |
| **Magnet Pickup** | Soft felt/wood lift brush (`noise HPF 1.2kHz`, `35ms`) | `ImpactStyle.Light` |
| **Tension Warning** | Faint low-frequency magnetic hum (`55Hz + 110Hz` subtle pulse) | Subtle `10ms` tick every `220ms` near snap |
| **Clean Magnet Drop** | Solid wood-on-hematite knock (`210Hz` body + `900Hz` transient) | `ImpactStyle.Medium` |
| **2-Piece Snap** | Crisp high-pitched hematite *clack!* (`1850Hz -> 620Hz` + metallic ring) | `ImpactStyle.Heavy` |
| **3+ Chain Snap** | Rapid multi-clatter (`3–5` staggered metallic clacks `45ms` apart) | Double heavy pulse `[35ms, 30ms, 55ms]` |
| **Rope Bump / Rustle** | Soft braided nylon brush (`bandpass noise 800Hz`, `50ms`) | `ImpactStyle.Light` |
| **Match Victory** | Warm acoustic marimba/chime chord + final stack clink | `NotificationType.Success` |

---

## 7. Phased Implementation Plan (Frontend & Visual Upgrade)

### Folder Structure Extension (`apps/web/src/`)
```text
apps/web/src/
├── theme/
│   └── tokens.css                  # Warm oak, hematite, burnt-orange & charcoal tokens
├── renderer/
│   ├── WoodTableRenderer.ts        # Procedural sunlit oak/walnut/felt/slate surface
│   ├── BraidedRopeRenderer.ts      # Knotted burnt-orange braided cord + tails
│   ├── HematitePieceRenderer.ts    # 2.5D multi-shape glossy stones + reserve towers
│   ├── JuiceAnimator.ts            # Z-height springs, micro-tremors, snap arcs, camera shake
│   └── ArenaCanvas.tsx             # 60fps 2.5D compositor & touch-offset input
├── audio/
│   └── soundEngine.ts              # Layered procedural foley + Capacitor Haptics
├── navigation/
│   ├── BottomNavBar.tsx            # 5-tab mobile bar / desktop rail (hidden in match)
│   └── TopUtilityHeader.tsx        # Avatar/Rank pill, Rules modal, Audio/Settings
├── screens/
│   ├── HomeHubScreen.tsx           # Play tab over live tabletop background
│   ├── RoomsScreen.tsx             # Create/Join 6-char code, Invite link, Rematches
│   ├── SoloScreen.tsx              # Daily Puzzle + AI Bot tiers
│   ├── CollectionScreen.tsx        # Magnet shapes, Rope styles, Table surfaces
│   └── ProfileScreen.tsx           # Stats, MMR badge, Match History & Snap Replays
└── App.tsx                         # Persistent live-tabletop shell + camera transitions
```

### Vertical Slices & Definition-of-Done Gates
1. **Slice 1 — Tactile Physics & 2.5D Rendering Sandbox:**
   - Replace flat circles/lines in `ArenaCanvas.tsx` with `WoodTableRenderer`, `BraidedRopeRenderer` (knotted burnt-orange cord), `HematitePieceRenderer` (Triangle, Star, Heart, Pebble + stacked reserve towers), and `68°` foreshortened perspective.
   - **Gate:** Single-screen sandbox runs at locked 60fps with realistic wood, knotted cord, and glossy multi-shape stones.
2. **Slice 2 — Juice, Audio & Haptics Layer:**
   - Add `JuiceAnimator` (pickup Z-lift + expanding shadow, `+44px` touch thumb-offset, proximity micro-tremors, `0.35x` 3+ chain-snap slow-mo, reserve stack fly-back arcs) and upgraded foley in `soundEngine.ts`.
   - **Gate:** Every drag, tremor, drop, and snap feels tactile and responsive on both desktop mouse and mobile touch.
3. **Slice 3 — App Shell, Navigation & Offline Pass-and-Play:**
   - Implement `BottomNavBar` (auto-hides during active match), `TopUtilityHeader`, `HomeHubScreen` over the continuous live tabletop, smooth camera push-in transition, and Victory/Rematch flow.
   - **Gate:** Full offline 2–6P Pass-and-Play & AI Bot loop works end-to-end with zero jarring reloads.
4. **Slice 4 — Online Matchmaking & Private Custom Rooms UI:**
   - Wire `RoomsScreen` and `HomeHubScreen` Quick Match into `RemoteMatchClient`, adding Searching pill, 6-char Lobby ready toggles, opponent live drag-ghost preview, and `45s` Reconnect Grace overlay.
   - **Gate:** Two online clients play a complete match with live 2.5D opponent drag previews and reconnect recovery.
5. **Slice 5 — Collection Skins, Daily Puzzles & 60fps Mobile Profiling:**
   - Wire `CollectionScreen` (swap wood/felt/slate surfaces, rope colors, magnet packs) and `SoloScreen` (Daily Puzzle `/v1/puzzles/daily`), and profile frame times on mobile WebView.
   - **Gate:** Consistent `<= 16.6ms` frame budget across all skins and modes.
