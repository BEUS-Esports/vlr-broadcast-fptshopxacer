import { expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import type { BroadcastSnapshot } from '#lib/broadcast/types.ts';
import { preparedSnapshot } from '#lib/broadcast/templates/test-snapshot.ts';
import MapWinnerControl from './MapWinnerControl.svelte';
import type { GraphicsControlData } from './GraphicsWorkspace.svelte';

const management = (
	archived = false,
	gameResult: string | null = null,
	matchResult: string | null = null
) =>
	({
		game: { id: 'g1', number: 1, revision: 3, scoreA: null, scoreB: null, resultType: gameResult },
		match: { revision: 2, resultType: matchResult, teamAEntryId: 'a', teamBEntryId: 'b' },
		entries: [
			{ id: 'a', name: 'Alpha' },
			{ id: 'b', name: 'Bravo' }
		],
		series: { winsA: 1, winsB: 0 },
		tournament: { archivedAt: archived ? 1 : null }
	}) as unknown as NonNullable<GraphicsControlData['management']>;

function withGame(game: Partial<NonNullable<BroadcastSnapshot['game']>>): BroadcastSnapshot {
	const base = preparedSnapshot();
	return { ...base, game: { ...base.game!, ...game } };
}
const button = (view: ReturnType<typeof render>) =>
	view.container.querySelector<HTMLButtonElement>('button')!;

it('disables Map winner until the game has a saved winner', () => {
	const view = render(MapWinnerControl, {
		live: withGame({ winnerEntryId: null }),
		management: null
	});
	expect(button(view).textContent).toContain('Map winner');
	expect(button(view).disabled).toBe(true);
});

it('renders nothing for score entry without a selected game', () => {
	const view = render(MapWinnerControl, {
		live: withGame({ winnerEntryId: null }),
		management: null
	});
	expect(view.container.querySelector('input:not([type=hidden])')).toBeNull();
});

it('shows the saved winner and score beside the button', () => {
	const live = withGame({
		number: 2,
		map: { ...preparedSnapshot().game!.map!, displayName: 'Ascent' },
		scoreA: 13,
		scoreB: 9,
		resultType: 'normal',
		winnerEntryId: 'a'
	});
	const view = render(MapWinnerControl, { live, management: null });
	expect(view.container.textContent).toContain('Game 2 · Ascent');
	expect(view.container.textContent).toContain('Team a won 13–9');
	expect(button(view).disabled).toBe(false);
});

it('shows 13–0 for the advancing team and never names forfeits or walkovers', () => {
	const view = render(MapWinnerControl, {
		management: null,
		live: withGame({ scoreA: null, scoreB: null, resultType: 'forfeit', winnerEntryId: 'b' })
	});
	expect(view.container.textContent).toContain('Team b won 13–0');
	expect(view.container.textContent).not.toMatch(/forfeit|walkover/i);
});

it('marks Map winner pressed while winner mode is live', () => {
	const base = withGame({ scoreA: 13, scoreB: 9, resultType: 'normal', winnerEntryId: 'a' });
	const view = render(MapWinnerControl, {
		management: null,
		live: { ...base, liveControls: { ...base.liveControls, lineupTeams: 'winner' } }
	});
	expect(button(view).getAttribute('aria-pressed')).toBe('true');
});

it('blocks Map winner while Lineup is on air with a result that is not published yet', () => {
	const live = withGame({ scoreA: 13, scoreB: 9, resultType: 'normal', winnerEntryId: 'a' });
	const published = { ...live, game: { ...live.game!, winnerEntryId: null } };
	const view = render(MapWinnerControl, {
		management: null,
		live: {
			...live,
			controls: {
				...live.controls,
				visibility: { ...live.controls.visibility, 'player-lineup': true }
			},
			publications: { ...live.publications, 'player-lineup': published }
		}
	});
	expect(button(view).disabled).toBe(true);
	expect(view.container.textContent?.replace(/\s+/g, ' ')).toContain(
		'Use Update or Update Live on Player Lineup to publish the result first'
	);
});

it('blocks Map winner while Lineup is live on the composite with a stale capture', () => {
	const live = withGame({ scoreA: 13, scoreB: 9, resultType: 'normal', winnerEntryId: 'a' });
	const published = { ...live, game: { ...live.game!, winnerEntryId: null } };
	const view = render(MapWinnerControl, {
		management: null,
		live: {
			...live,
			composite: {
				visibility: { ...live.composite.visibility, 'player-lineup': true },
				publications: { ...live.composite.publications, 'player-lineup': published }
			}
		}
	});
	expect(button(view).disabled).toBe(true);
	expect(view.container.textContent).toContain('Update Live on Player Lineup');
});

it('enters, drafts and finalizes scores beside Map winner', async () => {
	const view = render(MapWinnerControl, {
		live: withGame({ winnerEntryId: null }),
		management: management()
	});
	await expect
		.element(page.getByRole('textbox', { name: 'Alpha score', exact: true }))
		.toBeVisible();
	await expect
		.element(page.getByRole('textbox', { name: 'Bravo score', exact: true }))
		.toBeVisible();
	await expect
		.element(page.getByRole('button', { name: 'Save draft scores', exact: true }))
		.toBeVisible();
	await expect
		.element(page.getByRole('button', { name: 'Finalize result', exact: true }))
		.toBeVisible();
	expect(view.container.textContent).not.toContain('No result saved for this game yet');
	const forms = [...view.container.querySelectorAll('form')];
	expect(forms.some((form) => form.getAttribute('action') === '/admin/games/g1?/finalize')).toBe(
		true
	);
	expect(view.container.querySelector('button[formaction]')?.getAttribute('formaction')).toBe(
		'/admin/games/g1?/saveDraft'
	);
});

it('confirms the series text before finalizing and submits nothing when cancelled', async () => {
	const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
	let submitted = false;
	const view = render(MapWinnerControl, {
		live: withGame({ winnerEntryId: null }),
		management: management()
	});
	view.container.addEventListener('submit', (event) => {
		submitted = true;
		event.preventDefault();
	});
	await page.getByRole('button', { name: 'Finalize result', exact: true }).click();
	expect(confirm).toHaveBeenCalledWith(
		'Record this final result? Current series: 1–0. The series will be recalculated.'
	);
	expect(submitted).toBe(false);
	confirm.mockRestore();
});

it('disables score entry for an archived tournament', async () => {
	render(MapWinnerControl, {
		live: withGame({ winnerEntryId: null }),
		management: management(true)
	});
	await expect.element(page.getByRole('textbox', { name: 'Alpha score' })).toBeDisabled();
	await expect.element(page.getByRole('textbox', { name: 'Bravo score' })).toBeDisabled();
	await expect.element(page.getByRole('button', { name: 'Save draft scores' })).toBeDisabled();
	await expect.element(page.getByRole('button', { name: 'Finalize result' })).toBeDisabled();
});

it('disables Finalize when the match has an exceptional outcome', async () => {
	render(MapWinnerControl, {
		live: withGame({ winnerEntryId: null }),
		management: management(false, null, 'forfeit')
	});
	await expect.element(page.getByRole('textbox', { name: 'Alpha score' })).toBeDisabled();
	await expect.element(page.getByRole('button', { name: 'Finalize result' })).toBeDisabled();
});

it('locks scores and offers Correct result for an exceptional game', async () => {
	render(MapWinnerControl, {
		live: withGame({ winnerEntryId: null }),
		management: management(false, 'cancelled')
	});
	await expect.element(page.getByRole('textbox', { name: 'Alpha score' })).toBeDisabled();
	await expect.element(page.getByRole('textbox', { name: 'Bravo score' })).toBeDisabled();
	await expect.element(page.getByRole('button', { name: 'Correct result' })).toBeDisabled();
	await expect
		.element(page.getByRole('button', { name: 'Finalize result' }))
		.not.toBeInTheDocument();
	await expect
		.element(page.getByRole('button', { name: 'Save draft scores' }))
		.not.toBeInTheDocument();
});
