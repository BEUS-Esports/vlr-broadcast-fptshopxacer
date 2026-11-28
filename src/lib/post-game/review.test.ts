import { describe, expect, it } from 'vitest';
import { importBlockers, type PostGameReview } from './review';

const state = { stale: false, revising: false, resolutions: {}, replacement: false };
function review(overrides: Partial<PostGameReview> = {}): PostGameReview {
	return {
		validation: [],
		replacement: false,
		players: [
			{
				providerIndex: 0,
				providerIdentity: { externalPlayerId: 'e0', riotId: 'A#1', teamKey: 'Blue' },
				mappingState: 'exact',
				playerId: 'p0',
				localIdentity: { displayName: 'Alice', riotId: 'A#1' },
				problems: [],
				conflicts: { statistics: false, agent: false }
			}
		],
		...overrides
	} as PostGameReview;
}

describe('importBlockers', () => {
	it('is empty for a clean review', () => {
		expect(importBlockers(review(), state)).toEqual([]);
	});
	it('reports a stale review', () => {
		expect(importBlockers(review(), { ...state, stale: true })).toEqual([
			'This review is out of date. Fetch the report again.'
		]);
	});
	it('reports a pending revision', () => {
		expect(importBlockers(review(), { ...state, revising: true })).toEqual([
			'Updating the preview with your mapping changes…'
		]);
	});
	it('lists validation entries once, even when a player row also owns one', () => {
		const r = review({
			validation: [
				'The provider teams are not distinct.',
				'Provider player 1: Has a contradictory mapping.'
			]
		});
		r.players[0].problems = ['Has a contradictory mapping.'];
		expect(importBlockers(r, state)).toEqual([
			'The provider teams are not distinct.',
			'Provider player 1: Has a contradictory mapping.'
		]);
	});
	it('blocks a mapped row that has its own problem, even though the row shows it', () => {
		const problem = 'Mapped to the same local player as another provider row.';
		const r = review({ validation: [`Provider player 1: ${problem}`] });
		r.players[0].mappingState = 'conflicting';
		r.players[0].problems = [problem];
		expect(importBlockers(r, state)).toEqual([`Provider player 1: ${problem}`]);
	});
	it('names an unresolved row, with or without a Riot ID', () => {
		const r = review();
		r.players[0].playerId = null;
		expect(importBlockers(r, state)).toEqual([
			'Provider player 1 (A#1) is not mapped to a lineup player.'
		]);
		r.players[0].providerIdentity.riotId = null;
		expect(importBlockers(r, state)).toEqual([
			'Provider player 1 (unknown) is not mapped to a lineup player.'
		]);
	});
	it('asks for unresolved conflicts per scope', () => {
		const r = review();
		r.players[0].conflicts = { statistics: true, agent: true };
		expect(
			importBlockers(r, { ...state, resolutions: { p0: { statistics: 'keep-local' } } })
		).toEqual(["Choose what to keep for Alice's agent."]);
		expect(importBlockers(r, state)).toEqual([
			"Choose what to keep for Alice's statistics.",
			"Choose what to keep for Alice's agent."
		]);
	});
	it('lists each reason once when several rows or checks repeat it', () => {
		const twin = {
			...review().players[0],
			providerIndex: 1,
			providerIdentity: { externalPlayerId: 'e1', riotId: 'B#1', teamKey: 'Blue' }
		};
		const r = review({
			validation: [
				'A provider team maps to players from both local teams.',
				'A provider team maps to players from both local teams.'
			],
			players: [review().players[0], twin]
		});
		// Two provider rows mapped to the same local player both ask the same question.
		r.players[0].conflicts = twin.conflicts = { statistics: true, agent: false };
		expect(importBlockers(r, state)).toEqual([
			'A provider team maps to players from both local teams.',
			"Choose what to keep for Alice's statistics."
		]);
	});
	it('asks to tick the replacement box', () => {
		expect(importBlockers(review({ replacement: true }), state)).toEqual([
			'Tick the replacement box to replace the existing report.'
		]);
		expect(importBlockers(review({ replacement: true }), { ...state, replacement: true })).toEqual(
			[]
		);
	});
});
