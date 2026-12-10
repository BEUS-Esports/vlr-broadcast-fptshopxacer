import type { BroadcastPreparedSnapshot } from '#lib/broadcast/types.ts';
import { mappedGame } from '#lib/live/selectors.ts';
import type { BroadcastSnapshot } from '#lib/broadcast/types.ts';
import type { LiveGameEnvelope, LiveGameState } from '#lib/live/types.ts';
import { seatId, seatIds, type SeatId } from './vdo-ninja';

export type ObservedCamera = {
	playerId: string | null;
	name: string | null; // local display name, else provider observedName
	portraitPath: string | null;
	team: { name: string; logoPath: string | null } | null;
	seatId: SeatId | null; // null when unmapped or no booth/slot
	side: 'attack' | 'defense' | null;
	kda: { kills: number; deaths: number; assists: number } | null; // null unless all three are known
};

/** The one player the in-game observer is spectating, or null for none or an ambiguous feed. */
export function observedCamera(
	state: LiveGameState | null,
	snapshot: Pick<BroadcastPreparedSnapshot, 'booths' | 'competition' | 'teams' | 'lineups'>
): ObservedCamera | null {
	const observed = state?.teams.flatMap((team) =>
		team.players.filter((player) => player.observed === true).map((player) => ({ team, player }))
	);
	if (observed?.length !== 1) return null;
	const { team, player } = observed[0];
	const entryId = player.entryId ?? team.entryId;
	const lineup = player.playerId
		? snapshot.lineups.find(
				(row) => row.entryId === entryId && row.player?.playerId === player.playerId
			)
		: undefined;
	const booth =
		entryId === snapshot.booths.booth1EntryId
			? 1
			: entryId === snapshot.booths.booth2EntryId
				? 2
				: null;
	const row = snapshot.teams.find((candidate) => candidate.entryId === entryId);
	return {
		playerId: player.playerId,
		name: lineup?.player?.displayName ?? player.observedName,
		portraitPath: lineup?.player?.portraitPath ?? null,
		team: row ? { name: row.name, logoPath: row.logoPath } : null,
		seatId: lineup && booth ? seatId(booth, lineup.slot as 1 | 2 | 3 | 4 | 5) : null,
		side: team.attacking === null ? null : team.attacking ? 'attack' : 'defense',
		kda:
			player.kills === null || player.deaths === null || player.assists === null
				? null
				: { kills: player.kills, deaths: player.deaths, assists: player.assists }
	};
}

/**
 * The camera for the live feed, or null (blank output) unless the provider is `live` and mapped.
 * Unlike the HUD this never holds the last player while `retrying`.
 */
export function programObservedCamera(
	snapshot: BroadcastSnapshot | null,
	envelope: LiveGameEnvelope | null
): ObservedCamera | null {
	if (!snapshot || envelope?.status.health !== 'live') return null;
	return observedCamera(mappedGame(snapshot, envelope), snapshot);
}

/** Test-mode keys: 1-5 are booth 1 seats 1-5, 6-9 and 0 are booth 2 seats 1-5. */
export function seatForKey(key: string): SeatId | null {
	return /^[0-9]$/.test(key) ? seatIds[(Number(key) + 9) % 10] : null;
}

/** A forced camera for one seat, independent of the live feed (portrait from that seat's lineup slot). */
export function seatCamera(
	seat: SeatId,
	snapshot: Pick<BroadcastPreparedSnapshot, 'booths' | 'competition' | 'teams' | 'lineups'>
): ObservedCamera {
	const entryId = seat.startsWith('BOOTH1')
		? snapshot.booths.booth1EntryId
		: snapshot.booths.booth2EntryId;
	const slot = Number(seat.slice(-1));
	const player = snapshot.lineups.find(
		(row) => row.entryId === entryId && row.slot === slot
	)?.player;
	const team = snapshot.teams.find((row) => row.entryId === entryId);
	return {
		playerId: player?.playerId ?? null,
		name: player?.displayName ?? null,
		portraitPath: player?.portraitPath ?? null,
		team: team ? { name: team.name, logoPath: team.logoPath } : null,
		seatId: seat,
		side: null,
		kda: null
	};
}
