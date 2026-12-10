import { describe, expect, it } from 'vitest';
import type { BroadcastPreparedSnapshot } from '#lib/broadcast/types.ts';
import { liveGameFixture } from '#lib/live/fixtures.ts';
import type { LiveGameState } from '#lib/live/types.ts';
import { observedCamera } from './observed';

type Snapshot = Parameters<typeof observedCamera>[1];
const lineup = (entryId: string, slot: number) => ({
	entryId,
	slot,
	player: {
		playerId: `${entryId}${slot}`,
		displayName: `P-${entryId}${slot}`,
		portraitPath: `/p/${entryId}${slot}`
	},
	agent: null
});
const snapshot = (swapped = false): Snapshot => ({
	booths: { booth1EntryId: swapped ? 'b' : 'a', booth2EntryId: swapped ? 'a' : 'b' },
	competition: { teamAEntryId: 'a', teamBEntryId: 'b' },
	teams: ['a', 'b'].map((entryId) => ({
		entryId,
		teamId: entryId,
		name: `Team ${entryId}`,
		tag: entryId,
		logoPath: `/l/${entryId}`,
		logoWhitePath: null,
		logoBlackPath: null
	})),
	lineups: [1, 2, 3, 4, 5].flatMap((slot) => [
		lineup('a', slot),
		lineup('b', slot)
	]) as BroadcastPreparedSnapshot['lineups']
});

/** Left team = entry a, right = entry b; `observedKeys` flags players by providerKey. */
function live(observedKeys: string[], mapped = true): LiveGameState {
	const state = structuredClone(liveGameFixture());
	state.teams = (['left', 'right'] as const).map((side, index) => {
		const entryId = index === 0 ? 'a' : 'b';
		return {
			...structuredClone(state.teams[0]),
			providerSide: side,
			entryId,
			players: [1, 2, 3, 4, 5].map((slot) => ({
				...structuredClone(state.teams[0].players[0]),
				providerKey: `${side}:${slot}`,
				providerSlot: slot,
				playerId: mapped ? `${entryId}${slot}` : null,
				entryId: mapped ? entryId : null,
				observedName: `raw-${side}-${slot}`,
				observed: observedKeys.includes(`${side}:${slot}`)
			}))
		};
	});
	return state;
}

describe('observedCamera', () => {
	it('resolves the observed player to their booth seat', () => {
		expect(observedCamera(live(['left:3']), snapshot())).toEqual({
			playerId: 'a3',
			name: 'P-a3',
			portraitPath: '/p/a3',
			team: { name: 'Team a', logoPath: '/l/a' },
			seatId: 'BOOTH1_S3'
		});
	});
	it('follows the booth the team actually sits in', () => {
		expect(observedCamera(live(['left:3']), snapshot(true))?.seatId).toBe('BOOTH2_S3');
		expect(observedCamera(live(['right:5']), snapshot(true))?.seatId).toBe('BOOTH1_S5');
	});
	it('is null for no state, nobody observed, or an ambiguous feed', () => {
		expect(observedCamera(null, snapshot())).toBeNull();
		expect(observedCamera(live([]), snapshot())).toBeNull();
		expect(observedCamera(live(['left:1', 'right:1']), snapshot())).toBeNull();
	});
	it('falls back to the provider name without a seat when the player is unmapped', () => {
		expect(observedCamera(live(['left:2'], false), snapshot())).toMatchObject({
			playerId: null,
			name: 'raw-left-2',
			portraitPath: null,
			seatId: null
		});
	});
});
