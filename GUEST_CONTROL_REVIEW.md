Guest control review
====================

Tested local guest play at upstream 18a850a with the pending gameplay fixes from 4c395b5. The seven findings below still occurred with those fixes present. No hosted service or real account was used.

| Priority | Steps | Observed | Expected |
| --- | --- | --- | --- |
| High | Open Daily Tasks, start solo practice, pause before placing a magnet and exit. | Games played goes from 0 to 1. The start handler records a loss, XP and currency before play. | Starting or abandoning practice should not record a finished game. Score it at the result only. |
| High | Decline Share Profile, then choose Invite Friend to Room as a guest and cancel sign in. | The profile records two invites and one hosted room. Neither happened. | Count a share, room or delivered invite only after its operation succeeds. |
| Medium | Open Notifications, Settings or Private Room, then press Tab and Escape. | Focus can move behind the overlay. Escape does not dismiss it. At 844 by 390, Settings also kept Done out of reach in the tested layout. | Keep focus inside, allow Escape and keep dismissal reachable on short screens. |
| Medium | Type AB into the private room code field. | Join Room looks enabled. Clicking it does nothing. | Do not offer to join until all six characters are present. |
| Medium | On Daily Tasks, choose today's puzzle with the backend unavailable. | The failure text appears only after returning to Home. | Show the result next to the puzzle action and let the player retry. |
| Medium | Save a new guest display name, then reload. | The screen confirms the save but reverts to Alex M. | Keep the saved guest name on this device. |
| Medium | On Profile, uncheck the privacy agreement and leave the tab. Return. | A prechecked agreement reappears with no policy to read. | Do not present a default checked box as consent. |

What worked
-----------

Desktop navigation and collapse, mobile navigation, local player count and setup options, guest sign-in gates, reward claiming, profile search with no backend, achievement filters, rank tile selection, surface and collection filters were exercised in Chromium. The rank check selected all 41 tiles. No uncaught page error appeared in these runs.

The existing browser suite passed local starts at 1366 by 768, 390 by 844, 320 by 640 and 844 by 390, plus the stalled bot regression. It covers keyboard placement, cancel, restart and offline reload. The build, type check and 136 unit tests passed on the combined checkout. The defects above were visible despite those passes.

Limits
------

No live multiplayer, Google sign-in, push delivery or physical haptics were tested. Share cancellation used a browser stub. Testing collection filters is not proof that every cosmetic purchase works. Short landscape overlay failures blocked some later clicks in that pass. Results describe Chromium with synthetic local data, not every device.
