# Observed-Player Camera Output (#18) Design and Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **Layout correction (2026-12-10):** the output is the in-game camera box, not full screen: a 313×176 16:9 box at x=476, y=752 on the transparent 1920×1080 canvas (Spectra's player-cam position). Wherever the plan below says the camera or fallback fills the 1920×1080 frame, read "fills that box". The user chose vb=2000 for it (Decision 4 said 2500) and wants a name bar (name, K/D/A, side accent) like Spectra's, overriding the "no name plate" part of Decision 2 for the box.

> **Status:** All design questions are decided (see Decisions). Task 0 is done: the 2026-12-05 capture pinned the format as 1-based (`TeamLeft|1`..`TeamRight|5`).

**Goal:** A new OBS browser-source URL, `/gfx/live/player-camera` (1920×1080, transparent background), always shows the player the in-game observer is currently spectating. It shows that player's booth camera when the camera is live, and otherwise their player image fitted into the 16:9 frame.

**Architecture:**

- **Provider layer:** Spectra already maps `isObserved` to `LivePlayerState.observed` (`src/lib/server/live/providers/spectra.ts:72`). GStack accumulates `PlayerPOV` (`src/lib/server/live/providers/gstack.ts:38,284`) but drops it. Map it to `observed` the same way.
- **Pure selector:** resolves observed live player → mapped local `playerId` → lineup slot → booth and seat, reusing `boothViews` (`src/lib/cameras/booths.ts`).
- **Output page:** mounts all 10 seat iframes once (as the GStack Champions-2025 HUD does, `docs/GStackHUD/Champions-HUD-2025/Console.html:543-553`) and only toggles which one is visible. Switching is then instant, with no reconnect. VDO.Ninja's iframe `postMessage` join/leave events decide between camera and fallback image.

**Tech Stack:** SvelteKit 3, Svelte 5, the existing live SSE (`/api/live-game/events`, `src/lib/live/client.ts`) and broadcast SSE, VDO.Ninja iframe API (`docs/docs.vdo.ninja.llms.txt:132-137`).

**Spec:** GitHub issue #18. User notes:

- GStack sends `PlayerPOV` **only** when the Expansion Client is running with Observer Mode on.
- Format, **confirmed from `docs/livenow_2026-12-05_1630.ndjson`** (12,753 snapshots): `TeamLeft|<1-5>` or `TeamRight|<1-5>`.

## What is confirmed vs. not

- **Format (was unconfirmed, now pinned):** see the correction below. Our own fixture is `PlayerPOV: ''` (`src/lib/live/fixtures.ts:166`), and none of the bundled HUDs read it. The Champions-2025 HUD switches cameras from operator hotkeys (`SwitchButton` in `Extra.js:739`), not from `PlayerPOV`.
- **Off-by-one risk:** GStack player records are `Player1`..`Player5` (`gstack.ts:428`), but the expected POV position is `0-4`, but the real capture is 1-based, so `slot = n` with no offset.

- CORRECTION (2026-12-10): the GStack CEO's `0-4` note was wrong. In the real capture the number is 1-5, `|0` never appears and `|5` appears ~1,400 times, so `|n` maps straight to `Player{n}` (no +1). The capture never shows an empty, absent or flycam value, so flycam blanking is untested and GStack may hold the last player.

## Decisions (user, 2026-11-28)

1. **No observed player → blank.** The output is fully transparent whenever no player is being spectated: flycam, observer not on any of the 10 players, no `PlayerPOV` data (Observer Mode off or Expansion Client not running), or a Spectra state with no `isObserved` player. There is no hold-last. The fallback player image is only for a spectated player whose seat camera is not live.
2. **Fallback fills the whole frame from the head down.** Show the player portrait with `object-fit: cover; object-position: top center` inside the 16:9 stage, with `overflow: hidden` on the stage. The top of the portrait (the head) is always visible; the rest is cropped at the bottom and sides. No name plate.
3. **Muted.** The sender push links already carry `&noaudio`. The viewer links keep `noaudio` as well, which costs nothing and stays muted if a sender link is ever wrong.
4. **All 10 stay connected, at a moderate bitrate.** Following `docs/vdo.ninja-cameras-tips-lol.md` §3.8 ("Candidate fixed-view P2P URLs") and §3.2 (keep-warm), every seat iframe stays mounted and connected. Hidden ones are only hidden with CSS, which (per §3.2) does not reduce their bitrate; this cost is accepted. The view link is `view=<seat>&room&password&scene=0&cleanoutput&transparent&disablehotkeys&noaudio&waitmessage=&codec=h264&vb=2500`. 2500 kbps is the top of the doc's suggested 1000–2500 range, because this output fills a 1920×1080 frame rather than a small HUD box. Use the value 2500 directly in `programViewUrl`, with this comment: `// shortcut: fixed vb=2500 (tips doc §3.8 range); tune after the multi-PC test in tips doc §5.`
5. **Staggered startup** (tips doc §3.5, cheap to do): mount the 10 iframes one at a time, 300 ms apart, after the first render. This spreads out the startup work that froze the earlier LoL HUD.

## Global Constraints

- The output page needs the VDO.Ninja room password to build view links. It is decrypted only server-side in this route's `+page.server.ts`, the same way `/admin/player-cameras` loads it. Note in `docs/BROADCAST-OPERATIONS.md` that the output URL must stay on the LAN.
- A secure context is required (memory: plain-HTTP LAN hosting blanks VDO.Ninja iframes). The page must show the same "needs HTTPS or localhost" warning as `/admin/player-cameras` when `!window.isSecureContext`. The warning shows only in a browser preview; the OBS output stays transparent.
- **Warm-load pool (hard requirement, user 2026-11-28):** all 10 seat streams load when the page opens. After that, choosing which one shows only changes reactive state (`$state`/`$derived`) and CSS; the way it is hidden is up to the implementer. To hold this:
  - Render the pool as `{#each seatIds as seat (seat)}` over the **fixed** 10 seat IDs, so an iframe's `src` depends only on its seat, `room` and `password` (server-loaded), never on lineups, booth assignment, live state or the observed player.
  - Put no `{#if}` or `{#key}` around the pool that depends on live state, the broadcast snapshot, the connection, or the observed player. The blank state hides the pool; it does not remove it.
  - Only a change to the saved camera room or password may reload a camera.
  - Prefer a hiding method that keeps hidden frames rendering, such as stacking all 10 with `opacity: 0` on the inactive ones. Chromium may throttle `display: none` cross-origin iframes, which could delay the first frame after a swap. Check the swap in OBS during the first multi-PC test.
- The static route `src/routes/gfx/live/player-camera/` must take precedence over `src/routes/gfx/live/[graphic]` (SvelteKit ranks static segments first). Verify with a test.

## Review Focus

- A booth swap or lineup edit during a live game moves which seat shows for a player, without reloading any camera (Task 3 warm-pool test).
- Two players flagged `observed: true` at once (provider glitch): treat as no observed player, not "the first one" (Task 2 test).
- The observed live player is not mapped to a local player (mapping incomplete): fallback with the provider's `observedName` and no camera (Task 2 test).
- Booths swapped (`liveControls.boothsSwapped`): the camera follows the booth the team actually sits in (Task 2 test via `boothViews`).
- The provider disconnects, or live state becomes `null`: go transparent immediately (Task 3 test).
- The observer goes from a player to flycam between rounds: the output blanks on that update and comes back on the next spectated player. The flicker is accepted by decision (Task 3 test).
- A seat iframe reports "left" while that seat is visible: switch to the fallback within one event; switch back on "joined" (Task 3 test).

---

### Task 0: Capture and pin the GStack `PlayerPOV` format

**Files:**

- Modify: `src/lib/live/fixtures.ts:166`
- Modify: `docs/LIVE-PROVIDER-TRANSPORT.md:484` (document the confirmed format)

- [ ] **Step 1:** With the GStack main device plus the Expansion Client in Observer Mode, connect, open Graphics → In-Game → View Data, and record the raw `PlayerPOV` for: left player 1, left player 5, right player 1, right player 5, and one capture with Observer Mode off (field absent).
- [ ] **Step 2:** Write the confirmed grammar and the slot mapping into the transport doc, and set the fixture to a real value (done: `'TeamLeft|1'`).
- [ ] **Step 3: Commit.** `git commit -m "docs(live): pin the GStack PlayerPOV format from a real capture"`

### Task 1: Map GStack `PlayerPOV` to `observed`

**Files:**

- Modify: `src/lib/server/live/providers/gstack.ts` (`normalizeGStack`, ~line 440-500)
- Test: `src/lib/server/live/providers/gstack-deltas.test.ts`, `src/lib/server/live/providers/normalizers.test.ts`

**Interfaces:**

- Produces: `parsePlayerPov(raw: unknown): { side: 'left' | 'right'; slot: 1 | 2 | 3 | 4 | 5 } | null` (exported for tests, using the Task 0 grammar). `normalizeGStack` sets `observed = true` on that player and `false` on the other nine. When the field is absent, empty or unparseable, it sets all ten to `null` and adds an `issues` entry only when the value is present but unparseable.

- [ ] **Step 1: Write the failing tests:**
  - `'TeamLeft|1'` → left slot 1 observed;
  - `'TeamRight|5'` → right slot 5 observed, all others `false`;
  - the field missing → all `null`, no issue;
  - `'garbage'` → all `null` plus one issue;
  - a WS `Scoreboard` delta carrying only `PlayerPOV` moves the observed flag.
- [ ] **Step 2: Run them and confirm they fail.** `pnpm vitest run src/lib/server/live/providers`.
- [ ] **Step 3: Implement it, then run the tests.** Expected: PASS.
- [ ] **Step 4: Commit.** `git commit -m "feat(live): map GStack PlayerPOV to the observed player"`

### Task 2: Observed-camera selector

**Files:**

- Create: `src/lib/cameras/observed.ts`
- Test: `src/lib/cameras/observed.test.ts`

**Interfaces:**

- Produces:

```ts
export type ObservedCamera = {
	playerId: string | null;
	name: string | null; // local display name, else provider observedName
	portraitPath: string | null;
	team: { name: string; logoPath: string | null } | null;
	seatId: SeatId | null; // null when unmapped or no booth/slot
};
export function observedCamera(
	state: LiveGameState | null,
	snapshot: Pick<BroadcastPreparedSnapshot, 'booths' | 'competition' | 'teams' | 'lineups'>
): ObservedCamera | null; // null when zero or more than one player is observed
```

Seat lookup: find the `snapshot.lineups` row for `playerId` (its `entryId` and `slot`), then take the seat from `boothViews(snapshot)` for the booth whose entry matches.

- [ ] **Step 1: Write the failing tests:** each Review Focus item tagged Task 2, plus the normal case (Team A slot 3 observed → `BOOTH1_S3`; with booths swapped → `BOOTH2_S3`).
- [ ] **Step 2: Run them, implement, and run them again.** `pnpm vitest run src/lib/cameras`. Expected: PASS.
- [ ] **Step 3: Commit.** `git commit -m "feat(cameras): resolve the observed player's booth seat"`

### Task 3: `/gfx/live/player-camera` output

**Files:**

- Create: `src/routes/gfx/live/player-camera/+page.server.ts` (loads `loadCameraSettings()`: room and password)
- Create: `src/routes/gfx/live/player-camera/+page.svelte`
- Create: `src/lib/broadcast/PlayerCameraOutput.svelte` (the component under test)
- Modify: `src/lib/cameras/vdo-ninja.ts` (add `programViewUrl(seat, room, password)`, built with the existing `link()` helper from the exact parameters in Decision 4)
- Test: `src/lib/cameras/vdo-ninja.test.ts` (`programViewUrl('BOOTH1_S3', room, password)` contains `vb=2500`, `codec=h264`, `noaudio`, `transparent`, `scene=0` and no `scale`)
- Test: `src/lib/broadcast/PlayerCameraOutput.svelte.test.ts`, `tests/player-cameras.e2e.ts`

**Interfaces:**

- Consumes: `observedCamera` (Task 2), `createLiveClient` (`src/lib/live/client.ts`), and the layout-free broadcast client (`createBroadcastClient`).

- [ ] **Step 1: Write the failing tests.**
  - Component: it renders 10 iframes with `programViewUrl` sources, and only the observed seat's iframe is visible.
  - When `observedCamera(...)` returns `null`, every iframe is hidden and nothing else renders (transparent page). The iframes stay mounted so the next switch is instant.
  - Iframes mount one at a time: with fake timers, 1 after the first tick and 10 after 2.7 s.
  - Warm pool: after all 10 have mounted, keep references to the 10 iframe elements and their `src` values. Then run, in order: observed player A → B, booth swap, a lineup change, live state → `null` (blank), live state back, broadcast reconnect. After each step, the same 10 element objects are still in the document with unchanged `src` (`toBe` identity, not just equal markup). Only the `room` prop changing may alter `src`.
  - The fallback `<img>` has computed `object-fit: cover` and `object-position` with a top vertical position. Its stage has `overflow: hidden`.
  - A `postMessage` "left" event for the visible seat, from origin `VDO_NINJA_ORIGIN` only, shows the fallback portrait with the name. "joined" restores the camera. Messages from other origins are ignored.
  - e2e: `/gfx/live/player-camera` returns 200 and does not hit the `[graphic]` 404.
- [ ] **Step 2: Run them and confirm they fail.** `pnpm vitest run src/lib/broadcast/PlayerCameraOutput.svelte.test.ts`.
- [ ] **Step 3: Implement.** Take the exact VDO.Ninja event names from the "Detecting User Joins / Disconnects" doc linked at `docs/docs.vdo.ninja.llms.txt:133`, and record them in a code comment with that link. Use a transparent background and an absolutely positioned 16:9 stage filling 1920×1080.
- [ ] **Step 4: Run the tests.** `pnpm vitest run src/lib/broadcast src/lib/cameras && pnpm playwright test tests/player-cameras.e2e.ts`. Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(gfx): observed-player camera output"`

### Task 4: Operator access and docs

**Files:**

- Modify: `src/routes/admin/player-cameras/+page.svelte` (a "Program output: observed player" row with a Copy URL button, reusing `copy()`)
- Modify: `docs/BROADCAST-OPERATIONS.md` (OBS setup: 1920×1080 browser source, "Shutdown source when not visible" off so the 10 streams stay warm, GStack Observer Mode requirement, and a pointer to the diagnostics checklist in `docs/vdo.ninja-cameras-tips-lol.md` §5 for the first multi-PC test)
- Test: `tests/player-cameras.e2e.ts`

- [ ] **Step 1:** Write a failing e2e test that the copy button copies `${origin}/gfx/live/player-camera`. Implement it and run `pnpm playwright test tests/player-cameras.e2e.ts`. Expected: PASS.
- [ ] **Step 2: Commit.** `git commit -m "docs(cameras): observed-player output setup"`
