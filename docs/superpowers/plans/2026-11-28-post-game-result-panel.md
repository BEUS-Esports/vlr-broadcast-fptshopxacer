# Post-Game Result Panel (#19.2, #19.3, #20) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** From the Graphics pages, operators can enter, draft and finalize the game score (next to Map Winner) and fetch or import the provider post-game report (on Post-Game). When an import is blocked, the screen says exactly why, next to the button.

**Architecture:** No new server actions. The Graphics pages reuse the Game page's existing `/admin/games/[gameId]?/saveDraft|finalize|postGame` actions through components extracted from the Game page. The management payload already loaded by `loadGraphicsControl` (`src/lib/server/services/graphics-control.ts:29-31`) is the same `loadGameManagement` result the Game page uses. One server change fixes the mapping rule that made some imports impossible.

**Tech Stack:** SvelteKit 3, Svelte 5 runes, Skeleton UI, Vitest (`*.svelte.test.ts`), Playwright.

**Spec:** GitHub issues #19 (sections 2 and 3) and #20.

## Global Constraints

- The Game page keeps every behavior it has today: Save draft, Finalize/Correct with the series confirm, Reopen, Outcome and Delete.
- Finalizing from Graphics shows the same `window.confirm` text as the Game page: `Record this final result? Current series: ${winsA}–${winsB}. The series will be recalculated.`
- Run the Svelte MCP `svelte-autofixer` on every new or changed `.svelte` file until it reports nothing (AGENTS.md).

## Review Focus

- Saved Riot IDs are swapped between two players, and the operator maps both rows manually. The import must be allowed (Task 1 test).
- The operator maps two provider rows to the same local player. The import stays blocked, and both rows say why (Task 1 test).
- Finalize on Graphics while the tournament is archived or the match has an exceptional result: the controls are disabled exactly as on the Game page (Task 4 test).
- Another operator edits the game during a review (revision moves): the review shows as stale right next to Confirm Import (Task 2 test via `importBlockers`).
- No game selected on Graphics: neither panel renders and nothing throws (Task 3 and Task 4 tests).

---

### Task 1: Manual mappings override Riot ID evidence

**Decision (confirmed by the user, 2026-11-28):** a manual mapping chosen by the operator wins over a saved Riot ID that points at someone else. Today that combination is flagged "contradictory" permanently. That is the likely cause of "even when setting the correct player selection, the UI would still not allow importing": a wrong or swapped saved Riot ID can never be overridden.

**Files:**
- Modify: `src/lib/server/post-game/review.ts:218-243` (row mapping loop)
- Modify: `src/lib/post-game/review.ts` (`PostGameReviewPlayer`)
- Test: `src/lib/server/post-game/review.test.ts`

**Interfaces:**
- Produces: `PostGameReviewPlayer` gains `problems: string[]` (the row-specific messages, which are also still pushed to `validation`) and `riotIdMatch: { playerId: string; displayName: string } | null` (the local player whose saved Riot ID exactly matches this row, when that differs from the mapped player).

- [ ] **Step 1: Write the failing tests** (use the existing `withManagementFixture`/`prepare`/`report()` helpers):
  - `it('lets manual mappings override swapped saved Riot IDs')`: swap `riotId` of local `a1` and `a2` in the fixture DB, create the review, then revise with `{ 0: 'a1', 1: 'a2' }`. Expect `canConfirm === true`, `players[0].mappingState === 'manual'` and `players[0].riotIdMatch?.playerId === 'a2'`.
  - `it('blocks two provider rows mapped to one local player and explains it on both rows')`: revise with `{ 0: 'a1', 1: 'a1' }`. Expect `canConfirm === false`, and both `players[0].problems` and `players[1].problems` to contain `'Mapped to the same local player as another provider row.'`
- [ ] **Step 2: Run them and confirm they fail.** `pnpm vitest run src/lib/server/post-game/review.test.ts`. Expected: FAIL (contradictory mapping, and no `problems` field).
- [ ] **Step 3: Implement the rule.** Process the rows in two passes. Pass 1: collect `manualClaims = new Set(Object.values(mappings))`. Pass 2, for each row: `local = manual ?? (exact.length === 1 && !manualClaims.has(exact[0].playerId) ? exact[0] : undefined)`. Mark a row `conflicting` only when `exact.length > 1` or when two rows resolve to the same `playerId`. A second pass over the resolved rows marks every member of a duplicate group, not just the later one. Push row messages to both `row.problems` and `validation`. The existing team-consistency checks (lines 346 and 360) stay as they are, so a cross-team mistake is still blocked.
- [ ] **Step 4: Run the whole file.** `pnpm vitest run src/lib/server/post-game/review.test.ts`. Expected: PASS, including the existing test `'requires manual mappings … blocks contradictory identity'` (its duplicate-Riot-ID case is still caught by the duplicate-evidence rule at line 201).
- [ ] **Step 5: Commit.** `git commit -m "fix(post-game): let operator mappings override saved Riot ID evidence"`

### Task 2: Explain import blockers where the operator is looking

**Files:**
- Modify: `src/lib/post-game/review.ts` (add `importBlockers`)
- Modify: `src/lib/components/admin/management/PostGameImport.svelte`
- Test: `src/lib/post-game/review.test.ts` (create it), `src/lib/components/admin/management/PostGameImport.svelte.test.ts`

**Interfaces:**
- Consumes: `PostGameReviewPlayer.problems` from Task 1.
- Produces: `importBlockers(review: PostGameReview, state: { stale: boolean; revising: boolean; resolutions: PostGameResolutions; replacement: boolean }): string[]`. An empty array means import is allowed. `canImport` in the component becomes `review && !importBlockers(...).length`.

- [ ] **Step 1: Write the failing unit tests.** One `it` per reason, each asserting the exact string:
  - stale: `'This review is out of date. Fetch the report again.'`
  - revising: `'Updating the preview with your mapping changes…'`
  - each `validation` entry that is not row-owned, as is
  - unresolved row N: `` `Provider player ${n} (${riotId ?? 'unknown'}) is not mapped to a lineup player.` ``
  - unresolved conflict: `` `Choose what to keep for ${displayName}'s ${scope}.` ``
  - replacement unchecked: `'Tick the replacement box to replace the existing report.'`
  - a clean review: `[]`
- [ ] **Step 2: Run them and confirm they fail.** `pnpm vitest run src/lib/post-game/review.test.ts`. Expected: FAIL, the function is not exported.
- [ ] **Step 3: Implement `importBlockers`.**
- [ ] **Step 4: Update the component.**
  1. Remove the "Review updated mappings" button. The mapping `<select>`'s `onchange` now calls `command('revise', { token, mappings })` straight away. `mappingDirty` becomes `revising` (true while that request is pending).
  2. Render `row.problems` and the `riotIdMatch` notice (`` `Saved Riot ID belongs to ${displayName}; your choice overrides it.` ``) inside each row, under its select.
  3. Render the `importBlockers` list as `<ul aria-label="Why import is blocked">` directly above Confirm Import.
  4. Split `message` by origin. Messages from discover or henrik render inside the HenrikDev section, spectra messages inside the ValoSpectra section, and import or discard messages under the Confirm button.
- [ ] **Step 5: Write component tests** in `PostGameImport.svelte.test.ts`, using its existing fetch-mocking pattern: changing a mapping posts `operation: 'revise'` with no button click; the blockers list renders the unresolved-row message next to Confirm Import; a discover failure message appears inside `region "HenrikDev source"`.
- [ ] **Step 6: Run the tests.** `pnpm vitest run src/lib/post-game src/lib/components/admin/management/PostGameImport.svelte.test.ts && pnpm playwright test tests/phase7-post-game.e2e.ts`. Expected: PASS. Update the e2e selectors that clicked "Review updated mappings".
- [ ] **Step 7: Commit.** `git commit -m "feat(post-game): auto-revise mappings and show import blockers beside Confirm"`

### Task 3: Provider import on the Post-Game graphic page

**Files:**
- Create: `src/lib/server/post-game/controls.ts`
- Modify: `src/routes/admin/games/[gameId]/+page.server.ts:35-60` (use the helper)
- Modify: `src/lib/server/services/graphics-control.ts:29-31`
- Modify: `src/lib/components/admin/graphics/GraphicEditors.svelte:78-92`
- Test: `src/lib/server/post-game/actions.test.ts` (or a new `controls.test.ts` beside it), `tests/phase7-post-game.e2e.ts`

**Interfaces:**
- Produces: `postGameControls(management: Awaited<ReturnType<typeof loadGameManagement>>, config: Awaited<ReturnType<typeof loadPostGameConfig>>): PostGameControls`. This is the body moved from the Game page load. `loadGraphicsControl` returns `management.postGame` from it.

- [ ] **Step 1: Write the failing tests.** A unit test that `postGameControls` lists only lineup players with a Riot ID as anchors (move or copy the existing expectations). An e2e step in `phase7-post-game.e2e.ts`: open `/admin/graphics/post-game` and expect `region "HenrikDev source"` with a "Fetch Recent Matches" button.
- [ ] **Step 2: Run them and confirm they fail.**
- [ ] **Step 3: Implement.** Move the code, call it from both loads, and pass `postGame={management.postGame}` to `PostGameEditor` in `GraphicEditors.svelte`. `PostGameImport` already posts to the absolute `/admin/games/${gameId}?/postGame`, so no action changes are needed.
- [ ] **Step 4: Run the tests.** `pnpm vitest run src/lib/server/post-game && pnpm playwright test tests/phase7-post-game.e2e.ts`. Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(graphics): fetch provider post-game reports from the Post-Game page"`

### Task 4: Score entry beside Map Winner

**Files:**
- Create: `src/lib/components/admin/management/GameResultEditor.svelte`
- Modify: `src/routes/admin/games/[gameId]/+page.svelte:33-40,171-219` (replace with the component)
- Modify: `src/lib/components/admin/graphics/MapWinnerControl.svelte`
- Modify: `src/lib/components/admin/graphics/GraphicControls.svelte:104` (pass `management`)
- Test: `src/lib/components/admin/graphics/MapWinnerControl.svelte.test.ts`, `tests/phase5.1-workflow.e2e.ts`

**Interfaces:**
- Produces: `GameResultEditor` with props:

```ts
{
	game: { id: string; number: number; revision: number; scoreA: number | null; scoreB: number | null; resultType: string | null };
	match: { revision: number; resultType: string | null };
	teamA: { name: string }; teamB: { name: string };
	series: { winsA: number; winsB: number };
	archived: boolean;
	compact?: boolean; // Graphics layout: inline boxes, short labels, no helper paragraph
}
```

  It posts to `` `/admin/games/${game.id}?/finalize` ``, with `` formaction=`/admin/games/${game.id}?/saveDraft` ``. Blocking rules are moved verbatim from the Game page (`blocked = archived || exceptional match`; `exceptionalGame` disables score input and Finalize).

- [ ] **Step 1: Write the failing tests** in `MapWinnerControl.svelte.test.ts`:
  - with `management` given, it renders two score inputs labelled `` `${teamA.name} score` `` / `` `${teamB.name} score` ``, a "Save draft scores" button and a "Finalize result" button, and no longer renders "No result saved for this game yet";
  - clicking Finalize calls `window.confirm` with the series text, and cancelling submits nothing;
  - with `archived: true`, the inputs and buttons are disabled.
- [ ] **Step 2: Run them and confirm they fail.** `pnpm vitest run src/lib/components/admin/graphics/MapWinnerControl.svelte.test.ts`.
- [ ] **Step 3: Extract `GameResultEditor`.** Move the Game page markup and `confirmResult` into it. The Game page renders `<GameResultEditor …/>` in the same section, so its tests keep passing.
- [ ] **Step 4: Update `MapWinnerControl`.** Accept `management: GraphicsControlData['management']`. In one row, render `GameResultEditor compact`, then the Map winner button. Keep the "Use Update … to publish the result first" hint and the winner summary line. Drop the "No result saved" text.
- [ ] **Step 5: Run the tests.** `pnpm vitest run src/lib/components/admin && pnpm playwright test tests/phase5.1-workflow.e2e.ts tests/phase3-management.e2e.ts`. Expected: PASS. Add an e2e step: on `/admin/graphics/player-lineup`, enter 13 and 9, Finalize, accept the dialog, and expect the Map winner button to become enabled after Update.
- [ ] **Step 6: Commit.** `git commit -m "feat(graphics): enter and finalize game scores beside Map Winner"`
