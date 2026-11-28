import { expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { withManagementFixture } from '#lib/server/testing/management-fixture.ts';
import * as s from '#lib/server/db/schema/index.ts';
import { normalizePostGameConfig } from './config';
import { postGameControls } from './controls';

it('lists only lineup players with a Riot ID as anchors', async () => {
	await withManagementFixture(async ({ db }) => {
		await db.insert(s.games).values({ id: 'g', matchId: 'match', number: 1, name: 'One' });
		await db.insert(s.gameLineups).values([
			{ gameId: 'g', entryId: 'entry-a', slot: 1, playerId: 'a1' },
			{ gameId: 'g', entryId: 'entry-a', slot: 2, playerId: 'a2' }
		]);
		await db.update(s.players).set({ riotId: 'Saved Player#EVENT' }).where(eq(s.players.id, 'a1'));
		// Has a Riot ID but is not in the lineup, so it must not be an anchor.
		await db.update(s.players).set({ riotId: 'Bench#EVENT' }).where(eq(s.players.id, 'b1'));
		const { loadGameManagement } = await import('#lib/server/services/game-management.ts');
		const controls = postGameControls(
			await loadGameManagement('g'),
			normalizePostGameConfig({ HENRIKDEV_API_KEY: 'fake-key' })
		);
		expect(controls.gameId).toBe('g');
		expect(controls.anchors).toEqual([
			{ id: 'a1', displayName: 'Player a1', riotId: 'Saved Player#EVENT' }
		]);
		expect(JSON.stringify(controls)).not.toContain('fake-key');
	});
});
