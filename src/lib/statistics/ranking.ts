type RankedStatistics = {
	performanceScore: number | null;
	kills: number | null;
	deaths: number | null;
	assists: number | null;
};

/** (K + A) / D; a deathless game divides by one. */
export function kdaRatio({ kills, deaths, assists }: RankedStatistics) {
	return kills === null || deaths === null ? null : (kills + (assists ?? 0)) / Math.max(deaths, 1);
}

/** Best first: highest Performance Score, then highest K/D/A ratio; unknown values sort last. */
export function compareRanking(a: RankedStatistics, b: RankedStatistics) {
	return (
		(b.performanceScore ?? -1) - (a.performanceScore ?? -1) ||
		(kdaRatio(b) ?? -1) - (kdaRatio(a) ?? -1)
	);
}
