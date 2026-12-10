<script lang="ts">
	import { onMount } from 'svelte';
	import { createBroadcastClient } from '#lib/broadcast/client.ts';
	import PlayerCameraOutput from '#lib/broadcast/PlayerCameraOutput.svelte';
	import { observedCamera } from '#lib/cameras/observed.ts';
	import { pageSecurity } from '#lib/cameras/security.ts';
	import { createLiveClient } from '#lib/live/client.ts';
	import { mappedGame } from '#lib/live/selectors.ts';
	import type { LiveGameEnvelope } from '#lib/live/types.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const client = createBroadcastClient();
	let broadcast = $state.raw(client.getState());
	let telemetry = $state.raw<LiveGameEnvelope | null>(null);
	let insecure = $state(false);
	const snapshot = $derived(broadcast.snapshot);
	const camera = $derived(
		snapshot && telemetry && ['live', 'retrying'].includes(telemetry.status.health)
			? observedCamera(mappedGame(snapshot, telemetry), snapshot)
			: null
	);

	onMount(() => {
		// OBS stays transparent; open the URL with ?check in a browser to see this warning.
		insecure =
			location.search.includes('check') &&
			pageSecurity(location.protocol, window.isSecureContext) === 'insecure';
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

<PlayerCameraOutput {camera} room={data.room} password={data.password} />
{#if insecure}
	<p class="warning">Cameras need HTTPS or localhost; this page is on plain HTTP.</p>
{/if}

<style>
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
