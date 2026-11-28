import type { NormalizedPostGamePlayer, PostGameProviderId } from './types';

export type PostGameMappings = Record<string, string>;
export type PostGameResolutions = Record<
	string,
	{ statistics?: 'keep-local' | 'use-provider'; agent?: 'keep-local' | 'use-provider' }
>;
export type PostGameMetrics = Pick<
	NormalizedPostGamePlayer,
	| 'kills'
	| 'deaths'
	| 'assists'
	| 'performanceScore'
	| 'trades'
	| 'firstBloods'
	| 'plants'
	| 'defuses'
>;
export type PostGameReviewPlayer = {
	providerIndex: number;
	providerIdentity: {
		externalPlayerId: string | null;
		riotId: string | null;
		teamKey: string | null;
	};
	mappingState: 'exact' | 'manual' | 'unresolved' | 'conflicting';
	problems: string[];
	riotIdMatch: { playerId: string; displayName: string } | null;
	playerId: string | null;
	entryId: string | null;
	localIdentity: { displayName: string; riotId: string | null } | null;
	current: PostGameMetrics & { agentId: string | null; agentName: string | null };
	proposed: PostGameMetrics & { agentId: string | null; agentName: string | null };
	availability: Record<keyof PostGameMetrics | 'agent', boolean>;
	conflicts: { statistics: boolean; agent: boolean };
	manual: {
		statistics: boolean;
		agent: boolean;
		statisticsEditedAt: string | null;
		agentEditedAt: string | null;
	};
};
export type PostGameReview = {
	token: string;
	expiresAt: string;
	gameId: string;
	gameRevision: number;
	provider: PostGameProviderId;
	externalMatchId: string;
	startedAt: string | null;
	map: { current: string | null; proposed: string | null };
	score: {
		local: { teamA: number | null; teamB: number | null };
		provider: Array<{ teamKey: string; score: number | null; entryId: string | null }>;
	};
	provenance: {
		importSource: string | null;
		externalMatchId: string | null;
		importedAt: string | null;
	};
	replacement: boolean;
	validation: string[];
	teamMappings: Array<{ teamKey: string; entryId: string | null }>;
	mappings: PostGameMappings;
	localPlayers: Array<{
		playerId: string;
		entryId: string;
		displayName: string;
		riotId: string | null;
	}>;
	players: PostGameReviewPlayer[];
	canConfirm: boolean;
};

export function importBlockers(
	review: PostGameReview,
	state: {
		stale: boolean;
		revising: boolean;
		resolutions: PostGameResolutions;
		replacement: boolean;
	}
): string[] {
	const blockers: string[] = [];
	if (state.stale) blockers.push('This review is out of date. Fetch the report again.');
	if (state.revising) blockers.push('Updating the preview with your mapping changes…');
	// Row problems are shown inside their row, so only the report-level entries belong here.
	const rowOwned = new Set(
		review.players.flatMap((row) =>
			row.problems.map((problem) => `Provider player ${row.providerIndex + 1}: ${problem}`)
		)
	);
	blockers.push(...review.validation.filter((entry) => !rowOwned.has(entry)));
	for (const row of review.players) {
		if (!row.playerId) {
			blockers.push(
				`Provider player ${row.providerIndex + 1} (${row.providerIdentity.riotId ?? 'unknown'}) is not mapped to a lineup player.`
			);
			continue;
		}
		// The server rejects any row that is not exact or manual, so a row's own problems still block.
		for (const problem of row.problems)
			blockers.push(`Provider player ${row.providerIndex + 1}: ${problem}`);
		for (const scope of ['statistics', 'agent'] as const)
			if (row.conflicts[scope] && !state.resolutions[row.playerId]?.[scope])
				blockers.push(`Choose what to keep for ${row.localIdentity?.displayName}'s ${scope}.`);
	}
	if (review.replacement && !state.replacement)
		blockers.push('Tick the replacement box to replace the existing report.');
	// The list is keyed by message, and rows or per-team checks can repeat the same reason.
	return [...new Set(blockers)];
}
