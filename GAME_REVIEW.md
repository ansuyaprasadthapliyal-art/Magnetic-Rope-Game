Magnetic Rope Game: review map
=============================

Reviewed main at `9b9cc966475e2ae290c716f833e940a4c6fae656`. Keep the tabletop look and deterministic physics. My first priorities would be the settings that promise the wrong behavior, mobile invites, and predictable controls.

Verified locally
----------------

- `npm ci --ignore-scripts`, `npm run build`, `npm run typecheck`, `npm test` passed on macOS. All 134 existing tests passed: physics 15, shared 14, server 3, web 102.
- Vite at `127.0.0.1:5187`, Chromium guest session, 1366x768 desktop and 390x844 mobile emulation. Home, Profile, and Local Play rendered. A center placement in both sizes changed the active player and reserve from 10 to 9. No uncaught page errors during these playthroughs. Tested the mobile layout with mouse input; physical touch and haptics remain untested.
- No Google sign-in, production network calls, or live multiplayer. The local development build does not register the production service worker. Review of those paths is based on source.

P1: fix before the next release
------------------------------

1. Mobile players cannot find the invite inbox. Desktop Home has a bell and unread badge; the mobile topbar shows only profile, currencies, and settings. The notification modal is where room invites are accepted or declined, but the mobile header has no opener. Add a visible bell with the same count and an accessible name. Verify an invite can be accepted and declined on both layouts. See `apps/web/src/screens/HomeHubScreen.tsx`, mobile topbar and desktop bell.

2. Offline guest still appears online. Reproduced with external requests blocked: desktop sidebar said "Online · Live / Ready to play"; the Play Online art also says Online. Use a guest/disconnected state until the API health and session are available. Keep Local Play prominent. See `apps/web/src/navigation/BottomNavBar.tsx` and `HomeHubScreen.tsx`.

3. Settings label mismatch. Profile's Notifications switch reads and toggles `progression.hapticsEnabled`. Rename it Haptics or implement a separate notification preference. Music and Public Profile currently store local flags; verify that each actually controls the behavior its label promises before offering it. Give every switch a programmatic name. See `ProfileScreen.tsx`, `App.tsx`, and `engine/achievements.ts`.

4. Account reset language is misleading. Profile offers Delete Account, then Confirm Reset. Its callback clears local storage and logs out; it does not implement account deletion. Rename it Reset local progress and state what is lost, or build and verify genuine account deletion separately. Do not claim that remote account data is removed. No reset was performed during review. See `ProfileScreen.tsx` and `App.tsx` (`onDeleteAccount`).

5. Give Local Play the same setup on desktop and mobile. Reproduced: desktop starts a 2-player game immediately; mobile opens the 2-6 player setup. Offer the same quick/default and custom choices on both devices. Keep a separate quick-start button if desired. See `HomeHubScreen.tsx` and `App.tsx` (`quickStartPassAndPlay`).

P2: gameplay and reliability
---------------------------

6. Cancel a custom rope gesture completely. `ArenaCanvas.tsx` sets `isDrawingRopeRef` and a path on pointer down, but `onPointerCancel` and Escape only cancel magnet aiming. Clear the draw flag and path on cancel or lost capture. Add a test that interrupts a stroke and starts another; a canceled path must never be submitted. This is a source finding, not a device reproduction.

7. Restart while animation is pending. `App.tsx` clears the engine on Restart Match but does not reset the interpolator, snap animator, and pending outcome like Instant Rematch does. Use the same reset path and cancel any outstanding bot request. Test a restart during a snap fly-back and during the bot search; the new reserves and board must stay clean. This is a source risk.

8. Match-scoped magnet variants need a reset. `LocalMatchEngine.resetRematch()` restores reserves but copies the spent `variantUses`; shared rules define one use of each special magnet per match. Current Classic Rules UI selects STANDARD, so treat this as latent before enabling variants. Test a spent special magnet across a restart and rematch.

9. Offline reload coverage. `apps/web/public/sw.js` precaches HTML and icons, but the hashed JS/CSS chunks rely on runtime caching and share a bounded 80-entry cache. Cache the current build's critical shell separately, and do not evict it with optional assets. Test a cold offline launch after first visit, after visiting the collection/ranks screens, and after an update. Offline reload was not verified in this review.

P3: UI and game feel
--------------------

10. Keep the sky-island artwork and the warm table. Desktop has a clear arena; on mobile the board sits in the middle of a tall area with the reserve stacks far below. Try a tighter board/HUD composition and move Draw Rope Shape outside the playable area on every layout (desktop button currently overlaps the rope interior). Keep the top turn timer and player counts readable. Test 320px-wide portrait, landscape, and 4-6 players.

11. Offer a short first-turn tutorial: draw the aim reticle, explain why a snap returns stones, then let the player place one. The current one-line instruction is easy to follow but does not explain the snap penalty in the arena. Keep SAFE/TENSE/DANGER text and reinforce it with shapes for color-blind players. Make the incomplete daily reward button say "Complete challenge" or show disabled Claim until ready.

12. Improve input accessibility. The arena is a pointer-only canvas; Escape cancels aiming, but no keyboard aim/place interaction is exposed. Add a keyboard-accessible placement control with arrows, Enter and Escape, and announce turn/valid placement status. Respect reduced-motion preferences for the intro, loops and rank effects. Keep the actual physics playback consistent.

13. Add browser regression coverage. Existing unit tests cover the engine, presets and layout well, but do not exercise the full guest UI or production Worker. The release gate should include desktop/mobile guest starts, interrupted rope draw, restart during snap, invalid placement, bot timeout and offline reload. Then run two signed-in devices against a staging backend: room invitations, reconnect during a turn, simultaneous actions, timer expiry, matchmaking cancel, and rematch. Keep REST authoritative and check state parity after every turn. Do not run these against live accounts without a planned test session.

Suggested order: P1 first, then the restart and input fixes, then offline and multiplayer acceptance. Keep cosmetic and new game-mode work separate from those checks.
