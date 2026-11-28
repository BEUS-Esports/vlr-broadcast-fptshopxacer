<script lang="ts">
	import ManagementForm from './ManagementForm.svelte';
	let {
		game,
		match,
		teamA,
		teamB,
		series,
		archived,
		compact = false
	}: {
		game: {
			id: string;
			revision: number;
			scoreA: number | null;
			scoreB: number | null;
			resultType: string | null;
		};
		match: { revision: number; resultType: string | null };
		teamA: { name: string };
		teamB: { name: string };
		series: { winsA: number; winsB: number };
		archived: boolean;
		compact?: boolean;
	} = $props();
	const exceptional = $derived(match.resultType !== null && match.resultType !== 'normal');
	const exceptionalGame = $derived(game.resultType !== null && game.resultType !== 'normal');
	const blocked = $derived(archived || exceptional);
	function confirmResult(event: MouseEvent) {
		if (
			!window.confirm(
				`Record this final result? Current series: ${series.winsA}–${series.winsB}. The series will be recalculated.`
			)
		)
			event.preventDefault();
	}
</script>

<ManagementForm
	action={`/admin/games/${game.id}?/finalize`}
	initial={{
		expectedGameRevision: game.revision,
		expectedMatchRevision: match.revision,
		scoreA: game.scoreA === null ? '' : String(game.scoreA),
		scoreB: game.scoreB === null ? '' : String(game.scoreB)
	}}
>
	{#snippet children(draft, pending)}
		<div class={compact ? 'flex flex-wrap items-end gap-3' : 'space-y-4'}>
			<fieldset
				disabled={blocked || exceptionalGame}
				class={compact ? 'flex gap-3' : 'grid gap-4 md:grid-cols-2'}
			>
				<label class="block"
					>{teamA.name} score{compact ? '' : ' (Team A)'}<input
						class="mt-1 input {compact ? 'w-24' : 'w-full'}"
						inputmode="numeric"
						pattern="[0-9]*"
						bind:value={draft.scoreA}
					/></label
				>
				<label class="block"
					>{teamB.name} score{compact ? '' : ' (Team B)'}<input
						class="mt-1 input {compact ? 'w-24' : 'w-full'}"
						inputmode="numeric"
						pattern="[0-9]*"
						bind:value={draft.scoreB}
					/></label
				>
			</fieldset>
			{#if !compact}<p class="text-sm text-surface-600-400">
					Both blank means unknown. Draft scores do not count towards the series.
				</p>{/if}
			<div class="flex flex-wrap gap-3">
				{#if !game.resultType}<button
						type="submit"
						formaction={`/admin/games/${game.id}?/saveDraft`}
						class="btn preset-tonal-primary"
						disabled={pending || blocked}>Save draft scores</button
					>{/if}
				<button
					type="submit"
					class="btn preset-filled-primary-500"
					disabled={pending || blocked || exceptionalGame}
					onclick={confirmResult}>{game.resultType ? 'Correct result' : 'Finalize result'}</button
				>
			</div>
		</div>
	{/snippet}
</ManagementForm>
