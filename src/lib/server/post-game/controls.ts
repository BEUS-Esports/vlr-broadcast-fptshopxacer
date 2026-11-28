import type { PostGameControls } from '#lib/components/admin/management/PostGameImport.svelte';
import type { loadGameManagement } from '#lib/server/services/game-management.ts';
import type { loadPostGameConfig } from './config.ts';

export function postGameControls(
	management: Awaited<ReturnType<typeof loadGameManagement>>,
	config: Awaited<ReturnType<typeof loadPostGameConfig>>
): PostGameControls {
	return {
		gameId: management.game.id,
		availability: config.availability,
		groupCode: config.spectra?.groupCode ?? '',
		discardablePlayers: management.statistics.provenance.discardablePlayerIds.flatMap(
			(playerId) => {
				const player = management.players.find((candidate) => candidate.id === playerId);
				return player ? [{ id: player.id, displayName: player.displayName }] : [];
			}
		),
		anchors: management.players
			.filter(
				(player) => player.riotId && management.lineup.some((row) => row.playerId === player.id)
			)
			.map((player) => ({
				id: player.id,
				displayName: player.displayName,
				riotId: player.riotId!
			}))
	};
}
