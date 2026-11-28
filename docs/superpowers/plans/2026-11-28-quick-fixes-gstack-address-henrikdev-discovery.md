# Quick Fixes: GStack Address (#17) and HenrikDev Discovery (#19.1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Operators can type a GStack address as `IP:port` (or any URL form) and see the real reason when Settings rejects input; HenrikDev "Fetch Recent Matches" works for players whose history contains non-5v5 matches.

**Architecture:** GStack gets its own lenient address normalizer in the live config layer. Settings validation errors become `SaveError('invalid', …)` with static, value-free messages, so the Settings action can show them without echoing secrets. HenrikDev candidate decoding skips matches that fail the strict 5v5 decoder instead of failing the whole list.

**Tech Stack:** SvelteKit 3, TypeScript, Vitest, Playwright.

**Spec:** GitHub issues #17 and #19 (section 1), plus the operator's note: "57780 = http, 57781 = https, requires trusting self-signed HTTPS cert from GStack".

## Global Constraints

- Error messages returned to the browser must never contain submitted values (the form carries the Spectra access key and the HenrikDev API key).
- GStack ports: HTTP `57780`, HTTPS `57781`. WebSocket ports are derived in `src/lib/server/live/transport.ts:183-185` (`57770` ws / `57773` wss) and stay unchanged.
- Do not loosen Spectra-host or HenrikDev-host validation (out of scope). They only get the clearer errors.

## Review Focus

- `192.168.1.20` with no port → `http://192.168.1.20:57780/` (GStack never serves on 80/443). Test in Task 1.
- Pasted `http://192.168.1.20:57780/livenow?x=1` → `http://192.168.1.20:57780/`. Test in Task 1.
- `user:pass@host` is still rejected, and the error does not echo it. Test in Task 1 and the e2e in Task 2.
- A history where **every** match is non-5v5 → empty list and the existing "No recent matches found." message, not a 400. Test in Task 3.
- An HTTP error envelope (429/401) still fails the whole discovery with its own code. Only per-match decode failures are skipped. Test in Task 3.

---

### Task 1: Lenient GStack address normalizer

**Files:**
- Modify: `src/lib/server/live/config.ts` (`endpoint` at lines 24-43, `normalizeConfig` line 78)
- Test: `src/lib/server/live/config.test.ts`

**Interfaces:**
- Produces: `gstackAddress(value: unknown): URL`, exported from `src/lib/server/live/config.ts`. `normalizeConfig(...).gstackUrl` becomes `gstackAddress(value.gstackUrl).href`.

- [ ] **Step 1: Write the failing tests** in `config.test.ts`, in a `describe('gstackAddress')` table:

```ts
it.each([
	['192.168.1.20:57780', 'http://192.168.1.20:57780/'],
	['192.168.1.20', 'http://192.168.1.20:57780/'],
	['192.168.1.20:57781', 'https://192.168.1.20:57781/'],
	['https://192.168.1.20', 'https://192.168.1.20:57781/'],
	['http://192.168.1.20:57780/livenow?x=1#y', 'http://192.168.1.20:57780/'],
	['  gstack-pc.local:57780  ', 'http://gstack-pc.local:57780/'],
	['http://localhost:57780/', 'http://localhost:57780/']
])('normalizes %s', (input, expected) => expect(gstackAddress(input).href).toBe(expected));
it.each(['', 'http://user:pass@192.168.1.20:57780', 'ftp://192.168.1.20', 'not a host!!', 42])(
	'rejects %s with a value-free SaveError',
	(input) => {
		expect(() => gstackAddress(input)).toThrow(SaveError);
		expect(() => gstackAddress(input)).toThrow(/^GStack address:/);
	}
);
```

- [ ] **Step 2: Run them and confirm they fail.** `pnpm vitest run src/lib/server/live/config.test.ts`. Expected: FAIL, `gstackAddress` is not exported.

- [ ] **Step 3: Implement `gstackAddress`.** Trim the input. If it has no `scheme://` prefix, prepend `https://` when the text ends in `:57781`, otherwise `http://`. Parse it with `new URL`. Reject a non-http(s) protocol and any username or password. Ignore path, query and hash. If the port is empty, set it to `57780` (http) or `57781` (https). Return `new URL(url.origin + '/')`. Every throw is `new SaveError('invalid', 'GStack address: enter the GStack PC IP and port, for example 192.168.1.20:57780.')`. The credentials case uses `'GStack address: remove the user name and password.'`. Add the comment `// shortcut: an explicit :80/:443 is erased by URL parsing and becomes 57780/57781; add a separate port field if GStack is ever reverse-proxied.` Leave `endpoint` in place for the Spectra host.

- [ ] **Step 4: Run the tests.** Same command. Expected: PASS, and the existing `config.test.ts` cases still pass.

- [ ] **Step 5: Commit.** `git commit -m "fix(live): accept GStack IP:port addresses and pasted /livenow URLs"`

### Task 2: Show the real Settings validation error

**Files:**
- Modify: `src/lib/server/live/config.ts` (the throws in `endpoint` and `normalizeConfig`). Change them to `SaveError('invalid', <same message>)`.
- Modify: `src/lib/server/settings/providers.ts` (the throws in `host`, `boundedInteger` and `normalizeProviderSettings`). Change them to `SaveError('invalid', …)`. Change "settings changed" at lines 300-302 and 337 to `SaveError('stale', …)`.
- Modify: `src/lib/server/live/runtime.ts:91,98`. Use `SaveError('stale', …)` and `SaveError('invalid', …)`.
- Modify: `src/routes/admin/settings/+page.server.ts:44-50`
- Modify: `src/routes/admin/settings/+page.svelte:145-160` (the GStack section)
- Modify: `docs/LIVE-PROVIDERS.md` (GStack section)
- Test: `tests/phase6-live.e2e.ts:151-160`

**Interfaces:**
- Consumes: `gstackAddress` from Task 1, and `SaveError` from `src/lib/server/services/save-error.ts`.

- [ ] **Step 1: Update the e2e test.** At `tests/phase6-live.e2e.ts:160`, replace the `'Could not save provider settings'` expectation with `toContainText('GStack address: remove the user name and password.')`. Keep the `not.toContain(secret)` assertions. Add a second case after it: fill `Server address` with `127.0.0.1:${address.port}` (no scheme) and expect the save to return OK. This replaces the `http://127.0.0.1:${address.port}` fill at line 174.

- [ ] **Step 2: Run it and confirm it fails.** `pnpm playwright test tests/phase6-live.e2e.ts`. Expected: FAIL on the alert text, and on the no-scheme input, which the browser blocks because the field is `type="url"`.

- [ ] **Step 3: Return the message.** In the action's `catch (cause)`, return `fail(400, { error: cause instanceof SaveError ? cause.message : <existing generic text> })`. Keep the existing comment about never echoing the form.

- [ ] **Step 4: Update the GStack field.** Use `type="text"`, label `GStack PC address`, `placeholder="192.168.1.20:57780"` and `autocomplete="off"`. Keep `aria-label="Server address"` so the tests keep working. Replace the help text with: "Enter the GStack PC's IP and port. Use 57780 for HTTP (recommended on LAN) or 57781 for HTTPS. HTTPS uses GStack's self-signed certificate, which this server must trust (see docs/LIVE-PROVIDERS.md)." Move `{#if form?.error}` (currently line 242) to just above the Save buttons, so it sits next to the button the operator pressed.

- [ ] **Step 5: Document HTTPS trust.** In `docs/LIVE-PROVIDERS.md`, add a GStack LAN subsection. The broadcast server makes the GStack connection, not the browser. So for 57781/57773, export GStack's certificate and start the server with `NODE_EXTRA_CA_CERTS=/path/to/gstack.pem`. Trusting the certificate in the operator's browser has no effect. Plain HTTP 57780 needs no setup.

- [ ] **Step 6: Run the tests.** Run `pnpm playwright test tests/phase6-live.e2e.ts && pnpm vitest run src/lib/server/settings src/lib/server/live`. Expected: PASS.

- [ ] **Step 7: Commit.** `git commit -m "fix(settings): show the actual provider-settings validation error"`

### Task 3: Skip non-5v5 matches in HenrikDev discovery

**Files:**
- Modify: `src/lib/server/post-game/providers/henrikdev.ts:8-29` (`decodeHenrikCandidates`)
- Modify: `src/lib/server/post-game/providers/fixtures.ts` (add a `deathmatch` fixture)
- Test: `src/lib/server/post-game/providers/providers.test.ts`

**Interfaces:**
- Produces: `decodeHenrikCandidates(value, limit)` keeps its signature. Matches that throw `PostGameProviderError` while being decoded individually are dropped.

- [ ] **Step 1: Add the fixture.** Add `deathmatch` to `fixtures.ts`, built from `completedMatch.data` with 14 players and `teams: []`. This is the v4 shape for Deathmatch.

- [ ] **Step 2: Write the failing tests.**

```ts
it('skips non-5v5 history entries instead of failing discovery', () => {
	const body = { status: 200, data: [deathmatch.data, completedMatch.data] };
	expect(decodeHenrikCandidates(body, 5).map((c) => c.externalMatchId)).toEqual([
		completedMatch.data.metadata.match_id
	]);
});
it('returns no candidates when every history entry is non-5v5', () => {
	expect(decodeHenrikCandidates({ status: 200, data: [deathmatch.data] }, 5)).toEqual([]);
});
it('still fails the whole discovery for a provider error envelope', () => {
	expect(() => decodeHenrikCandidates(rateLimit, 5)).toThrow(PostGameProviderError);
});
```

- [ ] **Step 3: Run them and confirm they fail.** `pnpm vitest run src/lib/server/post-game/providers/providers.test.ts`. Expected: the first two FAIL with `malformed`.

- [ ] **Step 4: Implement.** Replace `.map(decode…)` with a `flatMap` that returns `[]` when the decode throws a `PostGameProviderError`, and rethrows anything else. Do this before sorting and slicing. Keep the `envelope`/array guard as is, so envelope errors still throw.

- [ ] **Step 5: Run the tests.** Same command. Expected: PASS.

- [ ] **Step 6: Commit.** `git commit -m "fix(post-game): skip non-5v5 matches when discovering HenrikDev candidates"`
