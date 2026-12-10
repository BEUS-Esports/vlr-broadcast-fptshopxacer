import { describe, expect, it } from 'vitest';
import { gstackFixture, spectraFixture } from '#lib/live/fixtures.ts';
import { isLiveGameState } from '#lib/live/decoder.ts';
import { normalizeSpectra } from './spectra';
import { normalizeGStack } from './gstack';

const context = { generation: 1, selectedGameId: 'game-1', receivedAt: 1000 };

describe('provider normalizers', () => {
	it('preserves GStack skill current/capacity tuples and scalar observations with unknown capacity', () => {
		const wire = gstackFixture();
		Object.assign(wire.TeamLeft[0], {
			'Skill 1 Points': '0/2',
			'Skill 2 Points': '1',
			'Skill 3 Points': '3/2'
		});
		const result = normalizeGStack(wire, context);
		expect(result.state?.teams[0].players[0].abilities).toEqual({
			grenade: { current: 0, capacity: 2 },
			ability1: { current: 1, capacity: null },
			ability2: { current: null, capacity: null }
		});
		expect(result.issues).toContain('left.Player1.Skill 3 Points: invalid progress');
	});
	describe('GStack PlayerPOV', () => {
		// Confirmed from a real capture (docs/livenow_2026-12-05_1630.ndjson): 1-based, never |0.
		const fivePlayers = (pov?: unknown) => {
			const wire = gstackFixture() as Record<string, unknown>;
			const team = (side: string) =>
				Object.fromEntries(
					[1, 2, 3, 4, 5].map((slot) => [`Team${side}Player${slot}`, gstackFixture().TeamLeft[0]])
				);
			wire.TeamLeft = team('Left');
			wire.TeamRight = team('Right');
			if (pov === undefined) delete wire.PlayerPOV;
			else wire.PlayerPOV = pov;
			return wire;
		};
		const observed = (pov?: unknown) => {
			const result = normalizeGStack(fivePlayers(pov), context);
			return {
				flags: result.state!.teams.flatMap((t) => t.players.map((p) => p.observed)),
				issues: result.issues.filter((i) => i.includes('PlayerPOV'))
			};
		};
		it.each([
			['TeamLeft|1', 0],
			['TeamLeft|5', 4],
			['TeamRight|1', 5],
			['TeamRight|5', 9]
		])('marks %s as exactly one observed player', (pov, index) => {
			const { flags, issues } = observed(pov);
			expect(flags.map((f, i) => (f ? i : -1)).filter((i) => i >= 0)).toEqual([index]);
			expect(flags.filter((f) => f === false)).toHaveLength(9);
			expect(issues).toEqual([]);
		});
		it.each([[undefined], [''], [null]])(
			'leaves everyone unknown for %s without an issue',
			(pov) => {
				const { flags, issues } = observed(pov);
				expect(flags.every((f) => f === null)).toBe(true);
				expect(issues).toEqual([]);
			}
		);
		it.each([['TeamLeft|0'], ['TeamLeft|6'], ['garbage'], ['teamleft|1'], [7]])(
			'rejects %s: everyone unknown plus one issue',
			(pov) => {
				const { flags, issues } = observed(pov);
				expect(flags.every((f) => f === null)).toBe(true);
				expect(issues).toHaveLength(1);
			}
		);
	});
	it('namespaces stable Spectra identities separately from positional fallback keys', () => {
		const wire = spectraFixture();
		wire.teams[0].players[0].riotId = '';
		const result = normalizeSpectra(wire, context);
		expect(result.state?.teams[0].players[0].providerKey).toBe('slot:left:1');
		expect(result.state?.teams[1].players[0].providerKey).toBe('id:provider-right');
	});
	it.each(['25', '50'])(
		'keeps purchased GStack shield %s separate from measured current shield',
		(code) => {
			const wire = gstackFixture();
			wire.TeamLeft[0].Shield = code;
			const player = normalizeGStack(wire, context).state?.teams[0].players[0];
			expect(player?.shield).toMatchObject({
				raw: code,
				kind: code === '25' ? 'light' : 'heavy',
				current: null
			});
		}
	);
	it('keeps unknown Spectra phase and unsupported round reasons diagnostic only', () => {
		const wire = spectraFixture();
		wire.roundPhase = 'constructor';
		Object.assign(wire.teams[0], { roundRecord: [{ round: 1, type: 'constructor' }] });
		const result = normalizeSpectra(wire, context);
		expect(result.state?.phase).toBe('unknown');
		expect(result.state?.rounds).toEqual([]);
		expect(result.issues).toContain('roundRecord: unsupported outcome');
	});
	it('preserves explicit dictionary player slots and empty synchronized teams', () => {
		const raw = gstackFixture();
		const result = normalizeGStack(
			{ ...raw, TeamLeft: { Player3: raw.TeamLeft[0] }, TeamRight: {} },
			context
		);
		expect(result.state?.teams[0].players[0]).toMatchObject({
			providerKey: 'left:3',
			providerSlot: 3
		});
		expect(result.state?.teams[1].players).toEqual([]);
		expect(result.issues).toEqual([]);
	});
	it('uses actual Spectra serialized wire fields and independent capabilities', () => {
		const wire = spectraFixture();
		const first = wire.teams[0].players[0];
		first.health = 0;
		first.auxiliaryAvailable.abilities = true;
		wire.teams[1].players[0].auxiliaryAvailable.health = false;
		const result = normalizeSpectra(JSON.stringify(wire), context);
		expect(result.issues).toEqual([]);
		expect(isLiveGameState(result.state)).toBe(true);
		expect(result.state?.teams[0].players[0]).toMatchObject({
			providerKey: 'id:provider-left',
			health: 0,
			alive: true,
			credits: 800,
			abilities: {
				grenade: { current: 0, capacity: null },
				ability1: { current: 0, capacity: null },
				ability2: { current: 0, capacity: null }
			}
		});
		expect(result.state?.teams[1].players[0].health).toBeNull();
	});
	it('normalizes equivalent confirmed observations from both providers', () => {
		const a = normalizeSpectra(spectraFixture(), context).state!.teams[0].players[0];
		const b = normalizeGStack(gstackFixture(), context).state!.teams[0].players[0];
		const comparable = (p: typeof a) => ({
			name: p.observedName,
			agent: p.agent,
			weapon: p.weapon,
			health: p.health,
			kills: p.kills,
			deaths: p.deaths,
			assists: p.assists,
			credits: p.credits,
			ultimate: p.ultimate,
			abilities: p.abilities,
			capabilities: p.capabilities,
			shieldKind: p.shield.kind
		});
		expect(comparable(a)).toEqual(comparable(b));
	});
	it('preserves blanks versus zero and never derives alive from HP or unchanged stats', () => {
		const wire = gstackFixture();
		Object.assign(wire.TeamLeft[0], {
			'HP%': '0',
			KDA: '0/0/0',
			Creds: '0',
			XHP: '',
			XShield: '',
			'Skill 1 Points': '0'
		});
		wire.TeamRight[0]['HP%'] = '';
		const result = normalizeGStack(wire, context);
		expect(result.issues).toEqual([]);
		expect(result.state?.teams[0].players[0]).toMatchObject({
			health: 0,
			alive: null,
			credits: 0,
			extraHealth: null,
			abilities: { grenade: { current: 0, capacity: null } }
		});
		expect(result.state?.teams[1].players[0].health).toBeNull();
	});
	it('keeps regen equipment separate from measured shield and supports enhanced fields', () => {
		const wire = gstackFixture();
		Object.assign(wire.TeamLeft[0], {
			Shield: 'R',
			XHP: '20',
			XShield: '0',
			'HP%': '100',
			'Skill 2 Points': '1'
		});
		const player = normalizeGStack(wire, context).state!.teams[0].players[0];
		expect(player.shield).toEqual({ raw: 'R', kind: 'regen', current: null, extra: 0 });
		expect(player.health).toBe(100);
		expect(player.extraHealth).toBe(20);
		expect(player.capabilities).toMatchObject({
			enhancedHealth: true,
			enhancedShield: true,
			abilities: true
		});
	});
	describe('GStack ultimate readiness', () => {
		const ultimate = (flag: string, points: string) => {
			const wire = gstackFixture();
			Object.assign(wire.TeamLeft[0], { Ultimate: flag, 'Ultimate Points': points });
			const result = normalizeGStack(wire, context);
			return {
				ultimate: result.state!.teams[0].players[0].ultimate,
				issues: result.issues.filter((i) => i.includes('Ultimate'))
			};
		};
		it.each([['0'], ['1']])('treats R/Y as ready whatever the Ultimate flag (%s) says', (flag) => {
			expect(ultimate(flag, 'R/Y')).toEqual({
				ultimate: { ready: true, current: null, required: null },
				issues: []
			});
		});
		it.each([['0'], ['1']])(
			'treats n/m as not ready whatever the Ultimate flag (%s) says',
			(flag) => {
				expect(ultimate(flag, '3/8')).toEqual({
					ultimate: { ready: false, current: 3, required: 8 },
					issues: []
				});
			}
		);
		it('falls back to the Ultimate flag only when the points are missing', () => {
			expect(ultimate('1', '').ultimate.ready).toBe(true);
			expect(ultimate('0', '').ultimate.ready).toBe(false);
		});
	});
	it('requires complete KDA and ultimate pairs and bounds numeric text', () => {
		const wire = gstackFixture();
		Object.assign(wire.TeamLeft[0], {
			KDA: '2/1',
			'Ultimate Points': '8/2',
			Creds: '8e3',
			'HP%': '150'
		});
		const result = normalizeGStack(wire, context);
		expect(result.state?.teams[0].players[0]).toMatchObject({
			kills: null,
			deaths: null,
			assists: null,
			credits: null,
			health: null,
			ultimate: { current: null, required: null }
		});
		expect(result.issues.length).toBeGreaterThanOrEqual(4);
	});
	it('parses round reasons without inventing winners in conflicts or unsupported codes', () => {
		const wire = gstackFixture();
		wire.RoundHistoryTeam1 = '1|0|2|0|9';
		wire.RoundHistoryTeam2 = '0|3|4|4|0';
		wire.SpikeCarrier = '00000;10000';
		const result = normalizeGStack(wire, context);
		expect(result.state?.rounds).toEqual([
			{ round: 1, winnerProviderSide: 'left', reason: 'defuse' },
			{ round: 2, winnerProviderSide: 'right', reason: 'time' },
			{ round: 4, winnerProviderSide: 'right', reason: 'detonation' }
		]);
		expect(result.issues).toHaveLength(2);
		expect(result.state?.spike).toMatchObject({ carrierRaw: '00000;10000', carrierPlayerId: null });
	});
	it('rejects malformed roots and strips all nonallowlisted payload fields', () => {
		for (const input of [null, [], {}, '{', { TeamLeft: 'wrong', TeamRight: [] }]) {
			expect(normalizeGStack(input, context).state).toBeNull();
			expect(normalizeSpectra(input, context).state).toBeNull();
		}
		const wire = spectraFixture();
		Object.assign(wire, {
			accessKey: 'secret',
			groupSecret: 'secret',
			tools: { secret: 'secret' }
		});
		Object.assign(wire.teams[0].players[0], { token: 'secret', name: 'a'.repeat(513) });
		const result = normalizeSpectra(wire, context);
		expect(JSON.stringify(result.state)).not.toContain('secret');
		expect(result.state?.teams[0].players[0].observedName).toBeNull();
		expect(isLiveGameState(result.state)).toBe(true);
	});
});
