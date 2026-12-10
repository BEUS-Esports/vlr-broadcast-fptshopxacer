<script lang="ts">
	import { onMount } from 'svelte';
	import { createBroadcastClient } from '#lib/broadcast/client.ts';
	import PlayerCameraOutput from '#lib/broadcast/PlayerCameraOutput.svelte';
	import { programObservedCamera, seatCamera, seatForKey } from '#lib/cameras/observed.ts';
	import { pageSecurity } from '#lib/cameras/security.ts';
	import { createLiveClient } from '#lib/live/client.ts';
	import type { SeatId } from '#lib/cameras/vdo-ninja.ts';
	import type { LiveGameEnvelope } from '#lib/live/types.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const client = createBroadcastClient();
	let broadcast = $state.raw(client.getState());
	let telemetry = $state.raw<LiveGameEnvelope | null>(null);
	let insecure = $state(false);
	// ?test (or ?check) in a browser: keys 0-9 force a seat, independent of the program feed.
	let testing = $state(false);
	let forced = $state<SeatId | null>(null);
	const snapshot = $derived(broadcast.snapshot);
	const camera = $derived(
		forced && snapshot ? seatCamera(forced, snapshot) : programObservedCamera(snapshot, telemetry)
	);

	function onkeydown(event: KeyboardEvent) {
		if (!testing || event.ctrlKey || event.metaKey || event.altKey) return;
		if (event.key === 'Escape') forced = null;
		const seat = seatForKey(event.key);
		if (seat) forced = forced === seat ? null : seat;
	}

	onMount(() => {
		// OBS stays transparent: test mode and its warning only exist behind the query flag.
		const params = new URLSearchParams(location.search);
		testing = params.has('test') || params.has('check');
		insecure = testing && pageSecurity(location.protocol, window.isSecureContext) === 'insecure';
		const liveClient = createLiveClient();
		const stopLive = liveClient.subscribe((value) => (telemetry = value));
		liveClient.connect();
		const unsubscribe = client.subscribe((next) => (broadcast = next));
		client.connect();
		return () => {
			unsubscribe();
			client.disconnect();
			stopLive();
			liveClient.disconnect();
		};
	});
</script>

<svelte:window {onkeydown} />

<PlayerCameraOutput {camera} room={data.room} password={data.password} />
{#if testing}
	<p class="badge">
		TEST · {forced ?? 'following program'} · 1-5 booth 1, 6-9 and 0 booth 2, same key or Esc = program
	</p>
{/if}
{#if insecure}
	<p class="warning">Cameras need HTTPS or localhost; this page is on plain HTTP.</p>
{/if}

<style>
	.badge {
		position: absolute;
		inset: auto auto 16px 16px;
		margin: 0;
		padding: 8px 12px;
		background: rgb(0 0 0 / 0.75);
		color: white;
		font: 20px sans-serif;
	}
	.warning {
		position: absolute;
		inset: 0 0 auto;
		margin: 0;
		padding: 16px;
		background: #b91c1c;
		color: white;
		font: 28px sans-serif;
	}
</style>
