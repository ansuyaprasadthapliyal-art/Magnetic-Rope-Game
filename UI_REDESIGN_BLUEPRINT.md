# Magnetic Rope Game — Sunlit Sky-Island UI/UX Redesign Blueprint

**Goal:** Replace the current dark-oak Home Hub & navigation shell with the **Cream/Beige + Forest-Emerald + Gold Sky-Island** UI/UX shown in your two reference mockups, with **100% responsiveness across Mobile Portrait, Tablet, and Laptop/Desktop**, working Notification/Settings/Currency/Game Setup controls, and a well-defined **Level 1+ Rank & XP Progression** system.

---

## 1. Visual Design System & Theme Tokens

| Token | Value | Usage |
| :--- | :--- | :--- |
| `--bg-sky-top` / `--bg-sky-bot` | `#bfe8f7` → `#dff4d8` | Bright sky-island daylight atmosphere + sunlit greenery backdrop |
| `--card-cream` | `linear-gradient(180deg, #fcf8ee 0%, #efe6d1 100%)` | Mode cards, Left Rail, Profile Pill, Game Setup bar |
| `--card-border` | `#d8caa8` (`1.5px` + soft inner `#ffffff` highlight) | Tactile parchment bevels |
| `--ink-primary` | `#2b2418` | Headings, card titles, numbers |
| `--ink-muted` | `#6a604b` | Subtitles, XP counters, secondary labels |
| `--emerald-cta` | `linear-gradient(180deg, #3c8f29 0%, #246317 100%)` | `Play Now` button, active nav tab, Daily Challenge bar |
| `--gold-accent` | `linear-gradient(180deg, #ffe066 0%, #e09f1f 100%)` | `ROPE GAME` title, Gold Coins, Rank Trophy, Crown |
| `--diamond-accent` | `#38bdf8` | Diamond currency icon |

---

## 2. Responsive Layout Architecture (Zero Breakage)

### A. Breakpoint Strategy (`useInputModality` + CSS Media Queries)
- **Mobile Portrait (`< 768px`):**
  - Top Header: Compact Profile Pill (left) + **Gold Coins ABOVE / Diamonds BELOW** stacked pills (center-right) + Notification Bell & Settings Gear stacked/compact (right).
  - Hero: `MAGNETIC ROPE GAME` (`CONNECT • PULL • SOLVE`) + sunlit stone pedestal rope preview.
  - Vertical Card Stack: `Online Multiplayer` → `Local Play` → `Private Room` → `Game Setup` (`Board Size: Small/Medium/Large` + `Time Limit`) → `Daily Challenge`.
  - Fixed 5-Tab Bottom Navigation Bar: `Home`, `Achievements`, `Customize`, `Leaderboard`, `Profile` (**hidden during active matches**).
- **Tablet (`768px – 1099px`) & Laptop/Desktop (`>= 1100px`):**
  - Exact 2-column landscape layout matching your widescreen mockup:
    - **Left Vertical Cream Rail:** `Home`, `Customize`, `Daily Tasks` (with badge), `Achievements`, `Profile`, `Exit` (**hidden during active matches**).
    - **Top Header Bar:** Profile Card (left) + **`Next Rank` Trophy Pill** (center) + **Gold Coins ABOVE / Diamonds BELOW** + Notification Bell + Settings Gear (right).
    - **Center-Left Hero:** `MAGNETIC ROPE GAME` emblem + stone pedestal braided rope preview.
    - **Right Action Stack:** `Online Multiplayer` (`Play Now`), `Local Play` (`Play`), `Private Room` (`Join` / Create).
    - **Bottom Bar:** `Game Setup` (`Board Size` + `Time Limit`, kept in place as requested for now) + `Daily Challenge` (`Complete 3 games today!`, `0/3`, gift box).

---

## 3. Currency, Notifications, & Level 1 Progression (Well-Defined)

### A. Currency Ordering (Strict User Requirement)
- **Gold Coins (`🪙`) ALWAYS placed ABOVE Diamonds (`💎`)** in the stacked currency HUD (and clicking `+` opens a clean "Earn More" tooltip/modal explaining how to earn Gold/Diamonds from matches & daily challenges — zero fake purchases).

### B. Extended Level & Rank Ladder (Starts at Lv. 1 → Lv. 100+!)
Every new player starts at **Level 1 (`0 / 200 XP`)** — persisted in `localStorage` + synced with server stats (`wins`, `losses`, `mmr`). Designed for both casual and daily hardcore players:
- **XP Formula:** `xpNeeded(level) = 200 + (level - 1) * 180` (smooth progression from Lv. 1 through Lv. 100+)
  - Match Played: `+40 XP`, `+50 Gold`
  - Match Won: `+120 XP`, `+150 Gold`, `+10 Diamonds`
  - Daily Task Completed: `+100 XP`, `+200 Gold`, `+15 Diamonds`
  - Daily Challenge (`3/3`): `+300 XP`, `+500 Gold`, `+50 Diamonds`
- **10 Defined Rank Tiers (Shown in Top Bar + `Next Rank` Trophy Pill):**
  1. `Lv. 1 – 4`: **Novice Magnet** → Next: *Apprentice*
  2. `Lv. 5 – 9`: **Apprentice** → Next: *Field Tactician*
  3. `Lv. 10 – 14`: **Field Tactician** → Next: *Cluster Striker*
  4. `Lv. 15 – 24`: **Cluster Striker** → Next: *Dipole Specialist*
  5. `Lv. 25 – 34`: **Dipole Specialist** → Next: *Master Achiever*
  6. `Lv. 35 – 49`: **Master Achiever** → Next: *Grand Master*
  7. `Lv. 50 – 64`: **Grand Master** → Next: *Apex Magnetist*
  8. `Lv. 65 – 79`: **Apex Magnetist** → Next: *Mythic Sovereign*
  9. `Lv. 80 – 94`: **Mythic Sovereign** → Next: *Eternal Legend*
  10. `Lv. 95 – 100+`: **Eternal Legend** *(unlocks Prestige ★1, ★2... every 25 levels past 100!)*

### C. 90-Day (3-Month) Automated Daily Challenges & Rewards (Zero Manual Work!)
Instead of creating challenges manually each day, `progression.ts` uses a **deterministic UTC date-seeded 90-day rotation (`dayIndex = daysSinceSeasonStart % 90`)**:
- **7-Day Login Streak Cycle (Auto-repeating across 90 days + Day 30 / 60 / 90 Chests):**
  - Day 1: `+100 Gold` · Day 2: `+150 Gold, +5 Diamonds` · Day 3: `+200 Gold, +10 Diamonds` · Day 4: `+250 Gold, +15 Diamonds` · Day 5: `+350 Gold, +20 Diamonds` · Day 6: `+500 Gold, +30 Diamonds` · Day 7: `+1000 Gold, +75 Diamonds`.
  - **30 / 60 / 90-Day Season Milestones:** Bonus `+2,500 / +5,000 / +10,000 Gold` + `+150 / +300 / +500 Diamonds`.
- **90-Day Rotating Daily Challenge & 3 Daily Tasks:**
  - Every 24h UTC, `getDailySchedule(dateKey)` deterministically picks 1 primary **Daily Challenge** (e.g., *"Complete 3 games today"*, *"Win 2 games on Felt"*, *"Win 1 game on Large Board"*) and **3 Daily Tasks** (from a 30-template × 3-tier parametric pool covering 90 unique days: matches played, wins, zero-snap victories, 8+ magnet board survival, Pass & Play / Online / Daily Puzzle completions) with automatic progress tracking and one-tap **Claim**!

### D. Standardized Milestone Badges (Same Clear Criteria for Everyone)
Every player unlocks the **exact same badge set** based on transparent gameplay & level milestones (never random):
- **Rank Badges:** *Apprentice (Lv.5)*, *Tactician (Lv.10)*, *Striker (Lv.15)*, *Specialist (Lv.25)*, *Master Achiever (Lv.35)*, *Grand Master (Lv.50)*, *Apex Magnetist (Lv.65)*, *Mythic Sovereign (Lv.80)*, *Eternal Legend (Lv.95+)*.
- **Skill & Activity Badges:** *Clean Sweep (Win with 0 Snaps)*, *Chain Survivor (Survive 4+ Magnet Snap)*, *Online Challenger (10 Online Wins)*, *Room Host (Host 5 Private Matches)*, *Daily Devotee (7-Day Streak)*, *Season Veteran (30-Day Streak)*.

### E. Working Header Controls (Zero Active-Match Overlap)
- **Notification Bell (`🔔` + unread count badge):** Opens a crisp cream popover/drawer listing real events (Daily Challenge reset, Daily Login Reward ready, Rank-up milestone) with **Mark All Read**.
- **Settings Gear (`⚙️`):** Opens Settings modal (**Sound Effects** toggle, **Haptics `navigator.vibrate`** toggle, Google Account status, Sign Out).
- **Exit Button (Left Rail):** Returns to Opening Intro / logs out cleanly with confirmation if in a room.
- **Active Match Guarantee:** Both the Left Rail and Bottom Nav **completely hide** during active matches (`inMatchMode !== 'NONE'`) so zero navigation chrome overlaps `ArenaCanvas` or `ActiveMatchHUD`.

---

## 4. Failure & Exception Matrix (Prevention Before Coding)

| # | Potential Failure / Edge Case | Prevention & Fix Strategy |
| :--- | :--- | :--- |
| 1 | **Small Phone (`320px–360px`) Header Overflow** | Use `clamp()` typography, `min-width: 0` on profile card, compact `Gold/Diamond` vertical stack so bell & gear never wrap off-screen. |
| 2 | **Tablet Portrait vs. Landscape Collision** | Switch from Bottom Nav to Left Rail strictly at `@media (min-width: 768px) and (min-height: 500px)` AND adjust padding so tablet portrait uses Mobile stack cleanly while tablet landscape uses the 2-column Desktop layout. |
| 3 | **Unauthenticated Online Clicks** | Clicking `Play Now` (Online) or `Join` (Private Room) while skipped/signed-out triggers `AuthGateModal` immediately without crashing or losing selected `Board Size` / `Time Limit`. |
| 4 | **Active Match Chrome Overlap** | Left Rail AND Bottom Nav are **100% unmounted/hidden** when `inMatchMode !== 'NONE'`, preserving full-screen `ArenaCanvas` + `ActiveMatchHUD`. |
| 5 | **Background / Backdrop Image Load Delay** | Use a lightweight CSS sky-island gradient + SVG floating-island/clouds layer as instant 0ms fallback behind any high-res backdrop so there is zero white flash. |
| 6 | **Private Room Join UX** | Clicking `Join` on Private Room opens a clean inline/modal 6-character code input + `Create Room` button so both creating and joining work in 1 tap. |
| 7 | **Time Limit Setup Wiring** | Wire `Time Limit` (`10 Minutes` / `25s Turn` / `45s Turn` / `No Limit`) and `Board Size` (`Small` / `Medium` / `Large`) directly into `OfflineSetupModal` & `createCustomRoom` without breaking existing match flow. |

---

## 5. Ordered Implementation Blueprint

1. **Step 1 — Progression, Notifications & Theme CSS (`apps/web/src/styles.css`, `apps/web/src/engine/progression.ts`):**
   - Create `progression.ts` (`Lv. 1` start, XP curve, Rank titles, Gold/Diamonds, Daily Challenge `0/3` progress, Notifications state).
   - Add the new Cream/Beige + Forest-Emerald + Sky-Island CSS variables and responsive Left Rail / Bottom Nav / Card classes in `styles.css`.
2. **Step 2 — Sky-Island Backdrop & Pedestal Hero (`apps/web/src/components/SkyIslandBackdrop.tsx`, `HeroRopePreview.tsx`):**
   - Render the sunlit floating-island backdrop and update `HeroRopePreview` with the stone pedestal + green/cream braided rope & glossy black magnets.
3. **Step 3 — Responsive Home Hub (`apps/web/src/screens/HomeHubScreen.tsx`):**
   - Build the exact top bar (**Gold above Diamond**, `Lv. 1` profile, `Next Rank` pill, working Notification popover & Settings modal), right mode cards (`Online Multiplayer`, `Local Play`, `Private Room`), `Game Setup`, and `Daily Challenge` bar.
4. **Step 4 — Updated Navigation & Sub-Screens (`BottomNavBar.tsx`, `TabScreens.tsx`, `App.tsx`):**
   - Support Left Rail (`Home`, `Customize`, `Daily Tasks`, `Achievements`, `Profile`, `Exit`) on Tablet/Laptop and 5-Tab Bottom Bar (`Home`, `Achievements`, `Customize`, `Leaderboard`, `Profile`) on Mobile, plus working `Achievements`, `Daily Tasks`, and `Leaderboard` views.
5. **Step 5 — Build, Multi-Viewport Verification & Deploy:**
   - Run `npm run build` + `npm test`, verify Mobile (`390×844`), Tablet (`1024×768`), and Laptop (`1440×900`) layouts + all buttons, then deploy to Vercel production.
