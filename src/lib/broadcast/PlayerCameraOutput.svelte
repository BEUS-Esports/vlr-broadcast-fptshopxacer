<script lang="ts">
	import { onMount } from 'svelte';
	import type { ObservedCamera } from '#lib/cameras/observed.ts';
	import {
		programViewUrl,
		seatIds,
		VDO_NINJA_ORIGIN,
		type SeatId
	} from '#lib/cameras/vdo-ninja.ts';

	let {
		camera,
		room,
		password
	}: { camera: ObservedCamera | null; room: string; password: string } = $props();

	let mounted = $state(0);
	let frames = $state<Partial<Record<SeatId, HTMLIFrameElement>>>({});
	// Keyed by link, so a new room or password starts unconnected until the frame reports again.
	let connected = $state<Record<string, boolean>>({});
	const src = (seat: SeatId) => programViewUrl(seat, room, password);
	const showing = $derived(camera?.seatId && connected[src(camera.seatId)] ? camera.seatId : null);

	// Stagger the ten connections so they do not all start in one frame (tips doc §3.5).
	onMount(() => {
		let timer: ReturnType<typeof setTimeout>;
		const step = () => {
			if (++mounted < seatIds.length) timer = setTimeout(step, 300);
		};
		timer = setTimeout(step, 0);
		return () => clearTimeout(timer);
	});

	// VDO.Ninja posts { action: 'view-connection', value: boolean } from the viewer iframe.
	function onmessage(event: MessageEvent) {
		if (event.origin !== VDO_NINJA_ORIGIN) return;
		const data = event.data as { action?: unknown; value?: unknown } | null;
		if (data?.action !== 'view-connection') return;
		const seat = seatIds.find((id) => frames[id]?.contentWindow === event.source);
		if (seat) connected[src(seat)] = data.value === true;
	}
</script>

<svelte:window {onmessage} />

<div class="stage">
	<div class="box">
		{#if camera && !showing && camera.portraitPath}
			<div class="fallback"><img class="portrait" src={camera.portraitPath} alt="" /></div>
		{/if}
		{#if room}
			<!-- The pool never depends on live state: hiding keeps frames rendering and instantly swappable. -->
			{#each seatIds as seat, index (seat)}
				{#if index < mounted}
					<iframe
						bind:this={frames[seat]}
						src={src(seat)}
						title={seat}
						allow="autoplay"
						style:opacity={showing === seat ? 1 : 0}
					></iframe>
				{/if}
			{/each}
		{/if}
	</div>
</div>

<style>
	.stage {
		position: relative;
		width: 1920px;
		height: 1080px;
		overflow: hidden;
		background: transparent;
	}
	/* The in-game camera box, placed like Spectra's playercams box (issue #18): 16:9, above the
	   observed player's own HUD. Everything else on the 1920x1080 canvas stays transparent. */
	.box {
		position: absolute;
		left: 476px;
		top: 752px;
		width: 313px;
		height: 176px;
		overflow: hidden;
	}
	/* The Lineup card's look in 16:9: dark-to-teal gradient under a thin teal grid. */
	.fallback {
		position: absolute;
		inset: 0;
		overflow: hidden;
		background:
			repeating-linear-gradient(90deg, transparent 0 118px, rgb(0 200 200 / 0.35) 118px 120px),
			repeating-linear-gradient(0deg, transparent 0 118px, rgb(0 200 200 / 0.35) 118px 120px),
			linear-gradient(to bottom right, #000 0%, #004a4a 55%, #00c8c8 100%);
	}
	.portrait,
	iframe {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		border: 0;
		background: transparent;
	}
	.portrait {
		object-fit: cover;
		object-position: top center;
	}
</style>
