<script lang="ts">
	import GameResultEditor from '../management/GameResultEditor.svelte';
	import ManagementForm from '../management/ManagementForm.svelte';
	import { displayGameScore, gameWinnerTeam } from '#lib/broadcast/selectors.ts';
	import type { BroadcastSnapshot } from '#lib/broadcast/types.ts';
	import type { GraphicsControlData } from './GraphicsWorkspace.svelte';

	let {
		live,
		management
	}: { live: BroadcastSnapshot; management: GraphicsControlData['management'] } = $props();
	const teamA = $derived(management?.entries.find((e) => e.id === management.match.teamAEntryId));
	const teamB = $derived(management?.entries.find((e) => e.id === management.match.teamBEntryId));
	const winner = $derived(gameWinnerTeam(live));
	const active = $derived(live.liveControls.lineupTeams === 'winner');
	// Program pairs live controls with the published capture, so switching modes while Lineup is
	// on air would show the old (possibly empty) result. Require Update first.
	const stale = (publication: BroadcastSnapshot['publications']['player-lineup']) =>
		(publication?.game?.winnerEntryId ?? null) !== (live.game?.winnerEntryId ?? null);
	const unpublished = $derived(
		(live.controls.visibility['player-lineup'] && stale(live.publications['player-lineup'])) ||
			(live.composite.visibility['player-lineup'] &&
				stale(live.composite.publications['player-lineup']))
	);
	const game = $derived(
		live.game ? `Game ${live.game.number} · ${live.game.map?.displayName ?? 'Map TBD'}` : ''
	);
	const score = $derived.by(() => {
		if (!winner) return '';
		const loserId =
			winner.entryId === live.competition.teamAEntryId
				? live.competition.teamBEntryId
				: live.competition.teamAEntryId;
		return `${displayGameScore(live, winner.entryId)}–${displayGameScore(live, loserId)}`;
	});
</script>

<section class="space-y-2" aria-label="Map winner">
	<h3 class="h4">Map winner</h3>
	<div class="flex flex-wrap items-end gap-3">
		{#if management && teamA && teamB}
			<GameResultEditor
				compact
				game={management.game}
				match={management.match}
				{teamA}
				{teamB}
				series={management.series}
				archived={!!management.tournament.archivedAt}
			/>
		{/if}
		<ManagementForm
			action="/admin/graphics?/controls"
			recordDraft={false}
			initial={{ expectedRevision: live.controlRevision, lineupTeams: 'winner' }}
		>
			<button
				class="btn {active ? 'preset-filled-primary-500' : 'preset-tonal-primary'}"
				aria-pressed={active}
				disabled={!live.selection || !winner || unpublished}>Map winner</button
			>
		</ManagementForm>
		{#if winner}<p>
				{#if unpublished}Use Update or Update Live on Player Lineup to publish the result first{:else}{game}
					— {winner.name} won {score}{/if}
			</p>{/if}
	</div>
</section>
