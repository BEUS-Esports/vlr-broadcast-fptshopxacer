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
	it('passes through validation entries, except those a player row already shows', () => {
		const r = review({
			validation: [
				'The provider teams are not distinct.',
				'Provider player 1: Has a contradictory mapping.'
			]
		});
		r.players[0].problems = ['Has a contradictory mapping.'];
		expect(importBlockers(r, state)).toEqual(['The provider teams are not distinct.']);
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
	it('asks to tick the replacement box', () => {
		expect(importBlockers(review({ replacement: true }), state)).toEqual([
			'Tick the replacement box to replace the existing report.'
		]);
		expect(importBlockers(review({ replacement: true }), { ...state, replacement: true })).toEqual(
			[]
		);
	});
});
