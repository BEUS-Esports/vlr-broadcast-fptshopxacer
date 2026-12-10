import { expect, it } from 'vitest';
import { compareRanking, kdaRatio } from './ranking';

const row = (
	performanceScore: number | null,
	kills: number | null,
	deaths: number,
	assists = 0
) => ({
	performanceScore,
	kills,
	deaths,
	assists
});

it('computes (K + A) / D, dividing a deathless game by one', () => {
	expect(kdaRatio(row(null, 12, 4, 4))).toBe(4);
	expect(kdaRatio(row(null, 5, 0, 1))).toBe(6);
	expect(kdaRatio(row(null, null, 4))).toBeNull();
});

it('ranks by Performance Score, then K/D/A ratio, unknown values last', () => {
	const rows = [row(200, 30, 10), row(250, 5, 10), row(200, 10, 2), row(null, 40, 1)];
	expect(rows.sort(compareRanking).map((r) => r.kills)).toEqual([5, 10, 30, 40]);
});
